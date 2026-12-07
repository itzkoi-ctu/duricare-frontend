import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../../i18n';
import { GROWTH_STAGE_LABELS, type GrowthStage } from '../../types/zone';
import type { CareApiErrorInfo, CycleRow, ProfileRevisionRow } from '../../types/carePlan';
import { normalizeCareText, validateCareText } from '../../utils/carePlanCanonical';
import { isCanonicalPositiveTreeCount, isValidIsoDate, todayHoChiMinhDate } from '../../utils/carePlanDecimal';
import { CareBadge, CareNoticeBanner, CareStepper, CareTechnicalDetails, type StepKey } from './CareCommon';

export function CareCohortProfileForm({
  zoneCode,
  profile,
  cycle,
  isMutating,
  serverError,
  initialMixedConflict = false,
  initialLocked = false,
  initialInvalid = false,
  onSaveProfile,
  onCancel,
  onSelectStep,
}: {
  zoneCode: string;
  profile: ProfileRevisionRow | null;
  cycle: CycleRow | null;
  isMutating: boolean;
  serverError: CareApiErrorInfo | null;
  initialMixedConflict?: boolean;
  initialLocked?: boolean;
  initialInvalid?: boolean;
  onSaveProfile: (payload: Record<string, unknown>, summary: string) => Promise<{ ok: boolean }>;
  onCancel: () => void;
  onSelectStep: (step: StepKey) => void;
}) {
  const frozen = cycle?.document?.frozenProfile ?? null;
  const identityLocked = Boolean(frozen) || initialLocked;

  const [treeCount, setTreeCount] = useState(
    initialInvalid ? '0' : profile?.snapshot.treeCount ?? ''
  );
  const [variety, setVariety] = useState(profile?.snapshot.variety ?? '');
  const [plantingDate, setPlantingDate] = useState(profile?.snapshot.plantingDate ?? '');
  const [growthStage, setGrowthStage] = useState<string>(
    profile?.snapshot.growthStage ?? 'KIEN_THIET_CO_BAN'
  );
  const [homogeneousConfirmed, setHomogeneousConfirmed] = useState<boolean>(
    initialMixedConflict ? false : (profile?.snapshot.homogeneousConfirmed ?? false)
  );
  const [evidenceText, setEvidenceText] = useState(
    profile?.snapshot.evidenceRefs?.join('\n') ?? ''
  );
  const hasLocalEditsRef = useRef(false);
  const [validationError, setValidationError] = useState<string | null>(
    initialInvalid
      ? t('Số cây thực tế phải là số nguyên dương từ 1 đến 100.000 và ngày trồng không được ở tương lai.')
      : initialMixedConflict
      ? t('Không thể lập kế hoạch định lượng khi lô chưa xác nhận đồng nhất về giống và tuổi.')
      : null
  );

  useEffect(() => {
    if (profile && !initialInvalid && !hasLocalEditsRef.current) {
      setTreeCount(profile.snapshot.treeCount);
      setVariety(profile.snapshot.variety);
      setPlantingDate(profile.snapshot.plantingDate);
      setGrowthStage(profile.snapshot.growthStage);
      setHomogeneousConfirmed(
        initialMixedConflict ? false : profile.snapshot.homogeneousConfirmed
      );
      setEvidenceText(profile.snapshot.evidenceRefs.join('\n'));
    }
  }, [profile, initialInvalid, initialMixedConflict]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const trimmedCount = treeCount.trim();
    if (!isCanonicalPositiveTreeCount(trimmedCount)) {
      setValidationError(t('Số cây thực tế phải là số nguyên dương hợp lệ (1–100.000, không có số 0 đứng đầu).'));
      return;
    }

    let normalizedVariety: string;
    try {
      normalizedVariety = validateCareText(normalizeCareText(variety), 'variety', 160);
    } catch {
      setValidationError(t('Vui lòng nhập tên giống sầu riêng hợp lệ (tối đa 160 ký tự).'));
      return;
    }

    if (!isValidIsoDate(plantingDate) || plantingDate > todayHoChiMinhDate()) {
      setValidationError(t('Ngày trồng phải đúng định dạng YYYY-MM-DD và không được lớn hơn hôm nay (UTC+7).'));
      return;
    }

    if (!homogeneousConfirmed) {
      setValidationError(
        t('Bắt buộc xác nhận số cây thực tế và lô đồng nhất trước khi lưu hồ sơ lập lịch.')
      );
      return;
    }

    const lines = evidenceText
      .split(/\r?\n/)
      .map((line) => normalizeCareText(line))
      .filter((line) => line.length > 0);
    if (lines.length === 0) {
      setValidationError(t('Vui lòng nhập ít nhất 1 dòng căn cứ xác nhận (ví dụ: Sổ kiểm kê lô...).'));
      return;
    }
    if (lines.length > 20) {
      setValidationError(t('Tối đa 20 dòng căn cứ xác nhận.'));
      return;
    }

    const res = await onSaveProfile(
      {
        expectedVersion: profile?.revision ?? '0',
        treeCount: trimmedCount,
        variety: normalizedVariety,
        plantingDate,
        growthStage,
        homogeneousConfirmed: true,
        evidenceRefs: lines,
      },
      t('Cập nhật hồ sơ khu vực {0}', [zoneCode])
    );
    if (res.ok) {
      hasLocalEditsRef.current = false;
    }
  };

  return (
    <div className="space-y-5">
      <CareStepper activeStep="profile" onSelectStep={onSelectStep} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-5 items-start">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-text">{t('Thông tin cây thực tế')}</h2>
            {profile && (
              <CareBadge tone="info">{t('Phiên bản {0}', [profile.revision])}</CareBadge>
            )}
          </div>

          {identityLocked && (
            <CareNoticeBanner
              tone="warning"
              icon="lock"
              title={t('Thông tin gốc đã được khóa theo kế hoạch đang hiệu lực')}
              description={t(
                'Số cây, giống và ngày trồng đã gắn vào chu kỳ/kế hoạch đang chạy. Chỉ có thể cập nhật giai đoạn sinh trưởng và căn cứ bổ sung.'
              )}
            />
          )}

          {(validationError || serverError) && (
            <CareNoticeBanner
              tone="error"
              role="alert"
              icon="error"
              title={t('Không thể lưu hồ sơ khu vực')}
              description={validationError ?? serverError?.message}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">
                {t('Số cây thực tế')} *
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={treeCount}
                onChange={(e) => {
                  hasLocalEditsRef.current = true;
                  setTreeCount(e.target.value);
                }}
                disabled={identityLocked}
                placeholder="10"
                className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text disabled:bg-bg disabled:text-text-muted focus:outline-2 focus:outline-brand-primary"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">
                {t('Giống sầu riêng')} *
              </span>
              <input
                type="text"
                value={variety}
                onChange={(e) => {
                  hasLocalEditsRef.current = true;
                  setVariety(e.target.value);
                }}
                disabled={identityLocked}
                placeholder="Ri6"
                className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text disabled:bg-bg disabled:text-text-muted focus:outline-2 focus:outline-brand-primary"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">
                {t('Ngày trồng')} *
              </span>
              <input
                type="date"
                value={plantingDate}
                onChange={(e) => {
                  hasLocalEditsRef.current = true;
                  setPlantingDate(e.target.value);
                }}
                disabled={identityLocked}
                max={todayHoChiMinhDate()}
                className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text disabled:bg-bg disabled:text-text-muted focus:outline-2 focus:outline-brand-primary"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-text">
                {t('Giai đoạn sinh trưởng')} *
              </span>
              <select
                value={growthStage}
                onChange={(e) => {
                  hasLocalEditsRef.current = true;
                  setGrowthStage(e.target.value);
                }}
                className="w-full min-h-[44px] h-11 px-3.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text focus:outline-2 focus:outline-brand-primary"
              >
                {(Object.entries(GROWTH_STAGE_LABELS) as [GrowthStage, string][]).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {t(label)}
                    </option>
                  )
                )}
              </select>
            </label>
          </div>

          <label className="flex items-start gap-3 p-3 rounded-xl border border-border bg-bg/50 cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={homogeneousConfirmed}
              onChange={(e) => {
                hasLocalEditsRef.current = true;
                setHomogeneousConfirmed(e.target.checked);
              }}
              className="mt-0.5 w-5 h-5 accent-brand-primary shrink-0 cursor-pointer"
            />
            <span className="text-sm font-medium text-text leading-snug">
              {t('Tôi xác nhận số cây thực tế và cây trong khu vực đồng nhất về giống, tuổi.')}
            </span>
          </label>

          {!homogeneousConfirmed && (
            <CareNoticeBanner
              tone="warning"
              icon="warning"
              title={t('Khu vực hỗn hợp chưa được xác nhận đồng nhất')}
              description={t(
                'Hệ thống chỉ cho phép lập kế hoạch định lượng trên lô đồng nhất. Nếu vườn trồng xen giống hoặc nhiều độ tuổi khác nhau, hãy tách khu vực trước khi tính liều.'
              )}
            />
          )}

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-text">{t('Căn cứ xác nhận')} *</span>
            <textarea
              rows={3}
              value={evidenceText}
              onChange={(e) => {
                hasLocalEditsRef.current = true;
                setEvidenceText(e.target.value);
              }}
              placeholder={t('Ví dụ: Sổ kiểm đếm vườn ngày 07/12/2026')}
              className="w-full px-3.5 py-2.5 rounded-lg border border-border bg-surface text-[16px] sm:text-sm text-text focus:outline-2 focus:outline-brand-primary"
            />
          </label>

          {profile && (
            <CareTechnicalDetails
              items={[
                { label: 'profileRevisionId', value: profile.id },
                { label: 'snapshotHash', value: profile.snapshot_hash },
                { label: 'revision', value: profile.revision },
              ]}
            />
          )}

          <div className="pt-2 border-t border-border flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] px-4 rounded-lg border border-border bg-surface hover:bg-surface-hover text-sm font-semibold text-text cursor-pointer"
            >
              {t('Quay lại')}
            </button>
            <button
              type="submit"
              disabled={isMutating}
              className="min-h-[44px] px-5 rounded-lg bg-brand-primary hover:bg-brand-primary-hover disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
            >
              {isMutating ? t('Đang lưu...') : t('Lưu hồ sơ và tiếp tục')}
            </button>
          </div>
        </form>

        <aside className="space-y-4">
          <CareNoticeBanner
            tone="info"
            icon="info"
            title={t('Cây đại diện không phải tổng số cây')}
            description={t(
              'Hệ thống không suy số cây từ cảm biến hoặc diện tích. Cần người dùng xác nhận số cây thực tế.'
            )}
          />

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-xs space-y-2">
            <h3 className="text-base font-bold text-text">{t('Bước tiếp theo')}</h3>
            <p className="text-sm text-text-secondary">
              {t('Đối chiếu lịch sử đã bón trong chu kỳ trước khi tạo bản nháp.')}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
