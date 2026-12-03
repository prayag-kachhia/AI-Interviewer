import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Adds a role to the shared role list that has no hand-written interviewer persona.
vi.mock('@interview/contracts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@interview/contracts')>();
  return {
    ...actual,
    ROLES: [
      ...actual.ROLES,
      {
        id: 'mobile-developer',
        label: 'Mobile Developer',
        description: 'Native apps and offline sync.',
        focuses: ['Offline sync'],
      },
    ],
  };
});

vi.mock('../services/session.service', () => ({
  recentQuestions: vi.fn(),
}));

vi.mock('../services/github.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/github.service')>();
  return {
    ...actual,
    getVerifiedGitHubLoginForUser: vi.fn(),
  };
});

vi.mock('../services/resume-summary', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/resume-summary')>();
  return {
    ...actual,
    summarizeProfile: vi.fn(actual.summarizeProfile),
  };
});

vi.mock('../db', () => ({
  default: {
    user: { findUnique: vi.fn() },
    resume: { findUnique: vi.fn() },
    githubProfile: { findUnique: vi.fn() },
  },
}));

import prisma from '../db';
import { buildBriefing, briefingFor } from '../services/briefing.service';
import { recentQuestions } from '../services/session.service';
import { getVerifiedGitHubLoginForUser } from '../services/github.service';
import { summarizeProfile } from '../services/resume-summary';

const STORED_PR = {
  repoName: 'org/core-lib',
  repoUrl: 'https://github.com/org/core-lib',
  repoStars: 400,
  title: 'Implement connection pool backoff',
  prNumber: 42,
  prUrl: 'https://github.com/org/core-lib/pull/42',
  merged: true,
  additions: 90,
  deletions: 25,
  filesChanged: 3,
  isMeaningful: true,
  summary: 'Implemented exponential backoff for exhausted database pool connections.',
};

const VALID_PROFILE = JSON.stringify({
  name: 'Asha Patel',
  email: 'asha@example.com',
  skills: ['Go'],
});

describe('briefing.service: remaining paths', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(recentQuestions).mockResolvedValue([]);
    vi.mocked(prisma.githubProfile.findUnique).mockResolvedValue(null);
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  describe('buildBriefing', () => {
    it('uses the generic persona with the contract label for a listed role without a persona', () => {
      const briefing = buildBriefing({ roleId: 'mobile-developer' });

      expect(briefing).toContain('for the position of "Mobile Developer"');
      expect(briefing).toContain(
        'You are an expert technical interviewer evaluating candidates for the mobile-developer position.'
      );
    });

    it('falls back to the raw role id when the role is not listed anywhere', () => {
      const briefing = buildBriefing({ roleId: 'chaos-engineer' });

      expect(briefing).toContain('for the position of "chaos-engineer"');
    });

    it('labels a single-star repository in the singular', () => {
      const briefing = buildBriefing({
        roleId: 'software-engineer',
        githubHighlights: [
          { repoName: 'tiny-lib', repoStars: 1, prNumber: 7, title: 'Fix parser', summary: 'Fixed a parser bug.' },
          { repoName: 'small-lib', repoStars: 2, prNumber: 8, title: 'Add docs', summary: 'Documented the API.' },
        ],
      });

      expect(briefing).toContain('1. tiny-lib (1 star) — PR #7 (Fix parser): Fixed a parser bug.');
      expect(briefing).toContain('2. small-lib (2 stars) — PR #8 (Add docs): Documented the API.');
    });
  });

  describe('briefingFor', () => {
    it('skips GitHub and past questions for a session without a user', async () => {
      const briefing = await briefingFor({ role: 'software-engineer', resumeId: null, userId: '' });

      expect(briefing).toContain('Software Engineer');
      expect(recentQuestions).not.toHaveBeenCalled();
      expect(prisma.githubProfile.findUnique).not.toHaveBeenCalled();
    });

    it('leaves out the resume section when the stored resume has no parsed profile', async () => {
      vi.mocked(prisma.resume.findUnique).mockResolvedValue({ parsedProfile: null } as any);

      const briefing = await briefingFor({ role: 'software-engineer', resumeId: 'resume-1', userId: '' });

      expect(prisma.resume.findUnique).toHaveBeenCalledWith({
        where: { id: 'resume-1' },
        select: { parsedProfile: true },
      });
      expect(briefing).not.toContain('CANDIDATE RESUME SUMMARY');
      expect(summarizeProfile).not.toHaveBeenCalled();
    });

    it('leaves out the resume section when the profile summary is blank', async () => {
      vi.mocked(prisma.resume.findUnique).mockResolvedValue({ parsedProfile: VALID_PROFILE } as any);
      vi.mocked(summarizeProfile).mockReturnValueOnce('   ');

      const briefing = await briefingFor({ role: 'software-engineer', resumeId: 'resume-1', userId: '' });

      expect(summarizeProfile).toHaveBeenCalledTimes(1);
      expect(briefing).not.toContain('CANDIDATE RESUME SUMMARY');
    });

    it('treats a blank verified GitHub login as no login', async () => {
      const briefing = await briefingFor(
        { role: 'software-engineer', resumeId: null, userId: 'user-1' },
        { verifiedGitHubLogin: '   ' }
      );

      expect(prisma.githubProfile.findUnique).not.toHaveBeenCalled();
      expect(briefing).not.toContain('CANDIDATE OPEN-SOURCE GITHUB HIGHLIGHTS');
      expect(recentQuestions).toHaveBeenCalledWith('user-1', 'software-engineer');
    });

    it('looks up the Supabase id of a GitHub user and uses the verified login', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue({ supabaseUserId: 'sb-1' } as any);
      vi.mocked(getVerifiedGitHubLoginForUser).mockResolvedValue('octocat');
      vi.mocked(prisma.githubProfile.findUnique).mockResolvedValue({
        login: 'OctoCat',
        contributions: [STORED_PR],
      } as any);

      const briefing = await briefingFor(
        { role: 'software-engineer', resumeId: null, userId: 'user-1' },
        { isGitHubUser: true }
      );

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: { supabaseUserId: true },
      });
      expect(getVerifiedGitHubLoginForUser).toHaveBeenCalledWith('sb-1');
      expect(briefing).toContain('org/core-lib (400 stars) — PR #42');
    });

    it('fails closed when the GitHub user has no local record', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      const briefing = await briefingFor(
        { role: 'software-engineer', resumeId: null, userId: 'user-1' },
        { isGitHubUser: true }
      );

      expect(getVerifiedGitHubLoginForUser).not.toHaveBeenCalled();
      expect(prisma.githubProfile.findUnique).not.toHaveBeenCalled();
      expect(briefing).not.toContain('CANDIDATE OPEN-SOURCE GITHUB HIGHLIGHTS');
    });

    it('logs and fails closed when verifying the GitHub identity throws a non-Error', async () => {
      vi.mocked(getVerifiedGitHubLoginForUser).mockRejectedValue('supabase down');

      const briefing = await briefingFor(
        { role: 'software-engineer', resumeId: null, userId: 'user-1' },
        { isGitHubUser: true, supabaseUserId: 'sb-1' }
      );

      expect(warn).toHaveBeenCalledWith(
        '[briefingFor] Failed to verify GitHub identity for user user-1: supabase down'
      );
      expect(prisma.githubProfile.findUnique).not.toHaveBeenCalled();
      expect(briefing).not.toContain('CANDIDATE OPEN-SOURCE GITHUB HIGHLIGHTS');
    });

    it('logs and continues when loading the GitHub highlights throws a non-Error', async () => {
      vi.mocked(prisma.githubProfile.findUnique).mockRejectedValue('db offline');

      const briefing = await briefingFor(
        { role: 'software-engineer', resumeId: null, userId: 'user-1' },
        { verifiedGitHubLogin: 'octocat' }
      );

      expect(warn).toHaveBeenCalledWith(
        '[briefingFor] Failed to load GitHub highlights for user user-1: db offline'
      );
      expect(briefing).toContain('Software Engineer');
      expect(briefing).not.toContain('CANDIDATE OPEN-SOURCE GITHUB HIGHLIGHTS');
    });
  });
});
