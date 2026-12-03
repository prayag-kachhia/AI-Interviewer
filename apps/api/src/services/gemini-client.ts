import { GoogleGenAI, type GenerateContentConfig } from '@google/genai';

export const DEFAULT_GEMINI_TEXT_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_GEMINI_FALLBACK_MODEL = 'gemini-3.8-flash';

// Fraction of the total timeout budget allocated to the primary Hydrogen attempt when
// fallback is enabled (50/50 split), ensuring both Hydrogen and Flash receive >= 10s on 22s+ budgets.
export const PRIMARY_TIMEOUT_BUDGET_RATIO = 0.5;
export const MIN_FALLBACK_TIMEOUT_MS = 10_000;

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}

export interface GeminiGenerateParams {
  service: string;
  model?: string;
  fallbackModel?: string;
  contents: string;
  config?: GenerateContentConfig;
  timeoutMs: number;
  apiKey?: string;
  env?: NodeJS.ProcessEnv;
}

export interface GeminiGenerateResult {
  text: string;
  modelUsed: string;
  usedFallback: boolean;
  usageMetadata?: GeminiUsageMetadata;
}

/**
 * Returns true if the Gemini API key is missing, blank, or a known project placeholder
 * (such as `YOUR_GEMINI_KEY` from `.env.example` or `AIzaSy...`).
 * Callers must not issue network requests when this returns true.
 */
export function isPlaceholderGeminiApiKey(apiKey: string | undefined): boolean {
  const trimmed = apiKey?.trim();
  return (
    !trimmed ||
    trimmed === 'YOUR_GEMINI_KEY' ||
    trimmed === 'AIzaSy...' ||
    (trimmed.startsWith('AIzaSy...') && trimmed.length < 20)
  );
}

/**
 * Resolves the fallback text model from GEMINI_FALLBACK_MODEL, defaulting to gemini-3.8-flash.
 */
export function getGeminiFallbackModel(env: NodeJS.ProcessEnv = process.env): string {
  return env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_GEMINI_FALLBACK_MODEL;
}

function extractUsageMetadata(usage: unknown): GeminiUsageMetadata | undefined {
  if (!usage || typeof usage !== 'object') return undefined;
  const u = usage as Record<string, unknown>;
  return {
    promptTokenCount: typeof u.promptTokenCount === 'number' ? u.promptTokenCount : undefined,
    candidatesTokenCount: typeof u.candidatesTokenCount === 'number' ? u.candidatesTokenCount : undefined,
    thoughtsTokenCount: typeof u.thoughtsTokenCount === 'number' ? u.thoughtsTokenCount : undefined,
    totalTokenCount: typeof u.totalTokenCount === 'number' ? u.totalTokenCount : undefined,
  };
}

function describeErrorSafely(err: unknown): string {
  const errName = err instanceof Error && err.name ? err.name : 'UnknownError';
  const status = (err as { status?: unknown })?.status;
  return typeof status === 'number' ? `${errName} status=${status}` : errName;
}

/**
 * Calls Gemini `models.generateContent` with the primary model (defaulting to `gemini-4-hydrogen`),
 * and on generation failure (including timeouts) attempts the fallback model (`GEMINI_FALLBACK_MODEL`,
 * defaulting to `gemini-3.8-flash`) at most once within a single overall `timeoutMs` deadline.
 *
 * - Reserves 50% of `timeoutMs` for the primary model when fallback is enabled,
 *   giving both Hydrogen and Flash at least 10 seconds on 22s+ service budgets.
 * - Gives Flash only the remaining time before the overall deadline; propagates the primary error
 *   if no meaningful time remains.
 * - Disables SDK internal retries (`retryOptions: { attempts: 1 }`) to avoid retry amplification.
 * - Never makes a network call or falls back when the API key is missing or a placeholder.
 * - Never retries the fallback model or logs raw provider error messages.
 * - Skips fallback when less than 10 seconds remain, preserving the overall deadline.
 */
export async function generateTextWithFallback(
  params: GeminiGenerateParams
): Promise<GeminiGenerateResult> {
  const env = params.env ?? process.env;
  const rawApiKey = params.apiKey ?? env.GEMINI_API_KEY;
  if (isPlaceholderGeminiApiKey(rawApiKey)) {
    throw new Error('GEMINI_API_KEY is not configured');
  }
  const apiKey = rawApiKey!.trim();

  const primaryModel = params.model?.trim() || DEFAULT_GEMINI_TEXT_MODEL;
  const fallbackModel = params.fallbackModel?.trim() || getGeminiFallbackModel(env);
  const canFallback = fallbackModel !== primaryModel;

  const totalTimeoutMs = Math.max(1, Math.floor(params.timeoutMs));
  const overallDeadline = Date.now() + totalTimeoutMs;
  const primaryTimeoutMs = canFallback
    ? Math.max(1, Math.floor(totalTimeoutMs * PRIMARY_TIMEOUT_BUDGET_RATIO))
    : totalTimeoutMs;
  const minFallbackMs = MIN_FALLBACK_TIMEOUT_MS;

  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: totalTimeoutMs } });

  const invokeModel = async (model: string, attemptTimeoutMs: number) => {
    const timeoutSignal = AbortSignal.timeout(attemptTimeoutMs);
    const callerSignal = params.config?.abortSignal;
    const abortSignal = callerSignal
      ? AbortSignal.any([callerSignal, timeoutSignal])
      : timeoutSignal;

    const response = await ai.models.generateContent({
      model,
      contents: params.contents,
      config: {
        ...params.config,
        httpOptions: {
          ...params.config?.httpOptions,
          timeout: attemptTimeoutMs,
          retryOptions: { attempts: 1 },
        },
        abortSignal,
      },
    });
    return {
      text: response.text ?? '',
      usageMetadata: extractUsageMetadata(response.usageMetadata),
    };
  };

  try {
    const result = await invokeModel(primaryModel, primaryTimeoutMs);
    console.info(`[gemini-client] ${params.service}: succeeded with model "${primaryModel}"`);
    return {
      text: result.text,
      modelUsed: primaryModel,
      usedFallback: false,
      ...(result.usageMetadata ? { usageMetadata: result.usageMetadata } : {}),
    };
  } catch (primaryErr) {
    if (!canFallback || params.config?.abortSignal?.aborted) {
      throw primaryErr;
    }

    const remainingMs = overallDeadline - Date.now();
    if (remainingMs < minFallbackMs) {
      throw primaryErr;
    }

    console.warn(
      `[gemini-client] ${params.service}: model "${primaryModel}" failed (${describeErrorSafely(primaryErr)}); falling back once to "${fallbackModel}"`
    );

    const fallbackResult = await invokeModel(fallbackModel, remainingMs);
    console.info(`[gemini-client] ${params.service}: succeeded with fallback model "${fallbackModel}"`);
    return {
      text: fallbackResult.text,
      modelUsed: fallbackModel,
      usedFallback: true,
      ...(fallbackResult.usageMetadata ? { usageMetadata: fallbackResult.usageMetadata } : {}),
    };
  }
}
