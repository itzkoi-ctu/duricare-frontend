import type { MetricData } from '../types/overview';
import type { DataBasis, SensorReading, SensorType } from '../types/sensor';
import type {
  ZoneSourceAssignmentItem,
  ZoneSourceStatusResponse,
} from '../types/zoneSource';
import { formatProvenanceLabel } from './metricLabels';

export function normalizeLineageId(raw: string | number | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw >= 0 ? String(raw) : null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface ResolvedSourceLineage {
  /** Human-readable primary source display label (never fabricates authenticated identity) */
  primaryLabel: string;
  /** True when provenance comes from an explicit assignment/stream or legacy source rather than null/unknown */
  hasKnownSource: boolean;
  /** True when the matched assignment is the active/open stream assignment vs historical/closed/unmatched */
  isCurrentAssignment: boolean;
  /** True when the reading references an assignmentId that does NOT match the current active assignment */
  isHistoricalAssignment: boolean;
  /** Provider display label if matched via assignmentId/additive DTO */
  providerLabel: string | null;
  /** Stream display label if matched via assignmentId/additive DTO */
  streamLabel: string | null;
  /** Raw lineage identifiers kept separated for collapsible technical disclosure */
  streamId: string | null;
  assignmentId: string | null;
  timeBasis: string | null;
  identityAssurance: string | null;
  legacySource: string | null;
  /** Neutral assurance hint when ROUTING_ONLY */
  assuranceHint: string | null;
}

export interface ResolveSourceInput {
  sensorType: SensorType | string;
  legacySource?: string | null;
  recordedAt?: string | null;
  dataBasis?: string | null;
  streamId?: string | number | null;
  assignmentId?: string | number | null;
  publicProviderLabel?: string | null;
  publicStreamLabel?: string | null;
  timeBasis?: string | null;
  identityAssurance?: string | null;
  sourceStatus?: ZoneSourceStatusResponse | null;
  historicalAssignments?: ZoneSourceAssignmentItem[] | null;
}

function getIdentityAssuranceHint(
  identityAssurance: string | null,
  t: (key: string) => string
): string | null {
  if (!identityAssurance) return null;
  if (identityAssurance === 'ROUTING_ONLY') {
    return t('Định danh theo định tuyến');
  }
  return identityAssurance;
}

export type TranslateFn = (
  source: string,
  values?: readonly (string | number | null)[]
) => string;

const defaultTranslate: TranslateFn = (source, values = []) =>
  values.reduce<string>(
    (acc, val, idx) => acc.replace(new RegExp(`\\{${idx}\\}`, 'g'), String(val ?? '')),
    source
  );

/**
 * Resolves verified source & lineage copy for ONE telemetry record without timestamp-proximity
 * inference, historical assignment conflation, or cross-record overrides.
 */
export function resolveMetricSourceLineage(
  input: ResolveSourceInput,
  t: TranslateFn = defaultTranslate
): ResolvedSourceLineage {
  const streamId = normalizeLineageId(input.streamId);
  const assignmentId = normalizeLineageId(input.assignmentId);
  const legacySource = input.legacySource ?? null;
  const timeBasis = input.timeBasis ?? null;
  const identityAssurance = input.identityAssurance ?? null;
  const assuranceHint = getIdentityAssuranceHint(identityAssurance, t);

  const sensorStatusItem = input.sourceStatus?.items?.find(
    item => item.sensorType === input.sensorType
  );
  const currentAssignments = sensorStatusItem?.currentAssignments ?? [];
  const openCurrentAssignments = currentAssignments.filter(
    item => item.assignmentState === 'OPEN'
  );

  // 1. Strict match by exact assignmentId (with streamId consistency check) takes precedence
  // so an explicit record assignment can never be masked by an external/additive label.
  if (assignmentId !== null) {
    const matchedCurrent = currentAssignments.find(item => {
      if (normalizeLineageId(item.assignmentId) !== assignmentId) return false;
      if (streamId !== null && normalizeLineageId(item.streamId) !== streamId) return false;
      return true;
    });

    if (matchedCurrent) {
      const isCurrent = matchedCurrent.assignmentState === 'OPEN';
      const base = matchedCurrent.publicStreamLabel
        ? `${matchedCurrent.publicProviderLabel} · ${matchedCurrent.publicStreamLabel}`
        : matchedCurrent.publicProviderLabel;
      const primaryLabel = isCurrent
        ? base
        : `${base} (${t('Gán cũ #{0}', [matchedCurrent.assignmentId])})`;
      return {
        primaryLabel,
        hasKnownSource: true,
        isCurrentAssignment: isCurrent,
        isHistoricalAssignment: !isCurrent,
        providerLabel: matchedCurrent.publicProviderLabel,
        streamLabel: matchedCurrent.publicStreamLabel,
        streamId: streamId ?? normalizeLineageId(matchedCurrent.streamId),
        assignmentId,
        timeBasis,
        identityAssurance,
        legacySource,
        assuranceHint,
      };
    }

    const matchedHistorical = (input.historicalAssignments ?? []).find(item => {
      if (normalizeLineageId(item.assignmentId) !== assignmentId) return false;
      if (streamId !== null && normalizeLineageId(item.streamId) !== streamId) return false;
      return true;
    });

    if (matchedHistorical) {
      const base = matchedHistorical.publicStreamLabel
        ? `${matchedHistorical.publicProviderLabel} · ${matchedHistorical.publicStreamLabel}`
        : matchedHistorical.publicProviderLabel;
      const primaryLabel = `${base} (${t('Gán cũ #{0}', [matchedHistorical.assignmentId])})`;
      return {
        primaryLabel,
        hasKnownSource: true,
        isCurrentAssignment: false,
        isHistoricalAssignment: true,
        providerLabel: matchedHistorical.publicProviderLabel,
        streamLabel: matchedHistorical.publicStreamLabel,
        streamId: streamId ?? normalizeLineageId(matchedHistorical.streamId),
        assignmentId,
        timeBasis,
        identityAssurance,
        legacySource,
        assuranceHint,
      };
    }

    const isMismatchWithOpen =
      openCurrentAssignments.length > 0 &&
      openCurrentAssignments.every(
        item => normalizeLineageId(item.assignmentId) !== assignmentId
      );

    // Only accept additive DTO labels directly attached to this record if there is no mismatch
    // against an open assignment on the same sensor.
    if (!isMismatchWithOpen && (input.publicProviderLabel || input.publicStreamLabel)) {
      const providerLabel = input.publicProviderLabel ?? null;
      const streamLabel = input.publicStreamLabel ?? null;
      const primaryLabel =
        providerLabel && streamLabel
          ? `${providerLabel} · ${streamLabel}`
          : providerLabel ?? streamLabel!;
      return {
        primaryLabel,
        hasKnownSource: true,
        isCurrentAssignment: true,
        isHistoricalAssignment: false,
        providerLabel,
        streamLabel,
        streamId,
        assignmentId,
        timeBasis,
        identityAssurance,
        legacySource,
        assuranceHint,
      };
    }

    return {
      primaryLabel:
        streamId !== null
          ? isMismatchWithOpen
            ? t('Luồng cũ #{0} (Gán #{1})', [streamId, assignmentId])
            : t('Luồng #{0} (Gán #{1})', [streamId, assignmentId])
          : t('Gán nguồn #{0}', [assignmentId]),
      hasKnownSource: true,
      isCurrentAssignment: false,
      isHistoricalAssignment: true,
      providerLabel: null,
      streamLabel: null,
      streamId,
      assignmentId,
      timeBasis,
      identityAssurance,
      legacySource,
      assuranceHint,
    };
  }

  // 2. Direct additive provider/stream labels ONLY when present on the record itself without assignment conflict
  if (input.publicProviderLabel || input.publicStreamLabel) {
    const providerLabel = input.publicProviderLabel ?? null;
    const streamLabel = input.publicStreamLabel ?? null;
    const primaryLabel =
      providerLabel && streamLabel
        ? `${providerLabel} · ${streamLabel}`
        : providerLabel ?? streamLabel!;
    return {
      primaryLabel,
      hasKnownSource: true,
      isCurrentAssignment: true,
      isHistoricalAssignment: false,
      providerLabel,
      streamLabel,
      streamId,
      assignmentId: null,
      timeBasis,
      identityAssurance,
      legacySource,
      assuranceHint,
    };
  }

  // 3. Stream-only lineage (assignmentId omitted, streamId present)
  if (streamId !== null) {
    return {
      primaryLabel: t('Luồng dữ liệu #{0}', [streamId]),
      hasKnownSource: true,
      isCurrentAssignment: false,
      isHistoricalAssignment: false,
      providerLabel: null,
      streamLabel: null,
      streamId,
      assignmentId: null,
      timeBasis,
      identityAssurance,
      legacySource,
      assuranceHint,
    };
  }

  // 4. Non-null legacy source field (MQTT / IOTLAB / custom)
  if (legacySource && legacySource.trim().length > 0) {
    return {
      primaryLabel: formatProvenanceLabel(legacySource),
      hasKnownSource: true,
      isCurrentAssignment: false,
      isHistoricalAssignment: false,
      providerLabel: null,
      streamLabel: null,
      streamId: null,
      assignmentId: null,
      timeBasis,
      identityAssurance,
      legacySource,
      assuranceHint,
    };
  }

  // 5. Truly unlinked legacy/null reading or Overview DTO omitting lineage IDs
  return {
    primaryLabel: t('Chưa xác định nguồn'),
    hasKnownSource: false,
    isCurrentAssignment: false,
    isHistoricalAssignment: false,
    providerLabel: null,
    streamLabel: null,
    streamId: null,
    assignmentId: null,
    timeBasis,
    identityAssurance,
    legacySource: null,
    assuranceHint,
  };
}

/**
 * Convenience wrapper building ResolveSourceInput directly from ONE SensorReading.
 */
export function resolveReadingSourceLineage(
  sensorType: SensorType | string,
  reading: SensorReading | null | undefined,
  sourceStatus?: ZoneSourceStatusResponse | null,
  historicalAssignments?: ZoneSourceAssignmentItem[] | null,
  t: TranslateFn = defaultTranslate
): ResolvedSourceLineage {
  return resolveMetricSourceLineage(
    {
      sensorType,
      legacySource: reading?.source ?? null,
      recordedAt: reading?.recordAt ?? null,
      dataBasis: reading?.dataBasis ?? null,
      streamId: reading?.sourceStreamId ?? null,
      assignmentId: reading?.sourceAssignmentId ?? null,
      timeBasis: reading?.timeBasis ?? null,
      identityAssurance: reading?.identityAssurance ?? null,
      sourceStatus,
      historicalAssignments,
    },
    t
  );
}

export interface WholeTileRecordResolution {
  sourceKind: 'METRIC' | 'LATEST' | 'NONE';
  value: number | null;
  recordedAt: string | null;
  dataBasis: DataBasis | null;
  lineage: ResolvedSourceLineage;
}

/**
 * Chooses ONE whole measurement record (Overview `metric` when present; otherwise `latest`
 * ONLY when `metric` is absent). Never merges or backfills fields across two separate records.
 */
export function resolveOverviewTileRecord(
  sensorType: SensorType | string,
  metric: MetricData | null | undefined,
  latest: SensorReading | null | undefined,
  sourceStatus?: ZoneSourceStatusResponse | null,
  historicalAssignments?: ZoneSourceAssignmentItem[] | null,
  t: TranslateFn = defaultTranslate
): WholeTileRecordResolution {
  if (metric != null) {
    const lineage = resolveMetricSourceLineage(
      {
        sensorType,
        legacySource: metric.source ?? null,
        recordedAt: metric.recordedAt ?? null,
        dataBasis: metric.dataBasis ?? null,
        streamId: metric.sourceStreamId ?? null,
        assignmentId: metric.sourceAssignmentId ?? null,
        publicProviderLabel: metric.publicProviderLabel ?? null,
        publicStreamLabel: metric.publicStreamLabel ?? null,
        timeBasis: metric.timeBasis ?? null,
        identityAssurance: metric.identityAssurance ?? null,
        sourceStatus,
        historicalAssignments,
      },
      t
    );
    return {
      sourceKind: 'METRIC',
      value: metric.value ?? null,
      recordedAt: metric.recordedAt ?? null,
      dataBasis: metric.dataBasis ?? null,
      lineage,
    };
  }

  if (latest != null) {
    return {
      sourceKind: 'LATEST',
      value: latest.value ?? null,
      recordedAt: latest.recordAt ?? null,
      dataBasis: latest.dataBasis ?? null,
      lineage: resolveReadingSourceLineage(
        sensorType,
        latest,
        sourceStatus,
        historicalAssignments,
        t
      ),
    };
  }

  return {
    sourceKind: 'NONE',
    value: null,
    recordedAt: null,
    dataBasis: null,
    lineage: resolveMetricSourceLineage({ sensorType }, t),
  };
}

export interface ChartPointLike {
  time: number;
  dataBasis?: DataBasis | null;
  source?: string | null;
  sourceStreamId?: string | null;
  sourceAssignmentId?: string | null;
  timeBasis?: string | null;
  identityAssurance?: string | null;
}

/**
 * Resolves provenance for SensorChart strictly from `lastPoint`'s own record when points exist,
 * or strictly from `metric`'s own record only when the chart has zero points.
 */
export function resolveChartHeaderLineage(
  sensorType: SensorType | string,
  lastPoint: ChartPointLike | null | undefined,
  metric: MetricData | null | undefined,
  sourceStatus?: ZoneSourceStatusResponse | null,
  historicalAssignments?: ZoneSourceAssignmentItem[] | null,
  t: TranslateFn = defaultTranslate
): ResolvedSourceLineage | null {
  if (lastPoint != null) {
    return resolveMetricSourceLineage(
      {
        sensorType,
        legacySource: lastPoint.source ?? null,
        recordedAt: new Date(lastPoint.time).toISOString(),
        dataBasis: lastPoint.dataBasis ?? null,
        streamId: lastPoint.sourceStreamId ?? null,
        assignmentId: lastPoint.sourceAssignmentId ?? null,
        timeBasis: lastPoint.timeBasis ?? null,
        identityAssurance: lastPoint.identityAssurance ?? null,
        sourceStatus,
        historicalAssignments,
      },
      t
    );
  }

  if (metric != null) {
    return resolveMetricSourceLineage(
      {
        sensorType,
        legacySource: metric.source ?? null,
        recordedAt: metric.recordedAt ?? null,
        dataBasis: metric.dataBasis ?? null,
        streamId: metric.sourceStreamId ?? null,
        assignmentId: metric.sourceAssignmentId ?? null,
        publicProviderLabel: metric.publicProviderLabel ?? null,
        publicStreamLabel: metric.publicStreamLabel ?? null,
        timeBasis: metric.timeBasis ?? null,
        identityAssurance: metric.identityAssurance ?? null,
        sourceStatus,
        historicalAssignments,
      },
      t
    );
  }

  return null;
}
