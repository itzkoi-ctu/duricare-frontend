import { useLanguage } from '../i18n/useLanguage';
import { t, getLocale } from '../i18n';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
} from 'recharts';
import type { ChartDataPoint, SensorChartData } from '../hooks/useZoneDetail';
import type { MetricData } from '../types/overview';
import type { SensorType } from '../types/sensor';
import type { ZoneSourceAssignmentItem, ZoneSourceStatusResponse } from '../types/zoneSource';
import { formatTargetHint, formatMetricValue } from '../utils/metricLabels';
import { getChartDomain } from '../utils/chartDomain';
import { getDataBasisMeta, summarizeChartDataBases } from '../utils/dataBasisLabels';
import { resolveChartHeaderLineage, resolveMetricSourceLineage } from '../utils/sourceLineage';

interface SensorChartProps {
  title: string;
  icon?: string;
  unit: string;
  color: string;
  chart: SensorChartData;
  metric?: MetricData;
  sensorType?: SensorType | string;
  sourceStatus?: ZoneSourceStatusResponse | null;
  historicalAssignments?: ZoneSourceAssignmentItem[] | null;
  onRetry?: () => void;
  isMain?: boolean;
}

interface ChartPointTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ChartDataPoint & { label?: string } }>;
  title: string;
  unit: string;
  sensorType: SensorType | string;
  sourceStatus?: ZoneSourceStatusResponse | null;
  historicalAssignments?: ZoneSourceAssignmentItem[] | null;
}

function ChartPointTooltip({
  active,
  payload,
  title,
  unit,
  sensorType,
  sourceStatus,
  historicalAssignments,
}: ChartPointTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const pt = payload[0].payload;
  const basisMeta = getDataBasisMeta(pt.dataBasis, t);
  const lineage = resolveMetricSourceLineage(
    {
      sensorType,
      legacySource: pt.source ?? null,
      recordedAt: new Date(pt.time).toISOString(),
      dataBasis: pt.dataBasis ?? null,
      streamId: pt.sourceStreamId ?? null,
      assignmentId: pt.sourceAssignmentId ?? null,
      timeBasis: pt.timeBasis ?? null,
      identityAssurance: pt.identityAssurance ?? null,
      sourceStatus,
      historicalAssignments,
    },
    t
  );

  return (
    <div
      data-testid="sensor-chart-tooltip"
      className="rounded-[10px] border border-border bg-surface p-2.5 text-xs text-text shadow-md space-y-1 max-w-[260px]"
    >
      <div className="text-[11px] text-gray font-mono">{pt.label} · UTC+7</div>
      <div className="font-bold text-sm tabular-nums">
        {title}: {Number(pt.value).toFixed(1)} {unit}
      </div>
      <div className="flex flex-wrap items-center gap-1 pt-0.5">
        <span className={`${basisMeta.badgeClass} text-[10px] h-[22px] px-1.5`}>
          {basisMeta.label}
        </span>
      </div>
      <div className="text-[11px] text-gray leading-snug">
        {t('Nguồn:')} <span className="font-medium text-text">{lineage.primaryLabel}</span>
      </div>
      {lineage.assuranceHint && (
        <div className="text-[10px] text-gray">{lineage.assuranceHint}</div>
      )}
    </div>
  );
}

export default function SensorChart({
  title,
  unit,
  color,
  chart,
  metric,
  sensorType = 'SOIL_MOISTURE',
  sourceStatus,
  historicalAssignments,
  onRetry,
  isMain = false,
}: SensorChartProps) {
  useLanguage();
  const localizedData = chart.data.map(point => ({
    ...point,
    label: new Date(point.time).toLocaleString(getLocale(), {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    }),
  }));

  const hasTarget = metric?.targetMin != null && metric.targetMax != null;
  const domain = getChartDomain(chart.data.map(point => point.value), metric?.targetMin, metric?.targetMax);
  const lastPoint = chart.data.at(-1);
  const formattedLastTime = lastPoint?.time
    ? new Date(lastPoint.time).toLocaleString(getLocale(), {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const basisSummary = summarizeChartDataBases(chart.data, metric?.dataBasis ?? null, t);
  const distinctAssignmentIds = new Set(
    chart.data.map(pt => pt.sourceAssignmentId).filter((v): v is string => Boolean(v))
  );
  const lastPointLineage = resolveChartHeaderLineage(
    sensorType,
    lastPoint,
    metric,
    sourceStatus,
    historicalAssignments,
    t
  );

  return (
    <div
      data-chart={title}
      data-chart-points={chart.data.length}
      data-first-reading={chart.data[0]?.time}
      data-last-reading={lastPoint?.time}
      data-chart-basis={basisSummary.kind}
      className="bg-surface rounded-xl border border-border p-5 shadow-sm space-y-3"
    >
      {/* Chart header matching Stitch */}
      {isMain ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: color }} />
            <h3 className="text-[15px] font-bold text-text">{title} ({unit})</h3>
            {basisSummary.kind !== 'EMPTY' && (
              <span
                data-testid="chart-basis-badge"
                data-basis-kind={basisSummary.kind}
                className={basisSummary.badgeClass}
              >
                {basisSummary.label}
              </span>
            )}
            {lastPoint && (
              <span className="text-[12px] font-medium text-[#b45309] dark:text-amber-400 bg-[#fffbeb] dark:bg-amber-950/40 px-2 py-0.5 rounded border border-[#fde68a] dark:border-amber-800/40">
                {t('Điểm cuối: {0} ({1})', [
                  formatMetricValue(lastPoint.value, unit, 'NORMAL'),
                  formattedLastTime ?? '',
                ])}
              </span>
            )}
          </div>
          <div className="flex items-center gap-4 text-[12px]">
            {hasTarget && (
              <div className="flex items-center gap-1.5">
                <span className="w-4 h-2.5 bg-[#fef3c7] dark:bg-amber-900/40 border border-[#fde68a] dark:border-amber-800/40 rounded-xs" />
                <span className="text-[#92400e] dark:text-amber-300 font-medium">
                  {t('Khoảng mục tiêu cấu hình {0}–{1}%', [metric.targetMin, metric.targetMax])}
                </span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-0.5 rounded-xs" style={{ backgroundColor: color }} />
              <span className="text-gray font-medium">{t('Số đo cảm biến')}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: color }} />
            <h3 className="text-[14px] font-bold text-text">{title} ({unit})</h3>
            {basisSummary.kind !== 'EMPTY' && (
              <span
                data-testid="chart-basis-badge"
                data-basis-kind={basisSummary.kind}
                className={`${basisSummary.badgeClass} text-[11px] h-[24px]`}
              >
                {basisSummary.label}
              </span>
            )}
            {lastPoint && (
              <span className="text-[11px] text-gray bg-[#f1f5f9] dark:bg-bg px-2 py-0.5 rounded">
                {t('Cuối: {0}', [formatMetricValue(lastPoint.value, unit, 'NORMAL')])}
              </span>
            )}
          </div>
          <div className="text-[11px] text-gray italic">
            {hasTarget
              ? formatTargetHint(metric.targetMin, metric.targetMax, unit)
              : t('Chưa có khoảng mục tiêu')}
          </div>
        </div>
      )}

      {/* Provenance summary & collapsible technical lineage */}
      {lastPointLineage && (lastPointLineage.hasKnownSource || chart.data.length > 0) && (
        <details
          data-testid="chart-source-details"
          className="text-[11px] text-gray rounded-lg border border-border/60 bg-bg/40 px-3 py-1.5"
        >
          <summary className="cursor-pointer flex flex-wrap items-center justify-between gap-2 select-none">
            <span>
              {t('Nguồn gần nhất:')}{' '}
              <strong className="font-medium text-text">{lastPointLineage.primaryLabel}</strong>
              {lastPointLineage.assuranceHint ? ` · ${lastPointLineage.assuranceHint}` : ''}
              {distinctAssignmentIds.size > 1
                ? ` · ${t('Chuỗi gồm {0} lần gán nguồn khác nhau', [distinctAssignmentIds.size])}`
                : ''}
            </span>
            <span className="text-[#1F5CA9] dark:text-[#60A5FA] font-medium">
              {t('Chi tiết kỹ thuật')}
            </span>
          </summary>
          <div className="mt-1.5 pt-1.5 border-t border-border/50 font-mono text-[10px] grid grid-cols-1 sm:grid-cols-2 gap-1 break-all">
            <div>sourceStreamId: {lastPointLineage.streamId ?? 'null'}</div>
            <div>sourceAssignmentId: {lastPointLineage.assignmentId ?? 'null'}</div>
            <div>timeBasis: {lastPointLineage.timeBasis ?? 'null'}</div>
            <div>identityAssurance: {lastPointLineage.identityAssurance ?? 'null'}</div>
            <div>legacySource: {lastPointLineage.legacySource ?? 'null'}</div>
            <div>basisSummary: {basisSummary.bases.join(', ') || 'NONE'}</div>
          </div>
        </details>
      )}

      {/* Chart body */}
      {chart.loading ? (
        <div className={isMain ? "h-[220px] flex items-center justify-center" : "h-[180px] flex items-center justify-center"}>
          <div className="flex flex-col items-center gap-2">
            <div className="w-6 h-6 border-2 border-[#1F5CA9]/30 border-t-[#1F5CA9] rounded-full animate-spin" />
            <span className="text-xs text-gray">{t("Đang tải biểu đồ...")}</span>
          </div>
        </div>
      ) : chart.error ? (
        <div className={isMain ? "h-[220px] flex items-center justify-center" : "h-[180px] flex items-center justify-center"}>
          <div className="text-center space-y-3">
            <p className="text-sm text-coral">{t('Không thể tải biểu đồ. Vui lòng thử lại.')}</p>
            {onRetry && (
              <button onClick={onRetry} className="min-h-11 rounded-lg border border-border px-4 text-xs font-semibold text-text hover:bg-bg cursor-pointer">
                {t('Thử lại')}
              </button>
            )}
          </div>
        </div>
      ) : chart.data.length === 0 ? (
        <div className={isMain ? "h-[220px] flex items-center justify-center" : "h-[180px] flex items-center justify-center"}>
          <p className="text-sm text-gray italic">{t("Không có dữ liệu trong khoảng thời gian này")}</p>
        </div>
      ) : (
        <div className={isMain ? "h-[220px]" : "h-[180px]"}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={localizedData} margin={{ top: 8, right: 10, left: -10, bottom: 5 }}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--color-border)"
                opacity={0.6}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: 'var(--color-gray)' }}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-border)' }}
                interval="preserveStartEnd"
                minTickGap={35}
              />
              <YAxis
                tick={{ fontSize: 10, fill: 'var(--color-gray)' }}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-border)' }}
                width={42}
                domain={domain}
              />
              {hasTarget && (
                <ReferenceArea
                  y1={metric.targetMin!}
                  y2={metric.targetMax!}
                  fill="#fef3c7"
                  fillOpacity={0.5}
                  strokeOpacity={0}
                  ifOverflow="extendDomain"
                />
              )}
              <Tooltip
                content={
                  <ChartPointTooltip
                    title={title}
                    unit={unit}
                    sensorType={sensorType}
                    sourceStatus={sourceStatus}
                    historicalAssignments={historicalAssignments}
                  />
                }
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke={color}
                strokeWidth={isMain ? 2.5 : 2}
                dot={{ r: isMain ? 3.5 : 3, fill: color, stroke: '#ffffff', strokeWidth: 1.5 }}
                activeDot={{ r: isMain ? 5 : 4.5, fill: color, stroke: '#ffffff', strokeWidth: 2 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
