import type {
  CareApiErrorInfo,
  CareRuleEvent,
  CareRuleSummary,
  NutrientsDecimal,
} from '../types/carePlan';
import type { CareAiRuleDetailView } from '../types/careAiProposal';
import {
  compareDecimals,
  exceedsNutrients,
  isCanonicalDecimalInt,
  isCanonicalPositiveAmount,
  isValidIsoDate,
  isValidNutrientsDecimal,
} from './carePlanDecimal';

export type CareRuleClassificationKind =
  | 'none'
  | 'loading'
  | 'error'
  | 'not_applicable'
  | 'fixed_legacy_rule'
  | 'variable_envelope'
  | 'unsupported_schema';

export interface ValidatedEnvelopeRule {
  ruleRevisionId: string;
  ruleKey: string;
  version: string;
  validFrom: string;
  validUntil: string;
  detail: CareAiRuleDetailView;
}

export interface UnsupportedRuleEntry {
  ruleRevisionId: string;
  ruleKey: string;
  schemaVersion: string | null;
}

export interface CareRuleClassification {
  kind: CareRuleClassificationKind;
  fixedRules: CareRuleSummary[];
  envelopeRules: ValidatedEnvelopeRule[];
  unsupportedRules: UnsupportedRuleEntry[];
  error: CareApiErrorInfo | null;
  hasWithdrawnSummary: boolean;
  forDate: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isValidProductInput(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  if (typeof value.productCode !== 'string' || !value.productCode.trim()) return false;
  if (typeof value.gramsPerTree !== 'string' || !isCanonicalPositiveAmount(value.gramsPerTree)) {
    return false;
  }
  return isValidNutrientsDecimal(value.fractions as NutrientsDecimal | null | undefined);
}

/**
 * Validates that a backend `CCP-ENVELOPE-2` artifact carries bounded products,
 * valid event constraints, and nutrient ceilings without synthesizing fake fixed events.
 */
export function isValidEnvelopeArtifact(
  artifact: unknown,
  forDate: string
): boolean {
  if (!isPlainRecord(artifact)) return false;
  if (artifact.schemaVersion !== 'CCP-ENVELOPE-2') return false;
  if (artifact.simulationOnly === true) return false;
  if (typeof artifact.validFrom === 'string') {
    if (!isValidIsoDate(artifact.validFrom) || forDate < artifact.validFrom) return false;
  }
  if (typeof artifact.validUntil === 'string') {
    if (!isValidIsoDate(artifact.validUntil) || forDate > artifact.validUntil) return false;
  }
  if (!isValidNutrientsDecimal(artifact.ceilingPerTree as NutrientsDecimal | null | undefined)) {
    return false;
  }
  if (!Array.isArray(artifact.allowedProducts) || artifact.allowedProducts.length === 0) {
    return false;
  }
  for (const prod of artifact.allowedProducts) {
    if (!isPlainRecord(prod)) return false;
    if (typeof prod.productId !== 'string' || !prod.productId.trim()) return false;
    if (
      typeof prod.gramsPerTreeMin !== 'string' ||
      !isCanonicalPositiveAmount(prod.gramsPerTreeMin) ||
      typeof prod.gramsPerTreeMax !== 'string' ||
      !isCanonicalPositiveAmount(prod.gramsPerTreeMax) ||
      typeof prod.gramsPerTreeStep !== 'string' ||
      !isCanonicalPositiveAmount(prod.gramsPerTreeStep)
    ) {
      return false;
    }
    if (compareDecimals(prod.gramsPerTreeMin, prod.gramsPerTreeMax) > 0) {
      return false;
    }
    if (!isValidNutrientsDecimal(prod.fractions as NutrientsDecimal | null | undefined)) {
      return false;
    }
  }
  if (!Array.isArray(artifact.eventConstraints) || artifact.eventConstraints.length === 0) {
    return false;
  }
  for (const ev of artifact.eventConstraints) {
    if (!isPlainRecord(ev)) return false;
    if (typeof ev.constraintId !== 'string' || !ev.constraintId.trim()) return false;
    if (
      typeof ev.windowStart !== 'string' ||
      !isValidIsoDate(ev.windowStart) ||
      typeof ev.windowEnd !== 'string' ||
      !isValidIsoDate(ev.windowEnd) ||
      ev.windowStart > ev.windowEnd
    ) {
      return false;
    }
    if (
      ev.minimumPerTree !== undefined &&
      ev.maximumPerTree !== undefined &&
      (!isValidNutrientsDecimal(ev.minimumPerTree as NutrientsDecimal | null | undefined) ||
        !isValidNutrientsDecimal(ev.maximumPerTree as NutrientsDecimal | null | undefined) ||
        exceedsNutrients(
          ev.minimumPerTree as NutrientsDecimal,
          ev.maximumPerTree as NutrientsDecimal
        ))
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Extracts validated fixed-dose events ONLY from a legacy `CCP-RULE-1` detail artifact.
 * Rejects variable envelopes (`CCP-ENVELOPE-2`) and unknown schema versions.
 */
export function extractFixedLegacyEvents(artifact: unknown): CareRuleEvent[] | null {
  if (!isPlainRecord(artifact)) return null;
  if (artifact.simulationOnly === true) return null;
  const schema = typeof artifact.schemaVersion === 'string' ? artifact.schemaVersion : null;
  if (schema !== null && schema !== 'CCP-RULE-1') return null;
  if (artifact.allowedProducts !== undefined || artifact.eventConstraints !== undefined) {
    return null;
  }
  if (!Array.isArray(artifact.events) || artifact.events.length === 0) return null;

  const parsed: CareRuleEvent[] = [];
  for (const rawEv of artifact.events) {
    if (!isPlainRecord(rawEv)) return null;
    if (typeof rawEv.eventId !== 'string' || !rawEv.eventId.trim()) return null;
    if (
      typeof rawEv.windowStart !== 'string' ||
      !isValidIsoDate(rawEv.windowStart) ||
      typeof rawEv.windowEnd !== 'string' ||
      !isValidIsoDate(rawEv.windowEnd) ||
      rawEv.windowStart > rawEv.windowEnd
    ) {
      return null;
    }
    if (!Array.isArray(rawEv.products) || rawEv.products.length === 0) return null;
    if (!rawEv.products.every(isValidProductInput)) return null;
    if (
      !isValidNutrientsDecimal(rawEv.minimumPerTree as NutrientsDecimal | null | undefined) ||
      !isValidNutrientsDecimal(rawEv.maximumPerTree as NutrientsDecimal | null | undefined) ||
      exceedsNutrients(
        rawEv.minimumPerTree as NutrientsDecimal,
        rawEv.maximumPerTree as NutrientsDecimal
      )
    ) {
      return null;
    }
    const spacing =
      typeof rawEv.minimumSpacingDays === 'string' &&
      isCanonicalDecimalInt(rawEv.minimumSpacingDays, true)
        ? rawEv.minimumSpacingDays
        : '0';
    parsed.push({
      eventId: rawEv.eventId,
      label: typeof rawEv.label === 'string' ? rawEv.label : undefined,
      windowStart: rawEv.windowStart,
      windowEnd: rawEv.windowEnd,
      minimumSpacingDays: spacing,
      minimumPerTree: rawEv.minimumPerTree as NutrientsDecimal,
      maximumPerTree: rawEv.maximumPerTree as NutrientsDecimal,
      products: rawEv.products as CareRuleEvent['products'],
    });
  }
  return parsed;
}

function isNotApplicableDetailFailure(err: CareApiErrorInfo): boolean {
  if (err.status === 404) return true;
  if (err.status === 422) {
    return (
      err.code === 'CCP_RULE_NOT_APPLICABLE' ||
      err.code === 'CCP_NEEDS_AGRONOMIC_REVIEW' ||
      err.code === 'CCPA_NO_APPROVED_ENVELOPE' ||
      err.code === 'CCP_INVALID_RECIPE'
    );
  }
  return false;
}

/**
 * Classifies zone fertilizer rules strictly from fetched rule detail artifacts (or static design fixtures).
 * Never treats a summary missing `events` as proof that no approved formula exists.
 */
export function classifyCareRules(params: {
  summaries: CareRuleSummary[];
  detailsById: Record<string, CareAiRuleDetailView>;
  detailErrorsById: Record<string, CareApiErrorInfo>;
  isLoadingDetails: boolean;
  forDate: string;
  isFixture?: boolean;
}): CareRuleClassification {
  const { summaries, detailsById, detailErrorsById, isLoadingDetails, forDate, isFixture = false } = params;
  const hasWithdrawnSummary = summaries.some((r) => r.reviewState === 'WITHDRAWN');
  const approvedSummaries = summaries.filter((r) => r.reviewState === 'APPROVED');

  if (approvedSummaries.length === 0) {
    return {
      kind: 'none',
      fixedRules: [],
      envelopeRules: [],
      unsupportedRules: [],
      error: null,
      hasWithdrawnSummary,
      forDate,
    };
  }

  // Static design fixtures in DEV mode do not perform HTTP detail reads.
  if (isFixture) {
    const fixtureFixed = approvedSummaries.filter(
      (r) => Array.isArray(r.events) && r.events.length > 0
    );
    return {
      kind: fixtureFixed.length > 0 ? 'fixed_legacy_rule' : 'none',
      fixedRules: fixtureFixed,
      envelopeRules: [],
      unsupportedRules: [],
      error: null,
      hasWithdrawnSummary,
      forDate,
    };
  }

  if (isLoadingDetails) {
    return {
      kind: 'loading',
      fixedRules: [],
      envelopeRules: [],
      unsupportedRules: [],
      error: null,
      hasWithdrawnSummary,
      forDate,
    };
  }

  const fixedRules: CareRuleSummary[] = [];
  const envelopeRules: ValidatedEnvelopeRule[] = [];
  const unsupportedRules: UnsupportedRuleEntry[] = [];
  const readErrors: CareApiErrorInfo[] = [];
  const notApplicableErrors: CareApiErrorInfo[] = [];
  let unverifiedCount = 0;

  for (const summary of approvedSummaries) {
    const detail = detailsById[summary.ruleRevisionId];
    const err = detailErrorsById[summary.ruleRevisionId];

    if (!detail) {
      if (err) {
        if (isNotApplicableDetailFailure(err)) {
          notApplicableErrors.push(err);
        } else {
          readErrors.push(err);
        }
      } else {
        unverifiedCount += 1;
      }
      continue;
    }

    const validFrom = detail.validFrom;
    const validUntil = detail.validUntil;
    const detailValidDates =
      typeof validFrom === 'string' &&
      typeof validUntil === 'string' &&
      isValidIsoDate(validFrom) &&
      isValidIsoDate(validUntil) &&
      forDate >= validFrom &&
      forDate <= validUntil;

    if (
      detail.ruleRevisionId !== summary.ruleRevisionId ||
      detail.reviewState !== 'APPROVED' ||
      detail.simulationOnly === true ||
      !detailValidDates ||
      typeof validFrom !== 'string' ||
      typeof validUntil !== 'string'
    ) {
      notApplicableErrors.push({
        status: 422,
        code: 'CCP_RULE_NOT_APPLICABLE',
        field: null,
        retryable: false,
        readbackRequired: false,
        message: 'Khung liều lượng không còn hiệu lực hoặc không khớp ngày áp dụng.',
      });
      continue;
    }

    const artifact = detail.artifact;
    if (!isPlainRecord(artifact)) {
      unsupportedRules.push({
        ruleRevisionId: detail.ruleRevisionId,
        ruleKey: detail.ruleKey,
        schemaVersion: null,
      });
      continue;
    }

    const schemaVersion =
      typeof artifact.schemaVersion === 'string' ? artifact.schemaVersion : null;

    if (schemaVersion === 'CCP-ENVELOPE-2') {
      if (isValidEnvelopeArtifact(artifact, forDate)) {
        envelopeRules.push({
          ruleRevisionId: detail.ruleRevisionId,
          ruleKey: detail.ruleKey,
          version: detail.version,
          validFrom,
          validUntil,
          detail,
        });
      } else {
        unsupportedRules.push({
          ruleRevisionId: detail.ruleRevisionId,
          ruleKey: detail.ruleKey,
          schemaVersion,
        });
      }
      continue;
    }

    const fixedEvents = extractFixedLegacyEvents(artifact);
    if (fixedEvents) {
      fixedRules.push({
        ...summary,
        ruleKey: detail.ruleKey,
        version: detail.version,
        reviewState: detail.reviewState,
        simulationOnly: detail.simulationOnly,
        reviewReference: detail.reviewReference,
        validFrom: detail.validFrom,
        validUntil: detail.validUntil,
        artifactHash: detail.artifactHash,
        ceilingPerTree: isValidNutrientsDecimal(
          artifact.ceilingPerTree as NutrientsDecimal | null | undefined
        )
          ? (artifact.ceilingPerTree as NutrientsDecimal)
          : undefined,
        events: fixedEvents,
      });
      continue;
    }

    unsupportedRules.push({
      ruleRevisionId: detail.ruleRevisionId,
      ruleKey: detail.ruleKey,
      schemaVersion,
    });
  }

  if (fixedRules.length > 0) {
    return {
      kind: 'fixed_legacy_rule',
      fixedRules,
      envelopeRules,
      unsupportedRules,
      error: null,
      hasWithdrawnSummary,
      forDate,
    };
  }

  if (envelopeRules.length > 0) {
    return {
      kind: 'variable_envelope',
      fixedRules: [],
      envelopeRules,
      unsupportedRules,
      error: null,
      hasWithdrawnSummary,
      forDate,
    };
  }

  if (readErrors.length > 0 || unverifiedCount > 0) {
    return {
      kind: 'error',
      fixedRules: [],
      envelopeRules: [],
      unsupportedRules,
      error: readErrors[0] ?? {
        status: null,
        code: 'RULE_DETAIL_UNVERIFIED',
        field: null,
        retryable: true,
        readbackRequired: false,
        message: 'Chưa xác minh được chi tiết khung liều lượng.',
      },
      hasWithdrawnSummary,
      forDate,
    };
  }

  if (unsupportedRules.length > 0) {
    return {
      kind: 'unsupported_schema',
      fixedRules: [],
      envelopeRules: [],
      unsupportedRules,
      error: null,
      hasWithdrawnSummary,
      forDate,
    };
  }

  return {
    kind: 'not_applicable',
    fixedRules: [],
    envelopeRules: [],
    unsupportedRules: [],
    error: notApplicableErrors[0] ?? null,
    hasWithdrawnSummary,
    forDate,
  };
}
