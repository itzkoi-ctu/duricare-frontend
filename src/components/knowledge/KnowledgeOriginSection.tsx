import { useState } from 'react';
import { t } from '../../i18n';
import { useLanguage } from '../../i18n/useLanguage';
import type { AuthorState, OriginClass } from '../../types/governance';
import {
  AUTHOR_STATE_CONFIG,
  ORIGIN_CLASS_CONFIG,
  ORIGIN_EVIDENCE_MAX,
  ORIGIN_PUBLIC_AUTHOR_NAME_MAX,
  normalizeOriginText,
  type OriginDraftFormState,
} from '../../utils/originValidation';

interface KnowledgeOriginSectionProps {
  value: OriginDraftFormState;
  onChange: (updater: (prev: OriginDraftFormState) => OriginDraftFormState) => void;
  fieldErrors: Record<string, string>;
  metadataAuthors?: string | null;
  disabled?: boolean;
  isInheritedProposal?: boolean;
  isIncluded?: boolean;
  onIncludeChange?: (included: boolean) => void;
  allowOmitToggle?: boolean;
}

const ORIGIN_CLASSES: OriginClass[] = ['EXPERT_AUTHORED', 'EXTERNAL_REFERENCE', 'UNDETERMINED'];
const AUTHOR_STATES: AuthorState[] = ['NAMED', 'UNKNOWN', 'WITHHELD'];

export default function KnowledgeOriginSection({
  value,
  onChange,
  fieldErrors,
  metadataAuthors,
  disabled = false,
  isInheritedProposal = false,
  isIncluded = true,
  onIncludeChange,
  allowOmitToggle = false,
}: KnowledgeOriginSectionProps) {
  useLanguage();
  const [pendingAuthorState, setPendingAuthorState] = useState<AuthorState | null>(null);

  const hasOriginFieldErrors = Object.keys(fieldErrors).some(
    k => k === 'origin' || k.startsWith('origin.')
  );

  const activeExpanded = isIncluded || hasOriginFieldErrors;

  const update = <K extends keyof OriginDraftFormState>(key: K, fieldVal: OriginDraftFormState[K]) => {
    if (!isIncluded && onIncludeChange) {
      onIncludeChange(true);
    }
    onChange(prev => ({ ...prev, [key]: fieldVal }));
  };

  const handleOriginClassChange = (nextClass: OriginClass) => {
    if (disabled) return;
    if (!isIncluded && onIncludeChange) {
      onIncludeChange(true);
    }
    onChange(prev => ({
      ...prev,
      originClass: nextClass,
    }));
  };

  const handleAuthorStateClick = (nextState: AuthorState) => {
    if (disabled || nextState === value.authorState) return;
    if (!isIncluded && onIncludeChange) {
      onIncludeChange(true);
    }

    const switchingAwayFromNamed =
      value.authorState === 'NAMED' &&
      nextState !== 'NAMED' &&
      Boolean(
        normalizeOriginText(value.publicAuthorName) ||
          value.displayAuthorized ||
          normalizeOriginText(value.displayAuthorizationEvidence)
      );

    if (switchingAwayFromNamed) {
      setPendingAuthorState(nextState);
      return;
    }

    setPendingAuthorState(null);
    onChange(prev => ({
      ...prev,
      authorState: nextState,
      publicAuthorName: nextState === 'NAMED' ? prev.publicAuthorName : '',
      displayAuthorized: nextState === 'NAMED' ? prev.displayAuthorized : false,
      displayAuthorizationEvidence:
        nextState === 'NAMED' ? prev.displayAuthorizationEvidence : '',
    }));
  };

  const confirmSwitchAuthorState = () => {
    if (!pendingAuthorState) return;
    const target = pendingAuthorState;
    setPendingAuthorState(null);
    onChange(prev => ({
      ...prev,
      authorState: target,
      publicAuthorName: '',
      displayAuthorized: false,
      displayAuthorizationEvidence: '',
    }));
  };

  const handleCopyFromMetadataAuthors = () => {
    if (disabled) return;
    const clean = normalizeOriginText(metadataAuthors);
    if (!clean) return;
    if (!isIncluded && onIncludeChange) {
      onIncludeChange(true);
    }
    onChange(prev => ({
      ...prev,
      authorState: 'NAMED',
      publicAuthorName: clean.slice(0, ORIGIN_PUBLIC_AUTHOR_NAME_MAX),
      // Never auto-enable displayAuthorized when copying metadata string
    }));
  };

  const canCopyFromMeta = Boolean(normalizeOriginText(metadataAuthors));
  const publicAuthorCount = value.publicAuthorName.normalize('NFC').length;
  const authEvCount = value.authorshipEvidence.normalize('NFC').length;
  const dispEvCount = value.displayAuthorizationEvidence.normalize('NFC').length;

  return (
    <section
      id="origin-section-root"
      aria-labelledby="origin-section-heading"
      className="bg-surface border border-border rounded-xl p-5 md:p-6 shadow-xs space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-border">
        <div className="flex items-start gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className="material-symbols-outlined text-[#1F5CA9] dark:text-blue text-xl mt-0.5 shrink-0"
          >
            verified_user
          </span>
          <div className="min-w-0">
            <h2 id="origin-section-heading" className="text-base font-semibold text-text">
              {t('Khai báo xuất xứ tri thức (Origin)')}
            </h2>
            <p className="text-xs text-gray mt-0.5">
              {t('Quy chuẩn định danh nguồn gốc và quyền hiển thị tên tác giả trên trích dẫn RAG')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center h-6 px-2.5 rounded-[6px] text-xs font-medium bg-blue-50 text-[#1F5CA9] border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800 whitespace-nowrap shrink-0">
            <span aria-hidden="true" className="material-symbols-outlined text-[14px] mr-1">
              gavel
            </span>
            {t('Trọng tâm bảo vệ quyền tác giả')}
          </span>
        </div>
      </div>

      {/* Omit / Draft toggle for Create or Import */}
      {allowOmitToggle && onIncludeChange && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-bg/70 px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-text">
              {isIncluded
                ? t('Đang đính kèm khai báo xuất xứ vào hồ sơ')
                : t('Chưa đính kèm khai báo xuất xứ (chỉ lưu nháp nội bộ)')}
            </p>
            <p className="text-[11px] text-gray mt-0.5">
              {t('Hồ sơ bắt buộc phải hoàn tất xuất xứ trước khi gửi sang hội đồng chuyên gia thẩm định.')}
            </p>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onIncludeChange(!isIncluded)}
            className={`min-h-11 px-3.5 rounded-lg text-xs font-semibold border transition whitespace-nowrap shrink-0 ${
              isIncluded
                ? 'bg-blue-50 text-[#1F5CA9] border-blue-200 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800 dark:hover:bg-blue-900/50'
                : 'bg-[#1F5CA9] text-white border-[#1F5CA9] hover:opacity-95'
            } disabled:opacity-50`}
          >
            {isIncluded ? t('Tạm bỏ qua khi lưu nháp') : t('Khai báo xuất xứ ngay')}
          </button>
        </div>
      )}

      {/* Inherited Revision Reminder */}
      {isInheritedProposal && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-base text-amber-600 mt-0.5 shrink-0">
            fact_check
          </span>
          <div>
            <p className="font-semibold">
              {t('Phiên bản kế thừa yêu cầu rà soát và xác nhận lại xuất xứ')}
            </p>
            <p className="mt-0.5 leading-relaxed opacity-90">
              {t('Thông tin xuất xứ từ phiên bản trước được giữ để đối chiếu, nhưng ô xác nhận trung thực luôn đặt lại về chưa tích cho phiên bản mới.')}
            </p>
          </div>
        </div>
      )}

      {/* Separation of Duties Notice */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 dark:bg-blue-950/25 dark:border-blue-900/60 p-3.5 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className="material-symbols-outlined text-[#1F5CA9] dark:text-blue text-base mt-0.5 shrink-0"
        >
          info
        </span>
        <p className="leading-relaxed">
          <span className="font-semibold text-text">{t('Lưu ý phân định quyền:')}</span>{' '}
          {t(
            '“Tác giả gốc nội dung” tách biệt hoàn toàn khỏi người nhập hồ sơ (Quản trị viên/biên tập), chuyên gia thẩm định và tầng tin cậy A–E. Hệ thống không tự gán bạn làm tác giả chỉ vì bạn là người nhập liệu.'
          )}
        </p>
      </div>

      {fieldErrors['origin'] && (
        <p role="alert" className="text-xs font-medium text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
          {t(fieldErrors['origin'])}
        </p>
      )}

      {activeExpanded && (
        <div className="space-y-5">
          {/* 1. OriginClass Radio Cards */}
          <div id="origin-field-originClass">
            <label className="block text-xs font-semibold text-text mb-2">
              {t('Lớp nguồn gốc (originClass)')} <span className="text-red-600">*</span>
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="radiogroup" aria-label={t('Lớp nguồn gốc (originClass)')}>
              {ORIGIN_CLASSES.map(cls => {
                const cfg = ORIGIN_CLASS_CONFIG[cls];
                const selected = value.originClass === cls;
                return (
                  <button
                    key={cls}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={disabled}
                    onClick={() => handleOriginClassChange(cls)}
                    className={`text-left rounded-xl p-3.5 border transition min-h-[96px] flex flex-col justify-between gap-2 ${
                      selected
                        ? 'border-[#1F5CA9] bg-blue-50/60 dark:bg-blue-950/30 ring-1 ring-[#1F5CA9]'
                        : 'border-border bg-bg/40 hover:border-slate-300 dark:hover:border-slate-600'
                    } disabled:opacity-60`}
                  >
                    <div className="flex items-start justify-between gap-2 w-full">
                      <span className="text-xs font-bold text-text flex items-center gap-1.5">
                        <span aria-hidden="true" className="material-symbols-outlined text-base text-[#1F5CA9] dark:text-blue">
                          {cfg.icon}
                        </span>
                        {t(cfg.label)}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5 ${
                          selected
                            ? 'border-[#1F5CA9] bg-[#1F5CA9]'
                            : 'border-slate-400 bg-surface'
                        }`}
                      >
                        {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray leading-relaxed">{t(cfg.description)}</p>
                  </button>
                );
              })}
            </div>
            {fieldErrors['origin.originClass'] && (
              <p className="mt-1.5 text-xs text-red-600" role="alert">
                {t(fieldErrors['origin.originClass'])}
              </p>
            )}
          </div>

          {/* 2. AuthorState Radio Cards */}
          <div id="origin-field-authorState">
            <label className="block text-xs font-semibold text-text mb-2">
              {t('Trạng thái công bố tên tác giả (authorState)')} <span className="text-red-600">*</span>
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="radiogroup" aria-label={t('Trạng thái công bố tên tác giả (authorState)')}>
              {AUTHOR_STATES.map(st => {
                const cfg = AUTHOR_STATE_CONFIG[st];
                const selected = value.authorState === st;
                return (
                  <button
                    key={st}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={disabled}
                    onClick={() => handleAuthorStateClick(st)}
                    className={`text-left rounded-xl p-3.5 border transition min-h-[82px] flex flex-col justify-between gap-1.5 ${
                      selected
                        ? 'border-[#1F5CA9] bg-blue-50/60 dark:bg-blue-950/30 ring-1 ring-[#1F5CA9]'
                        : 'border-border bg-bg/40 hover:border-slate-300 dark:hover:border-slate-600'
                    } disabled:opacity-60`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-xs font-bold text-text">{t(cfg.label)}</span>
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          selected
                            ? 'border-[#1F5CA9] bg-[#1F5CA9]'
                            : 'border-slate-400 bg-surface'
                        }`}
                      >
                        {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray leading-relaxed">{t(cfg.description)}</p>
                  </button>
                );
              })}
            </div>
            {fieldErrors['origin.authorState'] && (
              <p className="mt-1.5 text-xs text-red-600" role="alert">
                {t(fieldErrors['origin.authorState'])}
              </p>
            )}

            {/* Explicit Confirmation Warning when Switching Away from NAMED */}
            {pendingAuthorState && (
              <div
                role="alertdialog"
                aria-label={t('Xác nhận chuyển trạng thái công bố tác giả')}
                className="mt-3 rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-700 p-4 space-y-3"
              >
                <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <span aria-hidden="true" className="material-symbols-outlined text-lg text-amber-600 shrink-0">
                    warning
                  </span>
                  <div>
                    <p className="font-bold">
                      {t('Cảnh báo thay đổi trạng thái tác giả')}
                    </p>
                    <p className="mt-1 leading-relaxed">
                      {t(
                        'Chuyển từ “Công bố tên tác giả” sang “{0}” sẽ xóa tên tác giả công khai, tắt quyền công bố và xóa bằng chứng ủy quyền hiển thị tên đã nhập.',
                        [t(AUTHOR_STATE_CONFIG[pendingAuthorState].label)]
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingAuthorState(null)}
                    className="min-h-11 px-3.5 rounded-lg border border-border bg-surface text-xs font-semibold text-text hover:bg-bg transition"
                  >
                    {t('Hoàn tác trạng thái')}
                  </button>
                  <button
                    type="button"
                    onClick={confirmSwitchAuthorState}
                    className="min-h-11 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition"
                  >
                    {t('Xác nhận thay đổi & xóa tên công khai')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 3. Public Author Name (only editable/shown when NAMED) */}
          {value.authorState === 'NAMED' && (
            <div id="origin-field-publicAuthorName">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label htmlFor="origin-public-author-name" className="text-xs font-semibold text-text">
                  {t('Tên tác giả công bố công khai (publicAuthorName)')}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray tabular-nums">
                    {publicAuthorCount} / {ORIGIN_PUBLIC_AUTHOR_NAME_MAX} UTF-16
                  </span>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="origin-public-author-name"
                  type="text"
                  disabled={disabled}
                  placeholder={t('Ví dụ: TS. Nguyễn Văn An (Khoa Nông nghiệp ĐH Cần Thơ)')}
                  value={value.publicAuthorName}
                  onChange={e => update('publicAuthorName', e.target.value)}
                  className="flex-1 min-h-11 px-3.5 bg-surface dark:bg-bg border border-border rounded-lg text-sm text-text placeholder:text-gray focus:border-[#1F5CA9] focus:ring-1 focus:ring-[#1F5CA9] outline-none transition disabled:opacity-60"
                  aria-invalid={Boolean(fieldErrors['origin.publicAuthorName'])}
                />
                {canCopyFromMeta && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={handleCopyFromMetadataAuthors}
                    className="min-h-11 px-3.5 rounded-lg border border-blue-200 bg-blue-50/70 text-[#1F5CA9] dark:bg-blue-950/30 dark:border-blue-800 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/50 transition whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {t('Dùng lại từ Tác giả tài liệu')}
                  </button>
                )}
              </div>
              <p className="mt-1 text-[11px] text-gray">
                {t('Chỉ nạp khi bạn bấm nút. Hệ thống không tự động sao chép hay bật quyền hiển thị công khai.')}
              </p>
              {fieldErrors['origin.publicAuthorName'] && (
                <p className="mt-1 text-xs text-red-600" role="alert">
                  {t(fieldErrors['origin.publicAuthorName'])}
                </p>
              )}
            </div>
          )}

          {/* 4. Private Governance Fields Container */}
          <div className="rounded-xl border border-border bg-bg/60 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border/70">
              <div className="flex items-center gap-2 text-xs font-bold text-text">
                <span aria-hidden="true" className="material-symbols-outlined text-base text-amber-600">
                  lock
                </span>
                {t('Quyền công bố tên & Bằng chứng quản trị')}
              </div>
              <span className="inline-flex items-center h-6 px-2.5 rounded-[6px] text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap shrink-0">
                {t('Riêng tư — chỉ Quản trị viên & Chuyên gia thẩm định xem')}
              </span>
            </div>

            {value.authorState === 'NAMED' && (
              <>
                {/* displayAuthorized */}
                <div id="origin-field-displayAuthorized">
                  <label className="min-h-11 flex items-start gap-3 p-3 rounded-lg border border-border bg-surface cursor-pointer select-none">
                    <input
                      id="origin-display-authorized"
                      type="checkbox"
                      disabled={disabled}
                      checked={value.displayAuthorized}
                      onChange={e => update('displayAuthorized', e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-border text-[#1F5CA9] focus:ring-[#1F5CA9] shrink-0"
                    />
                    <span className="text-xs leading-relaxed">
                      <span className="font-semibold text-text block">
                        {t('Cho phép hiển thị tên tác giả này công khai trong trích dẫn RAG (displayAuthorized)')}
                      </span>
                      <span className="text-gray block mt-0.5">
                        {t('Nếu không đánh dấu, khi gửi thẩm định với trạng thái Công bố tên hệ thống sẽ từ chối.')}
                      </span>
                    </span>
                  </label>
                  {fieldErrors['origin.displayAuthorized'] && (
                    <p className="mt-1 text-xs text-red-600" role="alert">
                      {t(fieldErrors['origin.displayAuthorized'])}
                    </p>
                  )}
                </div>

                {/* displayAuthorizationEvidence */}
                <div id="origin-field-displayAuthorizationEvidence">
                  <div className="flex justify-between items-center mb-1.5">
                    <label
                      htmlFor="origin-display-auth-evidence"
                      className="text-xs font-semibold text-text"
                    >
                      {t('Bằng chứng quyền công bố tên (riêng tư)')}{' '}
                      <span className="text-red-600">*</span>
                    </label>
                    <span className="text-xs text-gray tabular-nums">
                      {dispEvCount} / {ORIGIN_EVIDENCE_MAX}
                    </span>
                  </div>
                  <textarea
                    id="origin-display-auth-evidence"
                    rows={3}
                    disabled={disabled}
                    placeholder={t('Ví dụ: Văn bản đồng thuận công bố thông tin tác giả số 04/CV-ĐT ngày 15/04/2024...')}
                    value={value.displayAuthorizationEvidence}
                    onChange={e => update('displayAuthorizationEvidence', e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-surface dark:bg-bg border border-border rounded-lg text-sm text-text placeholder:text-gray focus:border-[#1F5CA9] focus:ring-1 focus:ring-[#1F5CA9] outline-none transition resize-y disabled:opacity-60"
                    aria-invalid={Boolean(fieldErrors['origin.displayAuthorizationEvidence'])}
                  />
                  {fieldErrors['origin.displayAuthorizationEvidence'] && (
                    <p className="mt-1 text-xs text-red-600" role="alert">
                      {t(fieldErrors['origin.displayAuthorizationEvidence'])}
                    </p>
                  )}
                </div>
              </>
            )}

            {/* authorshipEvidence */}
            <div id="origin-field-authorshipEvidence">
              <div className="flex justify-between items-center mb-1.5">
                <label htmlFor="origin-authorship-evidence" className="text-xs font-semibold text-text">
                  {t('Bằng chứng quyền tác giả / nguồn sở hữu (riêng tư)')}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <span className="text-xs text-gray tabular-nums">
                  {authEvCount} / {ORIGIN_EVIDENCE_MAX}
                </span>
              </div>
              <textarea
                id="origin-authorship-evidence"
                rows={3}
                disabled={disabled}
                placeholder={t('Ví dụ: Biên bản bàn giao tài liệu kỹ thuật hoặc trích dẫn thư mục xuất bản chính thức...')}
                value={value.authorshipEvidence}
                onChange={e => update('authorshipEvidence', e.target.value)}
                className="w-full px-3.5 py-2.5 bg-surface dark:bg-bg border border-border rounded-lg text-sm text-text placeholder:text-gray focus:border-[#1F5CA9] focus:ring-1 focus:ring-[#1F5CA9] outline-none transition resize-y disabled:opacity-60"
                aria-invalid={Boolean(fieldErrors['origin.authorshipEvidence'])}
              />
              {fieldErrors['origin.authorshipEvidence'] && (
                <p className="mt-1 text-xs text-red-600" role="alert">
                  {t(fieldErrors['origin.authorshipEvidence'])}
                </p>
              )}
            </div>

            {/* originalExpertUserId */}
            <div id="origin-field-originalExpertUserId">
              <label htmlFor="origin-expert-user-id" className="block text-xs font-semibold text-text mb-1.5">
                {t('ID tài khoản chuyên gia gốc trong hệ thống (tùy chọn)')}
              </label>
              <input
                id="origin-expert-user-id"
                type="text"
                inputMode="numeric"
                disabled={disabled}
                placeholder={t('Ví dụ: 1042 (Để trống nếu tác giả không phải tài khoản EXPERT đã xác thực)')}
                value={value.originalExpertUserIdInput}
                onChange={e => update('originalExpertUserIdInput', e.target.value)}
                className="w-full min-h-11 px-3.5 bg-surface dark:bg-bg border border-border rounded-lg text-sm font-mono text-text placeholder:font-sans placeholder:text-gray focus:border-[#1F5CA9] focus:ring-1 focus:ring-[#1F5CA9] outline-none transition disabled:opacity-60"
                aria-invalid={Boolean(fieldErrors['origin.originalExpertUserId'])}
              />
              <p className="mt-1 text-[11px] text-gray">
                {t('Phải là ID của chuyên gia đã xác thực (EXPERT VERIFIED). Không tự điền ID quản trị viên hoặc người thẩm định.')}
              </p>
              {fieldErrors['origin.originalExpertUserId'] && (
                <p className="mt-1 text-xs text-red-600" role="alert">
                  {t(fieldErrors['origin.originalExpertUserId'])}
                </p>
              )}
            </div>
          </div>

          {/* 5. Declaration Confirmation Checkbox */}
          <div id="origin-field-declarationConfirmed">
            <label
              className={`min-h-11 flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer select-none transition ${
                value.declarationConfirmed
                  ? 'border-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/20 dark:border-emerald-800'
                  : 'border-border bg-surface hover:bg-bg/40'
              }`}
            >
              <input
                id="origin-declaration-confirmed"
                type="checkbox"
                disabled={disabled}
                checked={value.declarationConfirmed}
                onChange={e => update('declarationConfirmed', e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-border text-[#1F5CA9] focus:ring-[#1F5CA9] shrink-0"
              />
              <span className="text-xs leading-relaxed">
                <span className="font-semibold text-text block">
                  {t('Tôi xác nhận nội dung khai báo xuất xứ trên là trung thực theo tài liệu kiểm tra')}
                </span>
                <span className="text-gray block mt-0.5">
                  {t('Khai báo này sẽ được băm bất biến và đối chiếu khi chuyên gia phê duyệt hồ sơ.')}
                </span>
              </span>
            </label>
            {fieldErrors['origin.declarationConfirmed'] && (
              <p className="mt-1.5 text-xs text-red-600" role="alert">
                {t(fieldErrors['origin.declarationConfirmed'])}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
