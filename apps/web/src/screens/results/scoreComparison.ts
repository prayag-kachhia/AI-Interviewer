import type { FeedbackScore, Session } from "@interview/contracts";
import { ROLES } from "@interview/contracts";
import type { HistorySession } from "../../types";

export type ComparisonStatus =
  | "improved"
  | "declined"
  | "unchanged"
  | "no_previous"
  | "invalid";

export interface CategoryComparison {
  category: string;
  currentScore: number | null;
  previousScore: number | null;
  delta: number | null;
  status: ComparisonStatus;
}

export function isValidRubricScore(score: unknown): score is number {
  return typeof score === "number" && Number.isFinite(score) && score >= 1 && score <= 5;
}

function parseTimestamp(value?: string | null): number {
  if (!value) return Number.NaN;
  const ts = new Date(value).getTime();
  return Number.isFinite(ts) ? ts : Number.NaN;
}

function getSessionTimestamp(session: Pick<Session, "startedAt" | "createdAt"> | null | undefined): number {
  if (!session) return Number.NaN;
  const primary = parseTimestamp(session.startedAt);
  if (Number.isFinite(primary)) return primary;
  return parseTimestamp(session.createdAt);
}

function getNormalizedCategoryScores(
  categoryScores: HistorySession["categoryScores"]
): Map<string, number> {
  const grouped = new Map<string, number[]>();
  if (!Array.isArray(categoryScores)) return new Map();

  for (const item of categoryScores) {
    if (
      item &&
      typeof item.category === "string" &&
      item.category.trim().length > 0 &&
      isValidRubricScore(item.score)
    ) {
      const key = item.category.trim().toLowerCase();
      const list = grouped.get(key) ?? [];
      list.push(item.score);
      grouped.set(key, list);
    }
  }

  const averaged = new Map<string, number>();
  for (const [key, values] of grouped.entries()) {
    const avg = values.reduce((sum, val) => sum + val, 0) / values.length;
    averaged.set(key, Math.round(avg * 10) / 10);
  }

  return averaged;
}

export function formatComparisonRoleLabel(roleId?: string | null): string {
  if (!roleId) return "this role";
  const match = ROLES.find((r) => r.id === roleId);
  if (match) return match.label;
  return roleId
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Finds the most recent previous eligible interview for the same role.
 * - Excludes the current session (`currentSessionId` / `currentSession.id`).
 * - Matches only sessions with the exact same `role`.
 * - Requires non-LIVE status, `feedbackStatus === "ready"`, and at least one valid category score.
 * - Excludes sessions with missing/invalid timestamps or timestamps newer than the current session.
 */
export function findPreviousEligibleSession(
  sessions: HistorySession[],
  currentSession: Session | null,
  currentSessionId: string
): HistorySession | null {
  if (!Array.isArray(sessions) || !currentSession?.role) {
    return null;
  }

  const currentRole = currentSession.role;
  const currentId = currentSession.id || currentSessionId;
  const currentTime = getSessionTimestamp(currentSession);
  if (!Number.isFinite(currentTime)) {
    return null;
  }

  const currentCreatedTime = parseTimestamp(currentSession.createdAt);
  const currentIndex = sessions.findIndex((s) => s.id === currentSessionId || s.id === currentId);

  const eligible = sessions
    .map((session, index) => ({
      session,
      index,
      time: getSessionTimestamp(session),
      createdTime: parseTimestamp(session?.createdAt),
    }))
    .filter(({ session, index, time, createdTime }) => {
      if (!session || session.id === currentSessionId || session.id === currentId) {
        return false;
      }
      if (session.role !== currentRole) {
        return false;
      }
      if (session.status === "LIVE") {
        return false;
      }
      if (session.feedbackStatus !== "ready") {
        return false;
      }
      if (getNormalizedCategoryScores(session.categoryScores).size === 0) {
        return false;
      }
      if (!Number.isFinite(time) || time > currentTime) {
        return false;
      }

      if (time === currentTime) {
        if (Number.isFinite(currentCreatedTime) && Number.isFinite(createdTime)) {
          if (createdTime > currentCreatedTime) {
            return false;
          }
          if (createdTime < currentCreatedTime) {
            return true;
          }
        }
        // Without a createdAt tie-breaker, only allow if currentSession is in the
        // newest-first list and this candidate appears strictly after it.
        return currentIndex !== -1 && index > currentIndex;
      }

      return true;
    });

  if (eligible.length === 0) {
    return null;
  }

  eligible.sort((a, b) => {
    if (a.time !== b.time) {
      return b.time - a.time;
    }
    const aCreatedValid = Number.isFinite(a.createdTime);
    const bCreatedValid = Number.isFinite(b.createdTime);
    if (aCreatedValid && bCreatedValid && a.createdTime !== b.createdTime) {
      return b.createdTime - a.createdTime;
    }
    return a.index - b.index;
  });

  return eligible[0].session;
}

/**
 * Compares each category score from the current feedback against the matching
 * category in the previous eligible session.
 * Duplicate category names in currentScores are averaged consistently with backend normalization.
 */
export function buildCategoryComparisons(
  currentScores: FeedbackScore[] | undefined | null,
  previousSession: HistorySession | null
): CategoryComparison[] {
  if (!Array.isArray(currentScores) || currentScores.length === 0) {
    return [];
  }

  const previousMap = getNormalizedCategoryScores(previousSession?.categoryScores);
  const groupedCurrent = new Map<string, { displayName: string; validScores: number[] }>();

  for (const item of currentScores) {
    const trimmed =
      typeof item?.category === "string" && item.category.trim().length > 0
        ? item.category.trim()
        : "Unknown category";
    const key = trimmed.toLowerCase();

    let entry = groupedCurrent.get(key);
    if (!entry) {
      entry = { displayName: trimmed, validScores: [] };
      groupedCurrent.set(key, entry);
    }

    if (isValidRubricScore(item?.score)) {
      entry.validScores.push(item.score);
    }
  }

  const comparisons: CategoryComparison[] = [];

  for (const [key, { displayName, validScores }] of groupedCurrent.entries()) {
    if (validScores.length === 0) {
      comparisons.push({
        category: displayName,
        currentScore: null,
        previousScore: null,
        delta: null,
        status: "invalid",
      });
      continue;
    }

    const avgCurrent = validScores.reduce((sum, val) => sum + val, 0) / validScores.length;
    const currentScore = Math.round(avgCurrent * 10) / 10;
    const prevScore = previousMap.get(key);

    if (prevScore === undefined || !isValidRubricScore(prevScore)) {
      comparisons.push({
        category: displayName,
        currentScore,
        previousScore: null,
        delta: null,
        status: "no_previous",
      });
      continue;
    }

    const delta = Math.round((currentScore - prevScore) * 10) / 10;
    let status: ComparisonStatus = "unchanged";
    if (delta > 0) {
      status = "improved";
    } else if (delta < 0) {
      status = "declined";
    }

    comparisons.push({
      category: displayName,
      currentScore,
      previousScore: prevScore,
      delta,
      status,
    });
  }

  return comparisons;
}
