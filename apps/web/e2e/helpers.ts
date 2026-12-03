import { expect, test, type Page } from '@playwright/test';

const API_BASE_URL = 'http://localhost:3100/api';
const AUTH_STORAGE_KEY = 'sb-ai-interviewer-auth-token';

export interface E2ECredentials {
  email: string;
  password: string;
}

export function requireE2ECredentials(): E2ECredentials {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  test.skip(!email || !password, 'E2E_EMAIL and E2E_PASSWORD are not set');
  return { email: email!, password: password! };
}

export async function signIn(page: Page, credentials: E2ECredentials): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(credentials.email);
  await page.getByLabel('Password', { exact: true }).fill(credentials.password);
  await page.getByRole('button', { name: /sign in to dashboard/i }).click();
  await expect(page).toHaveURL(/\/(dashboard|new-interview)$/);
}

export async function getAccessToken(page: Page): Promise<string> {
  const token = await page.evaluate((key) => {
    const g = globalThis as unknown as {
      sessionStorage?: { getItem(k: string): string | null };
      localStorage?: { getItem(k: string): string | null };
    };
    const raw = g.sessionStorage?.getItem(key) ?? g.localStorage?.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { access_token?: string };
    return parsed.access_token ?? null;
  }, AUTH_STORAGE_KEY);

  if (!token) {
    throw new Error('Expected Supabase access token in browser storage after sign-in');
  }
  return token;
}

export interface SeededSession {
  sessionId: string;
  questionText: string;
  answerText: string;
}

export interface SeedSessionOptions {
  roleId?: string;
  focus?: string;
  level?: 'entry' | 'mid' | 'senior';
  questionText?: string;
  answerText?: string;
}

/**
 * Seeds an isolated completed interview session with one AI question and one candidate answer,
 * then ends it so the backend worker generates fake-Gemini feedback without advancing the
 * fake-Gemini next-question counter.
 */
export async function createCompletedSession(
  page: Page,
  options: SeedSessionOptions = {},
): Promise<SeededSession> {
  const token = await getAccessToken(page);
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const roleId = options.roleId ?? 'backend-developer';
  const focus = options.focus ?? 'API design';
  const level = options.level ?? 'mid';
  const questionText =
    options.questionText ?? 'How do you make a write endpoint idempotent under retries?';
  const answerText =
    options.answerText ??
    'I require an Idempotency-Key header stored in Postgres with the response payload.';

  const createRes = await page.request.post(`${API_BASE_URL}/sessions`, {
    headers,
    // Seed as voice so POST /turns accepts a synthetic AI prompt (typed mode rejects client AI turns per FX-15).
    data: { roleId, focus, level, mode: 'voice' },
  });
  expect(createRes.ok()).toBe(true);
  const created = (await createRes.json()) as { data: { id: string } };
  const sessionId = created.data.id;

  const aiTurnRes = await page.request.post(`${API_BASE_URL}/sessions/${sessionId}/turns`, {
    headers,
    data: { speaker: 'AI', text: questionText },
  });
  expect(aiTurnRes.ok()).toBe(true);

  const candidateTurnRes = await page.request.post(`${API_BASE_URL}/sessions/${sessionId}/turns`, {
    headers,
    data: { speaker: 'CANDIDATE', text: answerText },
  });
  expect(candidateTurnRes.ok()).toBe(true);

  const endRes = await page.request.post(`${API_BASE_URL}/sessions/${sessionId}/end`, {
    headers,
    data: { endReason: 'finished_early' },
  });
  expect(endRes.ok()).toBe(true);

  await expect
    .poll(
      async () => {
        const res = await page.request.get(`${API_BASE_URL}/sessions/${sessionId}/feedback`, {
          headers,
        });
        if (!res.ok()) return 'error';
        const body = (await res.json()) as { data?: { status?: string } };
        return body.data?.status ?? 'missing';
      },
      { timeout: 30_000, intervals: [500, 1000] },
    )
    .toBe('ready');

  return { sessionId, questionText, answerText };
}

export async function deleteSessionViaApi(page: Page, sessionId: string): Promise<void> {
  const token = await getAccessToken(page);
  const response = await page.request.delete(`${API_BASE_URL}/sessions/${sessionId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.ok(), `Failed to clean up session ${sessionId}`).toBe(true);
}
