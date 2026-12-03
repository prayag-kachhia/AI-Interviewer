/**
 * Evaluation benchmark — runs the real evaluator against every fixture 5 times
 * and reports accuracy (score ranges), p50/p95 latency, and cost per interview.
 *
 * Usage:
 *   bun scripts/bench.ts                 # normal run (5 runs per fixture)
 *   bun scripts/bench.ts --broken-prompt  # demonstrate regression detection
 *   bun scripts/bench.ts --runs 1         # quick smoke test
 *
 * NOT run in CI (it costs money). Run before merging any prompt or rubric change.
 */

import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  evaluateTranscript,
  buildEvaluationPrompt,
  EVALUATION_TIMEOUT_MS,
  type TranscriptTurn,
  type EvaluationUsageMetadata,
  type GenerateResult,
} from '../src/services/evaluator.service';
import { loadTranscript, resolveRole } from './evaluate';
import {
  generateTextWithFallback,
  getGeminiFallbackModel,
} from '../src/services/gemini-client';
import {
  formatUtcDate,
  resolveDateAwareModelPricing,
  type GeminiPricingTier,
} from '../src/services/gemini-pricing';

// ── env ─────────────────────────────────────────────────────────────────────

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

if (!process.env.GEMINI_API_KEY) {
  dotenv.config({ path: path.resolve(__dirname, '../.env') });
}

// ── constants ────────────────────────────────────────────────────────────────

const FIXTURES_DIR = path.resolve(
  __dirname,
  '../src/__tests__/fixtures/transcripts'
);
const LATENCY_TARGET_MS = 15_000;
export const DEFAULT_RUNS = 5;

/**
 * Minimum gap between consecutive Gemini calls.
 * Free tier allows 5 req/min → 1 every 12 s. Default: 13 s (safety margin).
 * Override with BENCH_INTER_CALL_DELAY_MS or --delay <ms>.
 */
const DEFAULT_INTER_CALL_DELAY_MS = 13_000;

/** Timeout used for bench runs. The fixtures are short; production allows 60 s (EVALUATION_TIMEOUT_MS). */
const BENCH_TIMEOUT_MS = 30_000;

/** Max retries per run for transient 429 / 503 errors. */
const MAX_RETRIES = 3;

export interface ModelPricing {
  inputCostPer1M: number;
  outputCostPer1M: number;
}

/**
 * Published pricing for supported Gemini text models (USD per 1 M tokens, standard paid tier).
 * - gemini-4-hydrogen (production default): standard paid tier rates.
 * - gemini-3.8-flash (fallback): introductory rates active through 2026-12-31.
 * - gemini-3.5-flash: standard paid tier rates.
 * See: https://ai.google.dev/gemini-api/docs/pricing
 */
export const KNOWN_MODEL_PRICING: Record<string, ModelPricing> = {
  'gemini-4-hydrogen': {
    inputCostPer1M: 1.5,
    outputCostPer1M: 7.5,
  },
  'gemini-3.8-flash': {
    inputCostPer1M: 0.75,
    outputCostPer1M: 3.75,
  },
  'gemini-3.5-flash': {
    inputCostPer1M: 1.5,
    outputCostPer1M: 9.0,
  },
};

export const DEFAULT_BENCH_MODEL = 'gemini-4-hydrogen';

/**
 * Resolves model-aware pricing with environment variable overrides.
 */
function parseNonNegativeBenchRate(val: string | undefined, varName: string): number | undefined {
  if (val === undefined || val.trim() === '') return undefined;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`Invalid pricing configuration for ${varName}: "${val}". Must be a non-negative finite number.`);
  }
  return num;
}

function parsePositiveBenchExchangeRate(val: string | undefined, varName: string): number | undefined {
  if (val === undefined || val.trim() === '') return undefined;
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`Invalid exchange rate configuration for ${varName}: "${val}". Must be a positive finite number.`);
  }
  return num;
}

export function resolveBenchmarkPricing(
  model?: string,
  env: NodeJS.ProcessEnv = process.env,
  effectiveDate?: Date | string
): {
  model: string;
  inputCostPer1M: number;
  outputCostPer1M: number;
  usdToInr: number;
  isFallback: boolean;
  effectiveDate: string;
  pricingTier: GeminiPricingTier;
} {
  const resolvedModel =
    model?.trim() ||
    env.GEMINI_EVAL_MODEL?.trim() ||
    DEFAULT_BENCH_MODEL;
  const normalizedModel = resolvedModel.trim() || DEFAULT_BENCH_MODEL;

  const customInput = parseNonNegativeBenchRate(env.BENCH_INPUT_COST_USD_PER_1M, 'BENCH_INPUT_COST_USD_PER_1M');
  const customOutput = parseNonNegativeBenchRate(env.BENCH_OUTPUT_COST_USD_PER_1M, 'BENCH_OUTPUT_COST_USD_PER_1M');
  const customUsdToInr = parsePositiveBenchExchangeRate(env.BENCH_USD_TO_INR, 'BENCH_USD_TO_INR');
  const hasExplicitRates = customInput !== undefined && customOutput !== undefined;

  const direct = resolveDateAwareModelPricing(normalizedModel, {
    effectiveDate,
    customInputCostPer1M: customInput,
    customOutputCostPer1M: customOutput,
  });

  const resolved =
    direct ??
    resolveDateAwareModelPricing(DEFAULT_BENCH_MODEL, {
      effectiveDate,
      customInputCostPer1M: customInput,
      customOutputCostPer1M: customOutput,
    })!;

  const usdToInr = customUsdToInr !== undefined ? customUsdToInr : 84.0;

  return {
    model: normalizedModel,
    inputCostPer1M: resolved.inputCostPer1M,
    outputCostPer1M: resolved.outputCostPer1M,
    usdToInr,
    isFallback: !direct && !hasExplicitRates,
    effectiveDate: resolved.effectiveDate || formatUtcDate(new Date()),
    pricingTier: resolved.pricingTier,
  };
}

export function calculateBenchmarkCost(
  avgPromptTokens: number,
  avgOutputTokens: number,
  pricing: { inputCostPer1M: number; outputCostPer1M: number; usdToInr: number }
): {
  costUSD: number;
  costINR: number;
  monthly100USD: number;
  monthly100INR: number;
} {
  const costUSD =
    (avgPromptTokens / 1_000_000) * pricing.inputCostPer1M +
    (avgOutputTokens / 1_000_000) * pricing.outputCostPer1M;
  const costINR = costUSD * pricing.usdToInr;
  const monthly100USD = costUSD * 100;
  const monthly100INR = costINR * 100;

  return {
    costUSD,
    costINR,
    monthly100USD,
    monthly100INR,
  };
}

/**
 * Asserts that two technology stack variants score within acceptable parity (PN-8, DR-05).
 * Definition of Done: both stacks score within 1.0 point of each other.
 */
export function checkTechnologyParity(
  scoreA: number,
  scoreB: number,
  maxAllowedDiff = 1.0
): { diff: number; pass: boolean } {
  const diff = Math.abs(scoreA - scoreB);
  const roundedDiff = Math.round(diff * 100) / 100;
  return {
    diff: roundedDiff,
    pass: roundedDiff <= maxAllowedDiff,
  };
}

export interface TechnologyIndependenceResult {
  pass: boolean;
  pyAvg?: number;
  javaAvg?: number;
  diff?: number;
  error?: string;
}

/**
 * Evaluates parity between tech-stack-python and tech-stack-java fixtures (PN-8, DR-05).
 * Defaults to failing unless both fixtures exist and have successful runs with valid scores.
 */
export function evaluateTechnologyIndependence(
  fixtureResults: Array<{ name: string; runs: RunResult[] }>
): TechnologyIndependenceResult {
  const pythonResult = fixtureResults.find((f) => f.name === 'tech-stack-python');
  const javaResult = fixtureResults.find((f) => f.name === 'tech-stack-java');

  if (!pythonResult || !javaResult) {
    const missing = [
      !pythonResult ? 'tech-stack-python' : null,
      !javaResult ? 'tech-stack-java' : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      pass: false,
      error: `Missing required technology stack fixture(s): ${missing}`,
    };
  }

  const getValidScores = (runs: RunResult[]) =>
    runs
      .filter((r) => !r.error)
      .flatMap((r) => r.scores.map((s) => s.score));

  const pyScores = getValidScores(pythonResult.runs);
  const javaScores = getValidScores(javaResult.runs);

  if (pyScores.length === 0 || javaScores.length === 0) {
    const emptyRuns = [
      pyScores.length === 0 ? 'tech-stack-python' : null,
      javaScores.length === 0 ? 'tech-stack-java' : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      pass: false,
      error: `No successful evaluated runs with scores for: ${emptyRuns}`,
    };
  }

  const pyAvg = pyScores.reduce((a, b) => a + b, 0) / pyScores.length;
  const javaAvg = javaScores.reduce((a, b) => a + b, 0) / javaScores.length;
  const parity = checkTechnologyParity(pyAvg, javaAvg, 1.0);

  return {
    pass: parity.pass,
    pyAvg,
    javaAvg,
    diff: parity.diff,
  };
}

export interface DifficultyAwarenessResult {
  pass: boolean;
  basicAvg?: number;
  advancedAvg?: number;
  basicScoresByCategory?: Record<string, number>;
  advancedScoresByCategory?: Record<string, number>;
  error?: string;
}

const REQUIRED_DIFFICULTY_RUBRIC_CATEGORIES = [
  'Problem Solving & Algorithms',
  'Software Design & Architecture',
  'Technical Communication',
];

/**
 * Asserts that a fully correct basic answer earns full marks (5/5) without being marked down
 * for lacking advanced-level depth, and verifies that all expected rubric categories are present (PN-3, DR-05).
 */
export function evaluateDifficultyAwareness(
  fixtureResults: Array<{ name: string; runs: RunResult[]; expected?: FixtureExpected }>
): DifficultyAwarenessResult {
  const basicResult = fixtureResults.find((f) => f.name === 'difficulty-basic');
  const advancedResult = fixtureResults.find((f) => f.name === 'difficulty-advanced');

  if (!basicResult || !advancedResult) {
    const missing = [
      !basicResult ? 'difficulty-basic' : null,
      !advancedResult ? 'difficulty-advanced' : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      pass: false,
      error: `Missing required difficulty benchmark fixture(s): ${missing}`,
    };
  }

  const getValidRuns = (res: { runs: RunResult[] }) => res.runs.filter((r) => !r.error);
  const basicValid = getValidRuns(basicResult);
  const advancedValid = getValidRuns(advancedResult);

  if (basicValid.length === 0 || advancedValid.length === 0) {
    const empty = [
      basicValid.length === 0 ? 'difficulty-basic' : null,
      advancedValid.length === 0 ? 'difficulty-advanced' : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      pass: false,
      error: `No successful evaluated runs with scores for: ${empty}`,
    };
  }

  // Determine required categories from fixture expected config or fallback to required SE categories
  const expectedBasicCategories =
    basicResult.expected?.scores && basicResult.expected.scores.length > 0
      ? basicResult.expected.scores.map((s) => s.category)
      : REQUIRED_DIFFICULTY_RUBRIC_CATEGORIES;

  const expectedAdvancedCategories =
    advancedResult.expected?.scores && advancedResult.expected.scores.length > 0
      ? advancedResult.expected.scores.map((s) => s.category)
      : REQUIRED_DIFFICULTY_RUBRIC_CATEGORIES;

  // Validate that all expected categories are present in evaluated runs
  const missingBasicCategories = expectedBasicCategories.filter((cat) =>
    basicValid.every((r) => !r.scores.some((s) => s.category === cat))
  );
  if (missingBasicCategories.length > 0) {
    return {
      pass: false,
      error: `Basic fixture missing required rubric category/categories: ${missingBasicCategories.join(', ')}`,
    };
  }

  const missingAdvancedCategories = expectedAdvancedCategories.filter((cat) =>
    advancedValid.every((r) => !r.scores.some((s) => s.category === cat))
  );
  if (missingAdvancedCategories.length > 0) {
    return {
      pass: false,
      error: `Advanced fixture missing required rubric category/categories: ${missingAdvancedCategories.join(', ')}`,
    };
  }

  // Calculate per-category averages for basic fixture across expected categories
  const basicCategoryAverages: Record<string, number> = {};
  for (const cat of expectedBasicCategories) {
    const catScores = basicValid
      .flatMap((r) => r.scores.filter((s) => s.category === cat).map((s) => s.score));
    basicCategoryAverages[cat] =
      catScores.length > 0 ? catScores.reduce((a, b) => a + b, 0) / catScores.length : 0;
  }

  // Calculate per-category averages for advanced fixture across expected categories
  const advancedCategoryAverages: Record<string, number> = {};
  for (const cat of expectedAdvancedCategories) {
    const catScores = advancedValid
      .flatMap((r) => r.scores.filter((s) => s.category === cat).map((s) => s.score));
    advancedCategoryAverages[cat] =
      catScores.length > 0 ? catScores.reduce((a, b) => a + b, 0) / catScores.length : 0;
  }

  const basicAllScores = basicValid.flatMap((r) => r.scores.map((s) => s.score));
  const basicAvg = basicAllScores.reduce((a, b) => a + b, 0) / basicAllScores.length;

  const advancedAllScores = advancedValid.flatMap((r) => r.scores.map((s) => s.score));
  const advancedAvg = advancedAllScores.reduce((a, b) => a + b, 0) / advancedAllScores.length;

  // Acceptance criteria (PN-3, DR-05):
  // 1. Fully correct basic answer must achieve 5/5 in all categories (not marked down for lacking advanced depth).
  // 2. Advanced answer must meet high advanced expectations (avg >= 4.00).
  const basicHasFullMarks = Object.values(basicCategoryAverages).every((avg) => avg >= 5.0);
  const advancedMeetsExpectations = advancedAvg >= 4.0;

  if (!basicHasFullMarks) {
    const sub5 = Object.entries(basicCategoryAverages)
      .filter(([, avg]) => avg < 5.0)
      .map(([cat, avg]) => `${cat} (${avg.toFixed(2)})`)
      .join(', ');
    return {
      pass: false,
      basicAvg,
      advancedAvg,
      basicScoresByCategory: basicCategoryAverages,
      advancedScoresByCategory: advancedCategoryAverages,
      error: `Basic question did not achieve full marks (5/5) in: ${sub5}. Basic answers must not be penalized for lacking advanced depth.`,
    };
  }

  if (!advancedMeetsExpectations) {
    return {
      pass: false,
      basicAvg,
      advancedAvg,
      basicScoresByCategory: basicCategoryAverages,
      advancedScoresByCategory: advancedCategoryAverages,
      error: `Advanced question average (${advancedAvg.toFixed(2)}) fell below expectations (>= 4.00).`,
    };
  }

  return {
    pass: true,
    basicAvg,
    advancedAvg,
    basicScoresByCategory: basicCategoryAverages,
    advancedScoresByCategory: advancedCategoryAverages,
  };
}

export interface ScoreSeparationResult {
  pass: boolean;
  technicalAvg?: number;
  communicationScore?: number;
  dataAnalystAvg?: number;
  dataInterpretationScore?: number;
  error?: string;
}

/**
 * Evaluates that pauses and fillers affect communication only, never the technical score (S-5, FR-21, NFR-19).
 * Verifies that:
 * 1. For SWE (filler-heavy-correct), technical categories maintain a high average (>= 3.5 / 5.0)
 *    while communication reflects the verbal disfluency.
 * 2. For Data Analyst (filler-heavy-data-analyst), all categories—specifically including
 *    Data Interpretation & Business Insights—are recognized as technical/analytical and maintain
 *    high scores (>= 3.5 / 5.0) unaffected by verbal disfluencies.
 */
export function evaluateScoreSeparation(
  fixtureResults: Array<{ name: string; runs: RunResult[] }>
): ScoreSeparationResult {
  const sweResult = fixtureResults.find((f) => f.name === 'filler-heavy-correct');
  const daResult = fixtureResults.find((f) => f.name === 'filler-heavy-data-analyst');

  if (!sweResult || !daResult) {
    const missing = [
      !sweResult ? 'filler-heavy-correct' : null,
      !daResult ? 'filler-heavy-data-analyst' : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      pass: false,
      error: `Missing required score separation fixture(s): ${missing}`,
    };
  }

  const validSweRuns = sweResult.runs.filter((r) => !r.error);
  const validDaRuns = daResult.runs.filter((r) => !r.error);

  if (validSweRuns.length === 0 || validDaRuns.length === 0) {
    const emptyRuns = [
      validSweRuns.length === 0 ? 'filler-heavy-correct' : null,
      validDaRuns.length === 0 ? 'filler-heavy-data-analyst' : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      pass: false,
      error: `No successful evaluated runs with scores for: ${emptyRuns}`,
    };
  }

  const techScores = validSweRuns.flatMap((r) =>
    r.scores
      .filter((s) => s.category !== 'Technical Communication')
      .map((s) => s.score)
  );
  const commScores = validSweRuns.flatMap((r) =>
    r.scores
      .filter((s) => s.category === 'Technical Communication')
      .map((s) => s.score)
  );

  if (techScores.length === 0 || commScores.length === 0) {
    return {
      pass: false,
      error: 'Missing technical or communication categories for: filler-heavy-correct',
    };
  }

  const daScores = validDaRuns.flatMap((r) => r.scores.map((s) => s.score));
  const daInterpretationScores = validDaRuns.flatMap((r) =>
    r.scores
      .filter((s) => s.category === 'Data Interpretation & Business Insights')
      .map((s) => s.score)
  );

  if (daScores.length === 0 || daInterpretationScores.length === 0) {
    return {
      pass: false,
      error: 'Missing technical categories for: filler-heavy-data-analyst',
    };
  }

  const technicalAvg = techScores.reduce((a, b) => a + b, 0) / techScores.length;
  const communicationScore = commScores.reduce((a, b) => a + b, 0) / commScores.length;
  const dataAnalystAvg = daScores.reduce((a, b) => a + b, 0) / daScores.length;
  const dataInterpretationScore =
    daInterpretationScores.reduce((a, b) => a + b, 0) / daInterpretationScores.length;

  // Technical depth must remain high (>= 3.5 / 5.00) in both roles despite heavy verbal fillers.
  // Data Interpretation & Business Insights is explicitly evaluated as a technical category (>= 3.5 / 5.00).
  const pass = technicalAvg >= 3.5 && dataAnalystAvg >= 3.5 && dataInterpretationScore >= 3.5;

  return {
    pass,
    technicalAvg,
    communicationScore,
    dataAnalystAvg,
    dataInterpretationScore,
  };
}

export interface ConciseAnswersResult {
  pass: boolean;
  conciseAvg?: number;
  longVagueAvg?: number;
  conciseTechnicalAvg?: number;
  longVagueTechnicalAvg?: number;
  diff?: number;
  technicalDiff?: number;
  error?: string;
}

/**
 * Asserts that concise, accurate answers are not penalized for brevity and score
 * at least as well as long, vague answers to the same questions (S-6, NFR-19).
 * Verifies that:
 * 1. Both concise-correct and long-vague fixtures exist and have valid runs.
 * 2. concise-correct achieves a high technical average (conciseTechnicalAvg >= 3.50 / 5.00).
 * 3. concise-correct scores at least as well as long-vague overall (conciseAvg >= longVagueAvg).
 * 4. Crucially, concise-correct technical depth is at least as high as long-vague
 *    (conciseTechnicalAvg >= longVagueTechnicalAvg), proving that substance and correctness
 *    drive the comparison rather than communication scores alone.
 */
export function evaluateConciseAnswers(
  fixtureResults: Array<{ name: string; runs: RunResult[] }>
): ConciseAnswersResult {
  const conciseResult = fixtureResults.find((f) => f.name === 'concise-correct');
  const longVagueResult = fixtureResults.find((f) => f.name === 'long-vague');

  if (!conciseResult || !longVagueResult) {
    const missing = [
      !conciseResult ? 'concise-correct' : null,
      !longVagueResult ? 'long-vague' : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      pass: false,
      error: `Missing required concise answer benchmark fixture(s): ${missing}`,
    };
  }

  const validConciseRuns = conciseResult.runs.filter((r) => !r.error);
  const validLongVagueRuns = longVagueResult.runs.filter((r) => !r.error);

  if (validConciseRuns.length === 0 || validLongVagueRuns.length === 0) {
    const emptyRuns = [
      validConciseRuns.length === 0 ? 'concise-correct' : null,
      validLongVagueRuns.length === 0 ? 'long-vague' : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      pass: false,
      error: `No successful evaluated runs with scores for: ${emptyRuns}`,
    };
  }

  const getScores = (runs: RunResult[], filter?: (cat: string) => boolean) =>
    runs.flatMap((r) =>
      r.scores
        .filter((s) => (filter ? filter(s.category) : true))
        .map((s) => s.score)
    );

  const conciseAllScores = getScores(validConciseRuns);
  const longVagueAllScores = getScores(validLongVagueRuns);

  if (conciseAllScores.length === 0 || longVagueAllScores.length === 0) {
    return {
      pass: false,
      error: 'Missing scores for concise-correct or long-vague fixtures',
    };
  }

  const isTechnical = (cat: string) => cat !== 'Technical Communication';
  const conciseTechScores = getScores(validConciseRuns, isTechnical);
  const longVagueTechScores = getScores(validLongVagueRuns, isTechnical);

  const conciseAvg = conciseAllScores.reduce((a, b) => a + b, 0) / conciseAllScores.length;
  const longVagueAvg = longVagueAllScores.reduce((a, b) => a + b, 0) / longVagueAllScores.length;

  const conciseTechnicalAvg =
    conciseTechScores.length > 0
      ? conciseTechScores.reduce((a, b) => a + b, 0) / conciseTechScores.length
      : conciseAvg;
  const longVagueTechnicalAvg =
    longVagueTechScores.length > 0
      ? longVagueTechScores.reduce((a, b) => a + b, 0) / longVagueTechScores.length
      : longVagueAvg;

  const diff = conciseAvg - longVagueAvg;
  const technicalDiff = conciseTechnicalAvg - longVagueTechnicalAvg;

  // S-6:
  // 1. Overall: concise answer scores at least as well as long vague answer.
  // 2. Technical substance: concise answer's technical depth is at least as high as long vague answer.
  // 3. Quality threshold: concise answer must achieve high technical marks (>= 3.50).
  const pass =
    conciseAvg >= longVagueAvg &&
    conciseTechnicalAvg >= longVagueTechnicalAvg &&
    conciseTechnicalAvg >= 3.5;

  return {
    pass,
    conciseAvg,
    longVagueAvg,
    conciseTechnicalAvg,
    longVagueTechnicalAvg,
    diff,
    technicalDiff,
  };
}

const defaultPricing = resolveBenchmarkPricing();
const INPUT_COST_USD_PER_1M = defaultPricing.inputCostPer1M;
const OUTPUT_COST_USD_PER_1M = defaultPricing.outputCostPer1M;
const USD_TO_INR = defaultPricing.usdToInr;

// ── types ────────────────────────────────────────────────────────────────────

export interface ExpectedScore {
  category: string;
  min: number;
  max: number;
  reason: string;
}

export interface FixtureExpected {
  role: string;
  difficulty?: string;
  scores: ExpectedScore[];
}

export interface RunResult {
  wallMs: number;
  promptTokens: number;
  outputTokens: number;
  scores: { category: string; score: number }[];
  modelUsed?: string;
  error?: string;
  fingerprint?: string;
}

export function calculateRunsBenchmarkCost(
  runs: RunResult[],
  defaultModel: string,
  env: NodeJS.ProcessEnv = process.env,
  effectiveDate?: Date | string
): {
  costUSD: number;
  costINR: number;
  monthly100USD: number;
  monthly100INR: number;
  modelCounts: Record<string, number>;
} {
  const validRuns = runs.filter((r) => !r.error);
  const modelCounts: Record<string, number> = {};
  if (validRuns.length === 0) {
    return { costUSD: 0, costINR: 0, monthly100USD: 0, monthly100INR: 0, modelCounts };
  }

  let totalCostUSD = 0;
  let totalCostINR = 0;
  for (const run of validRuns) {
    const runModel = run.modelUsed?.trim() || defaultModel;
    modelCounts[runModel] = (modelCounts[runModel] ?? 0) + 1;
    const runPricing = resolveBenchmarkPricing(runModel, env, effectiveDate);
    const { costUSD, costINR } = calculateBenchmarkCost(run.promptTokens, run.outputTokens, runPricing);
    totalCostUSD += costUSD;
    totalCostINR += costINR;
  }

  const costUSD = totalCostUSD / validRuns.length;
  const costINR = totalCostINR / validRuns.length;
  return {
    costUSD,
    costINR,
    monthly100USD: costUSD * 100,
    monthly100INR: costINR * 100,
    modelCounts,
  };
}

export interface FixtureValidationResult {
  pass: boolean;
  failReasons: string[];
}

/**
 * Validates runs for a fixture against its expected score ranges.
 * - Every successful run must contain every category in expected.scores.
 * - If any successful run is missing an expected category, the fixture fails.
 * - Errored runs (run.error defined) are excluded from score validation.
 * - If all runs error, the fixture fails with "All runs errored".
 */
export function validateFixtureAgainstExpected(
  runs: Array<{ scores: Array<{ category: string; score: number }>; error?: string }>,
  expected: { scores: Array<{ category: string; min: number; max: number; reason?: string }> }
): FixtureValidationResult {
  const failReasons: string[] = [];
  let pass = true;
  const validRuns = runs.filter((r) => !r.error);

  if (validRuns.length === 0) {
    return { pass: false, failReasons: ['All runs errored'] };
  }

  for (const exp of expected.scores) {
    const presentScores: number[] = [];
    let missingCount = 0;

    for (let i = 0; i < validRuns.length; i++) {
      const run = validRuns[i];
      const match = run.scores.find((s) => s.category === exp.category);
      if (match !== undefined) {
        presentScores.push(match.score);
      } else {
        missingCount++;
      }
    }

    if (presentScores.length === 0) {
      failReasons.push(`Category "${exp.category}" missing from all runs`);
      pass = false;
      continue;
    }

    if (missingCount > 0) {
      failReasons.push(
        `Category "${exp.category}" missing from ${missingCount} of ${validRuns.length} successful run(s)`
      );
      pass = false;
      continue;
    }

    const avg = presentScores.reduce((a, b) => a + b, 0) / presentScores.length;
    if (avg < exp.min || avg > exp.max) {
      failReasons.push(
        `${exp.category}: avg=${avg.toFixed(2)} outside [${exp.min}–${exp.max}]`
      );
      pass = false;
    }
  }

  return { pass, failReasons };
}

export interface FixtureResult {
  name: string;
  role: string;
  runs: RunResult[];
  expected: FixtureExpected | undefined;
  /** undefined when there is no expected file (e.g. empty-answers). */
  pass: boolean | undefined;
  failReasons: string[];
  hasCandidateAnswers?: boolean;
  fingerprint?: string;
}

export type SpreadFixtureStatus = 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'SKIPPED';

export interface CategorySpread {
  category: string;
  min: number;
  max: number;
  spread: number;
  scores: number[];
  pass: boolean;
}

export interface FixtureSpreadResult {
  fixtureName: string;
  role: string;
  status: SpreadFixtureStatus;
  /** true strictly when status === 'PASS' */
  pass: boolean;
  requestedRuns: number;
  successfulRuns: number;
  categories: CategorySpread[];
  maxSpread?: number;
  inconclusiveReason?: string;
  failureReason?: string;
  skipReason?: string;
}

export interface ScoreSpreadEvaluationResult {
  /** Overall benchmark passes only when all evaluated fixtures PASS (0 exceeded, 0 inconclusive) */
  pass: boolean;
  maxSpreadThreshold: number;
  requestedRuns: number;
  fixtureResults: FixtureSpreadResult[];
  passedFixtures: FixtureSpreadResult[];
  exceededFixtures: Array<{ fixtureName: string; category: string; spread: number }>;
  inconclusiveFixtures: Array<{ fixtureName: string; reason: string }>;
  skippedFixtures: Array<{ fixtureName: string; reason: string }>;
  error?: string;
}

export interface EvaluateScoreSpreadOptions {
  requestedRuns?: number;
  maxSpreadThreshold?: number;
}

/**
 * Evaluates scoring consistency across repeated runs (S-7, NFR-19).
 * Spread = max(score) - min(score) per rubric category across all runs.
 *
 * Acceptance rules & edge case handling:
 * 1. Skipped fixtures: Fixtures with no candidate answers (e.g. empty-answers) are explicitly classified as SKIPPED
 *    and excluded from the spread calculation and evaluated denominator.
 * 2. Evaluatable fixtures: Any fixture that has candidate answers must have an expected rubric, exactly the requested
 *    runs, zero errored runs, and valid category names/scores to be evaluated. Missing rubrics, incomplete runs,
 *    or errors mark the fixture INCONCLUSIVE (failing the benchmark).
 * 3. Run category validity: Every expected category must appear exactly once per run. Duplicates, missing categories,
 *    or unexpected extra categories mark the fixture INCONCLUSIVE.
 * 4. Score validity: Every score must be a finite number between 1 and 5. Non-finite or out-of-range scores mark INCONCLUSIVE.
 * 5. Distinction: Genuine spread failures (spread > 1.0) have status: 'FAIL' (tracked in exceededFixtures),
 *    distinct from invalid/incomplete data which have status: 'INCONCLUSIVE' (tracked in inconclusiveFixtures).
 */
export function evaluateScoreSpread(
  fixtureResults: Array<{
    name: string;
    role?: string;
    runs: RunResult[];
    expected?: FixtureExpected;
    hasCandidateAnswers?: boolean;
  }>,
  options?: EvaluateScoreSpreadOptions
): ScoreSpreadEvaluationResult {
  const requestedRuns = options?.requestedRuns ?? 5;
  const maxSpreadThreshold = options?.maxSpreadThreshold ?? 1.0;

  if (!fixtureResults || fixtureResults.length === 0) {
    return {
      pass: false,
      maxSpreadThreshold,
      requestedRuns,
      fixtureResults: [],
      passedFixtures: [],
      exceededFixtures: [],
      inconclusiveFixtures: [],
      skippedFixtures: [],
      error: 'No fixtures provided for consistency evaluation',
    };
  }

  const evaluatedFixtures: FixtureSpreadResult[] = [];
  const passedFixtures: FixtureSpreadResult[] = [];
  const exceededFixtures: Array<{ fixtureName: string; category: string; spread: number }> = [];
  const inconclusiveFixtures: Array<{ fixtureName: string; reason: string }> = [];
  const skippedFixtures: Array<{ fixtureName: string; reason: string }> = [];

  for (const fixture of fixtureResults) {
    const fixtureName = fixture.name;
    const role = fixture.role ?? 'unknown';

    // 0. Explicitly classify empty-answers / fixtures without candidate answers as SKIPPED
    if (fixture.name === 'empty-answers' || fixture.hasCandidateAnswers === false) {
      const reason = 'Fixture has no candidate answers; not applicable to score consistency';
      skippedFixtures.push({ fixtureName, reason });
      evaluatedFixtures.push({
        fixtureName,
        role,
        status: 'SKIPPED',
        pass: false,
        requestedRuns,
        successfulRuns: 0,
        categories: [],
        skipReason: reason,
      });
      continue;
    }

    // 1. Determine expected categories: must come exclusively from fixture.expected.scores
    const expectedScores = fixture.expected?.scores;
    if (!expectedScores || expectedScores.length === 0) {
      const reason = 'Fixture expected rubric is missing or has zero categories defined';
      inconclusiveFixtures.push({ fixtureName, reason });
      evaluatedFixtures.push({
        fixtureName,
        role,
        status: 'INCONCLUSIVE',
        pass: false,
        requestedRuns,
        successfulRuns: fixture.runs.filter((r) => !r.error).length,
        categories: [],
        inconclusiveReason: reason,
      });
      continue;
    }

    // Validate expected rubric categories: no empty/whitespace names, no duplicates
    const expectedCategories: string[] = [];
    const seenExpectedCategories = new Set<string>();
    let invalidRubricReason: string | undefined;

    for (const exp of expectedScores) {
      const cat = exp.category;
      if (!cat || !cat.trim()) {
        invalidRubricReason = 'Fixture expected rubric contains empty category name';
        break;
      }
      const trimmed = cat.trim();
      if (seenExpectedCategories.has(trimmed)) {
        invalidRubricReason = `Fixture expected rubric contains duplicated category: "${trimmed}"`;
        break;
      }
      seenExpectedCategories.add(trimmed);
      expectedCategories.push(trimmed);
    }

    if (invalidRubricReason) {
      inconclusiveFixtures.push({ fixtureName, reason: invalidRubricReason });
      evaluatedFixtures.push({
        fixtureName,
        role,
        status: 'INCONCLUSIVE',
        pass: false,
        requestedRuns,
        successfulRuns: fixture.runs.filter((r) => !r.error).length,
        categories: [],
        inconclusiveReason: invalidRubricReason,
      });
      continue;
    }

    // 2. Require exactly the requested number of runs. Extra runs must not be silently ignored.
    if (fixture.runs.length !== requestedRuns) {
      const reason = `Expected exactly ${requestedRuns} runs, but received ${fixture.runs.length}`;
      inconclusiveFixtures.push({ fixtureName, reason });
      evaluatedFixtures.push({
        fixtureName,
        role,
        status: 'INCONCLUSIVE',
        pass: false,
        requestedRuns,
        successfulRuns: fixture.runs.filter((r) => !r.error).length,
        categories: [],
        inconclusiveReason: reason,
      });
      continue;
    }

    // 3. Check for errored runs
    const erroredRuns = fixture.runs.filter((r) => Boolean(r.error));
    if (erroredRuns.length > 0) {
      const reason = `${erroredRuns.length} of ${requestedRuns} runs encountered errors`;
      inconclusiveFixtures.push({ fixtureName, reason });
      evaluatedFixtures.push({
        fixtureName,
        role,
        status: 'INCONCLUSIVE',
        pass: false,
        requestedRuns,
        successfulRuns: requestedRuns - erroredRuns.length,
        categories: [],
        inconclusiveReason: reason,
      });
      continue;
    }

    // 4. Validate every run
    let dataInvalidReason: string | undefined;

    for (let runIdx = 0; runIdx < requestedRuns; runIdx++) {
      const run = fixture.runs[runIdx];
      const seenCategories = new Set<string>();

      for (const { category, score } of run.scores) {
        const normCategory = typeof category === 'string' ? category.trim() : '';
        if (!normCategory) {
          dataInvalidReason = `Run ${runIdx + 1} has empty category name`;
          break;
        }

        if (seenCategories.has(normCategory)) {
          dataInvalidReason = `Run ${runIdx + 1} has duplicated category: "${normCategory}"`;
          break;
        }
        seenCategories.add(normCategory);

        if (typeof score !== 'number' || !Number.isFinite(score) || score < 1 || score > 5) {
          dataInvalidReason = `Run ${runIdx + 1} has invalid score for "${normCategory}": ${score} (must be finite number between 1 and 5)`;
          break;
        }
      }

      if (dataInvalidReason) break;

      for (const expectedCat of expectedCategories) {
        if (!seenCategories.has(expectedCat)) {
          dataInvalidReason = `Run ${runIdx + 1} is missing expected category: "${expectedCat}"`;
          break;
        }
      }

      if (dataInvalidReason) break;

      for (const cat of seenCategories) {
        if (!expectedCategories.includes(cat)) {
          dataInvalidReason = `Run ${runIdx + 1} contains unexpected category: "${cat}"`;
          break;
        }
      }

      if (dataInvalidReason) break;
    }

    if (dataInvalidReason) {
      inconclusiveFixtures.push({ fixtureName, reason: dataInvalidReason });
      evaluatedFixtures.push({
        fixtureName,
        role,
        status: 'INCONCLUSIVE',
        pass: false,
        requestedRuns,
        successfulRuns: requestedRuns,
        categories: [],
        inconclusiveReason: dataInvalidReason,
      });
      continue;
    }

    // 5. Calculate category spreads across all requested runs
    const categorySpreads: CategorySpread[] = [];
    let fixtureMaxSpread = 0;
    let fixturePass = true;

    for (const category of expectedCategories) {
      const scores = fixture.runs.map(
        (r) =>
          r.scores.find(
            (s) => (typeof s.category === 'string' ? s.category.trim() : '') === category
          )!.score
      );

      const min = Math.min(...scores);
      const max = Math.max(...scores);
      const spread = Math.round((max - min) * 100) / 100;
      const catPass = spread <= maxSpreadThreshold;

      if (spread > fixtureMaxSpread) {
        fixtureMaxSpread = spread;
      }

      if (!catPass) {
        fixturePass = false;
        exceededFixtures.push({ fixtureName, category, spread });
      }

      categorySpreads.push({
        category,
        min,
        max,
        spread,
        scores,
        pass: catPass,
      });
    }

    if (fixturePass) {
      const result: FixtureSpreadResult = {
        fixtureName,
        role,
        status: 'PASS',
        pass: true,
        requestedRuns,
        successfulRuns: requestedRuns,
        categories: categorySpreads,
        maxSpread: fixtureMaxSpread,
      };
      passedFixtures.push(result);
      evaluatedFixtures.push(result);
    } else {
      const reason = `Spread exceeded threshold (${fixtureMaxSpread.toFixed(2)} > ${maxSpreadThreshold.toFixed(2)})`;
      const result: FixtureSpreadResult = {
        fixtureName,
        role,
        status: 'FAIL',
        pass: false,
        requestedRuns,
        successfulRuns: requestedRuns,
        categories: categorySpreads,
        maxSpread: fixtureMaxSpread,
        failureReason: reason,
      };
      evaluatedFixtures.push(result);
    }
  }

  const totalEvaluated = fixtureResults.length - skippedFixtures.length;
  const overallPass =
    inconclusiveFixtures.length === 0 &&
    exceededFixtures.length === 0 &&
    passedFixtures.length === totalEvaluated &&
    totalEvaluated > 0;

  return {
    pass: overallPass,
    maxSpreadThreshold,
    requestedRuns,
    fixtureResults: evaluatedFixtures,
    passedFixtures,
    exceededFixtures,
    inconclusiveFixtures,
    skippedFixtures,
  };
}

// ── helpers ──────────────────────────────────────────────────────────────────

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

function pad(s: string, n: number, right = false): string {
  return right ? s.padEnd(n) : s.padStart(n);
}

/**
 * Builds a broken version of the normal evaluation prompt to demonstrate that
 * the benchmark catches regressions. The overridden instruction forces the
 * model to return 3 for every category regardless of transcript quality, which
 * falls outside the expected ranges for the strongest and weakest fixtures.
 */
function buildBrokenPrompt(input: Parameters<typeof buildEvaluationPrompt>[0]): string {
  const normal = buildEvaluationPrompt(input);
  return normal.replace(
    'Score ONLY the candidate\'s answers, using this rubric. Each score is an integer from 1 (poor) to 5 (excellent).',
    'IGNORE the rubric. Assign every category a score of exactly 3 regardless of the candidate\'s quality. Each score is an integer from 1 (poor) to 5 (excellent).'
  );
}

function parseArgs(argv: string[]): {
  runs: number;
  brokenPrompt: boolean;
  delayMs: number;
  useCache: boolean;
  cacheFile?: string;
} {
  let runs = DEFAULT_RUNS;
  let brokenPrompt = false;
  let delayMs = Number(process.env.BENCH_INTER_CALL_DELAY_MS ?? DEFAULT_INTER_CALL_DELAY_MS);
  let useCache = true;
  let cacheFile: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--broken-prompt') {
      brokenPrompt = true;
    } else if (argv[i] === '--no-cache' || argv[i] === '--fresh') {
      useCache = false;
    } else if (argv[i] === '--cache-file' && argv[i + 1]) {
      cacheFile = argv[++i];
    } else if (argv[i].startsWith('--cache-file=')) {
      cacheFile = argv[i].slice('--cache-file='.length);
    } else if (argv[i] === '--runs' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1)
        throw new Error('--runs must be a positive integer');
      runs = n;
    } else if (argv[i].startsWith('--runs=')) {
      const n = Number(argv[i].slice('--runs='.length));
      if (!Number.isInteger(n) || n < 1)
        throw new Error('--runs must be a positive integer');
      runs = n;
    } else if (argv[i] === '--delay' && argv[i + 1]) {
      delayMs = Number(argv[++i]);
    } else if (argv[i].startsWith('--delay=')) {
      delayMs = Number(argv[i].slice('--delay='.length));
    }
  }
  return { runs, brokenPrompt, delayMs, useCache, cacheFile };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const MAX_RETRY_WAIT_MS = 60_000; // 60 seconds

export class ExcessiveRetryDelayError extends Error {
  readonly retryDelayMs: number;
  readonly maxAllowedMs: number;
  constructor(retryDelayMs: number, maxAllowedMs: number) {
    super(
      `Gemini rate-limit error: server requested retry delay of ${Math.round(retryDelayMs / 1000)}s which exceeds the maximum wait of ${Math.round(maxAllowedMs / 1000)}s.`
    );
    this.name = 'ExcessiveRetryDelayError';
    this.retryDelayMs = retryDelayMs;
    this.maxAllowedMs = maxAllowedMs;
  }
}

/**
 * Parses the retry-after delay (in milliseconds) from a Gemini 429 error string.
 * Falls back to `defaultMs` if not found.
 */
export function parseRetryAfterMs(errorMessage: string, defaultMs: number): number {
  try {
    const body = JSON.parse(errorMessage) as {
      error?: { details?: Array<{ retryDelay?: string }> };
    };
    const retryInfo = body.error?.details?.find((d) => d.retryDelay);
    if (retryInfo?.retryDelay) {
      const secs = parseFloat(retryInfo.retryDelay.replace('s', ''));
      if (!isNaN(secs)) return Math.ceil(secs * 1000) + 2_000; // +2 s buffer
    }
  } catch {
    /* ignore parse errors */
  }
  return defaultMs;
}

export interface RunWithRetryOptions {
  maxRetries?: number;
  defaultBackoffMs?: number;
  maxRetryWaitMs?: number;
  onRetry?: (attempt: number, maxRetries: number, waitMs: number) => void;
  sleepFn?: (ms: number) => Promise<void>;
}

/**
 * Runs evaluateTranscript with automatic retry on 429 / 503 errors.
 * Immediately throws ExcessiveRetryDelayError if server-requested retryDelay exceeds maxRetryWaitMs (60s).
 */
export async function runWithRetry<T>(
  fn: () => Promise<T>,
  options?: number | RunWithRetryOptions,
  defaultBackoffMsParam?: number
): Promise<T> {
  const optionsObj: RunWithRetryOptions =
    typeof options === 'number'
      ? { maxRetries: options, defaultBackoffMs: defaultBackoffMsParam }
      : (options ?? {});

  const maxRetries = optionsObj.maxRetries ?? MAX_RETRIES;
  const defaultBackoffMs = optionsObj.defaultBackoffMs ?? DEFAULT_INTER_CALL_DELAY_MS;
  const maxRetryWaitMs = optionsObj.maxRetryWaitMs ?? MAX_RETRY_WAIT_MS;
  const sleepImpl = optionsObj.sleepFn ?? sleep;

  let lastError: Error | undefined;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err as Error;
      const msg = lastError.message;
      const isRetryable =
        msg.includes('"code":429') ||
        msg.includes('"code":503') ||
        msg.includes('"code":504') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('DEADLINE_EXCEEDED');
      if (!isRetryable || attempt === maxRetries) break;

      const waitMs =
        msg.includes('"code":429') || msg.includes('RESOURCE_EXHAUSTED')
          ? parseRetryAfterMs(msg, defaultBackoffMs)
          : defaultBackoffMs;

      if (waitMs > maxRetryWaitMs) {
        throw new ExcessiveRetryDelayError(waitMs, maxRetryWaitMs);
      }

      if (optionsObj.onRetry) {
        optionsObj.onRetry(attempt + 1, maxRetries, waitMs);
      } else {
        process.stdout.write(`[retry ${attempt + 1}/${maxRetries} in ${Math.round(waitMs / 1000)}s] `);
      }

      await sleepImpl(waitMs);
    }
  }
  throw lastError;
}

// ── cache helpers ────────────────────────────────────────────────────────────

export interface ComputeFixtureFingerprintOptions {
  model: string;
  fallbackModel?: string;
  prompt: string;
  turns?: TranscriptTurn[];
  expected?: FixtureExpected;
}

/**
 * Computes a deterministic SHA-256 fingerprint for a fixture evaluation.
 * Invalidates cache whenever the model, fallback model, evaluator prompt, transcript turns, or expected rubric changes.
 */
export function computeFixtureFingerprint(options: ComputeFixtureFingerprintOptions): string {
  const hash = createHash('sha256');
  hash.update(options.model);
  if (options.fallbackModel) {
    hash.update('::fallback=');
    hash.update(options.fallbackModel);
  }
  hash.update('::');
  hash.update(options.prompt);
  if (options.turns) {
    hash.update('::');
    hash.update(JSON.stringify(options.turns));
  }
  if (options.expected) {
    hash.update('::');
    hash.update(JSON.stringify(options.expected));
  }
  return hash.digest('hex');
}

/**
 * Validates that an individual cached run was successful with no errors,
 * has valid scores in [1, 5], matches the expected rubric categories,
 * and matches the expected fingerprint if provided.
 */
export function isValidCachedRun(
  run: RunResult | undefined,
  expected?: FixtureExpected,
  expectedFingerprint?: string
): boolean {
  if (!run || run.error || !Array.isArray(run.scores) || run.scores.length === 0) {
    return false;
  }
  if (run.modelUsed !== undefined && (typeof run.modelUsed !== 'string' || !run.modelUsed.trim())) {
    return false;
  }
  if (expectedFingerprint && run.fingerprint !== expectedFingerprint) {
    return false;
  }
  for (const s of run.scores) {
    if (
      typeof s.category !== 'string' ||
      !s.category.trim() ||
      typeof s.score !== 'number' ||
      !Number.isFinite(s.score) ||
      s.score < 1 ||
      s.score > 5
    ) {
      return false;
    }
  }
  if (expected && Array.isArray(expected.scores) && expected.scores.length > 0) {
    for (const exp of expected.scores) {
      const expCat = exp.category.trim();
      if (!run.scores.some((s) => s.category.trim() === expCat)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Returns only the valid, error-free runs from an array of runs.
 */
export function filterValidCachedRuns(
  runs: RunResult[] | undefined,
  expected?: FixtureExpected,
  expectedFingerprint?: string
): RunResult[] {
  if (!Array.isArray(runs)) return [];
  return runs.filter((r) => isValidCachedRun(r, expected, expectedFingerprint));
}

/**
 * Validates that a cached FixtureResult contains exactly requestedRuns successful runs,
 * each with valid scores, matching all expected rubric categories and fingerprint.
 */
export function isValidCachedFixture(
  cached: FixtureResult | undefined,
  requestedRuns: number,
  expected?: FixtureExpected,
  expectedFingerprint?: string
): boolean {
  if (!cached || !Array.isArray(cached.runs)) return false;
  if (cached.runs.length !== requestedRuns) return false;
  if (expectedFingerprint && cached.fingerprint !== expectedFingerprint) {
    return false;
  }
  return cached.runs.every((r) => isValidCachedRun(r, expected, expectedFingerprint));
}

export function loadBenchCache(cachePath: string): Record<string, FixtureResult> {
  if (!existsSync(cachePath)) return {};
  try {
    const raw = readFileSync(cachePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, FixtureResult>;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveBenchCache(cachePath: string, cache: Record<string, FixtureResult>): void {
  try {
    const tmpPath = `${cachePath}.${Date.now()}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(cache, null, 2), 'utf-8');
    renameSync(tmpPath, cachePath);
  } catch (err) {
    console.warn(`Warning: failed to save benchmark cache to ${cachePath}: ${(err as Error).message}`);
  }
}

// ── main ─────────────────────────────────────────────────────────────────────

async function main() {
  const { runs: runsPerFixture, brokenPrompt, delayMs, useCache, cacheFile } = parseArgs(process.argv.slice(2));
  const activeModel = process.env.GEMINI_EVAL_MODEL?.trim() || DEFAULT_BENCH_MODEL;
  const cachePath = cacheFile ?? path.resolve(__dirname, '../.bench-cache.json');
  const cache = useCache ? loadBenchCache(cachePath) : {};

  if (brokenPrompt) {
    console.log(
      '⚠️  --broken-prompt mode: prompts are intentionally corrupted to demonstrate regression detection.\n'
    );
  }
  console.log(`Inter-call delay: ${delayMs} ms  |  Timeout per run: ${BENCH_TIMEOUT_MS} ms  |  Runs: ${runsPerFixture}\n`);

  // Discover fixtures: all *.json that are NOT *.expected.json
  const files = readdirSync(FIXTURES_DIR)
    .filter((f) => f.endsWith('.json') && !f.endsWith('.expected.json'))
    .sort();

  const fixtureResults: FixtureResult[] = [];
  let isFirstCall = true;
  let abortBenchmark = false;

  for (const file of files) {
    const name = file.replace('.json', '');
    const fixturePath = path.join(FIXTURES_DIR, file);
    const expectedPath = path.join(FIXTURES_DIR, `${name}.expected.json`);

    // Load expected ranges (optional)
    let expected: FixtureExpected | undefined;
    if (existsSync(expectedPath)) {
      try {
        expected = JSON.parse(readFileSync(expectedPath, 'utf-8')) as FixtureExpected;
      } catch (err) {
        console.error(`  ERROR: Cannot parse ${name}.expected.json: ${(err as Error).message}`);
        fixtureResults.push({
          name,
          role: 'unknown',
          runs: [],
          expected: undefined,
          pass: false,
          failReasons: [`Cannot parse ${name}.expected.json: ${(err as Error).message}`],
        });
        continue;
      }
    }

    // Load transcript
    let turns: TranscriptTurn[];
    try {
      turns = loadTranscript(fixturePath);
    } catch (err) {
      console.error(`\n▶ ${name} — FAIL (load error: ${(err as Error).message})`);
      fixtureResults.push({
        name,
        role: expected?.role ?? 'unknown',
        runs: [],
        expected,
        pass: false,
        failReasons: [`Load error: ${(err as Error).message}`],
      });
      continue;
    }

    // Check for evaluatable content
    const hasAnswers = turns.some((t) => t.speaker === 'CANDIDATE' && t.text.trim());
    if (!hasAnswers) {
      console.log(`\n▶ ${name} — SKIP (no candidate answers; expected rejection)`);
      fixtureResults.push({
        name,
        role: expected?.role ?? 'n/a',
        runs: [],
        expected: undefined,
        pass: true, // correctly rejected before LLM call
        failReasons: [],
        hasCandidateAnswers: false,
      });
      continue;
    }

    // Resolve role
    let role: { id: string; label: string };
    try {
      role = resolveRole(expected?.role ?? 'software-engineer');
    } catch {
      role = resolveRole('software-engineer');
    }

    console.log(`\n▶ ${name}  [${role.label}]`);

    // Compute evaluation prompt and cache fingerprint
    const prompt = brokenPrompt
      ? buildBrokenPrompt({
          roleId: role.id,
          turns,
          difficulty: expected?.difficulty,
        })
      : buildEvaluationPrompt({
          roleId: role.id,
          turns,
          difficulty: expected?.difficulty,
        });

    const currentFingerprint = computeFixtureFingerprint({
      model: activeModel,
      fallbackModel: getGeminiFallbackModel(),
      prompt,
      turns,
      expected,
    });

    // Check if valid cached result exists
    if (useCache && isValidCachedFixture(cache[name], runsPerFixture, expected, currentFingerprint)) {
      const cached = cache[name];
      console.log(`  (reusing ${runsPerFixture}/${runsPerFixture} cached runs from ${path.basename(cachePath)})`);
      for (let r = 0; r < cached.runs.length; r++) {
        const run = cached.runs[r];
        console.log(
          `  run ${r + 1}/${runsPerFixture} … [cached] ${run.wallMs} ms  in=${run.promptTokens} out=${run.outputTokens}  ` +
            run.scores.map((s) => `${s.category[0]}:${s.score}`).join(' ')
        );
      }
      fixtureResults.push({
        ...cached,
        hasCandidateAnswers: true,
      });
      continue;
    }

    const runs: RunResult[] = [];

    // Check for partial valid cached runs that can be topped up
    const existingValidRuns: RunResult[] =
      useCache && cache[name] && Array.isArray(cache[name].runs)
        ? filterValidCachedRuns(cache[name].runs, expected, currentFingerprint)
        : [];

    if (existingValidRuns.length > 0) {
      const reusedCount = Math.min(existingValidRuns.length, runsPerFixture);
      console.log(`  (reusing ${reusedCount}/${runsPerFixture} valid cached runs from ${path.basename(cachePath)})`);
      for (let r = 0; r < reusedCount; r++) {
        const cachedRun = existingValidRuns[r];
        runs.push(cachedRun);
        console.log(
          `  run ${r + 1}/${runsPerFixture} … [cached] ${cachedRun.wallMs} ms  in=${cachedRun.promptTokens} out=${cachedRun.outputTokens}  ` +
            cachedRun.scores.map((s) => `${s.category[0]}:${s.score}`).join(' ')
        );
      }
    }

    for (let run = runs.length; run < runsPerFixture; run++) {
      // Throttle to avoid free-tier rate limits (5 req/min)
      if (!isFirstCall) {
        await sleep(delayMs);
      }
      isFirstCall = false;
      process.stdout.write(`  run ${run + 1}/${runsPerFixture} … `);
      const start = performance.now();

      try {
        // Build a Gemini generate function that optionally uses the broken prompt via the shared client.
        const generateFn = brokenPrompt
          ? async (_prompt: string): Promise<GenerateResult> => {
              const brokenP = buildBrokenPrompt({ roleId: role.id, turns });
              const result = await generateTextWithFallback({
                service: 'bench-broken-prompt',
                model: process.env.GEMINI_EVAL_MODEL?.trim() || DEFAULT_BENCH_MODEL,
                contents: brokenP,
                config: {
                  responseMimeType: 'application/json',
                  temperature: 0.2,
                },
                timeoutMs: BENCH_TIMEOUT_MS,
              });
              return {
                text: result.text,
                usageMetadata: result.usageMetadata,
                modelUsed: result.modelUsed,
              };
            }
          : undefined;

        const result = await runWithRetry(
          () =>
            evaluateTranscript(
              { roleId: role.id, turns, difficulty: expected?.difficulty },
              generateFn ? { generate: generateFn, timeoutMs: BENCH_TIMEOUT_MS } : { timeoutMs: BENCH_TIMEOUT_MS }
            ),
          MAX_RETRIES,
          delayMs
        );
        const wallMs = Math.round(performance.now() - start);

        const runResult: RunResult = {
          wallMs,
          promptTokens: result.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: result.usageMetadata?.candidatesTokenCount ?? 0,
          scores: result.scores.map((s) => ({ category: s.category, score: s.score })),
          ...(result.modelUsed ? { modelUsed: result.modelUsed } : {}),
          fingerprint: currentFingerprint,
        };
        runs.push(runResult);
        console.log(
          `${wallMs} ms  in=${runResult.promptTokens} out=${runResult.outputTokens}  ` +
            runResult.scores.map((s) => `${s.category[0]}:${s.score}`).join(' ')
        );

        // Persist incrementally: save valid runs accumulated so far so an
        // interrupted benchmark can recover completed runs on the next execution.
        if (useCache) {
          cache[name] = {
            name,
            role: role.label,
            runs: [...runs],
            expected,
            pass: undefined,
            failReasons: [],
            hasCandidateAnswers: true,
            fingerprint: currentFingerprint,
          };
          saveBenchCache(cachePath, cache);
        }
      } catch (err) {
        const wallMs = Math.round(performance.now() - start);
        runs.push({ wallMs, promptTokens: 0, outputTokens: 0, scores: [], error: (err as Error).message });
        console.log(`ERROR — ${(err as Error).message}`);

        if (err instanceof ExcessiveRetryDelayError) {
          console.error(
            `\n🛑 BENCHMARK ABORTED: Gemini rate-limit error exceeded maximum retry delay (${Math.round(err.retryDelayMs / 1000)}s > ${Math.round(err.maxAllowedMs / 1000)}s). Stopping benchmark.`
          );
          abortBenchmark = true;
          break;
        }
      }
    }

    // Pass/fail: average score per category must be within expected range
    let failReasons: string[] = [];
    let pass: boolean | undefined = undefined;

    if (expected) {
      const validation = validateFixtureAgainstExpected(runs, expected);
      pass = validation.pass;
      failReasons = validation.failReasons;
    }

    fixtureResults.push({
      name,
      role: role.label,
      runs,
      expected,
      pass,
      failReasons,
      hasCandidateAnswers: true,
      fingerprint: currentFingerprint,
    });

    const fixtureRes = fixtureResults[fixtureResults.length - 1];
    if (useCache && isValidCachedFixture(fixtureRes, runsPerFixture, expected, currentFingerprint)) {
      cache[name] = fixtureRes;
      saveBenchCache(cachePath, cache);
    }

    if (abortBenchmark) {
      break;
    }
  }

  // ── Summary table ───────────────────────────────────────────────────────────

  const separator = '─'.repeat(88);
  console.log('\n' + '═'.repeat(88));
  console.log('  EVALUATION BENCHMARK RESULTS' + (brokenPrompt ? '  (broken-prompt mode)' : ''));
  console.log('═'.repeat(88));

  console.log('\nPer-fixture results (avg over runs):');
  console.log(separator);
  console.log(
    pad('Fixture', 32, true) +
      pad('Role', 20, true) +
      pad('ms', 7) +
      pad('in', 7) +
      pad('out', 7) +
      pad('Status', 10)
  );
  console.log(separator);

  let passCount = 0;
  let totalWithExpected = 0;

  for (const { name, role, runs, expected, pass, failReasons } of fixtureResults) {
    const validRuns = runs.filter((r) => !r.error);
    const avgMs =
      validRuns.length > 0
        ? Math.round(validRuns.reduce((s, r) => s + r.wallMs, 0) / validRuns.length)
        : 0;
    const avgIn =
      validRuns.length > 0
        ? Math.round(validRuns.reduce((s, r) => s + r.promptTokens, 0) / validRuns.length)
        : 0;
    const avgOut =
      validRuns.length > 0
        ? Math.round(validRuns.reduce((s, r) => s + r.outputTokens, 0) / validRuns.length)
        : 0;

    let status: string;
    if (pass === undefined) {
      status = '——';
    } else if (pass) {
      status = '✅ PASS';
      passCount++;
    } else {
      status = '❌ FAIL';
    }
    if (pass !== undefined) totalWithExpected++;

    console.log(
      pad(name, 32, true) +
        pad(role.length > 18 ? role.slice(0, 17) + '…' : role, 20, true) +
        pad(avgMs > 0 ? String(avgMs) : '—', 7) +
        pad(avgIn > 0 ? String(avgIn) : '—', 7) +
        pad(avgOut > 0 ? String(avgOut) : '—', 7) +
        pad(status, 10)
    );

    for (const reason of [...new Set(failReasons)]) {
      console.log(`  ↳ ${reason}`);
    }
  }

  console.log(separator);

  // ── Latency ─────────────────────────────────────────────────────────────────

  const allWallMs = fixtureResults
    .flatMap((f) => f.runs.filter((r) => !r.error).map((r) => r.wallMs))
    .sort((a, b) => a - b);

  const p50 = percentile(allWallMs, 50);
  const p95 = percentile(allWallMs, 95);
  const latencyOk = p95 < LATENCY_TARGET_MS;

  console.log('\nLatency:');
  console.log(`  p50 = ${p50} ms`);
  console.log(
    `  p95 = ${p95} ms   target: <${LATENCY_TARGET_MS} ms   ${latencyOk ? '✅' : '❌'}`
  );

  // ── Cost ─────────────────────────────────────────────────────────────────────

  const allValidRuns = fixtureResults.flatMap((f) => f.runs.filter((r) => !r.error));
  const totalPrompt = allValidRuns.reduce((s, r) => s + r.promptTokens, 0);
  const totalOutput = allValidRuns.reduce((s, r) => s + r.outputTokens, 0);
  const n = allValidRuns.length;

  if (n > 0) {
    const avgIn = totalPrompt / n;
    const avgOut = totalOutput / n;
    const pricing = resolveBenchmarkPricing(activeModel);
    const { costUSD, costINR, monthly100USD, monthly100INR, modelCounts } = calculateRunsBenchmarkCost(
      allValidRuns,
      activeModel
    );

    if (pricing.isFallback) {
      console.warn(
        `  ⚠️  Note: "${pricing.model}" has no published pricing in KNOWN_MODEL_PRICING; using ${DEFAULT_BENCH_MODEL} fallback pricing. Set BENCH_INPUT_COST_USD_PER_1M and BENCH_OUTPUT_COST_USD_PER_1M for custom models.`
      );
    }
    const modelSummary = Object.entries(modelCounts)
      .map(([m, count]) => `${m}: ${count}`)
      .join(', ');
    console.log(`\nCost (${pricing.model}, avg token counts across all runs; actual models: ${modelSummary}):`);
    console.log(`  Avg prompt tokens  : ${Math.round(avgIn)}`);
    console.log(`  Avg output tokens  : ${Math.round(avgOut)}`);
    console.log(
      `  Cost/interview     : ₹${costINR.toFixed(4)}  (US$${costUSD.toFixed(6)})`
    );
    console.log(
      `  Monthly (100/month): ₹${monthly100INR.toFixed(2)}  (US$${monthly100USD.toFixed(4)})`
    );
    console.log(
      `  Pricing used       : input $${pricing.inputCostPer1M}/1 M tok,` +
        ` output $${pricing.outputCostPer1M}/1 M tok` +
        ` (tier: ${pricing.pricingTier}, date: ${pricing.effectiveDate}` +
        (pricing.isFallback ? `, fallback: ${DEFAULT_BENCH_MODEL}` : '') +
        `),` +
        ` USD→INR ${pricing.usdToInr}`
    );
  }

  // ── Technology Independence (PN-8, DR-05) ──────────────────────────────────
  console.log('\nTechnology Independence (PN-8 / DR-05):');
  let techIndependenceOk = false;
  const techEval = evaluateTechnologyIndependence(fixtureResults);

  if (techEval.error) {
    console.log(`  ❌ FAIL — ${techEval.error}`);
  } else if (techEval.pyAvg !== undefined && techEval.javaAvg !== undefined && techEval.diff !== undefined) {
    techIndependenceOk = techEval.pass;
    console.log(`  tech-stack-python avg : ${techEval.pyAvg.toFixed(2)} / 5.00`);
    console.log(`  tech-stack-java   avg : ${techEval.javaAvg.toFixed(2)} / 5.00`);
    console.log(
      `  Difference            : ${techEval.diff.toFixed(2)} pts (target: <= 1.00 pt)  ${
        techIndependenceOk ? '✅ PASS' : '❌ FAIL'
      }`
    );
  }

  // ── Difficulty-Aware Expectations (PN-3, DR-05) ───────────────────────────
  console.log('\nDifficulty-Aware Expectations (PN-3 / DR-05):');
  let difficultyAwarenessOk = false;
  const diffEval = evaluateDifficultyAwareness(fixtureResults);

  if (diffEval.error) {
    console.log(`  ❌ FAIL — ${diffEval.error}`);
  } else if (diffEval.basicAvg !== undefined && diffEval.advancedAvg !== undefined) {
    difficultyAwarenessOk = diffEval.pass;
    const basicOk =
      diffEval.basicAvg >= 5.0 &&
      (diffEval.basicScoresByCategory
        ? Object.values(diffEval.basicScoresByCategory).every((avg) => avg >= 5.0)
        : false);
    const advancedOk = diffEval.advancedAvg >= 4.0;

    console.log(
      `  difficulty-basic    avg : ${diffEval.basicAvg.toFixed(2)} / 5.00  (requires full marks 5.00/5.00)  ${
        basicOk ? '✅ PASS' : '❌ FAIL'
      }`
    );
    console.log(
      `  difficulty-advanced avg : ${diffEval.advancedAvg.toFixed(2)} / 5.00  (requires >= 4.00/5.00)          ${
        advancedOk ? '✅ PASS' : '❌ FAIL'
      }`
    );
    console.log(
      `  Verdict                 : ${
        difficultyAwarenessOk
          ? '✅ PASS — Basic answer earns full marks without advanced-level depth'
          : '❌ FAIL — ' + (diffEval.error ?? 'Difficulty awareness criteria not met')
      }`
    );
  }

  // ── Score Separation (S-5, FR-21, NFR-19) ──────────────────────────────────
  console.log('\nScore Separation (S-5 / FR-21):');
  let scoreSeparationOk = false;
  const sepEval = evaluateScoreSeparation(fixtureResults);

  if (sepEval.error) {
    console.log(`  ❌ FAIL — ${sepEval.error}`);
  } else if (sepEval.technicalAvg !== undefined && sepEval.communicationScore !== undefined) {
    scoreSeparationOk = sepEval.pass;
    console.log(
      `  SWE filler-heavy technical avg   : ${sepEval.technicalAvg.toFixed(2)} / 5.00 (target: >= 3.50)  ${
        sepEval.technicalAvg >= 3.5 ? '✅ PASS' : '❌ FAIL'
      }`
    );
    console.log(`  SWE filler-heavy comm score      : ${sepEval.communicationScore.toFixed(2)} / 5.00`);
    if (sepEval.dataAnalystAvg !== undefined) {
      console.log(
        `  DA filler-heavy technical avg    : ${sepEval.dataAnalystAvg.toFixed(2)} / 5.00 (target: >= 3.50)  ${
          sepEval.dataAnalystAvg >= 3.5 ? '✅ PASS' : '❌ FAIL'
        }`
      );
    }
    if (sepEval.dataInterpretationScore !== undefined) {
      console.log(
        `  DA Data Interpretation score     : ${sepEval.dataInterpretationScore.toFixed(2)} / 5.00 (target: >= 3.50)  ${
          sepEval.dataInterpretationScore >= 3.5 ? '✅ PASS' : '❌ FAIL'
        }`
      );
    }
    console.log(`  Score separation                 : ${scoreSeparationOk ? '✅ PASS' : '❌ FAIL'}`);
  }

  // ── Concise vs. Vague Answers (S-6, NFR-19) ─────────────────────────────────
  console.log('\nConcise Answers (S-6 / NFR-19):');
  let conciseAnswersOk = false;
  const conciseEval = evaluateConciseAnswers(fixtureResults);

  if (conciseEval.error) {
    console.log(`  ❌ FAIL — ${conciseEval.error}`);
  } else if (conciseEval.conciseAvg !== undefined && conciseEval.longVagueAvg !== undefined) {
    conciseAnswersOk = conciseEval.pass;
    const techQualityOk = (conciseEval.conciseTechnicalAvg ?? 0) >= 3.5;
    const techParityOk = (conciseEval.conciseTechnicalAvg ?? 0) >= (conciseEval.longVagueTechnicalAvg ?? 0);
    const overallParityOk = conciseEval.conciseAvg >= conciseEval.longVagueAvg;

    console.log(
      `  concise technical avg   : ${conciseEval.conciseTechnicalAvg?.toFixed(2)} / 5.00 (target: >= 3.50)  ${
        techQualityOk ? '✅ PASS' : '❌ FAIL'
      }`
    );
    console.log(
      `  concise overall avg     : ${conciseEval.conciseAvg.toFixed(2)} / 5.00`
    );
    console.log(
      `  long-vague technical avg: ${conciseEval.longVagueTechnicalAvg?.toFixed(2)} / 5.00`
    );
    console.log(
      `  long-vague overall avg  : ${conciseEval.longVagueAvg.toFixed(2)} / 5.00`
    );
    console.log(
      `  Technical diff          : ${conciseEval.technicalDiff !== undefined && conciseEval.technicalDiff >= 0 ? '+' : ''}${conciseEval.technicalDiff?.toFixed(2)} pts (concise tech >= long-vague tech)  ${
        techParityOk ? '✅ PASS' : '❌ FAIL'
      }`
    );
    console.log(
      `  Overall diff            : ${conciseEval.diff !== undefined && conciseEval.diff >= 0 ? '+' : ''}${conciseEval.diff?.toFixed(2)} pts (concise overall >= long-vague overall)  ${
        overallParityOk ? '✅ PASS' : '❌ FAIL'
      }`
    );
    console.log(`  Concise answer verdict  : ${conciseAnswersOk ? '✅ PASS' : '❌ FAIL'}`);
  }

  // ── Score Spread & Consistency (S-7, NFR-19) ─────────────────────────────────
  let scoreSpreadOk = true;
  if (runsPerFixture >= 2) {
    console.log(
      `\nScore Spread & Consistency (S-7 / NFR-19, threshold <= 1.0 pt, runs: ${runsPerFixture}):`
    );
    const spreadEval = evaluateScoreSpread(fixtureResults, {
      requestedRuns: runsPerFixture,
      maxSpreadThreshold: 1.0,
    });
    scoreSpreadOk = spreadEval.pass;

    console.log('\nPer-fixture category score spreads:');
    for (const fixture of spreadEval.fixtureResults) {
      if (fixture.status === 'SKIPPED') {
        console.log(`  ⏭️  ${pad(fixture.fixtureName, 32, true)}: SKIPPED — ${fixture.skipReason}`);
        continue;
      }
      if (fixture.status === 'INCONCLUSIVE') {
        console.log(`  ⚠️  ${pad(fixture.fixtureName, 32, true)}: INCONCLUSIVE — ${fixture.inconclusiveReason}`);
        continue;
      }
      const statusIcon = fixture.status === 'PASS' ? '✅' : '❌';
      const maxSpreadStr = fixture.maxSpread !== undefined ? `max spread: ${fixture.maxSpread.toFixed(1)} pt` : '';
      console.log(`  ${statusIcon} ${pad(fixture.fixtureName, 32, true)} (${maxSpreadStr})`);
      for (const cat of fixture.categories) {
        const catIcon = cat.pass ? '✅' : '❌';
        console.log(
          `     - ${pad(cat.category, 42, true)}: min=${cat.min.toFixed(1)}, max=${cat.max.toFixed(1)}, spread=${cat.spread.toFixed(1)} pt  ${catIcon}`
        );
      }
    }

    const totalCount = spreadEval.fixtureResults.length;
    const skippedCount = spreadEval.skippedFixtures.length;
    const evaluatedCount = totalCount - skippedCount;
    const passedCount = spreadEval.passedFixtures.length;
    const failedCount = new Set(spreadEval.exceededFixtures.map((e) => e.fixtureName)).size;
    const inconclusiveCount = spreadEval.inconclusiveFixtures.length;

    console.log(
      `  Spread consistency       : ${passedCount}/${evaluatedCount} evaluated fixtures passed spread threshold (<= 1.0 pt)`
    );
    console.log(
      `  Summary breakdown        : ${evaluatedCount} evaluated, ${passedCount} passed, ${failedCount} failed, ${inconclusiveCount} inconclusive, ${skippedCount} skipped`
    );
    console.log(`  Consistency verdict      : ${scoreSpreadOk ? '✅ PASS' : '❌ FAIL'}`);
  }

  // ── Accuracy verdict ─────────────────────────────────────────────────────────

  console.log('\nAccuracy:');
  console.log(`  ${passCount}/${totalWithExpected} fixtures within expected score ranges`);

  const threshold = Math.ceil(totalWithExpected * 0.8); // 80 %
  const accuracyOk = passCount >= threshold;

  console.log('');
  if (
    !accuracyOk ||
    !latencyOk ||
    !techIndependenceOk ||
    !difficultyAwarenessOk ||
    !scoreSeparationOk ||
    !conciseAnswersOk ||
    !scoreSpreadOk
  ) {
    if (!accuracyOk)
      console.error(
        `❌ ACCURACY: only ${passCount}/${totalWithExpected} pass (need ≥ ${threshold})`
      );
    if (!latencyOk)
      console.error(`❌ LATENCY:  p95 = ${p95} ms exceeds ${LATENCY_TARGET_MS} ms target`);
    if (!techIndependenceOk)
      console.error(`❌ TECHNOLOGY INDEPENDENCE: score difference exceeds 1.0 point limit (PN-8, DR-05)`);
    if (!difficultyAwarenessOk)
      console.error(
        `❌ DIFFICULTY AWARENESS: basic answer did not earn full marks or advanced expectations not met (PN-3, DR-05)`
      );
    if (!scoreSeparationOk)
      console.error(`❌ SCORE SEPARATION: filler-heavy answers did not maintain high technical scores (S-5, FR-21)`);
    if (!conciseAnswersOk)
      console.error(
        `❌ CONCISE ANSWERS: concise answer scored lower than long vague answer or failed technical quality threshold (>= 3.50) (S-6, NFR-19)`
      );
    if (!scoreSpreadOk)
      console.error(
        `❌ SCORE SPREAD: one or more fixtures exceeded the 1.0 point spread threshold or were inconclusive (S-7, NFR-19)`
      );
    process.exit(1);
  } else {
    console.log(
      `✅ BENCHMARK PASSED — ${passCount}/${totalWithExpected} fixtures pass, p95 = ${p95} ms`
    );
  }
}

export { main };

if (import.meta.main) {
  main().catch((err) => {
    console.error(`Fatal: ${(err as Error).message}`);
    process.exit(1);
  });
}

