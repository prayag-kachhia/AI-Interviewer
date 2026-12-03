/**
 * Cost analysis script for AI Interviewer (S-8 / NFR-16 / OI-2).
 * Reads stored token usage from the Feedback table, calculates actual infrastructure
 * cost per completed interview in USD and INR, and models projected Gemini Live audio costs.
 *
 * Usage:
 *   bun scripts/cost.ts
 *   bun scripts/cost.ts --limit 50
 *   bun scripts/cost.ts --simulate
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { Prisma } from '../src/generated/prisma/client';
import type { ModelTokenBreakdownEntry, StoredFeedbackUsage } from '../src/services/feedback.service';
import {
  formatUtcDate,
  resolveDateAwareModelPricing,
  type GeminiPricingTier,
} from '../src/services/gemini-pricing';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Unconditionally load .env without overriding existing process.env variables
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export interface PricingConfig {
  model: string;
  inputCostPer1M: number;
  outputCostPer1M: number;
  usdToInr: number;
  effectiveDate?: string;
  pricingTier?: GeminiPricingTier;
}

export interface LiveAudioEstimateConfig {
  model: string;
  audioInputPer1M: number;
  audioOutputPer1M: number;
  totalMinutes: number;
  candidateMinutes: number;
  interviewerMinutes: number;
  tokensPerSecInput: number;
  tokensPerSecOutput: number;
}

/**
 * Published rate card from Google AI Studio / Gemini Developer API:
 * Official documentation: https://ai.google.dev/gemini-api/docs/pricing
 */
export const DEFAULT_PRICING: PricingConfig = {
  model: 'gemini-4-hydrogen',
  inputCostPer1M: 1.50, // $1.50 / 1M prompt tokens
  outputCostPer1M: 7.50, // $7.50 / 1M output tokens (includes thinking tokens)
  usdToInr: 84.0, // Benchmark standard conversion rate
  pricingTier: 'standard',
};

export const KNOWN_MODEL_PRICING: Record<string, { inputCostPer1M: number; outputCostPer1M: number }> = {
  'gemini-4-hydrogen': { inputCostPer1M: 1.50, outputCostPer1M: 7.50 },
  'gemini-3.8-flash': { inputCostPer1M: 0.75, outputCostPer1M: 3.75 },
};

/**
 * Published Multimodal Live API rate card and conversational duration model:
 * Official documentation: https://ai.google.dev/pricing
 * Note: Conversational audio streams directly between browser and Google over WebSocket.
 * The 15-minute duration breakdown is a projection based on conversational turns.
 */
export const DEFAULT_LIVE_AUDIO_CONFIG: LiveAudioEstimateConfig = {
  model: 'gemini-3.8-live',
  audioInputPer1M: 3.0, // $3.00 / 1M audio tokens (published rate)
  audioOutputPer1M: 12.0, // $12.00 / 1M audio tokens (published rate)
  totalMinutes: 15,
  candidateMinutes: 10, // ~67% candidate speech time
  interviewerMinutes: 5, // ~33% AI interviewer questions and follow-ups
  tokensPerSecInput: 25, // ~25 audio tokens per second
  tokensPerSecOutput: 25, // ~25 audio tokens per second
};

function parsePositiveRate(val: string | undefined, varName: string): number | undefined {
  if (val === undefined || val.trim() === '') {
    return undefined;
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(
      `Invalid pricing configuration for ${varName}: "${val}". Must be a non-negative finite number.`
    );
  }
  return num;
}

function parsePositiveExchangeRate(val: string | undefined, varName: string): number | undefined {
  if (val === undefined || val.trim() === '') {
    return undefined;
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(
      `Invalid exchange rate configuration for ${varName}: "${val}". Must be a positive finite number.`
    );
  }
  return num;
}

export function resolvePricingConfig(
  env: NodeJS.ProcessEnv = process.env,
  effectiveDate?: Date | string
): PricingConfig {
  const model = env.GEMINI_EVAL_MODEL?.trim() || DEFAULT_PRICING.model;

  const customInputRate = parsePositiveRate(env.BENCH_INPUT_COST_USD_PER_1M, 'BENCH_INPUT_COST_USD_PER_1M');
  const customOutputRate = parsePositiveRate(env.BENCH_OUTPUT_COST_USD_PER_1M, 'BENCH_OUTPUT_COST_USD_PER_1M');
  const customUsdToInr = parsePositiveExchangeRate(env.BENCH_USD_TO_INR, 'BENCH_USD_TO_INR');

  const resolved = resolveDateAwareModelPricing(model, {
    effectiveDate,
    customInputCostPer1M: customInputRate,
    customOutputCostPer1M: customOutputRate,
  });

  if (!resolved) {
    throw new Error(
      `Unsupported pricing model "${model}": no verified rate card available. ` +
      `Provide custom rates via BENCH_INPUT_COST_USD_PER_1M and BENCH_OUTPUT_COST_USD_PER_1M, ` +
      `or use supported model: ${Object.keys(KNOWN_MODEL_PRICING).join(', ')}`
    );
  }

  const usdToInr = customUsdToInr !== undefined ? customUsdToInr : DEFAULT_PRICING.usdToInr;

  return {
    model: resolved.model,
    inputCostPer1M: resolved.inputCostPer1M,
    outputCostPer1M: resolved.outputCostPer1M,
    usdToInr,
    effectiveDate: resolved.effectiveDate,
    pricingTier: resolved.pricingTier,
  };
}

export function calculateTokenCost(
  promptTokens: number,
  outputTokens: number,
  pricing: PricingConfig = DEFAULT_PRICING
): { costUSD: number; costINR: number } {
  const costUSD =
    (promptTokens / 1_000_000) * pricing.inputCostPer1M +
    (outputTokens / 1_000_000) * pricing.outputCostPer1M;
  const costINR = costUSD * pricing.usdToInr;
  return { costUSD, costINR };
}

export function calculateLiveAudioEstimate(
  audioConfig: LiveAudioEstimateConfig = DEFAULT_LIVE_AUDIO_CONFIG,
  usdToInr = DEFAULT_PRICING.usdToInr
): {
  candidateAudioTokens: number;
  interviewerAudioTokens: number;
  totalAudioTokens: number;
  candidateCostUSD: number;
  interviewerCostUSD: number;
  totalCostUSD: number;
  totalCostINR: number;
  isProjectedEstimate: true;
} {
  const candidateAudioTokens = audioConfig.candidateMinutes * 60 * audioConfig.tokensPerSecInput;
  const interviewerAudioTokens = audioConfig.interviewerMinutes * 60 * audioConfig.tokensPerSecOutput;
  const totalAudioTokens = candidateAudioTokens + interviewerAudioTokens;

  const candidateCostUSD = (candidateAudioTokens / 1_000_000) * audioConfig.audioInputPer1M;
  const interviewerCostUSD = (interviewerAudioTokens / 1_000_000) * audioConfig.audioOutputPer1M;
  const totalCostUSD = candidateCostUSD + interviewerCostUSD;
  const totalCostINR = totalCostUSD * usdToInr;

  return {
    candidateAudioTokens,
    interviewerAudioTokens,
    totalAudioTokens,
    candidateCostUSD,
    interviewerCostUSD,
    totalCostUSD,
    totalCostINR,
    isProjectedEstimate: true,
  };
}

export interface InterviewCostSummary {
  evaluator: {
    promptTokens: number;
    outputTokens: number;
    candidatesTokens?: number;
    thoughtsTokens?: number;
    model?: string;
    isEstimatedModel: boolean;
    costUSD: number;
    costINR: number;
  };
  nextQuestion: {
    promptTokens: number;
    outputTokens: number;
    candidatesTokens?: number;
    thoughtsTokens?: number;
    callCount: number;
    model?: string;
    modelBreakdown?: Record<string, ModelTokenBreakdownEntry>;
    isEstimatedModel: boolean;
    costUSD: number;
    costINR: number;
  };
  textTotal: {
    promptTokens: number;
    outputTokens: number;
    totalTokens: number;
    candidatesTokens?: number;
    thoughtsTokens?: number;
    isEstimatedModel: boolean;
    costUSD: number;
    costINR: number;
  };
  liveAudioEstimate: ReturnType<typeof calculateLiveAudioEstimate>;
  grandTotalUSD: number;
  grandTotalINR: number;
  proposedCeilingINR: number;
  isWithinProposedCeiling: boolean;
}

function priceModelTokens(
  promptTokens: number,
  outputTokens: number,
  model: string | undefined,
  fallbackPricing: PricingConfig,
  effectiveDate?: Date | string
): { costUSD: number; costINR: number; isEstimatedModel: boolean } {
  if (model) {
    const resolved = resolveDateAwareModelPricing(model, { effectiveDate });
    if (resolved) {
      return {
        ...calculateTokenCost(promptTokens, outputTokens, {
          ...fallbackPricing,
          model: resolved.model,
          inputCostPer1M: resolved.inputCostPer1M,
          outputCostPer1M: resolved.outputCostPer1M,
        }),
        isEstimatedModel: false,
      };
    }
  }
  return {
    ...calculateTokenCost(promptTokens, outputTokens, fallbackPricing),
    isEstimatedModel: true,
  };
}

export function calculateInterviewCost(
  usage: StoredFeedbackUsage | null | undefined,
  pricing: PricingConfig = DEFAULT_PRICING,
  audioConfig: LiveAudioEstimateConfig = DEFAULT_LIVE_AUDIO_CONFIG,
  options: { effectiveDate?: Date | string } = {}
): InterviewCostSummary {
  const effectiveDate = options.effectiveDate ?? pricing.effectiveDate;

  const evalPrompt = usage?.evaluator?.promptTokens ?? 0;
  const evalOutput = usage?.evaluator?.outputTokens ?? 0;
  const evalThoughts = usage?.evaluator?.thoughtsTokens;
  const evalCandidates = usage?.evaluator?.candidatesTokens ?? (evalThoughts !== undefined ? evalOutput - evalThoughts : undefined);
  const evalModel = usage?.evaluator?.model;
  let evalCostUSD = 0;
  let evalCostINR = 0;
  let evalIsEstimated = false;
  const evalBreakdown = usage?.evaluator?.modelBreakdown;
  if (evalBreakdown && Object.keys(evalBreakdown).length > 0) {
    let attributedPrompt = 0;
    let attributedOutput = 0;
    for (const [modelName, entry] of Object.entries(evalBreakdown)) {
      attributedPrompt += entry.promptTokens;
      attributedOutput += entry.outputTokens;
      const part = priceModelTokens(entry.promptTokens, entry.outputTokens, modelName, pricing, effectiveDate);
      evalCostUSD += part.costUSD;
      evalCostINR += part.costINR;
      if (part.isEstimatedModel) evalIsEstimated = true;
    }
    const residualPrompt = Math.max(0, evalPrompt - attributedPrompt);
    const residualOutput = Math.max(0, evalOutput - attributedOutput);
    if (residualPrompt > 0 || residualOutput > 0) {
      const residualCost = calculateTokenCost(residualPrompt, residualOutput, pricing);
      evalCostUSD += residualCost.costUSD;
      evalCostINR += residualCost.costINR;
      evalIsEstimated = true;
    }
  } else {
    const evalCostResult = priceModelTokens(evalPrompt, evalOutput, evalModel, pricing, effectiveDate);
    evalCostUSD = evalCostResult.costUSD;
    evalCostINR = evalCostResult.costINR;
    evalIsEstimated = evalCostResult.isEstimatedModel;
  }

  const nqPrompt = usage?.nextQuestion?.promptTokens ?? 0;
  const nqOutput = usage?.nextQuestion?.outputTokens ?? 0;
  const nqThoughts = usage?.nextQuestion?.thoughtsTokens;
  const nqCandidates = usage?.nextQuestion?.candidatesTokens ?? (nqThoughts !== undefined ? nqOutput - nqThoughts : undefined);
  const nqCallCount = usage?.nextQuestion?.callCount ?? 0;
  const nqModel = usage?.nextQuestion?.model;
  const nqBreakdown = usage?.nextQuestion?.modelBreakdown;

  let nqCostUSD = 0;
  let nqCostINR = 0;
  let nqIsEstimated = false;
  if (nqBreakdown && Object.keys(nqBreakdown).length > 0) {
    let attributedPrompt = 0;
    let attributedOutput = 0;
    for (const [modelName, entry] of Object.entries(nqBreakdown)) {
      attributedPrompt += entry.promptTokens;
      attributedOutput += entry.outputTokens;
      const part = priceModelTokens(entry.promptTokens, entry.outputTokens, modelName, pricing, effectiveDate);
      nqCostUSD += part.costUSD;
      nqCostINR += part.costINR;
      if (part.isEstimatedModel) nqIsEstimated = true;
    }
    const residualPrompt = Math.max(0, nqPrompt - attributedPrompt);
    const residualOutput = Math.max(0, nqOutput - attributedOutput);
    if (residualPrompt > 0 || residualOutput > 0) {
      const residualCost = calculateTokenCost(residualPrompt, residualOutput, pricing);
      nqCostUSD += residualCost.costUSD;
      nqCostINR += residualCost.costINR;
      nqIsEstimated = true;
    }
  } else {
    const nqRes = priceModelTokens(nqPrompt, nqOutput, nqModel, pricing, effectiveDate);
    nqCostUSD = nqRes.costUSD;
    nqCostINR = nqRes.costINR;
    nqIsEstimated = nqRes.isEstimatedModel;
  }

  const textTotalPrompt = evalPrompt + nqPrompt;
  const textTotalOutput = evalOutput + nqOutput;
  const totalThoughts = evalThoughts !== undefined || nqThoughts !== undefined
    ? (evalThoughts ?? 0) + (nqThoughts ?? 0)
    : undefined;
  const totalCandidates = evalCandidates !== undefined || nqCandidates !== undefined
    ? (evalCandidates ?? (evalOutput - (evalThoughts ?? 0))) + (nqCandidates ?? (nqOutput - (nqThoughts ?? 0)))
    : undefined;
  const textCostUSD = evalCostUSD + nqCostUSD;
  const textCostINR = evalCostINR + nqCostINR;
  const textIsEstimated = evalIsEstimated || nqIsEstimated;

  const liveAudio = calculateLiveAudioEstimate(audioConfig, pricing.usdToInr);

  const grandTotalUSD = textCostUSD + liveAudio.totalCostUSD;
  const grandTotalINR = textCostINR + liveAudio.totalCostINR;
  const proposedCeilingINR = 25.0; // Proposed budget ceiling for OI-2 / NFR-16

  return {
    evaluator: {
      promptTokens: evalPrompt,
      outputTokens: evalOutput,
      ...(evalThoughts !== undefined ? { thoughtsTokens: evalThoughts, candidatesTokens: evalCandidates } : {}),
      ...(evalModel ? { model: evalModel } : {}),
      ...(evalBreakdown ? { modelBreakdown: evalBreakdown } : {}),
      isEstimatedModel: evalIsEstimated,
      costUSD: evalCostUSD,
      costINR: evalCostINR,
    },
    nextQuestion: {
      promptTokens: nqPrompt,
      outputTokens: nqOutput,
      callCount: nqCallCount,
      ...(nqThoughts !== undefined ? { thoughtsTokens: nqThoughts, candidatesTokens: nqCandidates } : {}),
      ...(nqModel ? { model: nqModel } : {}),
      ...(nqBreakdown ? { modelBreakdown: nqBreakdown } : {}),
      isEstimatedModel: nqIsEstimated,
      costUSD: nqCostUSD,
      costINR: nqCostINR,
    },
    textTotal: {
      promptTokens: textTotalPrompt,
      outputTokens: textTotalOutput,
      totalTokens: textTotalPrompt + textTotalOutput,
      ...(totalThoughts !== undefined ? { thoughtsTokens: totalThoughts, candidatesTokens: totalCandidates } : {}),
      isEstimatedModel: textIsEstimated,
      costUSD: textCostUSD,
      costINR: textCostINR,
    },
    liveAudioEstimate: liveAudio,
    grandTotalUSD,
    grandTotalINR,
    proposedCeilingINR,
    isWithinProposedCeiling: grandTotalINR <= proposedCeilingINR,
  };
}

function isNonEmptyModelName(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

function isValidModelBreakdown(mb: unknown): boolean {
  if (mb === undefined) return true;
  if (!mb || typeof mb !== 'object' || Array.isArray(mb)) return false;

  for (const [modelKey, entry] of Object.entries(mb as Record<string, unknown>)) {
    if (!isNonEmptyModelName(modelKey)) return false;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
    const e = entry as Record<string, unknown>;
    if (
      typeof e.promptTokens !== 'number' ||
      !Number.isFinite(e.promptTokens) ||
      e.promptTokens < 0 ||
      typeof e.outputTokens !== 'number' ||
      !Number.isFinite(e.outputTokens) ||
      e.outputTokens < 0
    ) {
      return false;
    }
    if (
      e.callCount !== undefined &&
      (typeof e.callCount !== 'number' || !Number.isFinite(e.callCount) || e.callCount < 0)
    ) {
      return false;
    }
  }
  return true;
}

export function isValidStoredUsage(u: unknown): u is StoredFeedbackUsage {
  if (!u || typeof u !== 'object' || Array.isArray(u)) {
    return false;
  }
  const obj = u as Record<string, any>;

  // Top-level token counts must be finite non-negative numbers
  if (
    typeof obj.promptTokens !== 'number' ||
    !Number.isFinite(obj.promptTokens) ||
    obj.promptTokens < 0 ||
    typeof obj.outputTokens !== 'number' ||
    !Number.isFinite(obj.outputTokens) ||
    obj.outputTokens < 0 ||
    typeof obj.totalTokens !== 'number' ||
    !Number.isFinite(obj.totalTokens) ||
    obj.totalTokens < 0
  ) {
    return false;
  }

  // Top-level optional thoughtsTokens and candidatesTokens validation
  if (
    obj.thoughtsTokens !== undefined &&
    (typeof obj.thoughtsTokens !== 'number' || !Number.isFinite(obj.thoughtsTokens) || obj.thoughtsTokens < 0)
  ) {
    return false;
  }
  if (
    obj.candidatesTokens !== undefined &&
    (typeof obj.candidatesTokens !== 'number' || !Number.isFinite(obj.candidatesTokens) || obj.candidatesTokens < 0)
  ) {
    return false;
  }

  // Nested evaluator must be present with valid token counts
  if (
    !obj.evaluator ||
    typeof obj.evaluator !== 'object' ||
    Array.isArray(obj.evaluator) ||
    typeof obj.evaluator.promptTokens !== 'number' ||
    !Number.isFinite(obj.evaluator.promptTokens) ||
    obj.evaluator.promptTokens < 0 ||
    typeof obj.evaluator.outputTokens !== 'number' ||
    !Number.isFinite(obj.evaluator.outputTokens) ||
    obj.evaluator.outputTokens < 0 ||
    typeof obj.evaluator.totalTokens !== 'number' ||
    !Number.isFinite(obj.evaluator.totalTokens) ||
    obj.evaluator.totalTokens < 0
  ) {
    return false;
  }

  // Evaluator optional thoughtsTokens and candidatesTokens validation
  if (
    obj.evaluator.thoughtsTokens !== undefined &&
    (typeof obj.evaluator.thoughtsTokens !== 'number' || !Number.isFinite(obj.evaluator.thoughtsTokens) || obj.evaluator.thoughtsTokens < 0)
  ) {
    return false;
  }
  if (
    obj.evaluator.candidatesTokens !== undefined &&
    (typeof obj.evaluator.candidatesTokens !== 'number' || !Number.isFinite(obj.evaluator.candidatesTokens) || obj.evaluator.candidatesTokens < 0)
  ) {
    return false;
  }
  if (obj.evaluator.model !== undefined && !isNonEmptyModelName(obj.evaluator.model)) {
    return false;
  }
  if (!isValidModelBreakdown(obj.evaluator.modelBreakdown)) {
    return false;
  }

  // Nested nextQuestion must be present with valid token counts and callCount
  if (
    !obj.nextQuestion ||
    typeof obj.nextQuestion !== 'object' ||
    Array.isArray(obj.nextQuestion) ||
    typeof obj.nextQuestion.promptTokens !== 'number' ||
    !Number.isFinite(obj.nextQuestion.promptTokens) ||
    obj.nextQuestion.promptTokens < 0 ||
    typeof obj.nextQuestion.outputTokens !== 'number' ||
    !Number.isFinite(obj.nextQuestion.outputTokens) ||
    obj.nextQuestion.outputTokens < 0 ||
    typeof obj.nextQuestion.totalTokens !== 'number' ||
    !Number.isFinite(obj.nextQuestion.totalTokens) ||
    obj.nextQuestion.totalTokens < 0 ||
    typeof obj.nextQuestion.callCount !== 'number' ||
    !Number.isFinite(obj.nextQuestion.callCount) ||
    obj.nextQuestion.callCount < 0
  ) {
    return false;
  }

  // NextQuestion optional thoughtsTokens and candidatesTokens validation
  if (
    obj.nextQuestion.thoughtsTokens !== undefined &&
    (typeof obj.nextQuestion.thoughtsTokens !== 'number' || !Number.isFinite(obj.nextQuestion.thoughtsTokens) || obj.nextQuestion.thoughtsTokens < 0)
  ) {
    return false;
  }
  if (
    obj.nextQuestion.candidatesTokens !== undefined &&
    (typeof obj.nextQuestion.candidatesTokens !== 'number' || !Number.isFinite(obj.nextQuestion.candidatesTokens) || obj.nextQuestion.candidatesTokens < 0)
  ) {
    return false;
  }
  if (obj.nextQuestion.model !== undefined && !isNonEmptyModelName(obj.nextQuestion.model)) {
    return false;
  }
  if (!isValidModelBreakdown(obj.nextQuestion.modelBreakdown)) {
    return false;
  }

  return true;
}

function accumulateModelBucket(
  buckets: Record<string, ModelTokenBreakdownEntry>,
  modelName: string,
  promptTokens: number,
  outputTokens: number,
  callCount?: number
) {
  const key = modelName.trim();
  const existing = buckets[key] ?? { promptTokens: 0, outputTokens: 0, ...(callCount !== undefined ? { callCount: 0 } : {}) };
  buckets[key] = {
    promptTokens: existing.promptTokens + promptTokens,
    outputTokens: existing.outputTokens + outputTokens,
    ...(callCount !== undefined ? { callCount: (existing.callCount ?? 0) + callCount } : {}),
  };
}

function buildAveragedBreakdown(
  buckets: Record<string, ModelTokenBreakdownEntry>,
  recordCount: number
): Record<string, ModelTokenBreakdownEntry> | undefined {
  const keys = Object.keys(buckets);
  if (keys.length === 0) return undefined;
  const averaged: Record<string, ModelTokenBreakdownEntry> = {};
  for (const key of keys) {
    const entry = buckets[key];
    averaged[key] = {
      promptTokens: entry.promptTokens / recordCount,
      outputTokens: entry.outputTokens / recordCount,
      ...(entry.callCount !== undefined ? { callCount: entry.callCount / recordCount } : {}),
    };
  }
  return averaged;
}

export function aggregateFeedbackUsage(records: Array<{ usage: unknown }>): {
  count: number;
  averageUsage: StoredFeedbackUsage;
  excludedCount: number;
} {
  const validRecords: StoredFeedbackUsage[] = [];
  let excludedCount = 0;

  for (const r of records) {
    if (isValidStoredUsage(r.usage)) {
      validRecords.push(r.usage);
    } else {
      excludedCount++;
    }
  }

  if (validRecords.length === 0) {
    return {
      count: 0,
      averageUsage: {
        promptTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        evaluator: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
        nextQuestion: { promptTokens: 0, outputTokens: 0, totalTokens: 0, callCount: 0 },
      },
      excludedCount,
    };
  }

  const evalModelBuckets: Record<string, ModelTokenBreakdownEntry> = {};
  const nqModelBuckets: Record<string, ModelTokenBreakdownEntry> = {};

  const sum = validRecords.reduce(
    (acc, cur) => {
      acc.evalPrompt += cur.evaluator!.promptTokens;
      acc.evalOutput += cur.evaluator!.outputTokens;
      acc.evalThoughts += cur.evaluator!.thoughtsTokens ?? 0;
      acc.evalCandidates += cur.evaluator!.candidatesTokens ?? (cur.evaluator!.outputTokens - (cur.evaluator!.thoughtsTokens ?? 0));

      if (cur.evaluator!.modelBreakdown && Object.keys(cur.evaluator!.modelBreakdown).length > 0) {
        for (const [m, entry] of Object.entries(cur.evaluator!.modelBreakdown)) {
          accumulateModelBucket(evalModelBuckets, m, entry.promptTokens, entry.outputTokens, entry.callCount);
        }
      } else if (cur.evaluator!.model) {
        accumulateModelBucket(evalModelBuckets, cur.evaluator!.model, cur.evaluator!.promptTokens, cur.evaluator!.outputTokens, 1);
      }

      acc.nqPrompt += cur.nextQuestion!.promptTokens;
      acc.nqOutput += cur.nextQuestion!.outputTokens;
      acc.nqThoughts += cur.nextQuestion!.thoughtsTokens ?? 0;
      acc.nqCandidates += cur.nextQuestion!.candidatesTokens ?? (cur.nextQuestion!.outputTokens - (cur.nextQuestion!.thoughtsTokens ?? 0));
      acc.nqCalls += cur.nextQuestion!.callCount;

      if (cur.nextQuestion!.modelBreakdown && Object.keys(cur.nextQuestion!.modelBreakdown).length > 0) {
        for (const [m, entry] of Object.entries(cur.nextQuestion!.modelBreakdown)) {
          accumulateModelBucket(nqModelBuckets, m, entry.promptTokens, entry.outputTokens, entry.callCount);
        }
      } else if (cur.nextQuestion!.model) {
        accumulateModelBucket(nqModelBuckets, cur.nextQuestion!.model, cur.nextQuestion!.promptTokens, cur.nextQuestion!.outputTokens, cur.nextQuestion!.callCount);
      }

      if (cur.evaluator?.thoughtsTokens !== undefined || cur.nextQuestion?.thoughtsTokens !== undefined || cur.thoughtsTokens !== undefined) {
        acc.hasThoughts = true;
      }
      return acc;
    },
    {
      evalPrompt: 0,
      evalOutput: 0,
      evalThoughts: 0,
      evalCandidates: 0,
      nqPrompt: 0,
      nqOutput: 0,
      nqThoughts: 0,
      nqCandidates: 0,
      nqCalls: 0,
      hasThoughts: false,
    }
  );

  const n = validRecords.length;
  const avgEvalPrompt = Math.round(sum.evalPrompt / n);
  const avgEvalOutput = Math.round(sum.evalOutput / n);
  const avgEvalThoughts = Math.round(sum.evalThoughts / n);
  const avgEvalCandidates = Math.round(sum.evalCandidates / n);

  const avgNqPrompt = Math.round(sum.nqPrompt / n);
  const avgNqOutput = Math.round(sum.nqOutput / n);
  const avgNqThoughts = Math.round(sum.nqThoughts / n);
  const avgNqCandidates = Math.round(sum.nqCandidates / n);
  const avgNqCalls = Math.round((sum.nqCalls / n) * 10) / 10;

  const avgEvalBreakdown = buildAveragedBreakdown(evalModelBuckets, n);
  const avgNqBreakdown = buildAveragedBreakdown(nqModelBuckets, n);
  const evalSingleModel = avgEvalBreakdown && Object.keys(avgEvalBreakdown).length === 1 ? Object.keys(avgEvalBreakdown)[0] : undefined;
  const nqSingleModel = avgNqBreakdown && Object.keys(avgNqBreakdown).length === 1 ? Object.keys(avgNqBreakdown)[0] : undefined;

  const totalPrompt = avgEvalPrompt + avgNqPrompt;
  const totalOutput = avgEvalOutput + avgNqOutput;
  const totalThoughts = avgEvalThoughts + avgNqThoughts;
  const totalCandidates = avgEvalCandidates + avgNqCandidates;

  return {
    count: n,
    averageUsage: {
      promptTokens: totalPrompt,
      outputTokens: totalOutput,
      totalTokens: totalPrompt + totalOutput,
      ...(sum.hasThoughts ? { thoughtsTokens: totalThoughts, candidatesTokens: totalCandidates } : {}),
      evaluator: {
        promptTokens: avgEvalPrompt,
        outputTokens: avgEvalOutput,
        totalTokens: avgEvalPrompt + avgEvalOutput,
        ...(sum.hasThoughts ? { thoughtsTokens: avgEvalThoughts, candidatesTokens: avgEvalCandidates } : {}),
        ...(evalSingleModel ? { model: evalSingleModel } : {}),
        ...(avgEvalBreakdown ? { modelBreakdown: avgEvalBreakdown } : {}),
      },
      nextQuestion: {
        promptTokens: avgNqPrompt,
        outputTokens: avgNqOutput,
        totalTokens: avgNqPrompt + avgNqOutput,
        callCount: Math.round(avgNqCalls),
        ...(sum.hasThoughts ? { thoughtsTokens: avgNqThoughts, candidatesTokens: avgNqCandidates } : {}),
        ...(nqSingleModel ? { model: nqSingleModel } : {}),
        ...(avgNqBreakdown ? { modelBreakdown: avgNqBreakdown } : {}),
      },
    },
    excludedCount,
  };
}

export function parseArgs(args: string[] = process.argv.slice(2)): { limit?: number; simulate?: boolean } {
  const result: { limit?: number; simulate?: boolean } = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--limit' && i + 1 < args.length) {
      const parsed = parseInt(args[i + 1], 10);
      if (!Number.isNaN(parsed) && parsed > 0) {
        result.limit = parsed;
        i++;
      } else {
        throw new Error(`Invalid --limit value: "${args[i + 1]}". Must be a positive integer.`);
      }
    } else if (arg.startsWith('--limit=')) {
      const val = arg.split('=')[1];
      const parsed = parseInt(val, 10);
      if (!Number.isNaN(parsed) && parsed > 0) {
        result.limit = parsed;
      } else {
        throw new Error(`Invalid --limit value: "${val}". Must be a positive integer.`);
      }
    } else if (arg === '--simulate') {
      result.simulate = true;
    }
  }
  return result;
}

// ── CLI Main ──────────────────────────────────────────────────────────────────

async function main() {
  const args = parseArgs();
  const pricing = resolvePricingConfig();
  const audioConfig = DEFAULT_LIVE_AUDIO_CONFIG;

  console.log('═'.repeat(80));
  console.log('  AI INTERVIEWER — GEMINI COST PER INTERVIEW (NFR-16 / S-8)');
  console.log('═'.repeat(80));
  console.log(`Configured Text Model : ${pricing.model}`);
  console.log(`Effective Pricing Date: ${pricing.effectiveDate ?? formatUtcDate(new Date())} (tier: ${pricing.pricingTier ?? 'standard'})`);
  console.log(`Rates Source          : Official Published Rate Card (https://ai.google.dev/gemini-api/docs/pricing)`);
  console.log(`Prompt / Output Rate  : $${pricing.inputCostPer1M.toFixed(2)} / $${pricing.outputCostPer1M.toFixed(2)} per 1M tokens`);
  console.log(`USD to INR Exchange   : ₹${pricing.usdToInr.toFixed(2)}`);
  if (args.limit) {
    console.log(`Record Fetch Limit    : ${args.limit} completed sessions`);
  }
  console.log('─'.repeat(80));

  let records: Array<{ usage: unknown }> = [];
  let dbQueried = false;

  if (args.simulate) {
    console.log(`Mode                  : Explicit --simulate flag requested.`);
  } else if (!process.env.DATABASE_URL) {
    console.error(`[Error]: DATABASE_URL is not set. Run with --simulate to view modeled benchmark estimates, or configure DATABASE_URL.`);
    process.exit(1);
  } else {
    try {
      const { default: prisma } = await import('../src/db');
      records = await prisma.feedback.findMany({
        where: {
          status: 'ready',
          session: { status: 'ENDED' },
          usage: { not: Prisma.JsonNullValueFilter.AnyNull },
        },
        select: { usage: true },
        orderBy: { createdAt: 'desc' },
        ...(args.limit ? { take: args.limit } : {}),
      });
      dbQueried = true;
    } catch (err) {
      console.error(`[Database query error]: Failed to query feedback usage records: ${(err as Error).message}`);
      process.exit(1);
    }
  }

  const { count, averageUsage, excludedCount } = aggregateFeedbackUsage(records);

  let usageToReport: StoredFeedbackUsage;
  let isMeasured: boolean;

  if (dbQueried && count > 0) {
    isMeasured = true;
    usageToReport = averageUsage;
    const isTestDb = Boolean(
      process.env.DATABASE_URL?.includes('test') ||
      process.env.NODE_ENV === 'test'
    );
    const sourceLabel = isTestDb ? '[MEASURED TEST DATABASE DATA]' : '[MEASURED DATABASE DATA]';
    console.log(`Source                : ${sourceLabel} Based on ${count} completed interview records`);
    if (excludedCount > 0) {
      console.log(`                        (${excludedCount} records excluded due to incomplete or malformed usage structures)`);
    }
  } else {
    isMeasured = false;
    if (dbQueried) {
      console.log(`Source                : [DATABASE QUERY: 0 ELIGIBLE RECORDS] Database query succeeded, but 0 eligible completed`);
      console.log(`                        interview records with usage were found.`);
      console.log(`Fallback Mode         : [MODELED ESTIMATE] Displaying modeled token usage from benchmark fixtures`);
      console.log(`                        (modeled estimates are not measured from database records).`);
    } else {
      console.log(`Source                : [EXPLICIT SIMULATION MODE] --simulate flag requested.`);
      console.log(`                        Displaying modeled token usage from benchmark fixtures.`);
    }

    // Benchmark simulation default (modeled on representative 4-question session + evaluator)
    usageToReport = {
      promptTokens: 3250,
      outputTokens: 810,
      totalTokens: 4060,
      evaluator: {
        promptTokens: 1450,
        outputTokens: 510,
        totalTokens: 1960,
      },
      nextQuestion: {
        promptTokens: 1800,
        outputTokens: 300,
        totalTokens: 2100,
        callCount: 4,
      },
    };
  }

  const cost = calculateInterviewCost(usageToReport, pricing, audioConfig);

  console.log('\n' + '─'.repeat(80));
  console.log(`1. LLM TEXT TOKENS PER INTERVIEW ${isMeasured ? '(Actual Measured Averages)' : '(Modeled Estimate)'}`);
  console.log('─'.repeat(80));
  const evalThoughtsStr = usageToReport.evaluator?.thoughtsTokens && usageToReport.evaluator.thoughtsTokens > 0
    ? ` [incl. ${usageToReport.evaluator.thoughtsTokens.toLocaleString()} thinking tok]`
    : '';
  console.log(`  • Evaluation (evaluateTranscript)   : ${usageToReport.evaluator?.promptTokens.toLocaleString()} in, ${usageToReport.evaluator?.outputTokens.toLocaleString()} out${evalThoughtsStr}`);
  console.log(`      Cost : $${cost.evaluator.costUSD.toFixed(6)}  (₹${cost.evaluator.costINR.toFixed(4)})`);

  const nqThoughtsStr = usageToReport.nextQuestion?.thoughtsTokens && usageToReport.nextQuestion.thoughtsTokens > 0
    ? ` [incl. ${usageToReport.nextQuestion.thoughtsTokens.toLocaleString()} thinking tok]`
    : '';
  console.log(`  • Next-Question (${usageToReport.nextQuestion?.callCount ?? 0} calls/interview) : ${usageToReport.nextQuestion?.promptTokens.toLocaleString()} in, ${usageToReport.nextQuestion?.outputTokens.toLocaleString()} out${nqThoughtsStr}`);
  console.log(`      Cost : $${cost.nextQuestion.costUSD.toFixed(6)}  (₹${cost.nextQuestion.costINR.toFixed(4)})`);
  console.log(`  ──────────────────────────────────────────────────────────────────────────────`);
  console.log(`  Subtotal LLM Text Cost              : $${cost.textTotal.costUSD.toFixed(6)}  (₹${cost.textTotal.costINR.toFixed(4)})`);
  if (cost.textTotal.isEstimatedModel) {
    console.log(`  Note                                : [ESTIMATED MODEL ATTRIBUTION] Legacy/unattributed records priced at ${pricing.model}.`);
  }

  console.log('\n' + '─'.repeat(80));
  console.log('2. PROJECTED 15-MINUTE GEMINI LIVE AUDIO (gemini-3.8-live)');
  console.log('   [UNVERIFIED AS FIXED CHARGE — PROJECTED FROM PUBLISHED TOKEN RATES]');
  console.log('   Rate card: $3.00/1M audio input, $12.00/1M audio output (https://ai.google.dev/pricing)');
  console.log('─'.repeat(80));
  console.log(`  • Candidate speech (~${audioConfig.candidateMinutes} min input)     : ~${cost.liveAudioEstimate.candidateAudioTokens.toLocaleString()} audio tok -> $${cost.liveAudioEstimate.candidateCostUSD.toFixed(4)} (₹${(cost.liveAudioEstimate.candidateCostUSD * pricing.usdToInr).toFixed(2)})`);
  console.log(`  • Interviewer speech (~${audioConfig.interviewerMinutes} min output)   : ~${cost.liveAudioEstimate.interviewerAudioTokens.toLocaleString()} audio tok -> $${cost.liveAudioEstimate.interviewerCostUSD.toFixed(4)} (₹${(cost.liveAudioEstimate.interviewerCostUSD * pricing.usdToInr).toFixed(2)})`);
  console.log(`  ──────────────────────────────────────────────────────────────────────────────`);
  console.log(`  Subtotal Projected Audio Cost       : $${cost.liveAudioEstimate.totalCostUSD.toFixed(4)}  (₹${cost.liveAudioEstimate.totalCostINR.toFixed(2)})`);

  console.log('\n' + '─'.repeat(80));
  console.log('3. COMBINED COST SUMMARY PER COMPLETED INTERVIEW');
  console.log('─'.repeat(80));
  console.log(`  Text & Evaluation Cost              : ₹${cost.textTotal.costINR.toFixed(2)}  ($${cost.textTotal.costUSD.toFixed(4)})`);
  console.log(`  Projected 15-min Live Audio Cost    : ₹${cost.liveAudioEstimate.totalCostINR.toFixed(2)}  ($${cost.liveAudioEstimate.totalCostUSD.toFixed(4)})`);
  console.log(`  ──────────────────────────────────────────────────────────────────────────────`);
  console.log(`  Total Estimated Cost per Interview  : ₹${cost.grandTotalINR.toFixed(2)}  ($${cost.grandTotalUSD.toFixed(4)})`);

  console.log('\n' + '─'.repeat(80));
  console.log('4. PROPOSED PER-SESSION BUDGET CEILING (OI-2 / NFR-16)');
  console.log('─'.repeat(80));
  console.log(`  Proposed Funding Ceiling            : ₹${cost.proposedCeilingINR.toFixed(2)} per interview`);
  console.log(`  Headroom Buffer                     : ~${Math.round(((cost.proposedCeilingINR - cost.grandTotalINR) / cost.grandTotalINR) * 100)}% above standard 15-min session`);
  console.log(`  Status vs Ceiling                   : ${cost.isWithinProposedCeiling ? '✅ Within proposed ceiling' : '❌ Exceeds ceiling'}`);
  console.log(`  Note                                : Operational budget target; not an enforced programmatic cutoff.`);
  console.log('═'.repeat(80) + '\n');
}

if (import.meta.main) {
  main()
    .catch((err) => {
      console.error(`Fatal: ${(err as Error).message}`);
      process.exit(1);
    })
    .finally(async () => {
      try {
        const { default: prisma } = await import('../src/db');
        await prisma.$disconnect();
      } catch {}
    });
}
