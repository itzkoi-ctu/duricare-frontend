import { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../i18n/useLanguage';
import { t, getLocale } from '../i18n';
import { getReadings, getSensors } from '../api/zones';
import type {
  SoilMetricData,
  SoilMetricStatistics,
  SoilProfile,
} from '../types/overview';
import type { SensorMetadata, SensorReading, SoilChemistryType } from '../types/sensor';
import type { ZoneSourceAssignmentItem, ZoneSourceStatusResponse } from '../types/zoneSource';
import {
  computeSoilStatsFromReadings,
  formatSoilDisplayUnit,
  getDataBasisMeta,
} from '../utils/dataBasisLabels';
import { getReadingRange } from '../utils/readingRange';
import {
  formatObservedCadence,
  formatMetricValue,
} from '../utils/metricLabels';
import { resolveMetricSourceLineage, resolveReadingSourceLineage } from '../utils/sourceLineage';

type ChemistryKey = 'ph' | 'ec' | 'n' | 'p' | 'k';

interface SoilProfileCardProps {
  profile?: SoilProfile | null;
  observedCadenceSeconds?: number | null;
  zoneCode?: string;
  loading?: boolean;
  error?: string | null;
  lastUpdatedAt?: string | null;
  onRetry?: () => void;
  sensors?: SensorMetadata[];
  zoneReadingsByKey?: Partial<Record<ChemistryKey, SensorReading[]>>;
  statisticsByKey?: Partial<Record<ChemistryKey, SoilMetricStatistics>>;
  sourceStatus?: ZoneSourceStatusResponse | null;
  historicalAssignments?: ZoneSourceAssignmentItem[] | null;
  className?: string;
}

const CHEMISTRY_KEYS: readonly ChemistryKey[] = ['ph', 'ec', 'n', 'p', 'k'] as const;

const KEY_TO_SENSOR_TYPE: Record<ChemistryKey, SoilChemistryType> = {
  ph: 'SOIL_PH',
  ec: 'SOIL_EC',
  n: 'SOIL_N',
  p: 'SOIL_P',
  k: 'SOIL_K',
};

const CHEMISTRY_TITLES: Record<ChemistryKey, { label: string }> = {
  ph: { label: 'pH' },
  ec: { label: 'EC (độ dẫn điện)' },
  n: { label: 'N (Đạm)' },
  p: { label: 'P (Lân)' },
  k: { label: 'K (Kali)' },
};

function formatStatNumber(val: number | null, locale: string): string {
  if (val === null || !Number.isFinite(val)) return '—';
  if (Number.isInteger(val)) return String(val);
  return val.toLocaleString(locale, { maximumFractionDigits: 4 });
}

interface ZoneHistoryState {
  zoneCode: string | undefined;
  sensors: SensorMetadata[] | null;
  readings: Partial<Record<ChemistryKey, SensorReading[]>>;
  failedMetrics: ChemistryKey[];
  loading: boolean;
  error: string | null;
}

export default function SoilProfileCard({
  profile,
  observedCadenceSeconds,
  zoneCode,
  loading = false,
  error = null,
  lastUpdatedAt = null,
  onRetry,
  sensors: propSensors,
  zoneReadingsByKey,
  statisticsByKey,
  sourceStatus = null,
  historicalAssignments = null,
  className = '',
}: SoilProfileCardProps) {
  useLanguage();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<ChemistryKey>('ph');
  const [historyState, setHistoryState] = useState<ZoneHistoryState>({
    zoneCode: undefined,
    sensors: null,
    readings: {},
    failedMetrics: [],
    loading: false,
    error: null,
  });

  const isCurrentZoneState = historyState.zoneCode === zoneCode;
  const effectiveSensors = propSensors ?? (isCurrentZoneState ? historyState.sensors : null);
  const effectiveReadingsByKey = useMemo(
    () => zoneReadingsByKey ?? (isCurrentZoneState ? historyState.readings : {}),
    [zoneReadingsByKey, isCurrentZoneState, historyState.readings]
  );
  const historyLoading = isCurrentZoneState && historyState.loading;
  const historyError = isCurrentZoneState ? historyState.error : null;
  const failedMetrics = useMemo(
    () => (isCurrentZoneState ? historyState.failedMetrics : []),
    [historyState.failedMetrics, isCurrentZoneState]
  );

  useEffect(() => {
    if (!historyOpen || !zoneCode || zoneReadingsByKey) return;
    let cancelled = false;

    const range = getReadingRange('LAST_7_DAYS');

    (async () => {
      setHistoryState({
        zoneCode,
        sensors: propSensors ?? null,
        readings: {},
        failedMetrics: [],
        loading: true,
        error: null,
      });
      try {
        const sensorList = propSensors ?? (await getSensors(zoneCode));
        if (cancelled) return;

        const existingTypes = new Set(sensorList.map(s => s.type));
        const settled = await Promise.allSettled(
          CHEMISTRY_KEYS.map(async key => {
            const sensorType = KEY_TO_SENSOR_TYPE[key];
            if (!existingTypes.has(sensorType)) {
              return [key, [] as SensorReading[]] as const;
            }
            const list = await getReadings(zoneCode, sensorType, range.from, range.to);
            return [key, list] as const;
          })
        );
        if (cancelled) return;
        const map: Partial<Record<ChemistryKey, SensorReading[]>> = {};
        const failed: ChemistryKey[] = [];
        settled.forEach((outcome, idx) => {
          const key = CHEMISTRY_KEYS[idx];
          if (outcome.status === 'fulfilled') {
            map[key] = outcome.value[1];
          } else {
            failed.push(key);
          }
        });
        setHistoryState({
          zoneCode,
          sensors: sensorList,
          readings: map,
          failedMetrics: failed,
          loading: false,
          error:
            failed.length === CHEMISTRY_KEYS.length
              ? t('Không thể tải lịch sử hóa tính đất.')
              : failed.length > 0
              ? t('Một số chỉ số hóa tính đất chưa tải được dữ liệu 7 ngày.')
              : null,
        });
      } catch (err) {
        if (cancelled) return;
        setHistoryState({
          zoneCode,
          sensors: null,
          readings: {},
          failedMetrics: [],
          loading: false,
          error:
            err instanceof Error ? err.message : t('Không thể tải lịch sử hóa tính đất.'),
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [historyOpen, propSensors, zoneCode, zoneReadingsByKey]);

  const activeRows = useMemo(
    () => effectiveReadingsByKey[selectedKey] ?? [],
    [effectiveReadingsByKey, selectedKey]
  );

  const activeSensor = useMemo(
    () => effectiveSensors?.find(s => s.type === KEY_TO_SENSOR_TYPE[selectedKey]) ?? null,
    [effectiveSensors, selectedKey]
  );

  const activeStats = useMemo(() => {
    if (statisticsByKey?.[selectedKey]) return statisticsByKey[selectedKey]!;
    return computeSoilStatsFromReadings(activeRows, activeSensor?.unit ?? null);
  }, [activeRows, activeSensor?.unit, selectedKey, statisticsByKey]);

  const cadenceLabel = formatObservedCadence(observedCadenceSeconds);

  // 1. Loading State
  if (loading) {
    return (
      <section
        data-testid="soil-profile-loading"
        className={`rounded-xl border border-border bg-surface p-5 shadow-sm space-y-3 ${className}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 border-2 border-[#1F5CA9]/30 border-t-[#1F5CA9] rounded-full animate-spin" />
            <h2 className="text-[15px] font-bold text-text">{t('Hóa tính đất')}</h2>
            <span className="text-[13px] text-gray">· {t('Trắc diện S1 · Dữ liệu kỹ thuật thô')}</span>
          </div>
        </div>
        <p className="text-[12px] font-medium text-gray">
          {t('Chưa áp dụng ngưỡng nông vụ; không suy ra liều bón từ các chỉ số này.')}
        </p>
        <div className="rounded-lg border border-dashed border-border p-6 text-center bg-bg/50">
          <p className="text-xs text-gray font-medium">{t('Đang tải trắc diện đất S1...')}</p>
        </div>
      </section>
    );
  }

  // 2. Error State
  if (error && !profile) {
    return (
      <section
        data-testid="soil-profile-error"
        className={`rounded-xl border border-coral/30 bg-coral/5 p-5 shadow-sm space-y-3 ${className}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-coral text-lg">error</span>
            <h2 className="text-[15px] font-bold text-text">{t('Hóa tính đất')}</h2>
            <span className="text-[13px] text-gray">· {t('Trắc diện S1 · Dữ liệu kỹ thuật thô')}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              data-testid="btn-soil-profile-error-retry"
              onClick={onRetry}
              className="h-11 min-h-[44px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-border bg-surface text-xs font-semibold text-text hover:bg-bg cursor-pointer shadow-2xs transition-colors shrink-0"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-sm">refresh</span>
              <span>{t('Thử lại')}</span>
            </button>
          )}
        </div>
        <p className="text-xs text-coral font-medium">
          {t('Không thể tải dữ liệu trắc diện đất S1: {0}', [error])}
        </p>
      </section>
    );
  }

  // Check if at least one metric has data
  const hasAnyMetric =
    profile &&
    CHEMISTRY_KEYS.some((key) => {
      const metric = profile[key];
      return metric !== null && metric !== undefined && metric.value !== null && metric.value !== undefined;
    });

  // 3. Empty State
  if (!profile || !hasAnyMetric) {
    return (
      <section
        data-testid="soil-profile-empty"
        className={`rounded-xl border border-border bg-surface p-5 shadow-sm space-y-3 ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-bold text-text">{t('Hóa tính đất')}</h2>
              <span className="text-[13px] text-gray">· {t('Trắc diện S1 · Dữ liệu kỹ thuật thô')}</span>
            </div>
            <p className="text-[12px] font-medium mt-0.5 text-gray">
              {t('Chưa áp dụng ngưỡng nông vụ; không suy ra liều bón từ các chỉ số này.')}
            </p>
          </div>
          {cadenceLabel && (
            <span className="text-[11px] font-medium text-gray bg-bg px-2.5 py-1 rounded-full border border-border">
              {cadenceLabel}
            </span>
          )}
        </div>
        <div className="rounded-lg border border-dashed border-border p-4 text-center bg-bg/50">
          <p className="text-xs text-gray">
            {t('Chưa có dữ liệu trắc diện đất S1 cho khu vực này.')}
          </p>
        </div>
      </section>
    );
  }

  const anySyntheticProfile =
    Boolean(profile) &&
    CHEMISTRY_KEYS.some(key => profile?.[key]?.dataBasis === 'SYNTHETIC_TEST');

  const formatRecordedTime = (recordedAt: string | null | undefined) => {
    if (!recordedAt) return null;
    const d = new Date(recordedAt);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleString(getLocale(), {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // 4. Full Data State
  return (
    <section
      data-testid="soil-profile-card"
      data-zone={zoneCode}
      className={`bg-surface rounded-xl border border-border p-5 shadow-sm space-y-3 ${className}`}
    >
      {/* Refresh error banner preserving prior data + timestamp */}
      {error && (
        <div
          data-testid="soil-profile-refresh-error"
          className="p-3 rounded-lg border border-coral/30 bg-coral/5 flex items-center justify-between gap-3 text-xs text-coral"
        >
          <span>
            {t('Không thể làm mới trắc diện đất S1: {0}', [error])}
            {lastUpdatedAt ? ` · ${t('Hiển thị dữ liệu lúc')}: ${formatRecordedTime(lastUpdatedAt) ?? lastUpdatedAt}` : ''}
          </span>
          {onRetry && (
            <button
              type="button"
              data-testid="btn-soil-profile-refresh-retry"
              onClick={onRetry}
              className="h-11 min-h-[44px] px-3.5 rounded-lg border border-coral/40 bg-surface text-xs font-semibold text-text hover:bg-bg shrink-0"
            >
              {t('Thử lại')}
            </button>
          )}
        </div>
      )}

      {/* Synthetic notice when any current metric comes from SYNTHETIC_TEST */}
      {anySyntheticProfile && (
        <div
          data-testid="soil-profile-synthetic-banner"
          className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">
            science
          </span>
          <span>
            {t('Trắc diện đất đang hiển thị dữ liệu mô phỏng / kiểm thử (SYNTHETIC_TEST).')}
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-bold text-text">{t('Hóa tính đất')}</h2>
            <span className="text-[13px] text-gray">· {t('Trắc diện S1 · Dữ liệu kỹ thuật thô')}</span>
          </div>
          <p className="text-[12px] font-medium mt-0.5 text-gray">
            {t('Chưa áp dụng ngưỡng nông vụ; không suy ra liều bón từ các chỉ số này.')}
          </p>
        </div>
        {cadenceLabel && (
          <span
            title={t('Tần suất nhận dữ liệu quan sát được, không phải chu kỳ đo cố định của cảm biến')}
            className="text-[11px] font-medium text-gray bg-bg px-2.5 py-1 rounded-full border border-border inline-flex items-center gap-1"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[13px]">schedule</span>
            <span>{cadenceLabel}</span>
          </span>
        )}
      </div>

      {/* 5 Flat columns */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 pt-1">
        {CHEMISTRY_KEYS.map((key) => {
          const info = CHEMISTRY_TITLES[key];
          const metric: SoilMetricData | null | undefined = profile[key];
          const hasValue = metric && metric.value !== null && metric.value !== undefined;
          const isNoSignal = metric?.status === 'NO_SIGNAL';

          // Case A: Missing metric or missing value (em-dash, not 0)
          if (!hasValue) {
            return (
              <div
                key={key}
                data-chemistry={key}
                className="p-3 rounded-lg bg-bg/50 border border-border/70 flex flex-col justify-between"
              >
                <div>
                  <div className="text-[12px] text-gray font-medium">{t(info.label)}</div>
                  <div className="text-[22px] font-bold text-gray/60 tabular-nums my-0.5">—</div>
                </div>
                <div className="text-[10px] text-gray mt-1.5 pt-1.5 border-t border-border/60 truncate" title={t('Chưa có dữ liệu · Chưa xác định nguồn')}>
                  {t('Chưa có dữ liệu · Chưa xác định nguồn')}
                </div>
              </div>
            );
          }

          // Case B: Sensor signal lost (NO_SIGNAL semantics)
          if (isNoSignal) {
            const noSigLineage = resolveMetricSourceLineage(
              {
                sensorType: KEY_TO_SENSOR_TYPE[key],
                legacySource: metric?.source,
                recordedAt: metric?.recordedAt,
                dataBasis: metric?.dataBasis,
                streamId: metric?.sourceStreamId,
                assignmentId: metric?.sourceAssignmentId,
                publicProviderLabel: metric?.publicProviderLabel,
                publicStreamLabel: metric?.publicStreamLabel,
                timeBasis: metric?.timeBasis,
                identityAssurance: metric?.identityAssurance,
                sourceStatus,
                historicalAssignments,
              },
              t
            );
            return (
              <div
                key={key}
                data-chemistry={key}
                className="p-3 rounded-lg bg-bg/50 border border-border/70 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[12px] text-gray font-medium truncate">{t(info.label)}</span>
                    <span className="text-[10px] font-semibold text-gray bg-gray/15 px-1.5 py-0.5 rounded shrink-0">
                      {t('Mất tín hiệu')}
                    </span>
                  </div>
                  <div className="text-[22px] font-bold text-gray/60 tabular-nums my-0.5">--</div>
                </div>
                <div className="text-[10px] text-gray mt-1.5 pt-1.5 border-t border-border/60 truncate" title={`${noSigLineage.primaryLabel} · ${t('Mất tín hiệu')}`}>
                  {noSigLineage.primaryLabel} · {t('Mất tín hiệu')}
                </div>
              </div>
            );
          }

          // Case C: Active reading with server-provided unit (no invented units)
          const unitDisplay = formatSoilDisplayUnit(metric.unit, t, {
            unitlessWhenNull: key === 'ph',
          });
          const numVal = typeof metric.value === 'number' ? metric.value : Number(metric.value);
          const displayVal = formatMetricValue(numVal, null, 'NORMAL');
          const timeText = formatRecordedTime(metric.recordedAt);
          const activeLineage = resolveMetricSourceLineage(
            {
              sensorType: KEY_TO_SENSOR_TYPE[key],
              legacySource: metric.source,
              recordedAt: metric.recordedAt,
              dataBasis: metric.dataBasis,
              streamId: metric.sourceStreamId,
              assignmentId: metric.sourceAssignmentId,
              publicProviderLabel: metric.publicProviderLabel,
              publicStreamLabel: metric.publicStreamLabel,
              timeBasis: metric.timeBasis,
              identityAssurance: metric.identityAssurance,
              sourceStatus,
              historicalAssignments,
            },
            t
          );
          const footerText = timeText ? `${activeLineage.primaryLabel} · ${timeText}` : activeLineage.primaryLabel;
          const basisMeta = getDataBasisMeta(metric.dataBasis, t);

          return (
            <div
              key={key}
              data-chemistry={key}
              className="p-3 rounded-lg bg-[#f8fafc] dark:bg-surface border border-[#f1f5f9] dark:border-border flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-1 flex-wrap">
                  <span className="text-[12px] text-gray font-medium">{t(info.label)}</span>
                  <span
                    data-testid={`soil-card-basis-${key}`}
                    className={`h-[26px] px-2 rounded-[6px] text-[10px] font-semibold inline-flex items-center ${basisMeta.badgeClass}`}
                  >
                    {basisMeta.label}
                  </span>
                </div>
                <div className="text-[22px] font-bold text-text tabular-nums my-0.5">
                  {displayVal}
                  {unitDisplay && (
                    <span className="text-[13px] font-normal text-gray ml-1">{unitDisplay}</span>
                  )}
                </div>
              </div>
              <div className="text-[10px] text-gray mt-1.5 pt-1.5 border-t border-border/60 truncate" title={footerText}>
                {footerText}
              </div>
            </div>
          );
        })}
      </div>

      {/* Collapsible 7-Day Statistics & Source-Inclusive History Table (MSFE12) */}
      {(zoneCode || zoneReadingsByKey || statisticsByKey) && (
        <details
          data-testid="soil-profile-history-disclosure"
          open={historyOpen}
          onToggle={e => setHistoryOpen(e.currentTarget.open)}
          className="rounded-lg border border-border bg-bg/40 overflow-hidden group"
        >
          <summary className="px-4 py-3 min-h-[44px] cursor-pointer flex items-center justify-between gap-2 text-xs font-semibold text-text hover:bg-bg/70 transition-colors">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-[#1F5CA9] dark:text-[#60A5FA]">
                analytics
              </span>
              <span>{t('Thống kê 7 ngày & lịch sử bản ghi hóa tính đất')}</span>
            </span>
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] group-open:rotate-180 transition-transform">
              expand_more
            </span>
          </summary>

          <div className="p-4 border-t border-border space-y-4 bg-surface">
            {/* Metric selector pills */}
            <div className="flex flex-wrap gap-2" role="tablist" aria-label={t('Chọn chỉ số hóa tính đất')}>
              {CHEMISTRY_KEYS.map(key => (
                <button
                  key={key}
                  type="button"
                  data-testid={`soil-history-tab-${key}`}
                  onClick={() => setSelectedKey(key)}
                  className={`min-h-[44px] px-3.5 rounded-lg text-xs font-semibold border transition-colors ${
                    selectedKey === key
                      ? 'bg-[#1F5CA9] text-white border-[#1F5CA9] dark:bg-[#60A5FA] dark:text-[#0F172A] dark:border-[#60A5FA]'
                      : 'bg-bg text-text border-border hover:bg-surface'
                  }`}
                >
                  {t(CHEMISTRY_TITLES[key].label)}
                </button>
              ))}
            </div>

            {historyLoading && (
              <div className="text-xs text-gray py-3">{t('Đang tải thống kê 7 ngày...')}</div>
            )}

            {historyError && (
              <div className="p-3 rounded-lg border border-coral/30 bg-coral/5 text-xs text-coral">
                {historyError}
              </div>
            )}

            {/* 7-day Stats Summary */}
            <div
              data-testid="soil-7d-stats"
              data-raw-mean={activeStats.mean != null ? String(activeStats.mean) : ''}
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg border border-border bg-bg/60 text-xs"
            >
              <div>
                <div className="text-[11px] text-gray">{t('Số điểm đo (7 ngày)')}</div>
                <div className="text-base font-bold text-text tabular-nums">
                  {historyLoading || failedMetrics.includes(selectedKey) || (historyError && activeRows.length === 0)
                    ? '—'
                    : activeStats.points}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-gray">{t('Nhỏ nhất')}</div>
                <div className="text-base font-bold text-text tabular-nums">
                  {historyLoading || failedMetrics.includes(selectedKey)
                    ? '—'
                    : formatStatNumber(activeStats.min, getLocale())}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-gray">{t('Trung bình')}</div>
                <div className="text-base font-bold text-text tabular-nums">
                  {historyLoading || failedMetrics.includes(selectedKey)
                    ? '—'
                    : formatStatNumber(activeStats.mean, getLocale())}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-gray">{t('Lớn nhất')}</div>
                <div className="text-base font-bold text-text tabular-nums">
                  {historyLoading || failedMetrics.includes(selectedKey)
                    ? '—'
                    : formatStatNumber(activeStats.max, getLocale())}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                data-testid="soil-unit-assurance-badge"
                className={`h-[26px] px-2.5 rounded-[6px] font-semibold inline-flex items-center ${
                  activeStats.unitAssurance === 'VERIFIED_UNIFORM'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                    : 'bg-slate-100 text-[#475569] border border-[#E2E8F0] dark:bg-slate-800 dark:text-[#CBD5E1] dark:border-[#334155]'
                }`}
              >
                {activeStats.unitAssurance === 'VERIFIED_UNIFORM'
                  ? t('Đồng nhất đơn vị đã lưu')
                  : t('Chưa kiểm chứng đồng nhất đơn vị')}
              </span>
              {activeStats.containsSynthetic && (
                <span
                  data-testid="soil-stats-synthetic-badge"
                  className="h-[26px] px-2.5 rounded-[6px] font-semibold inline-flex items-center bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800"
                >
                  {t('Có chứa dữ liệu mô phỏng / kiểm thử')}
                </span>
              )}
            </div>

            {/* Source-inclusive History Table (internal scroll only) */}
            {activeRows.length === 0 ? (
              <div className="p-4 rounded-lg border border-dashed border-border text-center text-xs text-gray">
                {t('Chưa có bản ghi nào trong 7 ngày qua cho chỉ số này.')}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table
                  data-testid="soil-history-table"
                  className="w-full text-left border-collapse text-xs"
                >
                  <thead className="bg-bg text-gray border-b border-border">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">{t('Thời gian (GMT+7)')}</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">{t('Giá trị')}</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">{t('Đơn vị quan sát')}</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">{t('Cơ sở dữ liệu')}</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">{t('Kỹ thuật')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {activeRows.map(row => {
                      const rowBasis = getDataBasisMeta(row.dataBasis, t);
                      const rowUnit = formatSoilDisplayUnit(row.observedUnit, t);
                      const rowLineage = resolveReadingSourceLineage(
                        KEY_TO_SENSOR_TYPE[selectedKey],
                        row,
                        sourceStatus,
                        historicalAssignments,
                        t
                      );
                      return (
                        <tr key={`${row.id}-${row.recordAt}`} className="hover:bg-bg/40">
                          <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                            {formatRecordedTime(row.recordAt) ?? row.recordAt}
                          </td>
                          <td className="py-2.5 px-3 font-bold tabular-nums whitespace-nowrap">
                            {row.value}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {rowUnit ?? t('Chưa rõ')}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`h-[26px] px-2 rounded-[6px] text-[11px] font-semibold inline-flex items-center ${rowBasis.badgeClass}`}
                            >
                              {rowBasis.label}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <details className="text-[11px]">
                              <summary className="cursor-pointer text-[#1F5CA9] dark:text-[#60A5FA] font-semibold whitespace-nowrap">
                                {rowLineage.primaryLabel}
                              </summary>
                              <div className="mt-1 font-mono text-[10px] text-gray space-y-0.5 break-all">
                                <div>sourceStreamId: {row.sourceStreamId ?? 'null'}</div>
                                <div>sourceAssignmentId: {row.sourceAssignmentId ?? 'null'}</div>
                                <div>timeBasis: {row.timeBasis ?? 'null'}</div>
                                <div>identityAssurance: {row.identityAssurance ?? 'null'}</div>
                              </div>
                            </details>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </details>
      )}
    </section>
  );
}
