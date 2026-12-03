import { describe, expect, it } from 'vitest';
import { checkImprovedScore } from './achievements';
import type { HistorySession } from '../../types';

function session(overrides: Partial<HistorySession>): HistorySession {
  return {
    id: 'x',
    userId: 'u1',
    role: 'software-engineer',
    status: 'ENDED',
    startedAt: 'not a date',
    endedAt: null,
    ...overrides,
  } as HistorySession;
}

describe('checkImprovedScore ordering fallbacks (coverage)', () => {
  it('orders sessions by createdAt when startedAt is unreadable', () => {
    // Listed newest first; createdAt shows the 4.0 came after the 2.0.
    const improved = checkImprovedScore([
      session({ id: 'later', overallScore: 4, createdAt: '2026-11-10T10:00:00Z' }),
      session({ id: 'earlier', overallScore: 2, createdAt: '2026-11-01T10:00:00Z' }),
    ]);
    expect(improved).toBe(true);

    const declined = checkImprovedScore([
      session({ id: 'later', overallScore: 2, createdAt: '2026-11-10T10:00:00Z' }),
      session({ id: 'earlier', overallScore: 4, createdAt: '2026-11-01T10:00:00Z' }),
    ]);
    expect(declined).toBe(false);
  });

  it('treats a session with no usable date as the oldest', () => {
    const improved = checkImprovedScore([
      session({ id: 'dated', overallScore: 5, createdAt: '2026-11-10T10:00:00Z' }),
      session({ id: 'undated', overallScore: 3, createdAt: undefined }),
    ]);
    expect(improved).toBe(true);
  });
});
