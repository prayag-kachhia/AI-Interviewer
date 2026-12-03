import { describe, expect, it } from 'vitest';
import { generateMarkdownReport, isAiQuestion } from './resultsSummary';

describe('resultsSummary (coverage)', () => {
  it('does not count greeting check-ins as interview questions', () => {
    expect(isAiQuestion('Hello and welcome! Are you ready to begin?')).toBe(false);
    expect(isAiQuestion('Hi there. How are you doing today?')).toBe(false);
    expect(isAiQuestion('Hi there. How would you design a rate limiter?')).toBe(true);
  });

  it('says so in the report when there is no feedback at all', () => {
    const report = generateMarkdownReport({ session: null, feedback: null, turns: [] });
    expect(report).toContain('*No feedback summary available.*');
  });
});
