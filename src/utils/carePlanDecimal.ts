import type { CareTaskRow, FertilizerProductInput, NutrientsDecimal } from '../types/carePlan';

const SCALE = 16;
const SCALE_FACTOR = 10n ** BigInt(SCALE);
const MAX_BIGINT_INT64 = 9223372036854775807n;

export const ZERO_NUTRIENTS: NutrientsDecimal = {
  N: '0',
  P2O5: '0',
  K2O: '0',
};

export function isCanonicalDecimalInt(value: string, allowZero: boolean): boolean {
  const re = allowZero ? /^(0|[1-9][0-9]{0,18})$/ : /^[1-9][0-9]{0,18}$/;
  if (!re.test(value)) return false;
  try {
    const parsed = BigInt(value);
    if (allowZero ? parsed < 0n : parsed <= 0n) return false;
    return parsed <= MAX_BIGINT_INT64;
  } catch {
    return false;
  }
}

export function isCanonicalPositiveTreeCount(value: string): boolean {
  if (!isCanonicalDecimalInt(value, false)) return false;
  const n = BigInt(value);
  return n >= 1n && n <= 100000n;
}

export function isCanonicalAmount(value: string): boolean {
  return /^(0|[1-9][0-9]{0,12})(\.[0-9]{1,8})?$/.test(value);
}

export function isCanonicalPositiveAmount(value: string): boolean {
  if (!isCanonicalAmount(value)) return false;
  return toScaledBigInt(value) > 0n;
}

export function isCanonicalNutrient(value: string): boolean {
  return /^(0|[1-9][0-9]{0,18})(\.[0-9]{1,16})?$/.test(value);
}

export function normalizePercentInputToFraction(rawPercent: string): string | null {
  const trimmed = rawPercent.trim();
  if (!/^(0|[1-9][0-9]{0,2})(\.[0-9]{1,6})?$/.test(trimmed)) {
    return null;
  }
  const scaledPercent = toScaledBigInt(trimmed);
  if (scaledPercent < 0n || scaledPercent > 100n * SCALE_FACTOR) {
    return null;
  }
  // Exact decimal division by 100: integer division on scaled value by 100n preserves up to 8 decimals
  const scaledFraction = scaledPercent / 100n;
  const out = formatScaledBigInt(scaledFraction, SCALE);
  // Check BE FertilizerDoseCalculator <= 8 fractional digits bound
  const dotIdx = out.indexOf('.');
  if (dotIdx !== -1 && out.length - dotIdx - 1 > 8) {
    return null;
  }
  return out;
}

export function fractionToPercentString(fraction: string): string {
  if (!isCanonicalAmount(fraction)) return '0';
  const scaled = toScaledBigInt(fraction) * 100n;
  return formatScaledBigInt(scaled, SCALE);
}

export function toScaledBigInt(value: string): bigint {
  if (!/^(0|[1-9][0-9]{0,24})(\.[0-9]{1,16})?$/.test(value)) {
    throw new Error(`Invalid decimal string: ${value}`);
  }
  const [intPart, fracPart = ''] = value.split('.');
  const paddedFrac = fracPart.padEnd(SCALE, '0').slice(0, SCALE);
  return BigInt(intPart) * SCALE_FACTOR + BigInt(paddedFrac);
}

export function formatScaledBigInt(scaled: bigint, scale: number = SCALE): string {
  const factor = 10n ** BigInt(scale);
  if (scaled === 0n) return '0';
  const sign = scaled < 0n ? '-' : '';
  const abs = scaled < 0n ? -scaled : scaled;
  const intPart = abs / factor;
  const fracRaw = (abs % factor).toString().padStart(scale, '0').replace(/0+$/, '');
  return fracRaw.length > 0 ? `${sign}${intPart.toString()}.${fracRaw}` : `${sign}${intPart.toString()}`;
}

export function addDecimals(a: string, b: string): string {
  return formatScaledBigInt(toScaledBigInt(a) + toScaledBigInt(b));
}

export function subtractDecimals(a: string, b: string): string {
  return formatScaledBigInt(toScaledBigInt(a) - toScaledBigInt(b));
}

export function mulDecimals(a: string, b: string): string {
  // Multiply two 16-decimal scaled BigInts cleanly without float precision loss
  const rawA = toScaledBigInt(a);
  const rawB = toScaledBigInt(b);
  const product = (rawA * rawB) / SCALE_FACTOR;
  return formatScaledBigInt(product);
}

export function compareDecimals(a: string, b: string): -1 | 0 | 1 {
  const va = toScaledBigInt(a);
  const vb = toScaledBigInt(b);
  if (va < vb) return -1;
  if (va > vb) return 1;
  return 0;
}

export function addNutrients(a: NutrientsDecimal, b: NutrientsDecimal): NutrientsDecimal {
  return {
    N: addDecimals(a.N, b.N),
    P2O5: addDecimals(a.P2O5, b.P2O5),
    K2O: addDecimals(a.K2O, b.K2O),
  };
}

export function subtractNutrientsChecked(
  total: NutrientsDecimal,
  released: NutrientsDecimal
): NutrientsDecimal | null {
  const keys = ['N', 'P2O5', 'K2O'] as const;
  for (const k of keys) {
    if (!isCanonicalNutrient(total[k]) || !isCanonicalNutrient(released[k])) {
      return null;
    }
    if (compareDecimals(total[k], released[k]) < 0) {
      return null;
    }
  }
  return {
    N: subtractDecimals(total.N, released.N),
    P2O5: subtractDecimals(total.P2O5, released.P2O5),
    K2O: subtractDecimals(total.K2O, released.K2O),
  };
}

export function isValidNutrientsDecimal(value: NutrientsDecimal | null | undefined): value is NutrientsDecimal {
  return Boolean(
    value &&
      isCanonicalNutrient(value.N) &&
      isCanonicalNutrient(value.P2O5) &&
      isCanonicalNutrient(value.K2O)
  );
}

export interface BudgetProjectionParams {
  numeric: boolean;
  completedTotal: NutrientsDecimal | null;
  reservedTotal: NutrientsDecimal | null;
  candidateNutrients: NutrientsDecimal;
  ceilingTotal: NutrientsDecimal | null;
  replacingOldPlanId: string | null;
  cycleId: string | null;
  oldPlanTasks: CareTaskRow[] | null;
  directReservedExcludingOldPlan?: NutrientsDecimal | null;
  directReleasedByOldPlan?: NutrientsDecimal | null;
  unknownLedgerOverride?: boolean;
}

export interface BudgetProjectionResult {
  hasKnownLedger: boolean;
  ceilingValid: boolean;
  releaseBasisResolved: boolean;
  releasedByOldPlan: NutrientsDecimal;
  effectiveReserved: NutrientsDecimal | null;
  projectedTotal: NutrientsDecimal | null;
  overCeiling: boolean;
}

export function computeBudgetProjection(params: BudgetProjectionParams): BudgetProjectionResult {
  const ceilingValid = isValidNutrientsDecimal(params.ceilingTotal);
  const hasKnownLedger =
    !params.unknownLedgerOverride &&
    isValidNutrientsDecimal(params.completedTotal) &&
    isValidNutrientsDecimal(params.reservedTotal);

  if (!params.numeric) {
    return {
      hasKnownLedger,
      ceilingValid,
      releaseBasisResolved: true,
      releasedByOldPlan: ZERO_NUTRIENTS,
      effectiveReserved: hasKnownLedger ? params.reservedTotal : null,
      projectedTotal: null,
      overCeiling: false,
    };
  }

  let releaseBasisResolved = true;
  let releasedByOldPlan: NutrientsDecimal = ZERO_NUTRIENTS;
  let effectiveReserved: NutrientsDecimal | null = hasKnownLedger ? params.reservedTotal : null;

  if (params.replacingOldPlanId) {
    if (
      hasKnownLedger &&
      params.reservedTotal &&
      isValidNutrientsDecimal(params.directReservedExcludingOldPlan)
    ) {
      const derivedRelease = subtractNutrientsChecked(
        params.reservedTotal,
        params.directReservedExcludingOldPlan
      );
      if (derivedRelease) {
        releasedByOldPlan = derivedRelease;
        effectiveReserved = params.directReservedExcludingOldPlan;
      } else {
        releaseBasisResolved = false;
        effectiveReserved = null;
      }
    } else if (
      hasKnownLedger &&
      params.reservedTotal &&
      isValidNutrientsDecimal(params.directReleasedByOldPlan)
    ) {
      const remaining = subtractNutrientsChecked(
        params.reservedTotal,
        params.directReleasedByOldPlan
      );
      if (remaining) {
        releasedByOldPlan = params.directReleasedByOldPlan;
        effectiveReserved = remaining;
      } else {
        releaseBasisResolved = false;
        effectiveReserved = null;
      }
    } else if (params.oldPlanTasks !== null) {
      let sum = ZERO_NUTRIENTS;
      let malformed = false;
      for (const task of params.oldPlanTasks) {
        if (
          task.plan_id === params.replacingOldPlanId &&
          (!params.cycleId || task.cycle_id === params.cycleId) &&
          task.state === 'SCHEDULED'
        ) {
          if (!isValidNutrientsDecimal(task.reservation)) {
            malformed = true;
            break;
          }
          sum = addNutrients(sum, task.reservation);
        }
      }
      if (malformed || !hasKnownLedger || !params.reservedTotal) {
        releaseBasisResolved = false;
        effectiveReserved = null;
      } else {
        const remaining = subtractNutrientsChecked(params.reservedTotal, sum);
        if (remaining) {
          releasedByOldPlan = sum;
          effectiveReserved = remaining;
        } else {
          releaseBasisResolved = false;
          effectiveReserved = null;
        }
      }
    } else {
      releaseBasisResolved = false;
      effectiveReserved = null;
    }
  }

  const candidateValid = isValidNutrientsDecimal(params.candidateNutrients);
  const projectedTotal =
    hasKnownLedger &&
    releaseBasisResolved &&
    params.completedTotal &&
    effectiveReserved &&
    candidateValid
      ? addNutrients(addNutrients(params.completedTotal, effectiveReserved), params.candidateNutrients)
      : null;

  const overCeiling = Boolean(
    ceilingValid &&
      params.ceilingTotal &&
      projectedTotal &&
      exceedsNutrients(projectedTotal, params.ceilingTotal)
  );

  return {
    hasKnownLedger,
    ceilingValid,
    releaseBasisResolved,
    releasedByOldPlan,
    effectiveReserved,
    projectedTotal,
    overCeiling,
  };
}

export function exceedsNutrients(candidate: NutrientsDecimal, ceiling: NutrientsDecimal): boolean {
  return (
    compareDecimals(candidate.N, ceiling.N) > 0 ||
    compareDecimals(candidate.P2O5, ceiling.P2O5) > 0 ||
    compareDecimals(candidate.K2O, ceiling.K2O) > 0
  );
}

export function computeProductsDose(
  products: FertilizerProductInput[],
  treeCount: string
): {
  perTree: NutrientsDecimal;
  total: NutrientsDecimal;
  totalProductGrams: string;
} {
  if (!isCanonicalPositiveTreeCount(treeCount) || products.length === 0 || products.length > 20) {
    throw new Error('Invalid products or treeCount');
  }
  let perTree: NutrientsDecimal = { ...ZERO_NUTRIENTS };
  let gramsPerTreeSum = '0';
  for (const product of products) {
    if (!isCanonicalPositiveAmount(product.gramsPerTree)) {
      throw new Error('Invalid gramsPerTree');
    }
    const nFrac = product.fractions.N;
    const pFrac = product.fractions.P2O5;
    const kFrac = product.fractions.K2O;
    if (!isCanonicalAmount(nFrac) || !isCanonicalAmount(pFrac) || !isCanonicalAmount(kFrac)) {
      throw new Error('Invalid nutrient fractions');
    }
    const fracSum = addDecimals(addDecimals(nFrac, pFrac), kFrac);
    if (compareDecimals(fracSum, '0') <= 0 || compareDecimals(fracSum, '1') > 0) {
      throw new Error('Fractions must be > 0 and <= 1 total');
    }
    const itemPerTree: NutrientsDecimal = {
      N: mulDecimals(nFrac, product.gramsPerTree),
      P2O5: mulDecimals(pFrac, product.gramsPerTree),
      K2O: mulDecimals(kFrac, product.gramsPerTree),
    };
    perTree = addNutrients(perTree, itemPerTree);
    gramsPerTreeSum = addDecimals(gramsPerTreeSum, product.gramsPerTree);
  }
  return {
    perTree,
    total: {
      N: mulDecimals(perTree.N, treeCount),
      P2O5: mulDecimals(perTree.P2O5, treeCount),
      K2O: mulDecimals(perTree.K2O, treeCount),
    },
    totalProductGrams: mulDecimals(gramsPerTreeSum, treeCount),
  };
}

export function formatDecimalDisplay(raw: string | null | undefined, locale: string): string {
  if (raw === null || raw === undefined || raw === '') return '—';
  const match = /^(-?[0-9]+)(?:\.([0-9]+))?$/.exec(raw.trim());
  if (!match) return raw;
  const [, intRaw, fracRaw] = match;
  const neg = intRaw.startsWith('-');
  const absInt = neg ? intRaw.slice(1) : intRaw;
  const sep = locale.startsWith('vi') ? '.' : ',';
  const dec = locale.startsWith('vi') ? ',' : '.';
  const grouped = absInt.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  const trimmedFrac = fracRaw ? fracRaw.replace(/0+$/, '') : '';
  return `${neg ? '-' : ''}${grouped}${trimmedFrac ? dec + trimmedFrac : ''}`;
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [yStr, mStr, dStr] = value.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function addOneYearIsoDate(startDate: string): string {
  if (!isValidIsoDate(startDate)) return '';
  const [yStr, mStr, dStr] = startDate.split('-');
  const y = Number(yStr) + 1;
  const m = Number(mStr);
  const d = Number(dStr);
  // Matches Java LocalDate.plusYears(1): leap day Feb 29 -> Feb 28 next year
  if (m === 2 && d === 29) {
    return `${String(y).padStart(4, '0')}-02-28`;
  }
  return `${String(y).padStart(4, '0')}-${mStr}-${dStr}`;
}

export function addDaysIsoDate(dateStr: string, days: number): string {
  if (!isValidIsoDate(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function daysBetweenIsoDates(fromStr: string, toStr: string): number {
  const [y1, m1, d1] = fromStr.split('-').map(Number);
  const [y2, m2, d2] = toStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export function todayHoChiMinhDate(): string {
  // Format exact YYYY-MM-DD in Asia/Ho_Chi_Minh without depending on device timezone
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(new Date());
}

export function formatIsoDateDisplay(isoDate: string | null | undefined): string {
  if (!isoDate || !isValidIsoDate(isoDate)) return isoDate ?? '—';
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function formatInstantHoChiMinh(instantStr: string | null | undefined): string {
  if (!instantStr) return '—';
  const dt = new Date(instantStr);
  if (Number.isNaN(dt.getTime())) return instantStr;
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${fmt.format(dt).replace(',', ' ·')} UTC+7`;
}

export interface CareAiCycleWindowDefaults {
  minStart: string;
  lastInclusiveCycleDate: string | null;
  hasValidDatesRemaining: boolean;
  defaultStart: string;
  defaultEnd: string;
}

export type CareAiDateIssue =
  | 'INVALID_START'
  | 'INVALID_END'
  | 'START_IN_PAST'
  | 'START_BEFORE_CYCLE'
  | 'START_AFTER_CYCLE_END'
  | 'END_BEFORE_START'
  | 'END_AFTER_CYCLE_END'
  | 'RANGE_TOO_LONG'
  | 'CYCLE_NO_VALID_DATES';

export interface CareAiDateRangeValidation {
  valid: boolean;
  noValidDatesRemaining: boolean;
  lastInclusiveCycleDate: string | null;
  minStart: string;
  startIssue: CareAiDateIssue | null;
  endIssue: CareAiDateIssue | null;
  cycleExhausted: boolean;
}

export function computeCycleAiWindowDefaults(params: {
  todayIso: string;
  cycleStartDate?: string | null;
  cycleEndDate?: string | null;
}): CareAiCycleWindowDefaults {
  const { todayIso, cycleStartDate, cycleEndDate } = params;
  const hasCycleDates = Boolean(
    cycleStartDate &&
      cycleEndDate &&
      isValidIsoDate(cycleStartDate) &&
      isValidIsoDate(cycleEndDate)
  );
  const hasPositiveCycle = Boolean(
    hasCycleDates && (cycleEndDate as string) > (cycleStartDate as string)
  );
  const lastInclusiveCycleDate = hasPositiveCycle
    ? addDaysIsoDate(cycleEndDate as string, -1)
    : null;
  const minStart =
    hasCycleDates && (cycleStartDate as string) > todayIso
      ? (cycleStartDate as string)
      : todayIso;

  if (!hasCycleDates) {
    return {
      minStart,
      lastInclusiveCycleDate: null,
      hasValidDatesRemaining: true,
      defaultStart: minStart,
      defaultEnd: addDaysIsoDate(minStart, 13),
    };
  }

  if (!hasPositiveCycle || lastInclusiveCycleDate === null || lastInclusiveCycleDate < minStart) {
    return {
      minStart,
      lastInclusiveCycleDate,
      hasValidDatesRemaining: false,
      defaultStart: minStart,
      defaultEnd: minStart,
    };
  }

  const twoWeekEnd = addDaysIsoDate(minStart, 13);
  return {
    minStart,
    lastInclusiveCycleDate,
    hasValidDatesRemaining: true,
    defaultStart: minStart,
    defaultEnd: twoWeekEnd <= lastInclusiveCycleDate ? twoWeekEnd : lastInclusiveCycleDate,
  };
}

export function validateCareAiDateRange(params: {
  windowStart: string;
  windowEnd: string;
  todayIso: string;
  cycleStartDate?: string | null;
  cycleEndDate?: string | null;
}): CareAiDateRangeValidation {
  const { windowStart, windowEnd, todayIso, cycleStartDate, cycleEndDate } = params;
  const defaults = computeCycleAiWindowDefaults({
    todayIso,
    cycleStartDate,
    cycleEndDate,
  });

  if (!defaults.hasValidDatesRemaining) {
    return {
      valid: false,
      noValidDatesRemaining: true,
      lastInclusiveCycleDate: defaults.lastInclusiveCycleDate,
      minStart: defaults.minStart,
      startIssue: null,
      endIssue: null,
      cycleExhausted: true,
    };
  }

  const hasPositiveCycle = Boolean(
    cycleStartDate &&
      cycleEndDate &&
      isValidIsoDate(cycleStartDate) &&
      isValidIsoDate(cycleEndDate) &&
      cycleEndDate > cycleStartDate
  );

  let startIssue: CareAiDateIssue | null = null;
  let endIssue: CareAiDateIssue | null = null;

  if (!isValidIsoDate(windowStart)) {
    startIssue = 'INVALID_START';
  } else if (windowStart < todayIso) {
    startIssue = 'START_IN_PAST';
  } else if (hasPositiveCycle && windowStart < (cycleStartDate as string)) {
    startIssue = 'START_BEFORE_CYCLE';
  } else if (hasPositiveCycle && windowStart >= (cycleEndDate as string)) {
    startIssue = 'START_AFTER_CYCLE_END';
  }

  if (!isValidIsoDate(windowEnd)) {
    endIssue = 'INVALID_END';
  } else if (!startIssue) {
    if (windowEnd < windowStart) {
      endIssue = 'END_BEFORE_START';
    } else if (hasPositiveCycle && windowEnd >= (cycleEndDate as string)) {
      endIssue = 'END_AFTER_CYCLE_END';
    } else {
      const span = daysBetweenIsoDates(windowStart, windowEnd);
      if (span < 0 || span >= 30) {
        endIssue = 'RANGE_TOO_LONG';
      }
    }
  } else if (hasPositiveCycle && windowEnd >= (cycleEndDate as string)) {
    endIssue = 'END_AFTER_CYCLE_END';
  }

  return {
    valid: startIssue === null && endIssue === null,
    noValidDatesRemaining: false,
    lastInclusiveCycleDate: defaults.lastInclusiveCycleDate,
    minStart: defaults.minStart,
    startIssue,
    endIssue,
    cycleExhausted: false,
  };
}
