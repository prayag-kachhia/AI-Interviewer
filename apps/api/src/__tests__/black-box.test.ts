import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import app from '../server';
import prisma from '../db';
import { extractTextFromPdfBuffer } from '../services/pdf.service';
import { MAX_TURN_TEXT_LENGTH } from '../services/session.service';
import { calculatePhaseTiming } from '../services/briefing.service';
import { resetRateLimiters } from '../middleware/rate-limit';

const mockGenerateContent = vi.fn();

vi.mock('@google/genai', () => ({
  GoogleGenAI: vi.fn().mockImplementation(function (this: any) {
    return {
      models: {
        generateContent: mockGenerateContent,
      },
    };
  }),
}));

// Keep the real `%PDF-` header check (isPdfBuffer) so file-type partitions hit the real gate;
// only the text extraction is stubbed.
vi.mock('../services/pdf.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/pdf.service')>();
  return {
    ...actual,
    extractTextFromPdfBuffer: vi.fn().mockResolvedValue(
      'Jane Doe\njane.doe@example.com\n+1 (555) 123-4567\nSkills:\nTypeScript, Node.js, PostgreSQL\nExperience:\nSoftware Engineer at Tech Corp'
    ),
  };
});

vi.mock('@supabase/supabase-js', () => {
  const getUserMock = vi.fn();
  return {
    createClient: vi.fn(() => ({
      auth: { getUser: getUserMock },
    })),
    __getUserMock: getUserMock,
  };
});

vi.mock('../db', () => ({
  default: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    resume: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    resumeMatch: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      deleteMany: vi.fn(),
    },
    session: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    turn: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    feedback: {
      findUnique: vi.fn().mockResolvedValue(null),
      update: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

import * as supabase from '@supabase/supabase-js';
const { __getUserMock } = supabase as any;

const AUTH_USER = {
  id: 'bb-user-1',
  supabaseUserId: 'sub-bb-1',
  email: 'candidate@example.com',
  name: 'Black Box Candidate',
};

function authHeader() {
  return 'Bearer valid-black-box-token';
}

const VALID_RESUME_TEXT =
  'Jane Doe\njane.doe@example.com\n+1 (555) 123-4567\nSkills:\nTypeScript, Node.js, PostgreSQL\nExperience:\nSoftware Engineer at Tech Corp';

describe('TS-6 — Black-Box System Tests: Equivalence Classes & Boundary Values', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    // /analyze allows 5 uploads per user per hour; section 1 sends more than that.
    resetRateLimiters();
    process.env = { ...originalEnv };
    delete process.env.GEMINI_API_KEY;

    __getUserMock.mockResolvedValue({
      data: { user: { id: AUTH_USER.supabaseUserId, email: AUTH_USER.email } },
      error: null,
    });
    (prisma.user.findUnique as any).mockResolvedValue({
      ...AUTH_USER,
      passwordHash: 'x',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    (extractTextFromPdfBuffer as any).mockResolvedValue(VALID_RESUME_TEXT);
    (prisma.resume.findFirst as any).mockResolvedValue({
      id: 'res-bb-1',
      userId: AUTH_USER.id,
      fileName: 'resume.pdf',
      extractedText: VALID_RESUME_TEXT,
      parsedProfile: JSON.stringify({
        name: 'Jane Doe',
        skills: ['TypeScript', 'Node.js', 'PostgreSQL'],
        experience: ['Software Engineer at Tech Corp'],
      }),
      createdAt: new Date(),
    });
    (prisma.resume.findUnique as any).mockResolvedValue(null);
    (prisma.resume.create as any).mockImplementation(async ({ data }: any) => ({
      id: 'res-bb-created',
      ...data,
      createdAt: new Date(),
    }));
    (prisma.session.findMany as any).mockResolvedValue([]);
    (prisma.session.create as any).mockImplementation(async ({ data }: any) => ({
      id: 'sess-bb-created',
      ...data,
      status: 'LIVE',
      startedAt: new Date(),
      endedAt: null,
      createdAt: new Date(),
    }));
    const liveSession = {
      id: 'sess-bb-live',
      userId: AUTH_USER.id,
      role: 'software-engineer',
      mode: 'voice',
      status: 'LIVE',
      resumeId: null,
      focus: null,
      company: null,
      level: null,
      jobContext: null,
      startedAt: new Date(Date.now() - 60_000),
      endedAt: null,
      createdAt: new Date(Date.now() - 60_000),
    };
    (prisma.session.findFirst as any).mockResolvedValue(liveSession);
    (prisma.turn.findFirst as any).mockResolvedValue(null);
    (prisma.turn.findMany as any).mockResolvedValue([]);
    (prisma.turn.count as any).mockResolvedValue(0);
    (prisma.turn.create as any).mockImplementation(async ({ data }: any) => ({
      id: 'turn-bb-created',
      ...data,
      createdAt: new Date(),
    }));
    // Fake transaction client: the same model mocks, plus the session row lock
    // (SELECT ... FOR UPDATE) that turn writes and usage recording take.
    (prisma.$transaction as any).mockImplementation(async (callback: any) => {
      const tx = {
        ...prisma,
        $queryRaw: vi.fn().mockResolvedValue([liveSession]),
        resumeMatch: {
          create: vi.fn(async ({ data }: any) => ({
            id: 'match-bb-1',
            ...data,
            createdAt: new Date(),
          })),
          findMany: vi.fn().mockResolvedValue([]),
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
      };
      return callback(tx);
    });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('1. Resume File Type & 5 MB Size Limit (POST /api/resume/analyze)', () => {
    const FIVE_MB = 5 * 1024 * 1024; // 5,242,880 bytes

    it('BB-RES-01: rejects missing file with HTTP 400', async () => {
      const res = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', authHeader());

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('BB-RES-02 & BB-RES-03: rejects non-PDF file types (.txt and .png) with HTTP 400', async () => {
      const txtRes = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', authHeader())
        .attach('resume', Buffer.from('Plain text resume content'), {
          filename: 'resume.txt',
          contentType: 'text/plain',
        });

      expect(txtRes.status).toBe(400);
      expect(txtRes.body.message).toBe('Only PDF files are supported');

      const pngRes = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', authHeader())
        .attach('resume', Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
          filename: 'cv.png',
          contentType: 'image/png',
        });

      expect(pngRes.status).toBe(400);
      expect(pngRes.body.message).toBe('Only PDF files are supported');
    });

    it('BB-RES-04: rejects scanned/empty PDF where 0 characters are extracted (HTTP 400)', async () => {
      (extractTextFromPdfBuffer as any).mockResolvedValueOnce('   ');

      const res = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', authHeader())
        .attach('resume', Buffer.from('%PDF-1.4\n%%EOF'), {
          filename: 'scanned.pdf',
          contentType: 'application/pdf',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Could not extract text');
    });

    it('BB-RES-05: rejects PDF containing non-resume text (looksLikeResume = false -> HTTP 400)', async () => {
      (extractTextFromPdfBuffer as any).mockResolvedValueOnce(
        'INVOICE #4401\nBilling: finance@acme.com\nSubtotal: $400.00'
      );

      const res = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', authHeader())
        .attach('resume', Buffer.from('%PDF-1.4\n%%EOF'), {
          filename: 'invoice.pdf',
          contentType: 'application/pdf',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain("doesn't look like a resume");
    });

    it('BB-RES-06 & BB-RES-07: accepts valid PDF (application/pdf and application/x-pdf)', async () => {
      const res1 = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', authHeader())
        .attach('resume', Buffer.from('%PDF-1.4 valid resume'), {
          filename: 'cv.pdf',
          contentType: 'application/pdf',
        });

      expect(res1.status).toBe(200);
      expect(res1.body.success).toBe(true);

      const res2 = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', authHeader())
        .attach('resume', Buffer.from('%PDF-1.4 valid resume'), {
          filename: 'cv.pdf',
          contentType: 'application/x-pdf',
        });

      expect(res2.status).toBe(200);
      expect(res2.body.success).toBe(true);
    });

    it('BB-RES-08: accepts exact 5 MB PDF upload boundary (max = 5,242,880 bytes)', async () => {
      const exactBuffer = Buffer.alloc(FIVE_MB, 0x20);
      exactBuffer.write('%PDF-1.4', 0);

      const res = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', authHeader())
        .attach('resume', exactBuffer, {
          filename: 'exact-5mb.pdf',
          contentType: 'application/pdf',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('BB-RES-09: rejects 5 MB + 1 byte upload boundary with HTTP 413 (max + 1 = 5,242,881 bytes)', async () => {
      const oversizedBuffer = Buffer.alloc(FIVE_MB + 1, 0x20);
      oversizedBuffer.write('%PDF-1.4', 0);

      const res = await request(app)
        .post('/api/resume/analyze')
        .set('Authorization', authHeader())
        .attach('resume', oversizedBuffer, {
          filename: 'oversized.pdf',
          contentType: 'application/pdf',
        });

      // FX-8 (#336) maps multer's LIMIT_FILE_SIZE to 413 with a JSON message (was an unhandled 500).
      expect(res.status).toBe(413);
      expect(res.body).toEqual({
        success: false,
        message: 'File too large. Maximum allowed size is 5 MB.',
      });
    });
  });

  describe('2. Job Description (4,000-Char Boundary)', () => {
    it('BB-JD-01 & BB-JD-02: allows omitted or whitespace-only jobContext on POST /api/sessions', async () => {
      const resOmitted = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer' });
      expect(resOmitted.status).toBe(201);
      expect(resOmitted.body.data.jobContext).toBeNull();

      const resSpaces = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', jobContext: '    ' });
      expect(resSpaces.status).toBe(201);
      expect(resSpaces.body.data.jobContext).toBeNull();
    });

    it('BB-JD-03 & BB-JD-04: accepts jobContext at min (1 char) and exact max (4,000 chars)', async () => {
      const resMin = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', jobContext: 'J' });
      expect(resMin.status).toBe(201);
      expect(resMin.body.data.jobContext).toBe('J');

      const maxJd = 'J'.repeat(4000);
      const resMax = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', jobContext: maxJd });
      expect(resMax.status).toBe(201);
      expect(resMax.body.data.jobContext).toHaveLength(4000);
    });

    it('BB-JD-05: rejects jobContext at max + 1 (4,001 chars) with HTTP 400', async () => {
      const res = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', jobContext: 'J'.repeat(4001) });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('4,000');
    });

    it('BB-JD-06: accepts 4,000 chars with surrounding whitespace (trimmed before cap)', async () => {
      const res = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', jobContext: `  ${'J'.repeat(4000)}  ` });

      expect(res.status).toBe(201);
      expect(res.body.data.jobContext).toHaveLength(4000);
    });

    it('BB-JD-07..10: enforces 1..4,000 char bounds on POST /api/resume/:id/matches', async () => {
      const emptyRes = await request(app)
        .post('/api/resume/res-bb-1/matches')
        .set('Authorization', authHeader())
        .send({ jobDescription: '   ' });
      expect(emptyRes.status).toBe(400);

      const minRes = await request(app)
        .post('/api/resume/res-bb-1/matches')
        .set('Authorization', authHeader())
        .send({ jobDescription: 'Node.js' });
      expect(minRes.status).toBe(201);

      const maxRes = await request(app)
        .post('/api/resume/res-bb-1/matches')
        .set('Authorization', authHeader())
        .send({ jobDescription: 'R'.repeat(4000) });
      expect(maxRes.status).toBe(201);

      const overRes = await request(app)
        .post('/api/resume/res-bb-1/matches')
        .set('Authorization', authHeader())
        .send({ jobDescription: 'R'.repeat(4001) });
      expect(overRes.status).toBe(400);
      expect(overRes.body.message).toContain('4000');
    });
  });

  describe('3. Company Name (100-Char Boundary on POST /api/sessions)', () => {
    it('BB-CMP-01..03: accepts omitted, whitespace-only, min (1 char), and max (100 chars)', async () => {
      const resEmpty = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', company: '   ' });
      expect(resEmpty.status).toBe(201);
      expect(resEmpty.body.data.company).toBeNull();

      const resMin = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', company: 'X' });
      expect(resMin.status).toBe(201);
      expect(resMin.body.data.company).toBe('X');

      const resMax = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', company: 'C'.repeat(100) });
      expect(resMax.status).toBe(201);
      expect(resMax.body.data.company).toHaveLength(100);
    });

    it('BB-CMP-04 & BB-CMP-05: rejects 101 chars (max + 1 -> HTTP 400) and trims padded 100 chars', async () => {
      const resOver = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', company: 'C'.repeat(101) });
      expect(resOver.status).toBe(400);
      expect(resOver.body.success).toBe(false);

      const resPadded = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', company: `  ${'C'.repeat(100)}  ` });
      expect(resPadded.status).toBe(201);
      expect(resPadded.body.data.company).toHaveLength(100);
    });
  });

  describe('4. Role, Focus, Level, and Mode Choices (POST /api/sessions)', () => {
    it.each(['software-engineer', 'data-analyst', 'backend-developer'])(
      'BB-CHO-01: accepts valid role "%s"',
      async (roleId) => {
        const res = await request(app)
          .post('/api/sessions')
          .set('Authorization', authHeader())
          .send({ roleId });
        expect(res.status).toBe(201);
      }
    );

    it('BB-CHO-02 & BB-CHO-03: rejects empty role and unknown role with HTTP 400', async () => {
      const resEmpty = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: '' });
      expect(resEmpty.status).toBe(400);

      const resUnknown = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'product-manager' });
      expect(resUnknown.status).toBe(400);
    });

    it('BB-CHO-04 & BB-CHO-05: accepts matching focus per role and rejects mismatched/unknown focus (HTTP 400)', async () => {
      const validCases: Array<[string, string]> = [
        ['software-engineer', 'System design'],
        ['data-analyst', 'SQL'],
        ['backend-developer', 'Caching'],
      ];
      for (const [roleId, focus] of validCases) {
        const res = await request(app)
          .post('/api/sessions')
          .set('Authorization', authHeader())
          .send({ roleId, focus });
        expect(res.status).toBe(201);
      }

      const crossRoleRes = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', focus: 'SQL' });
      expect(crossRoleRes.status).toBe(400);

      const unknownFocusRes = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', focus: 'Quantum' });
      expect(unknownFocusRes.status).toBe(400);
    });

    it('BB-CHO-06 & BB-CHO-07: accepts valid levels (entry/mid/senior/omitted) and rejects invalid level (400)', async () => {
      for (const level of ['entry', 'mid', 'senior']) {
        const res = await request(app)
          .post('/api/sessions')
          .set('Authorization', authHeader())
          .send({ roleId: 'backend-developer', level });
        expect(res.status).toBe(201);
      }

      const invalidLevel = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'backend-developer', level: 'principal' });
      expect(invalidLevel.status).toBe(400);
    });

    it('BB-CHO-08 & BB-CHO-09: accepts valid modes (voice/typed/omitted->voice) and rejects invalid mode (400)', async () => {
      const defaultRes = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer' });
      expect(defaultRes.status).toBe(201);
      expect(defaultRes.body.data.mode).toBe('voice');

      for (const mode of ['voice', 'typed']) {
        const res = await request(app)
          .post('/api/sessions')
          .set('Authorization', authHeader())
          .send({ roleId: 'software-engineer', mode });
        expect(res.status).toBe(201);
        expect(res.body.data.mode).toBe(mode);
      }

      const invalidMode = await request(app)
        .post('/api/sessions')
        .set('Authorization', authHeader())
        .send({ roleId: 'software-engineer', mode: 'video' });
      expect(invalidMode.status).toBe(400);
    });
  });

  describe('5. Turn Text (4,000-Char Boundary on POST /api/sessions/:id/turns)', () => {
    it('BB-TRN-01 & BB-TRN-02: rejects empty and whitespace-only turn text (HTTP 400)', async () => {
      for (const text of ['', '   \n\t  ']) {
        const res = await request(app)
          .post('/api/sessions/sess-bb-live/turns')
          .set('Authorization', authHeader())
          .send({ speaker: 'CANDIDATE', text });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('text is required');
      }
    });

    it('BB-TRN-03 & BB-TRN-04: accepts turn text at min (1 char) and exact max (4,000 chars)', async () => {
      expect(MAX_TURN_TEXT_LENGTH).toBe(4000);

      const resMin = await request(app)
        .post('/api/sessions/sess-bb-live/turns')
        .set('Authorization', authHeader())
        .send({ speaker: 'CANDIDATE', text: 'A' });
      expect(resMin.status).toBe(201);

      const resMax = await request(app)
        .post('/api/sessions/sess-bb-live/turns')
        .set('Authorization', authHeader())
        .send({ speaker: 'CANDIDATE', text: 'T'.repeat(4000) });
      expect(resMax.status).toBe(201);
    });

    it('BB-TRN-05 & BB-TRN-06: rejects 4,001 chars (max + 1 -> HTTP 400) and accepts padded 4,000 chars', async () => {
      const resOver = await request(app)
        .post('/api/sessions/sess-bb-live/turns')
        .set('Authorization', authHeader())
        .send({ speaker: 'CANDIDATE', text: 'T'.repeat(4001) });
      expect(resOver.status).toBe(400);
      expect(resOver.body.message).toContain('4000 characters');

      const resPadded = await request(app)
        .post('/api/sessions/sess-bb-live/turns')
        .set('Authorization', authHeader())
        .send({ speaker: 'CANDIDATE', text: `  ${'T'.repeat(4000)}  ` });
      expect(resPadded.status).toBe(201);
    });
  });

  describe('6. Time Limit & Wrap-Up Cue Boundaries (/next-question & DR-02)', () => {
    it('BB-TIM-01..03: exercises wrap-up cue boundary at remainingSeconds = 120 vs 121 on POST /next-question', async () => {
      process.env.GEMINI_API_KEY = 'AIzaSyTestFakeKey1234567890';
      let lastPrompt = '';
      mockGenerateContent.mockImplementation(async ({ contents }: any) => {
        lastPrompt = contents;
        return {
          text: 'Thank you for your time. Do you have any closing questions?',
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, totalTokenCount: 120 },
        };
      });

      // Exact wrap-up threshold boundary (120 s)
      const res120 = await request(app)
        .post('/api/sessions/sess-bb-live/next-question')
        .set('Authorization', authHeader())
        .send({ remainingSeconds: 120 });
      expect(res120.status).toBe(200);
      expect(lastPrompt).toContain('2 MINUTES OR LESS REMAIN IN THE INTERVIEW');

      // Zero boundary (0 s remaining)
      const res0 = await request(app)
        .post('/api/sessions/sess-bb-live/next-question')
        .set('Authorization', authHeader())
        .send({ remainingSeconds: 0 });
      expect(res0.status).toBe(200);
      expect(lastPrompt).toContain('2 MINUTES OR LESS REMAIN IN THE INTERVIEW');

      // Threshold + 1 boundary (121 s) -> standard follow-up phase
      const res121 = await request(app)
        .post('/api/sessions/sess-bb-live/next-question')
        .set('Authorization', authHeader())
        .send({ remainingSeconds: 121 });
      expect(res121.status).toBe(200);
      expect(lastPrompt).not.toContain('2 MINUTES OR LESS REMAIN IN THE INTERVIEW');
    });

    it('BB-TIM-04: verifies DR-02 briefing phase allocation across 15 min default and 45 min ceiling', () => {
      expect(calculatePhaseTiming(15)).toEqual({ warmUpMin: 3, deepDiveMin: 8, pressureTestMin: 4 });
      expect(calculatePhaseTiming(45)).toEqual({ warmUpMin: 9, deepDiveMin: 25, pressureTestMin: 11 });
    });
  });
});
