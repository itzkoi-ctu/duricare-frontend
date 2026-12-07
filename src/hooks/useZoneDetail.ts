import { t, getLocale } from '../i18n';
import { useCallback, useEffect, useState } from 'react';
import { getZones, getReadings, getLatestReading } from '../api/zones';
import { getZoneSourceAssignments, getZoneSourceStatus } from '../api/zoneSource';
import { getUnresolvedAlerts } from '../api/alerts';
import type { GrowthStage, Zone } from '../types/zone';
import type { DataBasis, SensorReading, SensorType } from '../types/sensor';
import type { Alert, AlertSource } from '../types/alert';
import type { ZoneSourceAssignmentItem, ZoneSourceStatusResponse } from '../types/zoneSource';
import { getReadingRange } from '../utils/readingRange';
import { resolveZoneByCodeAndFarm } from '../utils/zoneRoutes';
import { normalizeLineageId } from '../utils/sourceLineage';

/** A single point on the chart: timestamp + value + provenance metadata */
export interface ChartDataPoint {
  /** Unix timestamp in ms — used as X axis */
  time: number;
  /** Human-readable label for tooltip */
  label: string;
  value: number;
  dataBasis?: DataBasis | null;
  source?: string | null;
  sourceStreamId?: string | null;
  sourceAssignmentId?: string | null;
  timeBasis?: string | null;
  identityAssurance?: string | null;
  observedUnit?: string | null;
}

export interface SensorChartData {
  loading: boolean;
  error: string | null;
  data: ChartDataPoint[];
}

export interface ZoneFarmMismatch {
  requestedFarmId: number;
  actualFarmId: number | null;
  zone: Zone;
}

export interface ZoneDetailData {
  zone: Zone | null;
  farmMismatch: ZoneFarmMismatch | null;
  temperature: SensorChartData;
  humidity: SensorChartData;
  soilMoisture: SensorChartData;
  latestTemp: number | null;
  latestHumidity: number | null;
  latestSoilMoisture: number | null;
  latestReadings: {
    temperature: SensorReading | null;
    humidity: SensorReading | null;
    soilMoisture: SensorReading | null;
  };
  sourceStatus: ZoneSourceStatusResponse | null;
  historicalAssignments: ZoneSourceAssignmentItem[];
  alertCount: number;
  dominantAlertSource: AlertSource | null;
}

interface UseZoneDetailReturn {
  data: ZoneDetailData;
  loading: boolean;
  error: string | null;
  from: string;
  to: string;
  setFrom: (v: string) => void;
  setTo: (v: string) => void;
  retry: () => void;
  applyGrowthStage: (stage: GrowthStage) => void;
}

function dateToInstant(dateStr: string, endOfDay = false): string {
  // Segmented periods supply exact Instants; retain compatibility with date-only callers.
  if (dateStr.includes('T')) return dateStr;
  if (endOfDay) {
    return `${dateStr}T23:59:59.999Z`;
  }
  return `${dateStr}T00:00:00.000Z`;
}

function toChartData(readings: SensorReading[]): ChartDataPoint[] {
  return readings
    .map((r) => {
      const d = new Date(r.recordAt);
      return {
        time: d.getTime(),
        label: d.toLocaleString(getLocale(), {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        value: r.value,
        dataBasis: r.dataBasis ?? null,
        source: r.source ?? null,
        sourceStreamId: normalizeLineageId(r.sourceStreamId),
        sourceAssignmentId: normalizeLineageId(r.sourceAssignmentId),
        timeBasis: r.timeBasis ?? null,
        identityAssurance: r.identityAssurance ?? null,
        observedUnit: r.observedUnit ?? null,
      };
    })
    .sort((a, b) => a.time - b.time);
}

function getDominantSource(alerts: Alert[]): AlertSource | null {
  if (alerts.length === 0) return null;
  if (alerts.some((a) => a.source === 'HARD')) return 'HARD';
  return 'AGENTIC';
}

const SENSOR_TYPES: SensorType[] = ['TEMPERATURE', 'HUMIDITY', 'SOIL_MOISTURE'];

function collectUnmatchedSensors(
  readings: Array<Pick<SensorReading, 'sensorId' | 'sourceAssignmentId'> | null | undefined>,
  sourceStatus: ZoneSourceStatusResponse | null
): string[] {
  const knownAssignmentIds = new Set<string>();
  for (const item of sourceStatus?.items ?? []) {
    for (const a of item.currentAssignments ?? []) {
      const norm = normalizeLineageId(a.assignmentId);
      if (norm) knownAssignmentIds.add(norm);
    }
  }
  const sensorIds = new Set<string>();
  for (const r of readings) {
    if (!r) continue;
    const aid = normalizeLineageId(r.sourceAssignmentId);
    const sid = normalizeLineageId(r.sensorId);
    if (aid && sid && !knownAssignmentIds.has(aid)) {
      sensorIds.add(sid);
    }
  }
  return Array.from(sensorIds);
}

export default function useZoneDetail(
  zoneCode: string,
  requestedFarmId: number | null = null
): UseZoneDetailReturn {
  const [initialRange] = useState(() => getReadingRange('LAST_24_HOURS'));
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const [data, setData] = useState<ZoneDetailData>({
    zone: null,
    farmMismatch: null,
    temperature: { loading: true, error: null, data: [] },
    humidity: { loading: true, error: null, data: [] },
    soilMoisture: { loading: true, error: null, data: [] },
    latestTemp: null,
    latestHumidity: null,
    latestSoilMoisture: null,
    latestReadings: {
      temperature: null,
      humidity: null,
      soilMoisture: null,
    },
    sourceStatus: null,
    historicalAssignments: [],
    alertCount: 0,
    dominantAlertSource: null,
  });

  const retry = useCallback(() => setFetchKey((k) => k + 1), []);
  const applyGrowthStage = useCallback((growthStage: GrowthStage) => {
    setData(previous => ({ ...previous, zone: previous.zone ? { ...previous.zone, growthStage } : null }));
  }, []);

  // Fetch zone info + alerts + latest readings + source status on mount / farm scope change
  useEffect(() => {
    const controller = new AbortController();

    async function fetchBase() {
      setLoading(true);
      setError(null);

      try {
        const [zones, alerts] = await Promise.all([
          getZones(controller.signal),
          getUnresolvedAlerts(controller.signal),
        ]);

        if (controller.signal.aborted) return;

        const resolution = resolveZoneByCodeAndFarm(zones, zoneCode, requestedFarmId);
        if (resolution.kind === 'NOT_FOUND') {
          setData((prev) => ({ ...prev, zone: null, farmMismatch: null }));
          setError(t("Không tìm thấy vùng canh tác với mã \"{0}\"", [zoneCode]));
          setLoading(false);
          return;
        }
        if (resolution.kind === 'FARM_MISMATCH') {
          setData((prev) => ({
            ...prev,
            zone: null,
            farmMismatch: {
              requestedFarmId: resolution.requestedFarmId,
              actualFarmId: resolution.actualFarmId,
              zone: resolution.zone,
            },
          }));
          setLoading(false);
          return;
        }

        const zone = resolution.zone;
        const zoneAlerts = alerts.filter((a) => a.zoneCode === zoneCode);

        // Fetch latest readings & source status in parallel (graceful per-sensor / source failure)
        const [latTemp, latHum, latSoil, sourceStatus] = await Promise.all([
          getLatestReading(zoneCode, 'TEMPERATURE', controller.signal).catch(() => null),
          getLatestReading(zoneCode, 'HUMIDITY', controller.signal).catch(() => null),
          getLatestReading(zoneCode, 'SOIL_MOISTURE', controller.signal).catch(() => null),
          getZoneSourceStatus(zoneCode, undefined, controller.signal).catch(() => null),
        ]);

        if (controller.signal.aborted) return;

        const unmatchedSensorIds = collectUnmatchedSensors([latTemp, latHum, latSoil], sourceStatus);
        const historicalAssignments: ZoneSourceAssignmentItem[] = [];
        if (unmatchedSensorIds.length > 0) {
          const histPages = await Promise.all(
            unmatchedSensorIds.map((sensorId) =>
              getZoneSourceAssignments(zoneCode, { sensorId, limit: 20 }, controller.signal).catch(() => null)
            )
          );
          if (controller.signal.aborted) return;
          for (const page of histPages) {
            if (page?.items) {
              historicalAssignments.push(...page.items);
            }
          }
        }

        setData((prev) => ({
          ...prev,
          zone,
          farmMismatch: null,
          latestTemp: latTemp?.value ?? null,
          latestHumidity: latHum?.value ?? null,
          latestSoilMoisture: latSoil?.value ?? null,
          latestReadings: {
            temperature: latTemp,
            humidity: latHum,
            soilMoisture: latSoil,
          },
          sourceStatus,
          historicalAssignments,
          alertCount: zoneAlerts.length,
          dominantAlertSource: getDominantSource(zoneAlerts),
        }));
        setLoading(false);
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Lỗi không xác định");
        setLoading(false);
      }
    }

    void fetchBase();
    return () => { controller.abort(); };
  }, [zoneCode, requestedFarmId, fetchKey]);

  // Fetch chart data whenever from/to changes (skipped if farm mismatch)
  useEffect(() => {
    if (data.farmMismatch) return;
    const controller = new AbortController();

    async function fetchCharts() {
      setData((prev) => ({
        ...prev,
        temperature: { ...prev.temperature, loading: true, error: null },
        humidity: { ...prev.humidity, loading: true, error: null },
        soilMoisture: { ...prev.soilMoisture, loading: true, error: null },
      }));

      const fromInstant = dateToInstant(from);
      const toInstant = dateToInstant(to, true);

      const results = await Promise.all(
        SENSOR_TYPES.map((type) =>
          getReadings(zoneCode, type, fromInstant, toInstant, controller.signal)
            .then((readings) => ({ data: toChartData(readings), error: null }))
            .catch((err: unknown) => ({
              data: [] as ChartDataPoint[],
              error: err instanceof Error ? err.message : "Lỗi tải dữ liệu",
            })),
        ),
      );

      if (controller.signal.aborted) return;

      setData((prev) => ({
        ...prev,
        temperature: { loading: false, error: results[0].error, data: results[0].data },
        humidity: { loading: false, error: results[1].error, data: results[1].data },
        soilMoisture: { loading: false, error: results[2].error, data: results[2].data },
      }));
    }

    void fetchCharts();
    return () => { controller.abort(); };
  }, [zoneCode, from, to, fetchKey, data.farmMismatch]);

  return { data, loading, error, from, to, setFrom, setTo, retry, applyGrowthStage };
}
