import { Link } from "react-router";
import { ArrowRight, History, Minus, TrendingDown, TrendingUp } from "lucide-react";
import type { FeedbackScore, Session } from "@interview/contracts";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { HistorySession } from "../../types";
import {
  buildCategoryComparisons,
  findPreviousEligibleSession,
  formatComparisonRoleLabel,
  type CategoryComparison,
} from "./scoreComparison";

export interface CompareLastTimeSectionProps {
  currentSession: Session | null;
  currentSessionId: string;
  currentScores?: FeedbackScore[];
  sessions: HistorySession[];
  isLoading: boolean;
  error: string | null;
}

function formatComparisonDate(dateString?: string | null): string | null {
  if (!dateString) return null;
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function renderStatusBadge(item: CategoryComparison) {
  switch (item.status) {
    case "improved":
      return (
        <Badge variant="success" className="font-semibold">
          <TrendingUp className="text-success" aria-hidden="true" />
          <span>
            Improved ({item.delta !== null ? `+${item.delta.toFixed(1)}` : ""})
          </span>
        </Badge>
      );
    case "declined":
      return (
        <Badge variant="error" className="font-semibold">
          <TrendingDown className="text-destructive" aria-hidden="true" />
          <span>
            Declined ({item.delta !== null ? item.delta.toFixed(1) : ""})
          </span>
        </Badge>
      );
    case "unchanged":
      return (
        <Badge variant="secondary" className="font-semibold text-muted-foreground">
          <Minus aria-hidden="true" />
          <span>Unchanged</span>
        </Badge>
      );
    case "no_previous":
      return (
        <Badge variant="outline" className="text-muted-foreground">
          No previous score
        </Badge>
      );
    case "invalid":
    default:
      return (
        <Badge variant="outline" className="text-muted-foreground">
          Score unavailable
        </Badge>
      );
  }
}

export function CompareLastTimeSection({
  currentSession,
  currentSessionId,
  currentScores,
  sessions,
  isLoading,
  error,
}: CompareLastTimeSectionProps) {
  if (!currentScores || currentScores.length === 0) {
    return null;
  }

  const roleLabel = formatComparisonRoleLabel(currentSession?.role);
  const previousSession =
    !isLoading && !error
      ? findPreviousEligibleSession(sessions, currentSession, currentSessionId)
      : null;

  const comparisons = previousSession
    ? buildCategoryComparisons(currentScores, previousSession)
    : [];

  const previousDate = previousSession
    ? formatComparisonDate(previousSession.startedAt || previousSession.createdAt)
    : null;

  const hasMatchedCategories = comparisons.some(
    (c) => c.status === "improved" || c.status === "declined" || c.status === "unchanged"
  );

  return (
    <section
      aria-labelledby="compare-last-time-heading"
      data-testid="compare-last-time-section"
    >
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="size-5 text-primary" aria-hidden="true" />
            <CardTitle id="compare-last-time-heading">Compare with Last Time</CardTitle>
          </div>
          <CardDescription>
            {previousSession ? (
              <>
                Comparing against your previous {roleLabel} interview
                {previousDate ? ` on ${previousDate}` : ""}.{" "}
                <Link
                  to={`/interview/${previousSession.id}/feedback`}
                  className="font-medium text-foreground underline underline-offset-4 hover:opacity-80"
                >
                  View previous results
                </Link>
              </>
            ) : (
              `Category score comparison against your previous ${roleLabel} interview.`
            )}
          </CardDescription>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <p
              className="text-sm text-muted-foreground"
              aria-busy="true"
              data-testid="compare-last-time-loading"
            >
              Loading previous interview comparison…
            </p>
          ) : error ? (
            <p
              className="text-sm text-destructive"
              role="alert"
              data-testid="compare-last-time-error"
            >
              {error}
            </p>
          ) : !currentSession?.role ? (
            <p
              className="text-sm text-muted-foreground"
              data-testid="compare-last-time-unavailable"
            >
              Previous interview comparison is unavailable for this session.
            </p>
          ) : !previousSession ? (
            <p
              className="text-sm text-muted-foreground"
              data-testid="compare-last-time-empty"
            >
              This is your first scored {roleLabel} interview. Complete another interview for this
              role to compare your progress next time.
            </p>
          ) : (
            <div className="space-y-3">
              {!hasMatchedCategories && (
                <p
                  className="text-sm text-muted-foreground"
                  data-testid="compare-last-time-no-matching-categories"
                >
                  No matching categories were found in your previous {roleLabel} interview.
                </p>
              )}

              <ul className="divide-y divide-border rounded-lg border border-border">
                {comparisons.map((item, idx) => (
                  <li
                    key={`${item.category}-${idx}`}
                    data-testid={`compare-category-row-${item.category}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="text-sm font-semibold text-foreground">
                      {item.category}
                    </span>

                    <div className="flex flex-wrap items-center gap-3">
                      {item.previousScore !== null && item.currentScore !== null ? (
                        <span
                          className="inline-flex items-center gap-1.5 font-mono text-sm font-medium text-foreground"
                          aria-label={`Previous score ${item.previousScore.toFixed(1)}, current score ${item.currentScore.toFixed(1)}`}
                        >
                          <span className="text-muted-foreground">
                            {item.previousScore.toFixed(1)}
                          </span>
                          <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          <span>{item.currentScore.toFixed(1)}</span>
                        </span>
                      ) : item.currentScore !== null ? (
                        <span className="font-mono text-sm font-medium text-foreground">
                          {item.currentScore.toFixed(1)} / 5
                        </span>
                      ) : null}

                      {renderStatusBadge(item)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
