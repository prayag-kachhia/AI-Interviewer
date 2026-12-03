import { describe, it, expect, vi } from 'vitest';

// The shipped skill list has no entries that differ only in case, so the case-insensitive
// de-duplication in extractJobKeywords is exercised with a list that does.
vi.mock('../services/heuristic.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/heuristic.service')>()),
  COMMON_SKILLS: ['React', 'react', 'TypeScript'],
}));

import { extractJobKeywords } from '../services/resume-match.keywords';

describe('extractJobKeywords', () => {
  it('keeps the first spelling when the skill list holds case variants of one skill', () => {
    const result = extractJobKeywords('We build React apps in TypeScript. React experience is a must.');

    expect(result.skills).toEqual(['TypeScript', 'React']);
    expect(result.all.filter((k) => k.toLowerCase() === 'react')).toEqual(['React']);
  });
});
