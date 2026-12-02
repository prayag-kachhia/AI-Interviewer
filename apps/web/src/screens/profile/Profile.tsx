import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { exportMyData, getLatestResume, getMyGithubContributions } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import type { GitHubContributionsSummary, ResumeData } from '../../types';
import {
  Mail, Phone, Briefcase, GraduationCap,
  FolderGit2, Code2, Award, Languages, Loader2, ArrowLeft,
  Trash2, ShieldAlert, AlertTriangle, AlertCircle, Download, FileText,
  Link2, CheckCircle2, GitPullRequest, Star, ExternalLink, RefreshCw,
  type LucideIcon,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { GoogleIcon, GitHubIcon } from '../login/GoogleButton';
import {
  getOAuthErrorFromUrl,
  hasGoogleIdentity,
  hasGitHubIdentity,
  getVerifiedGitHubUsername,
} from '../../lib/githubIdentity';

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

const isSafeExternalUrl = (url?: string | null): url is string =>
  typeof url === 'string' && /^https?:\/\//i.test(url.trim());

const Section: React.FC<{ icon: LucideIcon; title: string; children: React.ReactNode }> = ({ icon: Icon, title, children }) => (
  <section>
    <h2 className="mb-3 flex items-center gap-2 border-b border-border pb-2 text-base font-semibold">
      <Icon className="size-5 text-primary" /> {title}
    </h2>
    {children}
  </section>
);

const Tags: React.FC<{ items?: string[]; empty: string }> = ({ items, empty }) =>
  items && items.length > 0 ? (
    <div className="flex flex-wrap gap-2">
      {items.map((item, idx) => <Badge key={idx} variant="secondary">{item}</Badge>)}
    </div>
  ) : (
    <p className="text-sm text-muted-foreground italic">{empty}</p>
  );

const Entries: React.FC<{ items?: string[]; empty: string }> = ({ items, empty }) =>
  items && items.length > 0 ? (
    <ul className="divide-y divide-border">
      {items.map((item, idx) => <li key={idx} className="py-2 text-sm first:pt-0 last:pb-0">{item}</li>)}
    </ul>
  ) : (
    <p className="text-sm text-muted-foreground italic">{empty}</p>
  );

export const Profile: React.FC = () => {
  const [resumeData, setResumeData] = useState<ResumeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  
  // Account deletion states
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');

  // Connected accounts linking states
  const [linkingGitHub, setLinkingGitHub] = useState(false);
  const [linkingError, setLinkingError] = useState('');

  // GitHub contributions summary states
  const [githubSummary, setGithubSummary] = useState<GitHubContributionsSummary | null>(null);
  const [githubLoading, setGithubLoading] = useState(true);
  const [githubError, setGithubError] = useState('');

  const { user, deleteAccount, linkGitHubIdentity, refreshIdentities } = useAuth();
  const navigate = useNavigate();

  const isGoogleConnected = hasGoogleIdentity(user?.identities);
  const googleIdentity = user?.identities?.find((id) => id.provider === 'google');
  const googleEmail = googleIdentity?.email;

  const isGitHubConnected = hasGitHubIdentity(user?.identities) || Boolean(user?.githubUsername);
  const verifiedGitHubUsername = user?.githubUsername || getVerifiedGitHubUsername(user?.identities);

  const fetchGithubContributions = useCallback(async () => {
    setGithubLoading(true);
    setGithubError('');
    try {
      const summary = await getMyGithubContributions();
      setGithubSummary(summary);
    } catch (err: any) {
      setGithubError(
        err?.response?.data?.message || err?.message || 'Failed to load GitHub contributions.'
      );
    } finally {
      setGithubLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setGithubLoading(true);
    setGithubError('');

    getMyGithubContributions()
      .then((summary) => {
        if (!cancelled) {
          setGithubSummary(summary);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setGithubError(
            err?.response?.data?.message || err?.message || 'Failed to load GitHub contributions.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setGithubLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isGitHubConnected, verifiedGitHubUsername]);

  useEffect(() => {
    const urlError = getOAuthErrorFromUrl(window.location.search, window.location.hash);
    if (urlError) {
      setLinkingError(urlError);
      try {
        window.history.replaceState({}, document.title, window.location.pathname);
      } catch {
        // Safe fallback in test environments
      }
    }
    refreshIdentities?.();
  }, [refreshIdentities]);

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const response = await getLatestResume();
        if (response.success && response.data) {
          setResumeData(response.data);
        } else {
          setError(response.message || 'Failed to load profile');
        }
      } catch (err: any) {
        if (err.response?.status === 404) {
          setError("You haven't uploaded a resume yet.");
        } else {
          setError(err.response?.data?.message || 'Error fetching profile');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, []);

  const handleExportData = async () => {
    setExporting(true);
    setExportError('');

    try {
      const blob = await exportMyData();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.href = url;
      link.download = 'my-data-export.json';
      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      let message = 'Failed to download your data. Please try again.';

      if (err.response?.data instanceof Blob) {
        try {
          const errorData = JSON.parse(await err.response.data.text());
          message = errorData.message || message;
        } catch {
          // Keep the default error message.
        }
      } else {
        message = err.response?.data?.message || message;
      }

      setExportError(message);
    } finally {
      setExporting(false);
    }
  };
  const handleDeleteAccount = async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const res = await deleteAccount();
      if (res.success) {
        navigate('/login', {
          state: {
            message: 'Your account and all associated data have been permanently deleted.',
            mode: 'signin',
          },
        });
      } else {
        setDeleteError(res.message || 'Failed to delete account');
        setDeleting(false);
      }
    } catch (err: any) {
      setDeleteError(err.message || 'Failed to delete account');
      setDeleting(false);
    }
  };

  const handleConnectGitHub = async () => {
    if (linkingGitHub) return;
    setLinkingGitHub(true);
    setLinkingError('');
    try {
      const res = await linkGitHubIdentity();
      if (!res.success) {
        setLinkingError(res.message || 'Failed to connect GitHub account.');
        setLinkingGitHub(false);
      }
    } catch (err: any) {
      setLinkingError(err.message || 'An unexpected error occurred while linking GitHub.');
      setLinkingGitHub(false);
    }
  };

  const connectedAccountsCard = (
    <Card className="mt-10 border-border">
      <CardHeader>
        <CardTitle className="flex items-center gap-3 text-xl">
          <Link2 className="size-6 text-primary" /> Connected Accounts
        </CardTitle>
        <CardDescription>
          Manage third-party authentication providers linked to your candidate profile.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {linkingError && (
          <Alert variant="error">
            <AlertCircle />
            <AlertDescription>{linkingError}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border p-5">
          <div className="flex items-center gap-3">
            <GoogleIcon className="size-5 shrink-0" />
            <div>
              <div className="font-semibold">Google</div>
              <div className="text-sm text-muted-foreground">
                {isGoogleConnected
                  ? googleEmail
                    ? `Connected as ${googleEmail}`
                    : 'Connected'
                  : 'Not connected'}
              </div>
            </div>
          </div>
          <div>
            {isGoogleConnected ? (
              <Badge variant="secondary" className="flex items-center gap-1">
                <CheckCircle2 className="size-3 text-success" /> Connected
              </Badge>
            ) : (
              <Badge variant="outline">Not connected</Badge>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border p-5">
          <div className="flex items-center gap-3">
            <GitHubIcon className="size-5 shrink-0" />
            <div>
              <div className="flex items-center gap-2 font-semibold">
                <span>GitHub</span>
                {isGitHubConnected && verifiedGitHubUsername && (
                  <span className="font-mono text-sm font-normal text-muted-foreground">
                    (@{verifiedGitHubUsername})
                  </span>
                )}
              </div>
              <div className="text-sm text-muted-foreground">
                {isGitHubConnected
                  ? verifiedGitHubUsername
                    ? `Connected as @${verifiedGitHubUsername}`
                    : 'Connected'
                  : 'Link your GitHub account to verify your developer identity and repository context.'}
              </div>
            </div>
          </div>
          <div>
            {isGitHubConnected ? (
              <Badge variant="default" className="flex items-center gap-1">
                <CheckCircle2 className="size-3" /> Connected
              </Badge>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={handleConnectGitHub}
                disabled={linkingGitHub}
              >
                {linkingGitHub ? (
                  <>
                    <Loader2 className="animate-spin motion-reduce:animate-none" />
                    <span>Connecting...</span>
                  </>
                ) : (
                  <>
                    <GitHubIcon className="size-4" />
                    <span>Connect GitHub</span>
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );

  const githubContributionsCard = (
    <Card className="mt-10 border-border">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-3 text-xl">
              <GitPullRequest className="size-6 text-primary" /> GitHub Contributions
            </CardTitle>
            <CardDescription>
              Summary of your verified, merged open-source code contributions across active public repositories.
            </CardDescription>
          </div>
          {githubSummary?.linked && !githubLoading && !githubError && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">
                {githubSummary.meaningfulCount}{' '}
                {githubSummary.meaningfulCount === 1 ? 'meaningful contribution' : 'meaningful contributions'}
              </Badge>
              <Badge variant="secondary">
                {githubSummary.repoCount}{' '}
                {githubSummary.repoCount === 1 ? 'repository' : 'repositories'}
              </Badge>
              {githubSummary.pending && <Badge variant="pending">Syncing</Badge>}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {githubLoading ? (
          <div className="flex items-center gap-3 py-4 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 text-primary motion-safe:animate-spin" />
            <span>Loading GitHub contributions...</span>
          </div>
        ) : githubError ? (
          <Alert variant="error">
            <AlertCircle />
            <div className="flex flex-1 flex-wrap items-center justify-between gap-3">
              <AlertDescription>{githubError}</AlertDescription>
              <Button type="button" variant="outline" size="sm" onClick={fetchGithubContributions}>
                <RefreshCw className="size-3.5" /> Retry
              </Button>
            </div>
          </Alert>
        ) : !isGitHubConnected || (githubSummary && !githubSummary.linked) ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border p-5">
            <div className="text-sm text-muted-foreground">
              GitHub is not linked to your account. Link your GitHub account to analyze and display your open-source contributions.
            </div>
            {!isGitHubConnected && (
              <Button
                type="button"
                variant="outline"
                onClick={handleConnectGitHub}
                disabled={linkingGitHub}
              >
                <GitHubIcon className="size-4" />
                <span>Link GitHub account</span>
              </Button>
            )}
          </div>
        ) : githubSummary?.pending && githubSummary.contributions.length === 0 ? (
          <div className="flex items-center gap-3 rounded-md border border-border p-5 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 text-primary motion-safe:animate-spin" />
            <span>Analyzing your public GitHub contributions. Refresh shortly to view your summary.</span>
          </div>
        ) : !githubSummary || githubSummary.contributions.length === 0 ? (
          <div className="rounded-md border border-border p-5 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">No meaningful open-source contributions found yet.</p>
            <p className="mt-1">
              Only merged code changes of meaningful size in active public repositories outside your own account are included.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {githubSummary.fetchedAt && (
              <div className="text-xs text-muted-foreground">
                Last analyzed: {new Date(githubSummary.fetchedAt).toLocaleDateString()}
                {githubSummary.login ? ` (@${githubSummary.login})` : ''}
              </div>
            )}
            <ul className="space-y-3">
              {githubSummary.contributions.map((item) => (
                <li
                  key={`${item.repoName}#${item.prNumber}`}
                  className="rounded-md border border-border p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-mono font-medium text-foreground">{item.repoName}</span>
                        <span className="inline-flex items-center gap-1">
                          <Star className="size-3.5 text-primary" />
                          {item.repoStars.toLocaleString()}
                        </span>
                        <Badge variant="outline">PR #{item.prNumber}</Badge>
                      </div>
                      <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                    </div>
                    {isSafeExternalUrl(item.prUrl) && (
                      <a
                        href={item.prUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline shrink-0"
                      >
                        View PR <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground">{item.summary}</p>
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-muted-foreground">
                    <span>+{item.additions} / -{item.deletions}</span>
                    <span>
                      {item.filesChanged} {item.filesChanged === 1 ? 'file' : 'files'} changed
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );

  const dangerZone = (
    <Card className="mt-10 border-destructive/30">
      <CardHeader>
        <CardTitle className="flex items-center gap-3 text-xl">
          <ShieldAlert className="size-6 text-destructive" /> Account Management & Data Privacy
        </CardTitle>
        <CardDescription>
          <strong>Data Retention Guarantee:</strong> Logging out never deletes your resumes or candidate profile. Your data remains completely safe in the database.
          However, if you wish to permanently remove yourself and all uploaded data, you may delete your account below.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border p-5">
          <div>
            <div className="font-semibold">Download Your Personal Data</div>
            <div className="text-sm text-muted-foreground">
              Get a JSON copy of your profile, resumes, interview sessions, turns and feedback.
            </div>
          </div>
          <Button type="button" variant="outline" onClick={handleExportData} loading={exporting}>
            {exporting ? 'Preparing...' : <><Download /> Download my data</>}
          </Button>
        </div>

        {exportError && (
          <Alert variant="error">
            <AlertTriangle />
            <AlertDescription>{exportError}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-destructive/30 bg-destructive/10 p-5">
          <div>
            <div className="font-semibold">Delete Account and All Associated Data</div>
            <div className="text-sm text-muted-foreground">
              Permanently removes your user account ({user?.email}) and all uploaded resumes.
            </div>
          </div>
          <Button type="button" variant="destructive" onClick={() => setShowDeleteModal(true)}>
            <Trash2 /> Delete Account
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  const deleteDialog = (
    <AlertDialog
      open={showDeleteModal}
      onOpenChange={(open) => {
        if (deleting) return;

        setShowDeleteModal(open);

        if (!open) {
          setDeleteConfirmation('');
          setDeleteError('');
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-3">
            <AlertTriangle className="size-6 text-destructive" /> Confirm Account Deletion
          </AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete your account? This action is <strong className="text-destructive">irreversible</strong>.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="rounded-md border border-border bg-background p-4 text-sm">
          <p className="mb-2 font-semibold">The following will be permanently erased:</p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>User account and profile ({user?.email})</li>
            <li>All uploaded PDF resumes</li>
            <li>All mock interview sessions, transcripts, and evaluation feedback</li>
            <li>AI-generated candidate profile and improvement guide</li>
          </ul>
        </div>
        <div className="space-y-2">
          <label htmlFor="delete-confirmation" className="text-sm font-medium">
            Type <strong>DELETE</strong> to confirm account deletion.
          </label>

          <input
            id="delete-confirmation"
            type="text"
            value={deleteConfirmation}
            onChange={(e) => setDeleteConfirmation(e.target.value)}
            placeholder="Type DELETE"
            autoComplete="off"
            disabled={deleting}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        {deleteError && (
          <Alert variant="error">
            <AlertTriangle />
            <AlertDescription>{deleteError}</AlertDescription>
          </Alert>
        )}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleting || deleteConfirmation !== 'DELETE'}
            loading={deleting}
            onClick={(e) => {
              // Keep the dialog open so a failed delete can show its error.
              e.preventDefault();
              handleDeleteAccount();
            }}
          >
            {deleting ? 'Deleting...' : <><Trash2 /> Yes, Delete Everything</>}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  if (loading) {
    return (
      <div className="mx-auto flex h-[60vh] max-w-5xl flex-col items-center justify-center gap-4 px-6 pt-28" role="status">
        <Loader2 className="size-12 text-primary motion-safe:animate-spin" />
        <p className="text-lg font-medium">Loading your candidate profile...</p>
      </div>
    );
  }

  if (error || !resumeData) {
    return (
      <div className="mx-auto max-w-5xl px-6 pt-28 pb-20">
        <div className="mx-auto max-w-xl">
          <Card className="text-center">
            <CardHeader>
              <CardTitle className="text-2xl">No Profile Found</CardTitle>
              <CardDescription>
                {error === "You haven't uploaded a resume yet." ? error : 'We could not find a candidate profile for your account.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button onClick={() => navigate('/dashboard')}>Go to Dashboard to Upload</Button>
            </CardContent>
          </Card>
          {connectedAccountsCard}
          {githubContributionsCard}
          {dangerZone}
        </div>
        {deleteDialog}
      </div>
    );
  }

  const { profile, fileName, createdAt } = resumeData;
  const displayName = profile.name || user?.name || 'Candidate Profile';
  const email = profile.email || user?.email;

  return (
    <div className="mx-auto max-w-5xl px-6 pt-28 pb-20">
      <Button variant="outline" className="mb-8" onClick={() => navigate('/dashboard')}>
        <ArrowLeft /> Back to Dashboard
      </Button>

      <Card className="p-8 md:p-12">
        <div className="flex flex-wrap items-start justify-between gap-6 border-b border-border pb-8">
          <div className="flex items-center gap-4">
            <Avatar size="lg" className="size-16">
              <AvatarFallback className="text-xl">{initials(displayName)}</AvatarFallback>
            </Avatar>
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <h1 className="font-display text-3xl font-bold tracking-tight">{displayName}</h1>
                {resumeData.source && (
                  <Badge variant={resumeData.source === 'ai' ? 'default' : 'secondary'}>
                    {resumeData.source === 'ai' ? 'AI' : 'Basic parse'}
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
                {email && <div className="flex items-center gap-2"><Mail className="size-4" /> {email}</div>}
                {profile.phone && <div className="flex items-center gap-2"><Phone className="size-4" /> {profile.phone}</div>}
              </div>
            </div>
          </div>
          <div className="space-y-1 text-sm text-muted-foreground md:text-right">
            <div className="font-medium">Source Resume</div>
            <div className="text-foreground">{fileName}</div>
            <div>Analyzed: {new Date(createdAt).toLocaleDateString()}</div>
            {resumeData.source && <div>Analysis: {resumeData.source === 'ai' ? 'AI' : 'Basic parser'}</div>}
          </div>
        </div>

        {resumeData.source === 'heuristic' && (
          <Alert variant="warning">
            <AlertCircle />
            <AlertTitle>AI analysis unavailable</AlertTitle>
            <AlertDescription>
              AI analysis was unavailable for your resume, so a basic heuristic parse was used. You may want to ensure your details are complete.
            </AlertDescription>
          </Alert>
        )}

        <Section icon={FileText} title="Professional Summary">
          {profile.summary ? (
            <p className="leading-relaxed">{profile.summary}</p>
          ) : (
            <p className="text-sm text-muted-foreground italic">No professional summary extracted.</p>
          )}
        </Section>

        <div className="grid gap-8 md:grid-cols-2">
          <div className="flex flex-col gap-8">
            <Section icon={Code2} title="Skills"><Tags items={profile.skills} empty="No skills listed" /></Section>
            <Section icon={Briefcase} title="Experience"><Entries items={profile.experience} empty="No experience listed" /></Section>
            <Section icon={Languages} title="Languages"><Tags items={profile.languages} empty="No languages listed" /></Section>
          </div>
          <div className="flex flex-col gap-8">
            <Section icon={GraduationCap} title="Education"><Entries items={profile.education} empty="No education listed" /></Section>
            <Section icon={FolderGit2} title="Projects"><Entries items={profile.projects} empty="No projects listed" /></Section>
            {(profile.certifications?.length > 0 || profile.achievements?.length > 0) && (
              <Section icon={Award} title="Certifications & Achievements">
                <ul className="divide-y divide-border">
                  {profile.certifications?.map((cert, idx) => (
                    <li key={`cert-${idx}`} className="py-2 text-sm first:pt-0 last:pb-0">
                      {cert}<div className="text-xs text-muted-foreground">Certification</div>
                    </li>
                  ))}
                  {profile.achievements?.map((ach, idx) => (
                    <li key={`ach-${idx}`} className="py-2 text-sm first:pt-0 last:pb-0">
                      {ach}<div className="text-xs text-muted-foreground">Achievement</div>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        </div>
      </Card>

      {connectedAccountsCard}
      {githubContributionsCard}
      {dangerZone}
      {deleteDialog}
    </div>
  );
};
