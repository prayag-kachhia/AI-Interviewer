import { describe, expect, it, vi } from 'vitest';

vi.mock('../db', () => ({ default: {} }));

import { mergeNextQuestionUsage } from '../services/feedback.service';
import { normalizeEffectiveDate } from '../services/gemini-pricing';

describe('FX-20: pricing dates and the next-question model breakdown', () => {
  it('rejects an invalid Date and an unparseable date string', () => {
    expect(() => normalizeEffectiveDate(new Date('not a date'))).toThrow(
      'Invalid effectiveDate: Date is NaN'
    );
    expect(() => normalizeEffectiveDate('not a date')).toThrow(
      'Invalid effectiveDate: "not a date"'
    );
  });

  it('carries usage recorded before per-model tracking into the new breakdown', () => {
    const legacy = {
      nextQuestion: {
        promptTokens: 100,
        outputTokens: 40,
        totalTokens: 140,
        callCount: 2,
        model: 'gemini-3.8-flash',
      },
    };

    const merged = mergeNextQuestionUsage(
      legacy,
      { promptTokenCount: 10, candidatesTokenCount: 5 },
      'gemini-4-hydrogen'
    );

    expect(merged.nextQuestion?.modelBreakdown?.['gemini-3.8-flash']).toMatchObject({
      promptTokens: 100,
      outputTokens: 40,
      callCount: 2,
    });
    expect(merged.nextQuestion?.modelBreakdown?.['gemini-4-hydrogen']).toBeDefined();
    expect(merged.nextQuestion?.callCount).toBe(3);
  });
});
