import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import { getMqttSoilErrorMessage } from '../../api/zoneSource';
import {
  SOIL_CHEMISTRY_CANONICAL_UNITS,
  SOIL_CHEMISTRY_TYPES,
  type SensorMetadata,
  type SensorProvisionRequestBody,
  type SensorProvisionResponse,
  type SoilChemistryType,
} from '../../types/sensor';
import type { ParsedMqttSoilError } from '../../types/zoneSource';
import { formatSoilDisplayUnit } from '../../utils/dataBasisLabels';
import {
  stripJavaWhitespace,
  validateSensorProvisionInput,
} from '../../utils/zoneSourceValidation';
import { getSensorTypeDisplayName } from './zoneSourceLabels';

interface ZoneSourceAddSensorFormProps {
  zoneCode: string;
  farmName?: string | null;
  initialSensorType?: SoilChemistryType;
  submitting: boolean;
  serverError: ParsedMqttSoilError | null;
  preservedReason?: string;
  onDirtyChange: (dirty: boolean) => void;
  onSubmit: (sensorType: SoilChemistryType, body: SensorProvisionRequestBody) => void;
  onCancel: () => void;
}

export function ZoneSourceAddSensorForm({
  zoneCode,
  farmName,
  initialSensorType = 'SOIL_N',
  submitting,
  serverError,
  preservedReason = '',
  onDirtyChange,
  onSubmit,
  onCancel,
}: ZoneSourceAddSensorFormProps) {
  const [sensorType, setSensorType] = useState<SoilChemistryType>(initialSensorType);
  const [reason, setReason] = useState<string>(preservedReason);
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});

  const selectRef = useRef<HTMLSelectElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const canonicalUnit = SOIL_CHEMISTRY_CANONICAL_UNITS[sensorType];
  const displayUnit = formatSoilDisplayUnit(canonicalUnit, t);

  useEffect(() => {
    onDirtyChange(stripJavaWhitespace(reason).length > 0);
  }, [onDirtyChange, reason]);

  const serverFieldErrors: Record<string, string> = {};
  if (serverError?.fieldErrors) {
    for (const fe of serverError.fieldErrors) {
      serverFieldErrors[fe.field] =
        fe.field === 'reason'
          ? t('Lý do chưa hợp lệ theo quy tắc máy chủ.')
          : fe.field === 'unit'
          ? t('Đơn vị đo không khớp đơn vị chuẩn.')
          : getMqttSoilErrorMessage(serverError, t);
    }
  }

  const mergedErrors = {
    ...serverFieldErrors,
    ...clientErrors,
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validation = validateSensorProvisionInput(
      {
        sensorType,
        unit: canonicalUnit,
        reason,
      },
      t
    );
    setClientErrors(validation.fieldErrors);

    if (!validation.valid || !validation.normalizedBody) {
      if (validation.fieldErrors.sensorType) {
        selectRef.current?.focus();
      } else if (validation.fieldErrors.reason) {
        reasonRef.current?.focus();
      }
      return;
    }

    onSubmit(sensorType, validation.normalizedBody);
  };

  const zoneContext = farmName ? `${farmName} / ${zoneCode}` : zoneCode;

  return (
    <form data-testid="ms-add-sensor-form" onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-[#1F5CA9] dark:text-[#60A5FA]">
          1. {t('Tạo cảm biến')}
        </span>
        <span className="text-[#64748B]">›</span>
        <span className="text-[#64748B] dark:text-[#94A3B8]">2. {t('Gán nguồn')}</span>
        <span className="text-[#64748B]">›</span>
        <span className="text-[#64748B] dark:text-[#94A3B8]">3. {t('Kiểm tra dữ liệu')}</span>
      </div>

      {submitting && (
        <div
          data-testid="ms-add-saving-banner"
          className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-[#EFF4FF] dark:bg-[#172D4A] text-xs space-y-1"
        >
          <div className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            {t('Đang gửi yêu cầu')}
          </div>
          <p className="text-[#475569] dark:text-[#CBD5E1]">
            {t('Đợi kết quả trước khi thao tác tiếp.')}
          </p>
        </div>
      )}

      {serverError && (
        <div
          data-testid="ms-add-server-error"
          role="alert"
          className="p-3.5 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200 space-y-1"
        >
          <div className="font-bold">{getMqttSoilErrorMessage(serverError, t)}</div>
          {(serverError.isDisabled || serverError.isSchemaNotReady || serverError.isCatalogInvalid) && (
            <p>{t('Các số liệu đã lưu vẫn xem được. Giá trị bạn đã nhập vẫn được giữ nguyên.')}</p>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <label
          htmlFor="ms-zone-context"
          className="block text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]"
        >
          {t('Khu vực')}
        </label>
        <input
          id="ms-zone-context"
          data-testid="ms-add-zone-context"
          type="text"
          readOnly
          value={zoneContext}
          className="w-full h-11 min-h-[44px] px-3 text-[16px] md:text-sm rounded-[8px] border border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0F172A] text-[#475569] dark:text-[#CBD5E1]"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="ms-sensor-type"
          className="block text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]"
        >
          {t('Loại chỉ số')} <span className="text-red-600">*</span>
        </label>
        <select
          ref={selectRef}
          id="ms-sensor-type"
          data-testid="ms-add-sensor-type"
          value={sensorType}
          disabled={submitting}
          onChange={e => {
            setSensorType(e.target.value as SoilChemistryType);
            setClientErrors(prev => ({ ...prev, sensorType: '', unit: '' }));
          }}
          className="w-full h-11 min-h-[44px] px-3 text-[16px] md:text-sm rounded-[8px] border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F8FAFC]"
        >
          {SOIL_CHEMISTRY_TYPES.map(st => (
            <option key={st} value={st}>
              {getSensorTypeDisplayName(st, t)} ({st})
            </option>
          ))}
        </select>
        {mergedErrors.sensorType && (
          <p className="text-xs text-red-600 dark:text-red-400">{mergedErrors.sensorType}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="ms-sensor-unit"
          className="block text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]"
        >
          {t('Đơn vị đo')}
        </label>
        <input
          id="ms-sensor-unit"
          data-testid="ms-add-sensor-unit"
          type="text"
          readOnly
          value={displayUnit}
          className="w-full h-11 min-h-[44px] px-3 text-[16px] md:text-sm rounded-[8px] border border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0F172A] text-[#475569] dark:text-[#CBD5E1]"
        />
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
          {t('Đơn vị cố định theo loại chỉ số.')}
        </p>
        {mergedErrors.unit && (
          <p className="text-xs text-red-600 dark:text-red-400">{mergedErrors.unit}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="ms-sensor-reason"
            className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]"
          >
            {t('Lý do')} <span className="text-red-600">*</span>
          </label>
          <span className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8]">
            {stripJavaWhitespace(reason).length}/1000
          </span>
        </div>
        <textarea
          ref={reasonRef}
          id="ms-sensor-reason"
          data-testid="ms-add-reason-input"
          rows={3}
          value={reason}
          disabled={submitting}
          aria-invalid={Boolean(mergedErrors.reason)}
          aria-describedby={mergedErrors.reason ? 'ms-sensor-reason-error' : undefined}
          onChange={e => {
            setReason(e.target.value);
            setClientErrors(prev => ({ ...prev, reason: '' }));
          }}
          placeholder={t('Ví dụ: Bổ sung cảm biến N cho khu vực thử nghiệm.')}
          className={`w-full min-h-[108px] p-3 text-[16px] md:text-sm rounded-[8px] border bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F8FAFC] ${
            mergedErrors.reason
              ? 'border-red-500 dark:border-red-500'
              : 'border-[#CBD5E1] dark:border-[#334155]'
          }`}
        />
        {mergedErrors.reason ? (
          <p
            id="ms-sensor-reason-error"
            data-testid="ms-add-reason-error"
            className="text-xs text-red-600 dark:text-red-400"
          >
            {mergedErrors.reason}
          </p>
        ) : (
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            {t('Tối đa 1.000 ký tự.')}
          </p>
        )}
      </div>

      <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-[#EFF4FF] dark:bg-[#172D4A] text-xs space-y-1">
        <div className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          {t('Bước này chỉ tạo cảm biến trên hệ thống')}
        </div>
        <p className="text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
          {t('Chưa đăng ký luồng, chưa gán nguồn và chưa chứng minh đã nhận dữ liệu từ thiết bị.')}
        </p>
      </div>

      <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          data-testid="btn-ms-add-cancel"
          disabled={submitting}
          onClick={onCancel}
          className="w-full sm:w-auto h-11 min-h-[44px] px-5 rounded-[8px] border border-[#CBD5E1] dark:border-[#334155] text-sm font-semibold text-[#475569] dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          {t('Hủy')}
        </button>
        <button
          type="submit"
          data-testid="btn-ms-add-submit"
          disabled={submitting}
          className="w-full sm:w-auto h-11 min-h-[44px] px-6 rounded-[8px] bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#60A5FA] dark:text-[#0F172A] text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {submitting ? t('Đang tạo…') : t('Thêm cảm biến')}
        </button>
      </div>
    </form>
  );
}

interface ZoneSourceAddSensorResultProps {
  sensor: SensorProvisionResponse;
  onAssignSource: () => void;
  onDefer: () => void;
}

export function ZoneSourceAddSensorResultView({
  sensor,
  onAssignSource,
  onDefer,
}: ZoneSourceAddSensorResultProps) {
  const unitDisplay = formatSoilDisplayUnit(sensor.unit, t);
  const typeLabel = getSensorTypeDisplayName(sensor.type, t);

  return (
    <div data-testid="ms-add-result-view" className="space-y-4">
      <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-[#EFF4FF] dark:bg-[#172D4A] space-y-1.5 text-xs">
        <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          {sensor.created ? t('Đã tạo cảm biến') : t('Cảm biến đã tồn tại')}
        </div>
        <p className="text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
          {sensor.created
            ? t('{0} · {1} đã được tạo cho đúng khu vực ({2}).', [typeLabel, unitDisplay, sensor.zoneCode])
            : t('Đã tìm thấy cảm biến {0} cùng đơn vị ({1}). Tiếp tục sử dụng cảm biến hiện có.', [
                typeLabel,
                unitDisplay,
              ])}
        </p>
      </div>

      <article className="p-4 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] space-y-1.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            {typeLabel} · {unitDisplay}
          </h3>
          <span className="h-[26px] px-2 rounded-[6px] border border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0F172A] font-mono text-xs font-semibold inline-flex items-center">
            #{sensor.id}
          </span>
        </div>
        <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">
          {t('Chưa gán nguồn · Chưa có dữ liệu')}
        </p>
      </article>

      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
        {t('Chọn “Gán nguồn” để sang bước tiếp theo. Không tự thực hiện thao tác gán.')}
      </p>

      <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          data-testid="btn-ms-result-later"
          onClick={onDefer}
          className="w-full sm:w-auto h-11 min-h-[44px] px-5 rounded-[8px] border border-[#CBD5E1] dark:border-[#334155] text-sm font-semibold text-[#475569] dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {t('Để sau')}
        </button>
        <button
          type="button"
          data-testid="btn-ms-result-assign"
          onClick={onAssignSource}
          className="w-full sm:w-auto h-11 min-h-[44px] px-6 rounded-[8px] bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#60A5FA] dark:text-[#0F172A] text-white text-sm font-semibold transition-colors"
        >
          {t('Gán nguồn')}
        </button>
      </div>
    </div>
  );
}

interface ZoneSourceAddSensorUnknownProps {
  zoneCode: string;
  farmName?: string | null;
  sensorType: SoilChemistryType;
  unit: string;
  reason: string;
  checkedAbsent: boolean;
  checking: boolean;
  retrying: boolean;
  error: ParsedMqttSoilError | null;
  onCheckOutcome: () => void;
  onRetrySamePut: () => void;
  onBack: () => void;
}

export function ZoneSourceAddSensorUnknownView({
  zoneCode,
  farmName,
  sensorType,
  unit,
  reason,
  checkedAbsent,
  checking,
  retrying,
  error,
  onCheckOutcome,
  onRetrySamePut,
  onBack,
}: ZoneSourceAddSensorUnknownProps) {
  const unitDisplay = formatSoilDisplayUnit(unit, t);
  const typeLabel = getSensorTypeDisplayName(sensorType, t);

  return (
    <div data-testid="ms-add-unknown-view" className="space-y-4">
      <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
        <div className="text-sm font-bold">{t('Chưa rõ kết quả tạo cảm biến')}</div>
        <p className="leading-relaxed">
          {t('Mất kết nối không có nghĩa yêu cầu đã bị hủy. Kiểm tra danh sách cảm biến trước khi thử lại.')}
        </p>
      </div>

      {checkedAbsent && (
        <div
          data-testid="ms-add-checked-absent"
          className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#162032] text-xs text-[#475569] dark:text-[#CBD5E1]"
        >
          {t('Đã kiểm tra danh sách cảm biến của khu vực: chưa thấy cảm biến {0}. Có thể gửi lại cùng yêu cầu PUT nếu cần.', [
            typeLabel,
          ])}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200">
          {getMqttSoilErrorMessage(error, t)}
        </div>
      )}

      <article className="p-4 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] space-y-1.5 text-xs">
        <h3 className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">
          {typeLabel} · {unitDisplay}
        </h3>
        <p className="text-[#475569] dark:text-[#CBD5E1] break-words">
          {farmName ? `${farmName} / ` : ''}{zoneCode}
        </p>
        <p className="text-[#64748B] dark:text-[#94A3B8] break-words">
          {t('Lý do đã nhập được giữ nguyên')}: “{reason}”
        </p>
      </article>

      <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          data-testid="btn-ms-unknown-back"
          disabled={checking || retrying}
          onClick={onBack}
          className="w-full sm:w-auto h-11 min-h-[44px] px-5 rounded-[8px] border border-[#CBD5E1] dark:border-[#334155] text-sm font-semibold text-[#475569] dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          {t('Quay lại')}
        </button>
        {checkedAbsent && (
          <button
            type="button"
            data-testid="btn-ms-unknown-retry"
            disabled={checking || retrying}
            onClick={onRetrySamePut}
            className="w-full sm:w-auto h-11 min-h-[44px] px-5 rounded-[8px] border border-[#1F5CA9] text-[#1F5CA9] dark:border-[#60A5FA] dark:text-[#60A5FA] text-sm font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors disabled:opacity-50"
          >
            {retrying ? t('Đang gửi lại…') : t('Thử lại cùng yêu cầu')}
          </button>
        )}
        <button
          type="button"
          data-testid="btn-ms-unknown-check"
          disabled={checking || retrying}
          onClick={onCheckOutcome}
          className="w-full sm:w-auto h-11 min-h-[44px] px-6 rounded-[8px] bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#60A5FA] dark:text-[#0F172A] text-white text-sm font-semibold transition-colors disabled:opacity-50"
        >
          {checking ? t('Đang kiểm tra…') : t('Kiểm tra kết quả')}
        </button>
      </div>
    </div>
  );
}

interface ZoneSourceAddSensorMismatchProps {
  sensorType: SoilChemistryType;
  requestedUnit: string;
  existingSensor: SensorMetadata | null;
  onViewExisting: () => void;
  onReload: () => void;
}

export function ZoneSourceAddSensorMismatchView({
  sensorType,
  requestedUnit,
  existingSensor,
  onViewExisting,
  onReload,
}: ZoneSourceAddSensorMismatchProps) {
  const typeLabel = getSensorTypeDisplayName(sensorType, t);
  const existingUnit =
    existingSensor?.unit === 'NONE'
      ? formatSoilDisplayUnit('NONE', t)
      : existingSensor?.unit && existingSensor.unit.trim() !== ''
      ? existingSensor.unit
      : t('Chưa rõ đơn vị trên máy chủ');
  const requestedDisplay = formatSoilDisplayUnit(requestedUnit, t);

  return (
    <div data-testid="ms-add-mismatch-view" className="space-y-4">
      <div
        role="alert"
        className="p-4 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200 space-y-1.5"
      >
        <div className="text-sm font-bold">{t('Đơn vị cảm biến chưa khớp')}</div>
        <p className="leading-relaxed">
          {t(
            'Cảm biến {0} hiện có dùng đơn vị “{1}”; thao tác này yêu cầu “{2}”. Không tự quy đổi hoặc xóa cảm biến để tạo lại.',
            [typeLabel, existingUnit, requestedDisplay]
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#162032] space-y-1">
          <div className="font-semibold text-[#64748B] dark:text-[#94A3B8]">{t('Đơn vị hiện có')}</div>
          <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{existingUnit}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#162032] space-y-1">
          <div className="font-semibold text-[#64748B] dark:text-[#94A3B8]">{t('Đơn vị yêu cầu')}</div>
          <div className="text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC]">{requestedDisplay}</div>
        </div>
      </div>

      <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          data-testid="btn-ms-mismatch-view-existing"
          onClick={onViewExisting}
          className="w-full sm:w-auto h-11 min-h-[44px] px-5 rounded-[8px] border border-[#CBD5E1] dark:border-[#334155] text-sm font-semibold text-[#475569] dark:text-[#CBD5E1] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {t('Xem cảm biến hiện có')}
        </button>
        <button
          type="button"
          data-testid="btn-ms-mismatch-reload"
          onClick={onReload}
          className="w-full sm:w-auto h-11 min-h-[44px] px-6 rounded-[8px] bg-[#1F5CA9] hover:bg-[#184A88] dark:bg-[#60A5FA] dark:text-[#0F172A] text-white text-sm font-semibold transition-colors"
        >
          {t('Tải lại trạng thái')}
        </button>
      </div>
    </div>
  );
}
