import { useLanguage } from '../i18n/useLanguage';
import { getLocale, t } from '../i18n';
import { useEffect, useState } from 'react';
import { useParams, Link, useLocation } from 'react-router-dom';
import useZoneDetail from '../hooks/useZoneDetail';
import useGrowthStage from '../hooks/useGrowthStage';
import { useOverviewContext } from '../context/OverviewContext';
import type { ReadingPeriod } from '../types/zoneDetail';
import type { MetricData } from '../types/overview';
import type { SensorReading, SensorType } from '../types/sensor';
import { getReadingRange } from '../utils/readingRange';
import {
  formatObservedCadence,
  formatTargetHint,
  formatMetricValue,
  formatTimeHHmm,
  formatNoSignalHint,
} from '../utils/metricLabels';
import { getDataBasisMeta, normalizeDataBasis } from '../utils/dataBasisLabels';
import {
  resolveOverviewTileRecord,
  resolveReadingSourceLineage,
  type ResolvedSourceLineage,
  type WholeTileRecordResolution,
} from '../utils/sourceLineage';
import {
  buildAgentPath,
  buildAlertsPath,
  buildZoneDetailPath,
  parsePositiveFarmId,
} from '../utils/zoneRoutes';
import SensorChart from '../components/SensorChart';
import CareLogTimeline from '../components/CareLogTimeline';
import LoadingState from '../components/LoadingState';
import ErrorState from '../components/ErrorState';
import GrowthStageControl from '../components/GrowthStageControl';
import SoilProfileCard from '../components/SoilProfileCard';
import ChatbotAvatar from '../components/ChatbotAvatar';

const PERIODS: { value: ReadingPeriod; label: string }[] = [
  { value: 'TODAY', label: 'Hôm nay' },
  { value: 'LAST_24_HOURS', label: '24 giờ qua' },
  { value: 'LAST_7_DAYS', label: '7 ngày qua' },
];

export default function ZoneDetailPage() {
  useLanguage();
  const { zoneCode } = useParams<{ zoneCode: string }>();
  if (!zoneCode) return <ErrorState message={t('Thiếu mã vùng canh tác trong URL')} onRetry={() => window.location.reload()} />;
  return <ZoneDetailContent key={zoneCode} zoneCode={zoneCode} />;
}

function ZoneDetailContent({ zoneCode }: { zoneCode: string }) {
  useLanguage();
  const location = useLocation();
  const urlFarmId = parsePositiveFarmId(new URLSearchParams(location.search).get('farmId'));
  const { data, loading, error, from, to, setFrom, setTo, retry, applyGrowthStage } =
    useZoneDetail(zoneCode, urlFarmId);
  const overview = useOverviewContext();
  const growthStage = useGrowthStage(data.zone, async stage => {
    applyGrowthStage(stage);
    await overview.refresh();
    retry();
  });
  const saved = (location.state as { zoneSaved?: string } | null)?.zoneSaved;
  const [activeTab, setActiveTab] = useState<'CHARTS' | 'CARE_LOGS'>('CHARTS');
  const [period, setPeriod] = useState<ReadingPeriod>('LAST_24_HOURS');
  const resolvedZoneFarmId = parsePositiveFarmId(data.zone?.farmId);
  const selectFarm = overview.onSelectFarm;

  // Sync URL farmId when navigated directly without ?farmId= so Overview loads the zone's actual farm.
  useEffect(() => {
    if (urlFarmId === null && resolvedZoneFarmId !== null && !data.farmMismatch) {
      selectFarm(resolvedZoneFarmId);
    }
  }, [urlFarmId, resolvedZoneFarmId, data.farmMismatch, selectFarm]);

  const overviewMatchesZone =
    resolvedZoneFarmId === null ||
    overview.selectedFarmId === null ||
    overview.selectedFarmId === resolvedZoneFarmId;
  const overviewZone = overviewMatchesZone
    ? overview.data?.zones.find(zone => zone.code === zoneCode)
    : undefined;
  const metrics =
    overviewZone?.growthStage === data.zone?.growthStage ? overviewZone?.metrics : undefined;
  const cadenceLabel = formatObservedCadence(overviewZone?.observedCadenceSeconds);
  const effectiveFarmId = urlFarmId ?? resolvedZoneFarmId ?? overview.selectedFarmId;

  const selectPeriod = (selected: ReadingPeriod) => {
    const range = getReadingRange(selected);
    setPeriod(selected);
    setFrom(range.from);
    setTo(range.to);
  };

  const formatDateRange = (dFrom: string, dTo: string) => {
    const f1 = new Date(dFrom).toLocaleString(getLocale(), {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const f2 = new Date(dTo).toLocaleString(getLocale(), {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${f1} – ${f2} · UTC+7`;
  };

  if (loading) return <LoadingState />;
  if (data.farmMismatch) {
    const mismatch = data.farmMismatch;
    return (
      <div className="bg-[#f8f9ff] dark:bg-bg -m-4 sm:-m-6 p-4 sm:p-6 min-h-full">
        <div
          data-testid="zone-farm-mismatch"
          className="max-w-xl mx-auto mt-8 bg-surface border border-amber-300 dark:border-amber-800 rounded-2xl p-6 shadow-sm space-y-4"
        >
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="material-symbols-outlined text-amber-600 dark:text-amber-400 text-2xl shrink-0">
              warning
            </span>
            <div className="space-y-1">
              <h1 className="text-base font-bold text-text">
                {t('Khu vực không thuộc nông trại đang chọn')}
              </h1>
              <p className="text-sm text-gray">
                {mismatch.actualFarmId != null
                  ? t('Khu vực {0} thuộc nông trại #{1}, không thuộc nông trại #{2}.', [
                      zoneCode,
                      mismatch.actualFarmId,
                      mismatch.requestedFarmId,
                    ])
                  : t('Khu vực {0} không khớp với nông trại #{1}.', [
                      zoneCode,
                      mismatch.requestedFarmId,
                    ])}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {mismatch.actualFarmId != null && (
              <Link
                data-testid="btn-open-actual-farm"
                to={buildZoneDetailPath(zoneCode, mismatch.actualFarmId)}
                className="min-h-[44px] px-4 rounded-lg bg-[#0072a8] hover:bg-[#005f8c] text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                <span>{t('Mở khu vực ở nông trại #{0}', [mismatch.actualFarmId])}</span>
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">arrow_forward</span>
              </Link>
            )}
            <Link
              to={`/?farmId=${mismatch.requestedFarmId}`}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-bg hover:bg-surface text-sm font-medium text-text inline-flex items-center gap-1.5"
            >
              <span>{t('Quay lại tổng quan')}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }
  if (error) return <ErrorState message={error} onRetry={retry} />;
  if (!data.zone) return <ErrorState message={t('Không tìm thấy vùng canh tác')} onRetry={retry} />;
  const { zone } = data;

  const resolveTileMeta = (
    sensorType: SensorType,
    metric: MetricData | null | undefined,
    latest: SensorReading | null | undefined
  ): WholeTileRecordResolution & {
    effectiveBasis: string | null;
    basisMeta: ReturnType<typeof getDataBasisMeta>;
  } => {
    const resolved = resolveOverviewTileRecord(
      sensorType,
      metric,
      latest,
      data.sourceStatus,
      data.historicalAssignments,
      t
    );
    return {
      ...resolved,
      effectiveBasis: resolved.dataBasis,
      basisMeta: getDataBasisMeta(resolved.dataBasis, t),
    };
  };

  const tempMeta = resolveTileMeta('TEMPERATURE', metrics?.temperature, data.latestReadings.temperature);
  const humMeta = resolveTileMeta('HUMIDITY', metrics?.humidity, data.latestReadings.humidity);
  const soilMeta = resolveTileMeta('SOIL_MOISTURE', metrics?.soilMoisture, data.latestReadings.soilMoisture);

  const latestEntries = [
    {
      key: 'temperature' as const,
      label: t('Nhiệt độ không khí'),
      unit: '°C',
      reading: data.latestReadings.temperature,
      lineage: resolveReadingSourceLineage(
        'TEMPERATURE',
        data.latestReadings.temperature,
        data.sourceStatus,
        data.historicalAssignments,
        t
      ),
    },
    {
      key: 'humidity' as const,
      label: t('Độ ẩm không khí'),
      unit: '%',
      reading: data.latestReadings.humidity,
      lineage: resolveReadingSourceLineage(
        'HUMIDITY',
        data.latestReadings.humidity,
        data.sourceStatus,
        data.historicalAssignments,
        t
      ),
    },
    {
      key: 'soilMoisture' as const,
      label: t('Độ ẩm đất'),
      unit: '%',
      reading: data.latestReadings.soilMoisture,
      lineage: resolveReadingSourceLineage(
        'SOIL_MOISTURE',
        data.latestReadings.soilMoisture,
        data.sourceStatus,
        data.historicalAssignments,
        t
      ),
    },
  ].filter((entry): entry is typeof entry & { reading: SensorReading } => entry.reading != null);

  const activeLineages = [soilMeta.lineage, tempMeta.lineage, humMeta.lineage].filter(
    l => l.hasKnownSource
  );
  const commonSourceLabel =
    activeLineages.length === 0
      ? null
      : activeLineages.every(l => l.primaryLabel === activeLineages[0].primaryLabel)
      ? activeLineages[0].primaryLabel
      : activeLineages.every(
          l => l.providerLabel && l.providerLabel === activeLineages[0].providerLabel
        )
      ? activeLineages[0].providerLabel!
      : t('Nguồn hỗn hợp');

  const anyBasicSynthetic = [tempMeta, humMeta, soilMeta].some(
    meta => meta.basisMeta.isSynthetic
  );
  const anyLatestDetail = latestEntries.length > 0 || [tempMeta, humMeta, soilMeta].some(
    meta => meta.lineage.streamId !== null || meta.lineage.assignmentId !== null || meta.lineage.timeBasis !== null
  );

  // Helper for per-tile footer (verified lineage + timestamp or no signal hint)
  const getTileFooter = (m?: MetricData | null, lineage?: ResolvedSourceLineage) => {
    const prov = lineage?.primaryLabel ?? t('Chưa xác định nguồn');
    if (m?.status === 'NO_SIGNAL') {
      return `${prov} · ${formatNoSignalHint(m?.recordedAt ?? null)}`;
    }
    const time = formatTimeHHmm(m?.recordedAt);
    return time ? `${prov} · ${time}` : prov;
  };

  const isSoilAbnormal = metrics?.soilMoisture?.status === 'HIGH' || metrics?.soilMoisture?.status === 'LOW';

  return (
    <div className="bg-[#f8f9ff] dark:bg-bg -m-4 sm:-m-6 p-4 sm:p-6 min-h-full">
      <div className="space-y-6 max-w-[1248px] mx-auto w-full">
        {saved && (
          <p role="status" className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-sm text-emerald-800 dark:text-emerald-300 font-medium">
            {t(saved === 'created'
              ? 'Đã tạo khu vực. Cây đại diện và 3 cảm biến đã được khởi tạo.'
              : 'Đã lưu thay đổi khu vực.')}
          </p>
        )}

        {/* 1. BREADCRUMB & HEADER OF ZONE DETAIL */}
        <div className="space-y-3">
          {/* Breadcrumb back link */}
          <div>
            <Link
              id="breadcrumb-back-overview"
              to={effectiveFarmId ? `/?farmId=${effectiveFarmId}` : '/'}
              className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#0072a8] dark:text-[#60A5FA] hover:underline min-h-11"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">arrow_back</span>
              <span>{t('Quay lại tổng quan')}</span>
            </Link>
          </div>

          {/* Title Row with Metas and Right Action CTA */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[24px] font-bold text-text tracking-tight">{zone.name}</h1>
              <span className="px-2 py-0.5 bg-[#f1f5f9] dark:bg-surface text-[#475569] dark:text-gray font-mono text-[13px] font-semibold rounded border border-[#e2e8f0] dark:border-border">
                {zone.code}
              </span>

              {cadenceLabel && (
                <span
                  title={t('Tần suất nhận dữ liệu quan sát được, không phải chu kỳ đo cố định của cảm biến')}
                  className="rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-medium text-gray inline-flex items-center gap-1"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[13px]">schedule</span>
                  <span>{cadenceLabel}</span>
                </span>
              )}

              {/* Growth stage control badge with accessible change stage modal */}
              <GrowthStageControl
                stage={zone.growthStage}
                treeId={zone.representativeTreeId}
                isSaving={growthStage.isSaving}
                error={growthStage.error}
                saved={growthStage.saved}
                onSave={growthStage.save}
                onOpen={growthStage.clearFeedback}
              />

              {/* Alerts badge */}
              {data.alertCount > 0 && (
                <Link
                  to={buildAlertsPath({
                    zoneCode: zone.code,
                    farmId: effectiveFarmId,
                    zoneParamKey: 'zoneCode',
                  })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#fef3c7] dark:bg-amber-950/40 text-[#b45309] dark:text-amber-400 text-[13px] font-semibold border border-[#fde68a] dark:border-amber-800/40 hover:opacity-90 transition-opacity"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">warning</span>
                  <span>{t('{0} cảnh báo', [data.alertCount])}</span>
                </Link>
              )}
            </div>

            {/* Right Action CTA Buttons */}
            <div className="w-full sm:w-auto flex flex-wrap items-center gap-2.5">
              <Link
                id="btn-care-zone"
                to={`/care?zoneId=${encodeURIComponent(String(zone.id))}${effectiveFarmId ? `&farmId=${encodeURIComponent(String(effectiveFarmId))}` : ''}`}
                className="w-full sm:w-auto h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-text text-[14px] font-medium flex items-center justify-center gap-2 shadow-2xs transition-colors"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-brand-primary">calendar_month</span>
                <span>{t('Lịch chăm sóc')}</span>
              </Link>
              <Link
                id="btn-agent-zone"
                to={buildAgentPath({ zoneCode: zone.code, farmId: effectiveFarmId })}
                className="w-full sm:w-auto h-[44px] px-4 rounded-lg bg-[#0072a8] hover:bg-[#005f8c] text-white text-[14px] font-medium flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <ChatbotAvatar size="xs" decorative />
                <span>{t('Hỏi trợ lý về khu vực này')}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 2. SỐ ĐO HIỆN TẠI (CURRENT MEASUREMENTS SUMMARY - 3 COLUMNS) */}
        <section className="bg-surface rounded-xl border border-border p-5 shadow-sm space-y-4">
          {anyBasicSynthetic && (
            <div
              data-testid="basic-metrics-synthetic-banner"
              className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">
                science
              </span>
              <span>
                {t('Số đo hiện tại đang chứa dữ liệu mô phỏng / kiểm thử (SYNTHETIC_TEST).')}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between pb-3 border-b border-border/80 gap-2">
            <h2 className="text-[15px] font-bold text-text tracking-tight">{t('Số đo hiện tại')}</h2>
            {commonSourceLabel && (
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-gray">
                <span>
                  {t('Nguồn:')} <strong className="font-medium text-text">{commonSourceLabel}</strong>
                </span>
                {tempMeta.lineage.assuranceHint && (
                  <span className="px-2 py-0.5 rounded bg-bg border border-border/70 text-[11px] text-gray">
                    {tempMeta.lineage.assuranceHint}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            {/* Col 1: Nhiệt độ không khí */}
            <div
              data-testid="overview-tile-temperature"
              className="p-2.5 sm:p-4 rounded-lg bg-[#f8fafc] dark:bg-bg/60 border border-[#f1f5f9] dark:border-border/60 flex flex-col justify-between min-w-0"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                  <span className="text-[11px] sm:text-[13px] text-gray font-medium truncate">{t('Nhiệt độ không khí')}</span>
                  {normalizeDataBasis(tempMeta.effectiveBasis) !== 'UNSPECIFIED' && (
                    <span
                      data-testid="metric-basis-temperature"
                      className={`${tempMeta.basisMeta.badgeClass} text-[9px] sm:text-[10px] h-auto min-h-[20px] sm:h-[22px] py-0.5 px-1.5 whitespace-normal leading-tight`}
                    >
                      {tempMeta.basisMeta.label}
                    </span>
                  )}
                </div>
                <div className="text-[18px] sm:text-[28px] font-bold text-text tracking-tight tabular-nums">
                  {formatMetricValue(metrics?.temperature?.value ?? null, '°C', metrics?.temperature?.status || 'NORMAL')}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[12px] text-gray mt-1 truncate">
                  {formatTargetHint(metrics?.temperature?.targetMin ?? null, metrics?.temperature?.targetMax ?? null, '°C') || t('Chưa cấu hình khoảng mục tiêu')}
                </div>
                <div className="text-[9px] sm:text-[11px] text-gray mt-1.5 sm:mt-2 pt-1.5 sm:pt-2 border-t border-border/60 truncate" title={getTileFooter(metrics?.temperature, tempMeta.lineage)}>
                  {getTileFooter(metrics?.temperature, tempMeta.lineage)}
                </div>
              </div>
            </div>

            {/* Col 2: Độ ẩm không khí */}
            <div
              data-testid="overview-tile-humidity"
              className="p-2.5 sm:p-4 rounded-lg bg-[#f8fafc] dark:bg-bg/60 border border-[#f1f5f9] dark:border-border/60 flex flex-col justify-between min-w-0"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                  <span className="text-[11px] sm:text-[13px] text-gray font-medium truncate">{t('Độ ẩm không khí')}</span>
                  {normalizeDataBasis(humMeta.effectiveBasis) !== 'UNSPECIFIED' && (
                    <span
                      data-testid="metric-basis-humidity"
                      className={`${humMeta.basisMeta.badgeClass} text-[9px] sm:text-[10px] h-auto min-h-[20px] sm:h-[22px] py-0.5 px-1.5 whitespace-normal leading-tight`}
                    >
                      {humMeta.basisMeta.label}
                    </span>
                  )}
                </div>
                <div className="text-[18px] sm:text-[28px] font-bold text-text tracking-tight tabular-nums">
                  {formatMetricValue(metrics?.humidity?.value ?? null, '%', metrics?.humidity?.status || 'NORMAL')}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] sm:text-[12px] text-gray mt-1 truncate">
                  {formatTargetHint(metrics?.humidity?.targetMin ?? null, metrics?.humidity?.targetMax ?? null, '%') || t('Chưa cấu hình khoảng mục tiêu')}
                </div>
                <div className="text-[9px] sm:text-[11px] text-gray mt-1.5 sm:mt-2 pt-1.5 sm:pt-2 border-t border-border/60 truncate" title={getTileFooter(metrics?.humidity, humMeta.lineage)}>
                  {getTileFooter(metrics?.humidity, humMeta.lineage)}
                </div>
              </div>
            </div>

            {/* Col 3: Độ ẩm đất (with Warning or Normal styling) */}
            <div
              data-testid="overview-tile-soilMoisture"
              className={`p-2.5 sm:p-4 rounded-lg flex flex-col justify-between min-w-0 ${
                isSoilAbnormal
                  ? 'bg-[#fffbeb] dark:bg-amber-950/20 border border-[#fde68a] dark:border-amber-800/40'
                  : 'bg-[#f8fafc] dark:bg-bg/60 border border-[#f1f5f9] dark:border-border/60'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                  <span className={`text-[11px] sm:text-[13px] font-medium truncate ${isSoilAbnormal ? 'text-[#92400e] dark:text-amber-300' : 'text-gray'}`}>
                    {t('Độ ẩm đất')}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {normalizeDataBasis(soilMeta.effectiveBasis) !== 'UNSPECIFIED' && (
                      <span
                        data-testid="metric-basis-soilMoisture"
                        className={`${soilMeta.basisMeta.badgeClass} text-[9px] sm:text-[10px] h-auto min-h-[20px] sm:h-[22px] py-0.5 px-1.5 whitespace-normal leading-tight`}
                      >
                        {soilMeta.basisMeta.label}
                      </span>
                    )}
                    {isSoilAbnormal && (
                      <span className="text-[9px] sm:text-[11px] font-semibold px-1.5 sm:px-2 py-0.5 rounded bg-[#fef3c7] dark:bg-amber-900/40 text-[#b45309] dark:text-amber-400 border border-[#fcd34d] dark:border-amber-800/60 shrink-0">
                        {metrics?.soilMoisture?.status === 'HIGH' ? t('Cao hơn ngưỡng') : t('Thấp hơn ngưỡng')}
                      </span>
                    )}
                  </div>
                </div>
                <div className={`text-[18px] sm:text-[28px] font-bold tracking-tight tabular-nums ${isSoilAbnormal ? 'text-[#b45309] dark:text-amber-400' : 'text-text'}`}>
                  {formatMetricValue(metrics?.soilMoisture?.value ?? null, '%', metrics?.soilMoisture?.status || 'NORMAL')}
                </div>
              </div>
              <div className="min-w-0">
                <div className={`text-[10px] sm:text-[12px] mt-1 truncate ${isSoilAbnormal ? 'text-[#92400e] dark:text-amber-300' : 'text-gray'}`}>
                  {metrics?.soilMoisture?.targetMin != null && metrics?.soilMoisture?.targetMax != null
                    ? <>{t('Mục tiêu:')} <strong className="font-semibold">{metrics.soilMoisture.targetMin}–{metrics.soilMoisture.targetMax}%</strong></>
                    : t('Chưa cấu hình khoảng mục tiêu')}
                </div>
                <div className="text-[9px] sm:text-[11px] text-gray mt-1.5 sm:mt-2 pt-1.5 sm:pt-2 border-t border-border/60 truncate" title={getTileFooter(metrics?.soilMoisture, soilMeta.lineage)}>
                  {getTileFooter(metrics?.soilMoisture, soilMeta.lineage)}
                </div>
              </div>
            </div>
          </div>

          {anyLatestDetail && (
            <div className="space-y-2.5">
              {latestEntries.length > 0 && (
                <div
                  data-testid="latest-readings-strip"
                  className="rounded-lg border border-border/70 bg-bg/40 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-text">
                      {t('Bản ghi cảm biến mới nhất (/latest)')}
                    </span>
                    <span className="text-[11px] text-gray">
                      {t('Hiển thị nguyên bản từng bản ghi đọc từ cảm biến, tách biệt với bản tóm tắt /overview')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {latestEntries.map(entry => {
                      const entryBasis = getDataBasisMeta(entry.reading.dataBasis, t);
                      const entryTime = formatTimeHHmm(entry.reading.recordAt);
                      return (
                        <div
                          key={entry.key}
                          data-testid={`latest-reading-card-${entry.key}`}
                          className="p-2.5 rounded border border-border/60 bg-surface text-xs space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-semibold text-text">{entry.label}</span>
                            <span className={`${entryBasis.badgeClass} text-[10px] h-[22px] px-1.5`}>
                              {entryBasis.label}
                            </span>
                          </div>
                          <div className="text-sm font-bold tabular-nums text-text">
                            {formatMetricValue(entry.reading.value, entry.reading.observedUnit ?? entry.unit, 'NORMAL')}
                            {entryTime && (
                              <span className="ml-1.5 text-[11px] font-normal text-gray">
                                · {entryTime}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-gray truncate" title={entry.lineage.primaryLabel}>
                            {t('Nguồn:')} <span className="font-medium text-text">{entry.lineage.primaryLabel}</span>
                          </div>
                          {entry.lineage.assuranceHint && (
                            <div className="text-[10px] text-gray">
                              {entry.lineage.assuranceHint}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <details
                data-testid="basic-metrics-source-details"
                className="rounded-lg border border-border/70 bg-bg/40 px-3 py-2 text-xs"
              >
                <summary className="cursor-pointer font-semibold text-[#1F5CA9] dark:text-[#60A5FA] select-none">
                  {t('Chi tiết nguồn & định danh kỹ thuật')}
                </summary>
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px] text-gray break-all">
                  {latestEntries.map(entry => (
                    <div key={entry.key} className="p-2 rounded border border-border/50 bg-surface">
                      <div className="font-sans font-semibold text-text mb-1">{entry.label}</div>
                      <div>readingId: {entry.reading.id ?? 'null'}</div>
                      <div>stream: {entry.lineage.streamId ?? 'null'} · assign: {entry.lineage.assignmentId ?? 'null'}</div>
                      <div>timeBasis: {entry.lineage.timeBasis ?? 'null'}</div>
                      <div>identity: {entry.lineage.identityAssurance ?? 'null'}</div>
                    </div>
                  ))}
                </div>
              </details>
            </div>
          )}
        </section>

      {/* 3. SOIL RAW CHEMISTRY COMPACT PANEL (S1 Trắc diện hóa tính đất) */}
      <SoilProfileCard
        profile={overviewZone?.soilProfile}
        observedCadenceSeconds={overviewZone?.observedCadenceSeconds}
        zoneCode={zone.code}
        loading={overview.loading && !overview.data}
        error={overview.error}
        lastUpdatedAt={overview.data?.generatedAt ?? null}
        sourceStatus={data.sourceStatus}
        historicalAssignments={data.historicalAssignments}
        onRetry={() => void overview.refresh()}
      />

      {/* 4. SENSOR TABS & TIMELINE BAR */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-1">
          {/* 2 Tabs */}
          <div role="tablist" aria-label={t('Chi tiết khu vực')} className="flex items-center gap-6">
            <button
              id="tab-charts"
              role="tab"
              aria-selected={activeTab === 'CHARTS'}
              aria-controls="zone-tab-panel"
              type="button"
              onClick={() => setActiveTab('CHARTS')}
              className={`pb-2.5 text-[15px] inline-flex items-center gap-2 cursor-pointer border-b-2 transition-colors ${
                activeTab === 'CHARTS'
                  ? 'font-bold text-[#1F5CA9] dark:text-[#60A5FA] border-[#1F5CA9] dark:border-[#60A5FA]'
                  : 'font-medium text-gray hover:text-text border-transparent'
              }`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">show_chart</span>
              <span>{t('Biểu đồ cảm biến')}</span>
            </button>

            <button
              id="tab-care-logs"
              role="tab"
              aria-selected={activeTab === 'CARE_LOGS'}
              aria-controls="zone-tab-panel"
              type="button"
              onClick={() => setActiveTab('CARE_LOGS')}
              className={`pb-2.5 text-[15px] inline-flex items-center gap-2 cursor-pointer border-b-2 transition-colors ${
                activeTab === 'CARE_LOGS'
                  ? 'font-bold text-[#1F5CA9] dark:text-[#60A5FA] border-[#1F5CA9] dark:border-[#60A5FA]'
                  : 'font-medium text-gray hover:text-text border-transparent'
              }`}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">edit_note</span>
              <span>{t('Nhật ký chăm sóc')}</span>
            </button>
          </div>

          {/* Date Chips & Text window when in CHARTS tab */}
          {activeTab === 'CHARTS' && (
            <div className="flex flex-wrap items-center gap-3">
              <div aria-label={t('Khoảng thời gian')} className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-[13px] shadow-2xs">
                {PERIODS.map((option) => (
                  <button
                    key={option.value}
                    aria-pressed={period === option.value}
                    type="button"
                    onClick={() => selectPeriod(option.value)}
                    className={`px-3 py-1 font-medium transition-colors cursor-pointer rounded-md ${
                      period === option.value
                        ? 'font-semibold bg-[#1F5CA9] text-white shadow-xs'
                        : 'text-gray hover:text-text'
                    }`}
                  >
                    {t(option.label)}
                  </button>
                ))}
              </div>

              <div className="text-[12px] font-medium text-gray bg-surface px-2.5 py-1.5 rounded-lg border border-border shadow-2xs">
                {formatDateRange(from, to)}
              </div>
            </div>
          )}
        </div>

        {/* Tab Panel Content */}
        <section id="zone-tab-panel" role="tabpanel" aria-labelledby={activeTab === 'CHARTS' ? 'tab-charts' : 'tab-care-logs'}>
          {activeTab === 'CHARTS' ? (
            <div className="space-y-4">
              {/* CHART 1: SOIL MOISTURE (Full-width for focus) */}
              <SensorChart
                title={t('Độ ẩm đất')}
                unit="%"
                color="#b45309"
                chart={data.soilMoisture}
                metric={metrics?.soilMoisture}
                sensorType="SOIL_MOISTURE"
                sourceStatus={data.sourceStatus}
                historicalAssignments={data.historicalAssignments}
                onRetry={retry}
                isMain={true}
              />

              {/* CHARTS 2 & 3: TEMPERATURE & AIR HUMIDITY SIDE BY SIDE */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <SensorChart
                  title={t('Nhiệt độ không khí')}
                  unit="°C"
                  color="#1F5CA9"
                  chart={data.temperature}
                  metric={metrics?.temperature}
                  sensorType="TEMPERATURE"
                  sourceStatus={data.sourceStatus}
                  historicalAssignments={data.historicalAssignments}
                  onRetry={retry}
                  isMain={false}
                />
                <SensorChart
                  title={t('Độ ẩm không khí')}
                  unit="%"
                  color="#0072A8"
                  chart={data.humidity}
                  metric={metrics?.humidity}
                  sensorType="HUMIDITY"
                  sourceStatus={data.sourceStatus}
                  historicalAssignments={data.historicalAssignments}
                  onRetry={retry}
                  isMain={false}
                />
              </div>
            </div>
          ) : (
            <CareLogTimeline zoneCode={zoneCode} zoneId={zone.id} zoneName={zone.name ?? undefined} farmId={effectiveFarmId ?? zone.farmId} />
          )}
        </section>
      </div>
    </div>
  </div>
);
}
