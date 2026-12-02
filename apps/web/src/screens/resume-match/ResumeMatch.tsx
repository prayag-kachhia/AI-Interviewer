import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle,
  Clock,
  FileText,
  Info,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  JOB_DESCRIPTION_MAX,
  type ResumeMatch as ResumeMatchItem,
} from '@interview/contracts';
import { useResumeMatch } from './useResumeMatch';
import { Button } from '../../components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Progress } from '../../components/ui/progress';
import {
  Alert,
  AlertTitle,
} from '../../components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';

export function ResumeMatchScreen() {
  const navigate = useNavigate();
  const {
    resume,
    loadingResume,
    resumeError,
    matches,
    loadingMatches,
    matchesError,
    jobDescription,
    setJobDescription,
    submitting,
    submitError,
    activeMatch,
    setActiveMatch,
    deletingId,
    deleteError,
    setDeleteError,
    handleCheckFit,
    handleDeleteMatch,
  } = useResumeMatch();

  const [matchToDelete, setMatchToDelete] = useState<ResumeMatchItem | null>(null);
  const isDeletingAny = deletingId !== null;

  const handleDeleteClick = (item: ResumeMatchItem) => {
    setDeleteError(null);
    setMatchToDelete(item);
  };

  const handleCancelDelete = () => {
    if (isDeletingAny) return;
    setMatchToDelete(null);
    setDeleteError(null);
  };

  const handleConfirmDelete = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!matchToDelete || isDeletingAny) return;
    const deleted = await handleDeleteMatch(matchToDelete.id);
    if (deleted) {
      setMatchToDelete(null);
    }
  };

  // 1. Initial loading state for candidate resume
  if (loadingResume) {
    return (
      <div className="container mx-auto max-w-5xl px-4 py-12">
        <Alert className="justify-center py-8">
          <Loader2 className="motion-safe:animate-spin text-primary" />
          <AlertTitle>Loading your resume profile…</AlertTitle>
        </Alert>
      </div>
    );
  }

  // 2. Empty state when candidate has not uploaded a resume yet
  if (!resume) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-12">
        <Card className="text-center p-6 sm:p-10">
          <CardHeader className="flex flex-col items-center">
            <div className="mb-3 flex size-14 items-center justify-center rounded-full bg-secondary text-muted-foreground">
              <FileText className="size-7" />
            </div>
            <CardTitle className="text-2xl">No resume found</CardTitle>
            <CardDescription className="max-w-md text-base mt-2">
              You need to upload a resume before you can check how it fits a job description.
            </CardDescription>
          </CardHeader>
          {resumeError && (
            <CardContent>
              <Alert variant="error">
                <AlertCircle />
                <AlertTitle>{resumeError}</AlertTitle>
              </Alert>
            </CardContent>
          )}
          <CardFooter className="justify-center pt-2">
            <Button onClick={() => navigate('/dashboard')}>
              Go to Dashboard to upload resume <ArrowRight />
            </Button>
          </CardFooter>
        </Card>
      </div>
    );
  }

  // 3. Main Resume Match interface
  return (
    <div className="container mx-auto max-w-6xl px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              Resume Match
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Compare your resume against a job description to evaluate skill alignment and keyword coverage.
            </p>
          </div>
          {resume.fileName && (
            <Badge variant="outline" className="gap-1.5 py-1 px-3 text-xs">
              <FileText className="size-3.5 text-muted-foreground" />
              <span>{resume.fileName}</span>
            </Badge>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Column: Job Description Input & Match History (lg:col-span-5) */}
        <div className="space-y-8 lg:col-span-5">
          {/* Job Description Input Card */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Check job fit</CardTitle>
              <CardDescription>
                Paste a target job description below to analyze how your resume compares.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {submitError && (
                <Alert variant="error">
                  <AlertCircle />
                  <AlertTitle>{submitError}</AlertTitle>
                </Alert>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="job-description"
                    className="text-sm font-medium text-foreground"
                  >
                    Job description
                  </label>
                  <span
                    id="job-description-counter"
                    aria-live="polite"
                    className="text-xs text-muted-foreground"
                  >
                    {jobDescription.length}/{JOB_DESCRIPTION_MAX.toLocaleString('en-US')} characters
                  </span>
                </div>
                <textarea
                  id="job-description"
                  rows={8}
                  maxLength={JOB_DESCRIPTION_MAX}
                  aria-describedby="job-description-counter"
                  value={jobDescription}
                  onChange={(e) => setJobDescription(e.target.value)}
                  placeholder="Paste the target job description or requirements here…"
                  disabled={submitting}
                  className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            </CardContent>

            <CardFooter className="justify-end">
              <Button
                onClick={handleCheckFit}
                disabled={submitting || !jobDescription.trim()}
                loading={submitting}
              >
                {submitting ? 'Checking fit…' : 'Check fit'}
              </Button>
            </CardFooter>
          </Card>

          {/* Match History Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">Match history</CardTitle>
                {matches.length > 0 && (
                  <Badge variant="secondary" className="text-xs">
                    {matches.length} {matches.length === 1 ? 'match' : 'matches'}
                  </Badge>
                )}
              </div>
              <CardDescription>
                Previous evaluations for your latest resume, newest first.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-3">
              {deleteError && !matchToDelete && (
                <Alert variant="error">
                  <AlertCircle />
                  <AlertTitle>{deleteError}</AlertTitle>
                </Alert>
              )}

              {matchesError && (
                <Alert variant="warning">
                  <AlertCircle />
                  <AlertTitle>{matchesError}</AlertTitle>
                </Alert>
              )}

              {loadingMatches && (
                <Alert className="justify-center py-4">
                  <Loader2 className="motion-safe:animate-spin text-primary" />
                  <AlertTitle>Loading history…</AlertTitle>
                </Alert>
              )}

              {!loadingMatches && matches.length === 0 && (
                <div className="py-6 text-center text-sm text-muted-foreground" data-testid="empty-history">
                  No previous matches yet. Paste a job description above and click "Check fit" to see your first evaluation.
                </div>
              )}

              {!loadingMatches && matches.length > 0 && (
                <div className="divide-y divide-border rounded-md border border-border" role="list" aria-label="Previous match results">
                  {matches.map((item) => {
                    const isSelected = activeMatch?.id === item.id;
                    const isDeleting = deletingId === item.id;

                    return (
                      <div
                        key={item.id}
                        role="listitem"
                        className={`flex items-center justify-between gap-3 p-3 transition-colors ${
                          isSelected ? 'bg-secondary/40' : 'hover:bg-secondary/20'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground text-sm">
                              {item.score}%
                            </span>
                            <Badge
                              variant={item.source === 'ai' ? 'default' : 'secondary'}
                              className="text-[10px] px-1.5 py-0"
                            >
                              {item.source === 'ai' ? 'AI' : 'Keyword'}
                            </Badge>
                            {isSelected && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                Viewing
                              </Badge>
                            )}
                          </div>
                          <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                            {item.jobDescription}
                          </p>
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Clock className="size-3" />
                            <span>
                              {new Date(item.createdAt).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {!isSelected && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2 text-xs"
                              onClick={() => setActiveMatch(item)}
                              aria-label={`View match result with score ${item.score}%`}
                            >
                              View
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                            onClick={() => handleDeleteClick(item)}
                            disabled={isDeletingAny}
                            aria-label={`Delete match from ${new Date(item.createdAt).toLocaleDateString()}`}
                          >
                            {isDeleting ? (
                              <Loader2 className="size-4 motion-safe:animate-spin" />
                            ) : (
                              <Trash2 className="size-4" />
                            )}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Match Result Display (lg:col-span-7) */}
        <div className="space-y-6 lg:col-span-7">
          {submitting && (
            <Card className="py-12 text-center">
              <CardContent className="flex flex-col items-center justify-center space-y-4">
                <Loader2 className="size-10 motion-safe:animate-spin text-primary" />
                <div className="space-y-1">
                  <h3 className="font-semibold text-lg text-foreground">
                    Evaluating resume match…
                  </h3>
                  <p className="text-sm text-muted-foreground max-w-sm">
                    Analyzing job description requirements against your profile skills, experience, and education.
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          {!submitting && !activeMatch && (
            <Card className="py-16 text-center">
              <CardContent className="flex flex-col items-center justify-center space-y-3">
                <div className="flex size-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                  <Sparkles className="size-6" />
                </div>
                <h3 className="font-semibold text-lg text-foreground">
                  No match result selected
                </h3>
                <p className="text-sm text-muted-foreground max-w-md">
                  Paste a job description on the left and click "Check fit", or select a previous match from your history.
                </p>
              </CardContent>
            </Card>
          )}

          {!submitting && activeMatch && (
            <Card data-testid="match-result-card" className="border-border">
              {/* Score Header */}
              <CardHeader className="border-b border-border pb-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Overall Match Score
                    </span>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-4xl font-extrabold text-foreground" data-testid="overall-score">
                        {activeMatch.score}%
                      </span>
                      <span className="text-sm text-muted-foreground">out of 100</span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    {activeMatch.source === 'ai' ? (
                      <Badge variant="default" className="gap-1 px-3 py-1 text-xs" data-testid="source-badge">
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        <span>AI estimate</span>
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="gap-1 px-3 py-1 text-xs" data-testid="source-badge">
                        <Info className="size-3.5" aria-hidden="true" />
                        <span>Keyword match, no AI</span>
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="mt-4">
                  <Progress
                    value={activeMatch.score}
                    max={100}
                    aria-label="Overall match score"
                    className="h-3"
                  />
                </div>

                <p className="mt-2 text-xs text-muted-foreground italic">
                  Score is an estimate, not a verdict.
                </p>
              </CardHeader>

              <CardContent className="space-y-6 pt-6">
                {/* 4 Category Scores */}
                <div>
                  <h3 className="text-sm font-semibold text-foreground mb-3">
                    Scoring Categories
                  </h3>
                  <div className="space-y-4">
                    {activeMatch.categories.map((cat, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-border bg-card p-4 space-y-2"
                        data-testid={`category-${cat.category.toLowerCase().replace(/\s+/g, '-')}`}
                      >
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-foreground">
                            {cat.category}
                          </span>
                          <span className="font-semibold text-foreground">
                            {cat.score}%
                          </span>
                        </div>
                        <Progress
                          value={cat.score}
                          max={100}
                          aria-label={cat.category}
                          className="h-2"
                        />
                        {cat.comment && (
                          <p className="text-xs text-muted-foreground pt-1">
                            {cat.comment}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Keywords Grid: Matched & Missing */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* Matched Keywords */}
                  <div className="rounded-lg border border-border bg-card p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                        <CheckCircle className="size-4 text-success" />
                        <span>Matched Keywords</span>
                      </h4>
                      <Badge variant="secondary" className="text-[11px] px-2 py-0">
                        {activeMatch.matchedKeywords.length}
                      </Badge>
                    </div>

                    {activeMatch.matchedKeywords.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1" data-testid="matched-keywords">
                        {activeMatch.matchedKeywords.map((kw, i) => (
                          <Badge
                            key={i}
                            variant="success"
                            className="gap-1 py-0.5 text-xs"
                          >
                            <Check className="size-3" aria-hidden="true" />
                            <span>{kw}</span>
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground italic pt-1">
                        No matched keywords identified.
                      </p>
                    )}
                  </div>

                  {/* Missing Keywords */}
                  <div className="rounded-lg border border-border bg-card p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                        <AlertCircle className="size-4 text-destructive" />
                        <span>Missing Keywords</span>
                      </h4>
                      <Badge variant="secondary" className="text-[11px] px-2 py-0">
                        {activeMatch.missingKeywords.length}
                      </Badge>
                    </div>

                    {activeMatch.missingKeywords.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1" data-testid="missing-keywords">
                        {activeMatch.missingKeywords.map((kw, i) => (
                          <Badge
                            key={i}
                            variant="error"
                            className="gap-1 py-0.5 text-xs"
                          >
                            <X className="size-3" aria-hidden="true" />
                            <span>{kw}</span>
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground italic pt-1">
                        No missing keywords identified.
                      </p>
                    )}
                  </div>
                </div>

                {/* Qualitative Insights: Strengths, Gaps, Suggestions */}
                <div className="space-y-4 pt-2">
                  {/* Strengths */}
                  {activeMatch.strengths.length > 0 && (
                    <div className="rounded-lg border border-border bg-card p-4 space-y-2" data-testid="strengths-section">
                      <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                        <span className="flex size-5 items-center justify-center rounded-full bg-success/20 text-success text-xs font-bold">
                          ✓
                        </span>
                        <span>Key Strengths</span>
                      </h4>
                      <ul className="list-disc pl-5 space-y-1 text-xs text-muted-foreground">
                        {activeMatch.strengths.map((str, i) => (
                          <li key={i}>{str}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Gaps */}
                  {activeMatch.gaps.length > 0 && (
                    <div className="rounded-lg border border-border bg-card p-4 space-y-2" data-testid="gaps-section">
                      <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                        <span className="flex size-5 items-center justify-center rounded-full bg-warning/20 text-warning text-xs font-bold">
                          !
                        </span>
                        <span>Identified Gaps</span>
                      </h4>
                      <ul className="list-disc pl-5 space-y-1 text-xs text-muted-foreground">
                        {activeMatch.gaps.map((gap, i) => (
                          <li key={i}>{gap}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Suggestions */}
                  {activeMatch.suggestions.length > 0 && (
                    <div className="rounded-lg border border-border bg-card p-4 space-y-2" data-testid="suggestions-section">
                      <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                        <span className="flex size-5 items-center justify-center rounded-full bg-primary/20 text-primary text-xs font-bold">
                          ★
                        </span>
                        <span>Improvement Suggestions</span>
                      </h4>
                      <ul className="list-disc pl-5 space-y-1 text-xs text-muted-foreground">
                        {activeMatch.suggestions.map((sug, i) => (
                          <li key={i}>{sug}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        open={matchToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !isDeletingAny) {
            handleCancelDelete();
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Resume Match?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this {matchToDelete?.score}% match from{' '}
              {matchToDelete
                ? new Date(matchToDelete.createdAt).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : ''}
              ? This action is permanent and cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {deleteError && (
            <Alert variant="error" className="mb-2">
              <AlertCircle />
              <AlertTitle>{deleteError}</AlertTitle>
            </Alert>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={isDeletingAny}
              onClick={handleCancelDelete}
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeletingAny}
              loading={isDeletingAny}
              onClick={handleConfirmDelete}
            >
              {isDeletingAny ? 'Deleting…' : 'Delete match'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export const ResumeMatch = ResumeMatchScreen;
