import { describe, expect, it } from "vitest";
import type { FeedbackScore, Session } from "@interview/contracts";
import type { HistorySession } from "../../types";
import {
  buildCategoryComparisons,
  findPreviousEligibleSession,
  formatComparisonRoleLabel,
  isValidRubricScore,
} from "./scoreComparison";

function makeSession(overrides: Partial<HistorySession> = {}): HistorySession {
  return {
    id: "s-default",
    userId: "u1",
    role: "software-engineer",
    status: "ENDED",
    startedAt: "2026-11-10T10:00:00.000Z",
    endedAt: "2026-11-10T10:15:00.000Z",
    feedbackStatus: "ready",
    categoryScores: [{ category: "Problem Solving", score: 3.5 }],
    ...overrides,
  };
}

describe("scoreComparison", () => {
  describe("isValidRubricScore", () => {
    it("accepts finite numbers between 1 and 5 inclusive", () => {
      expect(isValidRubricScore(1)).toBe(true);
      expect(isValidRubricScore(3.5)).toBe(true);
      expect(isValidRubricScore(5)).toBe(true);
    });

    it("rejects out-of-range, non-finite, and non-numeric values", () => {
      expect(isValidRubricScore(0)).toBe(false);
      expect(isValidRubricScore(5.1)).toBe(false);
      expect(isValidRubricScore(Number.NaN)).toBe(false);
      expect(isValidRubricScore(Number.POSITIVE_INFINITY)).toBe(false);
      expect(isValidRubricScore("4")).toBe(false);
      expect(isValidRubricScore(null)).toBe(false);
      expect(isValidRubricScore(undefined)).toBe(false);
    });
  });

  describe("formatComparisonRoleLabel", () => {
    it("maps known role ids to labels and formats unknown roles", () => {
      expect(formatComparisonRoleLabel("software-engineer")).toBe("Software Engineer");
      expect(formatComparisonRoleLabel("data-analyst")).toBe("Data Analyst");
      expect(formatComparisonRoleLabel("ml-researcher")).toBe("Ml Researcher");
      expect(formatComparisonRoleLabel(null)).toBe("this role");
    });
  });

  describe("findPreviousEligibleSession", () => {
    const currentSession: Session = makeSession({
      id: "s-current",
      role: "software-engineer",
      startedAt: "2026-11-20T10:00:00.000Z",
    });

    it("excludes the current session and picks the most recent previous eligible interview for the same role", () => {
      const sessions: HistorySession[] = [
        makeSession({
          id: "s-current",
          startedAt: "2026-11-20T10:00:00.000Z",
          categoryScores: [{ category: "Problem Solving", score: 4 }],
        }),
        makeSession({
          id: "s-older",
          startedAt: "2026-11-01T10:00:00.000Z",
          categoryScores: [{ category: "Problem Solving", score: 2.5 }],
        }),
        makeSession({
          id: "s-prev",
          startedAt: "2026-11-15T10:00:00.000Z",
          categoryScores: [{ category: "Problem Solving", score: 3.5 }],
        }),
      ];

      const result = findPreviousEligibleSession(sessions, currentSession, "s-current");
      expect(result?.id).toBe("s-prev");
    });

    it("ignores different roles, LIVE sessions, non-ready feedback, newer sessions, and invalid scores", () => {
      const sessions: HistorySession[] = [
        makeSession({
          id: "s-future",
          role: "software-engineer",
          startedAt: "2026-11-25T10:00:00.000Z",
        }),
        makeSession({
          id: "s-other-role",
          role: "backend-developer",
          startedAt: "2026-11-19T10:00:00.000Z",
        }),
        makeSession({
          id: "s-live",
          role: "software-engineer",
          status: "LIVE",
          startedAt: "2026-11-18T10:00:00.000Z",
        }),
        makeSession({
          id: "s-failed",
          role: "software-engineer",
          feedbackStatus: "failed",
          startedAt: "2026-11-17T10:00:00.000Z",
        }),
        makeSession({
          id: "s-invalid-scores",
          role: "software-engineer",
          feedbackStatus: "ready",
          startedAt: "2026-11-16T10:00:00.000Z",
          categoryScores: [{ category: "Problem Solving", score: 99 }],
        }),
        makeSession({
          id: "s-empty-scores",
          role: "software-engineer",
          feedbackStatus: "ready",
          startedAt: "2026-11-15T10:00:00.000Z",
          categoryScores: [],
        }),
        makeSession({
          id: "s-valid-older",
          role: "software-engineer",
          feedbackStatus: "ready",
          startedAt: "2026-11-10T10:00:00.000Z",
          categoryScores: [{ category: "Communication", score: 3 }],
        }),
      ];

      const result = findPreviousEligibleSession(sessions, currentSession, "s-current");
      expect(result?.id).toBe("s-valid-older");
    });

    it("returns null for first-time interviews or missing current role", () => {
      expect(findPreviousEligibleSession([makeSession({ id: "s-current" })], currentSession, "s-current")).toBeNull();
      expect(findPreviousEligibleSession([], currentSession, "s-current")).toBeNull();
      expect(findPreviousEligibleSession([makeSession()], null, "s-current")).toBeNull();
    });

    it("handles same-timestamp sessions via createdAt and list order without selecting newer ones", () => {
      const sameStart = "2026-11-20T10:00:00.000Z";
      const currentWithCreated = makeSession({
        id: "s-current",
        startedAt: sameStart,
        createdAt: "2026-11-20T10:00:05.000Z",
      });

      const newerSameStart = makeSession({
        id: "s-newer",
        startedAt: sameStart,
        createdAt: "2026-11-20T10:00:10.000Z",
      });
      const olderSameStart = makeSession({
        id: "s-older",
        startedAt: sameStart,
        createdAt: "2026-11-20T10:00:01.000Z",
      });

      expect(
        findPreviousEligibleSession([newerSameStart, olderSameStart], currentWithCreated, "s-current")?.id
      ).toBe("s-older");

      // Without createdAt, falls back to newest-first list order around currentSession
      const currentNoCreated = makeSession({ id: "s-current", startedAt: sameStart });
      const listNewer = makeSession({ id: "s-list-newer", startedAt: sameStart });
      const listOlder = makeSession({ id: "s-list-older", startedAt: sameStart });
      expect(
        findPreviousEligibleSession([listNewer, currentNoCreated, listOlder], currentNoCreated, "s-current")?.id
      ).toBe("s-list-older");
      expect(
        findPreviousEligibleSession([listNewer, currentNoCreated], currentNoCreated, "s-current")
      ).toBeNull();
      // If currentSession is absent and there is no createdAt tie-breaker, do not guess
      expect(findPreviousEligibleSession([listNewer], currentNoCreated, "s-current")).toBeNull();
    });

    it("returns null and ignores candidates when timestamps are missing or invalid", () => {
      const currentInvalid = makeSession({
        id: "s-current",
        startedAt: "not-a-date",
        createdAt: undefined,
      });
      const validNewer = makeSession({
        id: "s-newer",
        startedAt: "2026-11-25T10:00:00.000Z",
      });
      expect(
        findPreviousEligibleSession([validNewer, currentInvalid], currentInvalid, "s-current")
      ).toBeNull();

      const candidateInvalid = makeSession({
        id: "s-bad-date",
        startedAt: "",
        createdAt: "invalid",
      });
      const validOlder = makeSession({
        id: "s-older",
        startedAt: "2026-11-10T10:00:00.000Z",
      });
      expect(
        findPreviousEligibleSession([candidateInvalid, validOlder], currentSession, "s-current")?.id
      ).toBe("s-older");
      expect(
        findPreviousEligibleSession([candidateInvalid], currentSession, "s-current")
      ).toBeNull();
    });
  });

  describe("buildCategoryComparisons", () => {
    const currentScores: FeedbackScore[] = [
      { category: "Problem Solving", score: 4, comment: "", strengths: [], improvements: [], quote: "" },
      { category: "Communication", score: 3, comment: "", strengths: [], improvements: [], quote: "" },
      { category: "System Design", score: 4, comment: "", strengths: [], improvements: [], quote: "" },
      { category: "Coding", score: 5, comment: "", strengths: [], improvements: [], quote: "" },
    ];

    it("computes improved, declined, unchanged, and missing category comparisons", () => {
      const previous = makeSession({
        categoryScores: [
          { category: "problem solving", score: 3.5 },
          { category: "Communication", score: 4 },
          { category: "System Design", score: 4 },
        ],
      });

      const comparisons = buildCategoryComparisons(currentScores, previous);

      expect(comparisons).toEqual([
        {
          category: "Problem Solving",
          currentScore: 4,
          previousScore: 3.5,
          delta: 0.5,
          status: "improved",
        },
        {
          category: "Communication",
          currentScore: 3,
          previousScore: 4,
          delta: -1,
          status: "declined",
        },
        {
          category: "System Design",
          currentScore: 4,
          previousScore: 4,
          delta: 0,
          status: "unchanged",
        },
        {
          category: "Coding",
          currentScore: 5,
          previousScore: null,
          delta: null,
          status: "no_previous",
        },
      ]);
    });

    it("handles invalid scores gracefully", () => {
      const previous = makeSession({
        categoryScores: [
          { category: "Problem Solving", score: Number.NaN },
          { category: "Communication", score: 3 },
        ],
      });

      const malformedCurrent = [
        { category: "Problem Solving", score: 4, comment: "", strengths: [], improvements: [], quote: "" },
        { category: "Communication", score: 0, comment: "", strengths: [], improvements: [], quote: "" },
      ] as FeedbackScore[];

      const comparisons = buildCategoryComparisons(malformedCurrent, previous);

      expect(comparisons[0]).toEqual({
        category: "Problem Solving",
        currentScore: 4,
        previousScore: null,
        delta: null,
        status: "no_previous",
      });
      expect(comparisons[1]).toEqual({
        category: "Communication",
        currentScore: null,
        previousScore: null,
        delta: null,
        status: "invalid",
      });
    });

    it("normalizes duplicate category names in currentScores by averaging valid entries", () => {
      const previous = makeSession({
        categoryScores: [{ category: "Problem Solving", score: 3.5 }],
      });

      const duplicateCurrent = [
        { category: "Problem Solving", score: 3, comment: "", strengths: [], improvements: [], quote: "" },
        { category: " problem solving ", score: 5, comment: "", strengths: [], improvements: [], quote: "" },
        { category: "Problem Solving", score: 99, comment: "", strengths: [], improvements: [], quote: "" },
      ] as FeedbackScore[];

      expect(buildCategoryComparisons(duplicateCurrent, previous)).toEqual([
        {
          category: "Problem Solving",
          currentScore: 4,
          previousScore: 3.5,
          delta: 0.5,
          status: "improved",
        },
      ]);
    });
  });
});
