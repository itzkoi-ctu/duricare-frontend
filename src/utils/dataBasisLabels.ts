import type { DataBasis, SensorReading } from '../types/sensor';
import type { SoilMetricStatistics } from '../types/overview';

export type NormalizedDataBasis = 'SYNTHETIC_TEST' | 'UNVERIFIED_TELEMETRY' | 'UNSPECIFIED';

export function normalizeDataBasis(basis?: DataBasis | string | null): NormalizedDataBasis {
  if (basis === 'SYNTHETIC_TEST') return 'SYNTHETIC_TEST';
  if (basis === 'UNVERIFIED_TELEMETRY') return 'UNVERIFIED_TELEMETRY';
  return 'UNSPECIFIED';
}

export interface DataBasisMeta {
  normalized: NormalizedDataBasis;
  label: string;
  badgeClass: string;
  isSynthetic: boolean;
}

/**
 * Unified dataBasis badge styling & copy across all surfaces:
 * - SYNTHETIC_TEST -> "Mô phỏng / kiểm thử"
 * - UNVERIFIED_TELEMETRY -> "Chưa kiểm chứng"
 * - UNSPECIFIED / null / missing / unknown future enum -> "Chưa xác định"
 * Never labels any basis as physical, verified, or calibrated.
 */
export function getDataBasisMeta(
  basis?: DataBasis | string | null,
  t: (k: string) => string = k => k
): DataBasisMeta {
  const normalized = normalizeDataBasis(basis);
  switch (normalized) {
    case 'SYNTHETIC_TEST':
      return {
        normalized,
        label: t('Mô phỏng / kiểm thử'),
        badgeClass:
          'h-[26px] px-2 rounded-[6px] border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-xs font-medium inline-flex items-center whitespace-nowrap',
        isSynthetic: true,
      };
    case 'UNVERIFIED_TELEMETRY':
      return {
        normalized,
        label: t('Chưa kiểm chứng'),
        badgeClass:
          'h-[26px] px-2 rounded-[6px] border border-[#E2E8F0] dark:border-[#334155] bg-[#EFF4FF] dark:bg-[#172D4A] text-[#0F172A] dark:text-[#F8FAFC] text-xs font-medium inline-flex items-center whitespace-nowrap',
        isSynthetic: false,
      };
    case 'UNSPECIFIED':
    default:
      return {
        normalized: 'UNSPECIFIED',
        label: t('Chưa xác định'),
        badgeClass:
          'h-[26px] px-2 rounded-[6px] border border-[#E2E8F0] dark:border-[#334155] bg-slate-100 dark:bg-slate-800 text-[#475569] dark:text-[#CBD5E1] text-xs font-medium inline-flex items-center whitespace-nowrap',
        isSynthetic: false,
      };
  }
}

export function formatSoilDisplayUnit(
  unit: string | null | undefined,
  t: (k: string) => string = k => k,
  options?: { unitlessWhenNull?: boolean }
): string {
  if (unit === 'NONE') {
    return t('Không đơn vị');
  }
  if (!unit || unit.trim() === '') {
    return options?.unitlessWhenNull ? t('Không đơn vị') : t('Chưa rõ đơn vị');
  }
  return unit;
}

/**
 * Computes conservative local 7-day display statistics across all source-inclusive rows
 * without removing SYNTHETIC_TEST rows or inferring verified identity from missing fields.
 */
export function computeSoilStatsFromReadings(
  rows: SensorReading[],
  expectedUnit?: string | null
): SoilMetricStatistics {
  if (rows.length === 0) {
    return {
      points: 0,
      min: null,
      max: null,
      mean: null,
      dataBases: [],
      containsSynthetic: false,
      unitAssurance: 'UNVERIFIED',
    };
  }
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let sum = 0;
  let count = 0;
  const bases = new Set<string>();
  const hasExpectedUnit = typeof expectedUnit === 'string' && expectedUnit.length > 0;
  let allUniform = hasExpectedUnit;

  for (const r of rows) {
    if (typeof r.value === 'number' && Number.isFinite(r.value)) {
      if (r.value < min) min = r.value;
      if (r.value > max) max = r.value;
      sum += r.value;
      count += 1;
    }
    if (r.dataBasis) bases.add(r.dataBasis);
    else bases.add('UNKNOWN');

    const unitMatches =
      hasExpectedUnit &&
      typeof r.observedUnit === 'string' &&
      r.observedUnit.length > 0 &&
      r.observedUnit === expectedUnit;
    const identityVerified = r.identityAssurance === 'ROUTING_ONLY';
    if (!unitMatches || !identityVerified) {
      allUniform = false;
    }
  }

  return {
    points: rows.length,
    min: count > 0 ? min : null,
    max: count > 0 ? max : null,
    mean: count > 0 ? sum / count : null,
    dataBases: Array.from(bases),
    containsSynthetic: bases.has('SYNTHETIC_TEST'),
    unitAssurance: allUniform ? 'VERIFIED_UNIFORM' : 'UNVERIFIED',
  };
}
