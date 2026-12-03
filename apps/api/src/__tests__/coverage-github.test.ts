import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import prisma from '../db';
import { getSupabaseClient } from '../supabase';
import {
  GITHUB_API_BASE_URL,
  GitHubApiError,
  SupabaseAdminApiError,
  analyzeUserContributions,
  areFilesFormattingOnly,
  buildFallbackContributionSummary,
  buildGitHubSummariesPrompt,
  contributionSummaryId,
  evaluateContributionMeaningfulness,
  getCandidateGithubSummary,
  getVerifiedGitHubLoginForUser,
  githubSummariesSchema,
  isSourceCodeFile,
  isWhitespaceOnlyPatch,
  parseRateLimitHeaders,
  selectTopGitHubHighlights,
  summarizeMeaningfulContributions,
  type GitHubContribution,
} from '../services/github.service';

const { mockGenerateContent, genAiOptions, mockGetUserById } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
  genAiOptions: [] as unknown[],
  mockGetUserById: vi.fn(),
}));

vi.mock('@google/genai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@google/genai')>();
  return {
    ...actual,
    GoogleGenAI: class {
      models = { generateContent: mockGenerateContent };
      constructor(options: unknown) {
        genAiOptions.push(options);
      }
    },
  };
});

vi.mock('../db', () => ({
  default: {
    githubProfile: { findUnique: vi.fn() },
    job: { findFirst: vi.fn() },
  },
}));

vi.mock('../supabase', () => ({
  getSupabaseClient: vi.fn(),
}));

function contribution(overrides: Partial<GitHubContribution> = {}): GitHubContribution {
  return {
    repoName: 'acme/widgets',
    repoUrl: 'https://github.com/acme/widgets',
    repoStars: 120,
    title: 'Add retry logic to the HTTP client',
    prNumber: 42,
    prUrl: 'https://github.com/acme/widgets/pull/42',
    merged: true,
    additions: 30,
    deletions: 5,
    filesChanged: 2,
    changedFileNames: ['src/client.ts', 'src/retry.ts'],
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function searchItem(repo: string, number: number) {
  return {
    number,
    title: `PR ${number}`,
    repository_url: `${GITHUB_API_BASE_URL}/repos/${repo}`,
    pull_request: { url: `${GITHUB_API_BASE_URL}/repos/${repo}/pulls/${number}` },
  };
}

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  mockGenerateContent.mockReset();
  mockGetUserById.mockReset();
  genAiOptions.length = 0;
  vi.mocked(getSupabaseClient).mockReset();
  vi.mocked(prisma.githubProfile.findUnique).mockReset().mockResolvedValue(null);
  vi.mocked(prisma.job.findFirst).mockReset().mockResolvedValue(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('github.service file and patch classifiers', () => {
  it('rejects non-string, blank, directory-only and extensionless paths as source files', () => {
    expect(isSourceCodeFile('src/app.ts')).toBe(true);
    expect(isSourceCodeFile(123 as unknown as string)).toBe(false);
    expect(isSourceCodeFile('   ')).toBe(false);
    expect(isSourceCodeFile('src/lib/')).toBe(false);
    expect(isSourceCodeFile('Makefile')).toBe(false);
    expect(isSourceCodeFile('.bashrc')).toBe(false);
  });

  it('does not call a non-string, blank or context-only patch whitespace-only', () => {
    expect(isWhitespaceOnlyPatch(42 as unknown as string)).toBe(false);
    expect(isWhitespaceOnlyPatch('   ')).toBe(false);
    expect(isWhitespaceOnlyPatch('@@ -1,2 +1,2 @@\n unchanged line\n another unchanged line')).toBe(false);
  });

  it('does not call a missing, empty or malformed file list formatting-only', () => {
    expect(areFilesFormattingOnly(null as unknown as [])).toBe(false);
    expect(areFilesFormattingOnly([])).toBe(false);
    expect(areFilesFormattingOnly([null as unknown as { patch: string }])).toBe(false);
  });
});

describe('evaluateContributionMeaningfulness on partial records', () => {
  it('counts a missing additions or deletions figure as zero', () => {
    expect(
      evaluateContributionMeaningfulness(contribution({ additions: undefined as unknown as number, deletions: 25 }))
    ).toEqual({ meaningful: true, reason: 'meaningful' });
    expect(
      evaluateContributionMeaningfulness(contribution({ additions: 25, deletions: undefined as unknown as number }))
    ).toEqual({ meaningful: true, reason: 'meaningful' });
    expect(
      evaluateContributionMeaningfulness(contribution({ additions: undefined as unknown as number, deletions: 5 }))
    ).toEqual({ meaningful: false, reason: 'too_small' });
  });

  it('treats a legacy record with zero files and no file list as having no source files', () => {
    expect(
      evaluateContributionMeaningfulness(contribution({ changedFileNames: undefined, filesChanged: 0 }))
    ).toEqual({ meaningful: false, reason: 'no_source_files' });
  });

  it('does not treat a missing title as a trivial-only title', () => {
    expect(
      evaluateContributionMeaningfulness(contribution({ title: undefined as unknown as string }))
    ).toEqual({ meaningful: true, reason: 'meaningful' });
  });
});

describe('parseRateLimitHeaders', () => {
  it('returns undefined when a Retry-After delay is too small to move the clock forward', () => {
    expect(parseRateLimitHeaders(null, '0.000000001', 1e20)).toBeUndefined();
  });
});

describe('analyzeUserContributions edge paths', () => {
  it('returns no contributions when the search payload has no items array', async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ total_count: 0 }));

    await expect(
      analyzeUserContributions('octocat', { token: 't', fetchFn: fetchFn as unknown as typeof fetch })
    ).resolves.toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('skips repositories that are gone (410) or legally blocked (451) without fetching their PRs', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('/search/issues')) {
        return jsonResponse({ items: [searchItem('gone/repo', 1), searchItem('blocked/repo', 2)] });
      }
      if (url === `${GITHUB_API_BASE_URL}/repos/gone/repo`) return new Response('', { status: 410 });
      if (url === `${GITHUB_API_BASE_URL}/repos/blocked/repo`) return new Response('', { status: 451 });
      throw new Error(`unexpected fetch ${url}`);
    });

    await expect(
      analyzeUserContributions('octocat', { token: 't', fetchFn: fetchFn as unknown as typeof fetch })
    ).resolves.toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('turns a repository server error into a GitHubApiError', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('/search/issues')) {
        return jsonResponse({ items: [searchItem('broken/repo', 3)] });
      }
      return new Response('upstream exploded', { status: 500 });
    });

    const err = await analyzeUserContributions('octocat', {
      token: 't',
      fetchFn: fetchFn as unknown as typeof fetch,
    }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(GitHubApiError);
    expect((err as GitHubApiError).status).toBe(500);
    expect((err as GitHubApiError).message).toContain('Failed fetching repository broken/repo');
    expect((err as GitHubApiError).message).toContain('upstream exploded');
  });

  it('keeps the PR changed_files count when the files listing is missing or gone', async () => {
    const repoUrl = `${GITHUB_API_BASE_URL}/repos/acme/widgets`;
    const pr1 = `${repoUrl}/pulls/1`;
    const pr2 = `${repoUrl}/pulls/2`;
    const fetchFn = vi.fn(async (url: string) => {
      if (url.includes('/search/issues')) {
        return jsonResponse({ items: [searchItem('acme/widgets', 1), searchItem('acme/widgets', 2)] });
      }
      if (url === repoUrl) {
        return jsonResponse({
          full_name: 'acme/widgets',
          html_url: 'https://github.com/acme/widgets',
          stargazers_count: 7,
        });
      }
      if (url === pr1) {
        return jsonResponse({
          number: 1,
          title: 'Add response cache',
          merged: true,
          additions: 40,
          deletions: 2,
          changed_files: 3,
          html_url: 'https://github.com/acme/widgets/pull/1',
        });
      }
      if (url === `${pr1}/files?per_page=100`) return undefined;
      if (url === pr2) {
        return jsonResponse({
          number: 2,
          title: 'Add request metrics',
          merged_at: '2026-01-01T00:00:00Z',
          additions: 25,
          deletions: 1,
          changed_files: 4,
          html_url: 'https://github.com/acme/widgets/pull/2',
        });
      }
      if (url === `${pr2}/files?per_page=100`) return new Response('Not Found', { status: 404 });
      throw new Error(`unexpected fetch ${url}`);
    });

    const result = await analyzeUserContributions('octocat', {
      token: 't',
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ prNumber: 1, merged: true, filesChanged: 3, repoStars: 7 });
    expect(result[0]).not.toHaveProperty('changedFileNames');
    expect(result[1]).toMatchObject({ prNumber: 2, merged: true, filesChanged: 4 });
    expect(result[1]).not.toHaveProperty('changedFileNames');
    // Repository details are fetched once and reused for the second PR.
    expect(fetchFn.mock.calls.filter(([url]) => url === repoUrl)).toHaveLength(1);
  });
});

describe('buildFallbackContributionSummary', () => {
  it('fills in neutral defaults when metadata is missing and counts listed files', () => {
    const summary = buildFallbackContributionSummary(
      contribution({
        title: undefined as unknown as string,
        repoName: undefined as unknown as string,
        prNumber: undefined as unknown as number,
        additions: undefined as unknown as number,
        deletions: undefined as unknown as number,
        filesChanged: 0,
        changedFileNames: ['a.ts', 'b.ts'],
      })
    );

    expect(summary).toBe('Merged PR in repository: Open-source contribution (+0/-0 across 2 files).');
  });

  it('truncates long titles and uses the singular for one file', () => {
    const longTitle = `Refactor ${'a'.repeat(125)}`;
    const summary = buildFallbackContributionSummary(contribution({ title: longTitle, filesChanged: 1 }));

    expect(summary).toBe(
      `Merged PR #42 in acme/widgets: ${longTitle.slice(0, 117)}... (+30/-5 across 1 file).`
    );
  });

  it('omits the file clause when no file count is known', () => {
    const summary = buildFallbackContributionSummary(
      contribution({ filesChanged: 0, changedFileNames: undefined })
    );

    expect(summary).toBe('Merged PR #42 in acme/widgets: Add retry logic to the HTTP client (+30/-5).');
  });
});

describe('Gemini summary prompt and schema', () => {
  it('leaves out the changedFiles line when a PR has no file list', () => {
    const prompt = buildGitHubSummariesPrompt([contribution({ changedFileNames: undefined })]);

    expect(prompt).toContain('stats: +30/-5 across 2 files\n<<<END_PR_DATA>>>');
    expect(prompt).not.toContain('changedFiles:');
  });

  it('describes the summaries JSON shape for Gemini', () => {
    const schema = githubSummariesSchema();

    expect(schema.required).toEqual(['summaries']);
    expect(schema.properties?.summaries?.items?.required).toEqual(['id', 'summary']);
    expect(Object.keys(schema.properties?.summaries?.items?.properties ?? {})).toEqual(['id', 'summary']);
  });
});

describe('summarizeMeaningfulContributions', () => {
  it('returns an empty map without calling the generator when there is nothing to summarize', async () => {
    const generate = vi.fn();

    const result = await summarizeMeaningfulContributions([], { generate });

    expect(result.size).toBe(0);
    expect(generate).not.toHaveBeenCalled();
  });

  it('ranks equally starred PRs by size, then by PR number, in the prompt', async () => {
    let prompt = '';
    const generate = vi.fn(async (p: string) => {
      prompt = p;
      return '{"summaries": []}';
    });

    await summarizeMeaningfulContributions(
      [
        contribution({ prNumber: 9, additions: 20, deletions: 0 }),
        contribution({ prNumber: 7, additions: 50, deletions: 10 }),
        contribution({ prNumber: 3, additions: 50, deletions: 10 }),
      ],
      { generate }
    );

    const order = [...prompt.matchAll(/^id: (.+)$/gm)].map((match) => match[1]);
    expect(order).toEqual(['acme/widgets#3', 'acme/widgets#7', 'acme/widgets#9']);
  });

  it('accepts a plain-string reply wrapped in a bare code fence', async () => {
    const c = contribution();
    const id = contributionSummaryId(c);

    const result = await summarizeMeaningfulContributions([c], {
      generate: async () =>
        '```\n' + JSON.stringify({ summaries: [{ id, summary: 'Adds   retries to the client.' }] }) + '\n```',
    });

    expect(result.get(id)).toBe('Adds retries to the client.');
  });

  it('keeps the fallback and logs when generation rejects with a non-Error value', async () => {
    const c = contribution();

    const result = await summarizeMeaningfulContributions([c], {
      generate: () => Promise.reject('quota exhausted'),
    });

    expect(result.get(contributionSummaryId(c))).toBe(buildFallbackContributionSummary(c));
    expect(warn).toHaveBeenCalledWith(
      '[github.service] Falling back to deterministic PR summaries: quota exhausted'
    );
  });
});

describe('summarizeMeaningfulContributions with the built-in Gemini client', () => {
  it.each(['AIzaSy...', 'AIzaSy...short'])('treats the placeholder key %s as unconfigured', async (key) => {
    vi.stubEnv('GEMINI_API_KEY', key);
    const c = contribution();

    const result = await summarizeMeaningfulContributions([c]);

    expect(result.get(contributionSummaryId(c))).toBe(buildFallbackContributionSummary(c));
    expect(mockGenerateContent).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('GEMINI_API_KEY is not configured or is placeholder')
    );
  });

  it('calls Gemini with the eval model, JSON schema and timeout when a real key is set', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'AIzaSy...a-real-looking-test-key');
    vi.stubEnv('GEMINI_EVAL_MODEL', ' eval-model ');
    vi.stubEnv('GEMINI_RESUME_MODEL', 'resume-model');
    const c = contribution();
    const id = contributionSummaryId(c);
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({ summaries: [{ id, summary: 'Adds retry logic to the HTTP client.' }] }),
    });

    const result = await summarizeMeaningfulContributions([c], { summaryTimeoutMs: 5000 });

    expect(result.get(id)).toBe('Adds retry logic to the HTTP client.');
    expect(genAiOptions).toEqual([
      { apiKey: 'AIzaSy...a-real-looking-test-key', httpOptions: { timeout: 5000 } },
    ]);
    const requestArgs = mockGenerateContent.mock.calls[0][0];
    expect(requestArgs.model).toBe('eval-model');
    expect(requestArgs.contents).toContain(`id: ${id}`);
    expect(requestArgs.config).toMatchObject({
      responseMimeType: 'application/json',
      responseSchema: githubSummariesSchema(),
      temperature: 0.2,
    });
    expect(requestArgs.config.abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('falls back to the resume model, then to the default model', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'real-test-key-0123456789');
    vi.stubEnv('GEMINI_EVAL_MODEL', '');
    vi.stubEnv('GEMINI_RESUME_MODEL', 'resume-model');
    mockGenerateContent.mockResolvedValue({ text: '{"summaries": []}' });

    await summarizeMeaningfulContributions([contribution()]);
    vi.stubEnv('GEMINI_RESUME_MODEL', '');
    await summarizeMeaningfulContributions([contribution()]);

    expect(mockGenerateContent.mock.calls.map(([args]) => args.model)).toEqual([
      'resume-model',
      'gemini-3.8-flash',
    ]);
  });

  it('treats an empty Gemini reply as invalid JSON and keeps the fallback', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'real-test-key-0123456789');
    mockGenerateContent.mockResolvedValue({});
    const c = contribution();

    const result = await summarizeMeaningfulContributions([c]);

    expect(result.get(contributionSummaryId(c))).toBe(buildFallbackContributionSummary(c));
    expect(warn).toHaveBeenCalledWith(
      '[github.service] Falling back to deterministic PR summaries: Gemini response was not valid JSON'
    );
  });
});

describe('selectTopGitHubHighlights', () => {
  it('returns nothing when asked for zero highlights', () => {
    const stored = [contribution({ isMeaningful: true })];

    expect(selectTopGitHubHighlights(stored)).toHaveLength(1);
    expect(selectTopGitHubHighlights(stored, 0)).toEqual([]);
  });
});

describe('getCandidateGithubSummary guard paths', () => {
  it('returns the unlinked summary without touching the database when the user id is empty', async () => {
    const summary = await getCandidateGithubSummary('', { verifiedGitHubLogin: 'octocat' });

    expect(summary).toMatchObject({ linked: false, login: null, contributions: [] });
    expect(prisma.githubProfile.findUnique).not.toHaveBeenCalled();
  });

  it('treats a blank verified login as unlinked', async () => {
    const summary = await getCandidateGithubSummary('u-1', { verifiedGitHubLogin: '   ' });

    expect(summary).toMatchObject({ linked: false, login: null });
    expect(prisma.githubProfile.findUnique).not.toHaveBeenCalled();
  });

  it('fails closed when identity verification throws a non-Error value', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role');
    vi.mocked(getSupabaseClient).mockImplementation(() => {
      throw 'supabase unavailable';
    });

    const summary = await getCandidateGithubSummary('u-1', {
      isGitHubUser: true,
      supabaseUserId: 'supa-1',
    });

    expect(summary).toMatchObject({ linked: false, login: null });
    expect(warn).toHaveBeenCalledWith(
      '[github.service] Failed to verify GitHub identity for user u-1: supabase unavailable'
    );
  });

  it.each([
    [new Error('db timeout'), 'db timeout'],
    ['db down', 'db down'],
  ])('still answers when the pending-job lookup fails (%s)', async (failure, message) => {
    vi.mocked(prisma.job.findFirst).mockRejectedValue(failure);

    const summary = await getCandidateGithubSummary('u-1', { verifiedGitHubLogin: 'octocat' });

    expect(summary).toMatchObject({ linked: true, login: 'octocat', pending: false, contributions: [] });
    expect(warn).toHaveBeenCalledWith(
      `[github.service] Failed checking pending github.analyze job for user u-1: ${message}`
    );
  });

  it('passes a stored string fetchedAt through and omits changedFileNames the profile never had', async () => {
    const stored = contribution({ isMeaningful: true });
    delete stored.changedFileNames;
    vi.mocked(prisma.githubProfile.findUnique).mockResolvedValue({
      login: 'OctoCat',
      fetchedAt: '2026-11-30T10:00:00.000Z',
      contributions: [stored],
    } as never);

    const summary = await getCandidateGithubSummary('u-1', { verifiedGitHubLogin: 'octocat' });

    expect(summary.fetchedAt).toBe('2026-11-30T10:00:00.000Z');
    expect(summary.meaningfulCount).toBe(1);
    expect(summary.contributions[0]).not.toHaveProperty('changedFileNames');
    expect(summary.contributions[0].summary).toBe(buildFallbackContributionSummary(stored));
  });
});

describe('getVerifiedGitHubLoginForUser error mapping', () => {
  beforeEach(() => {
    vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service-role');
    vi.mocked(getSupabaseClient).mockReturnValue({
      auth: { admin: { getUserById: mockGetUserById } },
    } as never);
  });

  it('rethrows a SupabaseAdminApiError unchanged', async () => {
    const original = new SupabaseAdminApiError('admin api throttled', 429);
    mockGetUserById.mockRejectedValue(original);

    await expect(getVerifiedGitHubLoginForUser('supa-1')).rejects.toBe(original);
  });

  it('wraps a non-Error connection failure as a 503 SupabaseAdminApiError', async () => {
    mockGetUserById.mockRejectedValue('socket hang up');

    const err = await getVerifiedGitHubLoginForUser('supa-1').catch((e: unknown) => e);

    expect(err).toBeInstanceOf(SupabaseAdminApiError);
    expect((err as SupabaseAdminApiError).message).toBe(
      'Supabase admin API connection failed: socket hang up'
    );
    expect((err as SupabaseAdminApiError).status).toBe(503);
  });

  it('maps an API error that carries no status to 503', async () => {
    mockGetUserById.mockResolvedValue({
      data: { user: null },
      error: { name: 'AuthApiError', message: 'unexpected failure' },
    });

    const err = await getVerifiedGitHubLoginForUser('supa-1').catch((e: unknown) => e);

    expect(err).toBeInstanceOf(SupabaseAdminApiError);
    expect((err as SupabaseAdminApiError).message).toBe('Supabase admin API error: unexpected failure');
    expect((err as SupabaseAdminApiError).status).toBe(503);
  });

  it('returns null when Supabase finds no user', async () => {
    mockGetUserById.mockResolvedValue({ data: { user: null }, error: null });

    await expect(getVerifiedGitHubLoginForUser('supa-1')).resolves.toBeNull();
    expect(mockGetUserById).toHaveBeenCalledWith('supa-1');
  });
});
