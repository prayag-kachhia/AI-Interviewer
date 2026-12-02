export type GeminiPricingTier = 'introductory' | 'standard' | 'custom';

export interface ModelRateCard {
  inputCostPer1M: number;
  outputCostPer1M: number;
  tier: Exclude<GeminiPricingTier, 'custom'>;
}

export interface ResolvedModelPricing {
  model: string;
  inputCostPer1M: number;
  outputCostPer1M: number;
  effectiveDate: string; // YYYY-MM-DD (UTC)
  pricingTier: GeminiPricingTier;
  isKnownModel: boolean;
}

// 2027-01-01T00:00:00.000Z: gemini-3.8-flash introductory pricing ends after 2026-12-31.
const FLASH_38_STANDARD_EFFECTIVE_UTC_MS = Date.UTC(2027, 0, 1, 0, 0, 0, 0);

export function normalizeEffectiveDate(effectiveDate?: Date | string): Date {
  if (effectiveDate instanceof Date) {
    if (Number.isNaN(effectiveDate.getTime())) {
      throw new Error('Invalid effectiveDate: Date is NaN');
    }
    return effectiveDate;
  }
  if (typeof effectiveDate === 'string' && effectiveDate.trim() !== '') {
    const parsed = new Date(effectiveDate.trim());
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Invalid effectiveDate: "${effectiveDate}"`);
    }
    return parsed;
  }
  return new Date();
}

export function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Returns the official Gemini Developer API rate card for a supported model at a given date.
 * - gemini-4-hydrogen: $1.50 / 1M input, $7.50 / 1M output (standard paid tier).
 * - gemini-3.8-flash: $0.75 / 1M input, $3.75 / 1M output through 2026-12-31 (introductory);
 *   $1.50 / 1M input, $7.50 / 1M output starting 2027-01-01 (standard paid tier).
 * - gemini-3.5-flash: $1.50 / 1M input, $9.00 / 1M output (standard paid tier).
 */
export function getKnownModelPricing(
  model: string,
  effectiveDate?: Date | string
): ModelRateCard | undefined {
  const date = normalizeEffectiveDate(effectiveDate);
  const normalized = model.trim();

  if (normalized === 'gemini-4-hydrogen') {
    return {
      inputCostPer1M: 1.5,
      outputCostPer1M: 7.5,
      tier: 'standard',
    };
  }

  if (normalized === 'gemini-3.8-flash') {
    const isStandardEffective = date.getTime() >= FLASH_38_STANDARD_EFFECTIVE_UTC_MS;
    return isStandardEffective
      ? { inputCostPer1M: 1.5, outputCostPer1M: 7.5, tier: 'standard' }
      : { inputCostPer1M: 0.75, outputCostPer1M: 3.75, tier: 'introductory' };
  }

  if (normalized === 'gemini-3.5-flash') {
    return {
      inputCostPer1M: 1.5,
      outputCostPer1M: 9.0,
      tier: 'standard',
    };
  }

  return undefined;
}

export function resolveDateAwareModelPricing(
  model: string,
  options: {
    effectiveDate?: Date | string;
    customInputCostPer1M?: number;
    customOutputCostPer1M?: number;
  } = {}
): ResolvedModelPricing | undefined {
  const date = normalizeEffectiveDate(options.effectiveDate);
  const effectiveDateStr = formatUtcDate(date);
  const known = getKnownModelPricing(model, date);

  const hasCustomInput = options.customInputCostPer1M !== undefined;
  const hasCustomOutput = options.customOutputCostPer1M !== undefined;

  if (!known && !(hasCustomInput && hasCustomOutput)) {
    return undefined;
  }

  const inputCostPer1M = hasCustomInput ? options.customInputCostPer1M! : known!.inputCostPer1M;
  const outputCostPer1M = hasCustomOutput ? options.customOutputCostPer1M! : known!.outputCostPer1M;
  const pricingTier: GeminiPricingTier =
    hasCustomInput || hasCustomOutput ? 'custom' : known!.tier;

  return {
    model: model.trim(),
    inputCostPer1M,
    outputCostPer1M,
    effectiveDate: effectiveDateStr,
    pricingTier,
    isKnownModel: Boolean(known),
  };
}
