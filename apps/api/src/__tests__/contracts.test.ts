import { describe, it, expect } from 'vitest';
import {
  CreateSessionInput,
  Feedback,
  GitHubContributionSummaryItem,
  GitHubContributionsSummary,
  INSIGHT_TOPICS,
  PerAnswerFeedback,
  ROLES,
  TOPIC_PRACTICE_TARGETS,
  getTopicPracticeTarget,
} from '@interview/contracts';

describe('Contracts — PN-9 PerAnswerFeedback (#174)', () => {
  it('parses valid perAnswer data with question, summary, strengths, and improvements', () => {
    const validItem = {
      question: 'How do you design a database schema for an e-commerce platform?',
      summary: 'Explained relational normalization up to 3NF and index placement on foreign keys.',
      strengths: ['Clear normalization rationale', 'Strategic indexing on foreign keys'],
      improvements: ['Consider partition strategies for orders table'],
    };

    const parsed = PerAnswerFeedback.parse(validItem);
    expect(parsed.question).toBe(validItem.question);
    expect(parsed.summary).toBe(validItem.summary);
    expect(parsed.strengths).toEqual(validItem.strengths);
    expect(parsed.improvements).toEqual(validItem.improvements);
  });

  it('rejects perAnswer item with empty question', () => {
    const invalid = {
      question: '',
      summary: 'Good explanation.',
      strengths: ['Clear'],
      improvements: ['None'],
    };
    expect(() => PerAnswerFeedback.parse(invalid)).toThrow();
  });

  it('rejects perAnswer item with empty summary', () => {
    const invalid = {
      question: 'Explain recursion.',
      summary: '',
      strengths: ['Clear'],
      improvements: ['None'],
    };
    expect(() => PerAnswerFeedback.parse(invalid)).toThrow();
  });

  it('rejects perAnswer item with non-array strengths or improvements', () => {
    expect(() =>
      PerAnswerFeedback.parse({
        question: 'Explain binary search.',
        summary: 'Logarithmic divide and conquer.',
        strengths: 'Fast',
        improvements: [],
      })
    ).toThrow();

    expect(() =>
      PerAnswerFeedback.parse({
        question: 'Explain binary search.',
        summary: 'Logarithmic divide and conquer.',
        strengths: [],
        improvements: null,
      })
    ).toThrow();
  });

  it('Feedback contract supports optional perAnswer field', () => {
    const feedbackWithPerAnswer = {
      sessionId: 'sess-123',
      status: 'ready' as const,
      summary: 'Great performance.',
      scores: [
        {
          category: 'Problem Solving & Algorithms',
          score: 5,
          comment: 'Precise.',
          strengths: ['Optimal complexity'],
          improvements: ['Edge case handling'],
          quote: 'I use binary search',
        },
      ],
      perAnswer: [
        {
          question: 'What is binary search?',
          summary: 'Logarithmic search on sorted arrays.',
          strengths: ['Accurate O(log N) analysis'],
          improvements: ['Mention overflow on mid calculation'],
        },
      ],
    };

    const parsed = Feedback.parse(feedbackWithPerAnswer);
    expect(parsed.perAnswer).toHaveLength(1);
    expect(parsed.perAnswer?.[0].question).toBe('What is binary search?');
  });

  it('Feedback contract maintains backward compatibility when perAnswer is missing', () => {
    const legacyFeedback = {
      sessionId: 'sess-legacy',
      status: 'ready' as const,
      summary: 'Legacy interview without perAnswer notes.',
      scores: [
        {
          category: 'Software Design & Architecture',
          score: 4,
          comment: 'Solid understanding.',
          strengths: ['Clean separation of concerns'],
          improvements: ['Elaborate on service boundaries'],
          quote: 'I split into controllers and services',
        },
      ],
    };

    const parsed = Feedback.parse(legacyFeedback);
    expect(parsed.perAnswer).toBeUndefined();
    expect(parsed.summary).toBe(legacyFeedback.summary);
    expect(parsed.scores).toHaveLength(1);
  });
});

describe('Contracts — V-9 Topic to Focus Mapping (#187)', () => {
  it('maps every insight topic to a valid role and focus accepted by CreateSessionInput', () => {
    expect(Object.keys(TOPIC_PRACTICE_TARGETS).sort()).toEqual([...INSIGHT_TOPICS].sort());

    for (const topic of INSIGHT_TOPICS) {
      const target = getTopicPracticeTarget(topic);
      expect(target).toBeDefined();

      const role = ROLES.find((r) => r.id === target!.roleId);
      expect(role).toBeDefined();
      expect(role!.focuses).toContain(target!.focus);

      const validation = CreateSessionInput.safeParse({
        roleId: target!.roleId,
        focus: target!.focus,
      });
      expect(validation.success).toBe(true);
    }
  });

  it('returns undefined for unknown or prototype-key topics', () => {
    expect(getTopicPracticeTarget('')).toBeUndefined();
    expect(getTopicPracticeTarget('Unknown Topic')).toBeUndefined();
    expect(getTopicPracticeTarget('__proto__')).toBeUndefined();
    expect(getTopicPracticeTarget('toString')).toBeUndefined();
  });
});

describe('Contracts — FR-10 GitHub Contributions Summary', () => {
  const validItem = {
    repoName: 'org/engine',
    repoUrl: 'https://github.com/org/engine',
    repoStars: 420,
    title: 'Add bounded worker queue',
    prNumber: 55,
    prUrl: 'https://github.com/org/engine/pull/55',
    merged: true,
    additions: 120,
    deletions: 30,
    filesChanged: 4,
    summary: 'Implemented bounded worker queue with transactional row locks.',
  };

  it('GitHubContributionSummaryItem validates required and optional fields', () => {
    const withoutFiles = GitHubContributionSummaryItem.parse(validItem);
    expect(withoutFiles.changedFileNames).toBeUndefined();
    expect(withoutFiles.merged).toBe(true);

    const withFiles = GitHubContributionSummaryItem.parse({
      ...validItem,
      changedFileNames: ['src/worker.ts', 'src/worker.test.ts'],
    });
    expect(withFiles.changedFileNames).toEqual(['src/worker.ts', 'src/worker.test.ts']);
  });

  it('GitHubContributionSummaryItem rejects invalid field types and negative integers', () => {
    expect(() =>
      GitHubContributionSummaryItem.parse({ ...validItem, repoStars: -1 })
    ).toThrow();
    expect(() =>
      GitHubContributionSummaryItem.parse({ ...validItem, additions: -5 })
    ).toThrow();
    expect(() =>
      GitHubContributionSummaryItem.parse({ ...validItem, deletions: 1.5 })
    ).toThrow();
    expect(() =>
      GitHubContributionSummaryItem.parse({ ...validItem, merged: 'yes' })
    ).toThrow();
    expect(() =>
      GitHubContributionSummaryItem.parse({ ...validItem, summary: undefined })
    ).toThrow();
  });

  it('GitHubContributionsSummary parses linked, unlinked, and pending API response payloads', () => {
    const unlinked = GitHubContributionsSummary.parse({
      linked: false,
      login: null,
      pending: false,
      fetchedAt: null,
      meaningfulCount: 0,
      repoCount: 0,
      repositories: [],
      contributions: [],
    });
    expect(unlinked.linked).toBe(false);
    expect(unlinked.contributions).toEqual([]);

    const populated = GitHubContributionsSummary.parse({
      linked: true,
      login: 'octodev',
      pending: true,
      fetchedAt: '2026-11-20T12:00:00.000Z',
      meaningfulCount: 1,
      repoCount: 1,
      repositories: ['org/engine'],
      contributions: [validItem],
    });
    expect(populated.meaningfulCount).toBe(1);
    expect(populated.contributions[0].repoName).toBe('org/engine');
  });

  it('GitHubContributionsSummary rejects malformed payloads', () => {
    expect(() =>
      GitHubContributionsSummary.parse({
        linked: 'true',
        login: null,
        pending: false,
        fetchedAt: null,
        meaningfulCount: 0,
        repoCount: 0,
        repositories: [],
        contributions: [],
      })
    ).toThrow();

    expect(() =>
      GitHubContributionsSummary.parse({
        linked: true,
        login: 'octodev',
        pending: false,
        fetchedAt: null,
        meaningfulCount: -1,
        repoCount: 0,
        repositories: ['org/engine'],
        contributions: [{ bad: 'item' }],
      })
    ).toThrow();
  });
});
