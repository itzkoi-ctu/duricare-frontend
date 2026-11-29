import type {
  AuthorState,
  OriginClass,
  OriginDeclaration,
  OriginReviewStatus,
} from '../types/governance';
import { checkTextBoundary, stripJavaWhitespace } from './farmValidation';
import { hasJavaIsoControl } from './zoneSourceValidation';

export const ORIGIN_PUBLIC_AUTHOR_NAME_MAX = 300;
export const ORIGIN_EVIDENCE_MAX = 2000;
const ORIGIN_HASH_SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;

export function isValidOriginHash(hash: string | null | undefined): hash is string {
  return typeof hash === 'string' && ORIGIN_HASH_SHA256_HEX_REGEX.test(hash);
}

export interface OriginDraftFormState {
  originClass: OriginClass | '';
  authorState: AuthorState | '';
  publicAuthorName: string;
  declarationConfirmed: boolean;
  displayAuthorized: boolean;
  authorshipEvidence: string;
  displayAuthorizationEvidence: string;
  originalExpertUserIdInput: string;
}

export const INITIAL_ORIGIN_FORM_STATE: OriginDraftFormState = {
  originClass: 'UNDETERMINED',
  authorState: 'UNKNOWN',
  publicAuthorName: '',
  declarationConfirmed: false,
  displayAuthorized: false,
  authorshipEvidence: '',
  displayAuthorizationEvidence: '',
  originalExpertUserIdInput: '',
};

export const ORIGIN_CLASS_CONFIG: Record<
  OriginClass,
  { label: string; description: string; badgeClass: string; icon: string }
> = {
  EXPERT_AUTHORED: {
    label: 'Chuyên gia cung cấp',
    description: 'Tài liệu hoặc quy trình do chuyên gia trực tiếp biên soạn cho DuriCare.',
    badgeClass:
      'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
    icon: 'person',
  },
  EXTERNAL_REFERENCE: {
    label: 'Tài liệu tham khảo',
    description: 'Trích dẫn hoặc tổng hợp từ tài liệu nghiên cứu, sách, giáo trình bên ngoài.',
    badgeClass:
      'bg-teal-50 text-teal-800 border border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    icon: 'menu_book',
  },
  UNDETERMINED: {
    label: 'Chưa xác định',
    description: 'Chưa đủ dữ liệu nguồn gốc để xác minh (chỉ dùng cho bản nháp, không thể gửi thẩm định).',
    badgeClass:
      'bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    icon: 'help_outline',
  },
};

export const AUTHOR_STATE_CONFIG: Record<
  AuthorState,
  { label: string; description: string; badgeClass: string; dotClass: string }
> = {
  NAMED: {
    label: 'Công bố tên tác giả',
    description: 'Hiển thị tên tác giả công khai trong trích dẫn RAG sau khi được cấp quyền.',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
    dotClass: 'bg-emerald-500',
  },
  UNKNOWN: {
    label: 'Chưa xác định tác giả',
    description: 'Tài liệu chưa xác định rõ tên tác giả cụ thể.',
    badgeClass:
      'bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dotClass: 'bg-slate-500',
  },
  WITHHELD: {
    label: 'Ẩn tên công khai',
    description: 'Đã có hồ sơ nội bộ nhưng không hiển thị tên tác giả cá nhân ra công khai.',
    badgeClass:
      'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
    dotClass: 'bg-amber-500',
  },
};

export const ORIGIN_REVIEW_STATUS_CONFIG: Record<
  OriginReviewStatus,
  { label: string; badgeClass: string }
> = {
  DRAFT: {
    label: 'Chờ thẩm định (DRAFT)',
    badgeClass:
      'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  },
  REVIEWED: {
    label: 'Xuất xứ đã duyệt',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  },
  LEGACY: {
    label: 'Dữ liệu kế thừa (LEGACY)',
    badgeClass:
      'bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

export function normalizeOriginText(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const stripped = stripJavaWhitespace(value).normalize('NFC');
  return stripped.length > 0 ? stripped : null;
}

export function validateOriginTextField(
  value: string | null | undefined,
  options: { maxLength: number; rejectIsoControl: boolean; label: string }
): string | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  const boundary = checkTextBoundary(value);
  if (boundary === 'TEXT_NUL') {
    return `${options.label} không được chứa ký tự NUL (\\0).`;
  }
  if (boundary === 'TEXT_UNICODE') {
    return `${options.label} chứa chuỗi ký tự Unicode không hợp lệ (surrogate lẻ).`;
  }
  const nfcStripped = stripJavaWhitespace(value).normalize('NFC');
  if (options.rejectIsoControl && nfcStripped.length > 0 && hasJavaIsoControl(nfcStripped)) {
    return `${options.label} không được chứa ký tự điều khiển ISO.`;
  }
  if (nfcStripped.length > options.maxLength) {
    return `${options.label} tối đa ${options.maxLength} ký tự UTF-16 (hiện có ${nfcStripped.length}).`;
  }
  return null;
}

export function parseOriginalExpertUserIdInput(
  raw: string
): { value: number | null; error: string | null } {
  const trimmed = stripJavaWhitespace(raw);
  if (!trimmed) {
    return { value: null, error: null };
  }
  if (!/^\d+$/.test(trimmed)) {
    return {
      value: null,
      error: 'ID chuyên gia gốc phải là số nguyên dương (không chứa chữ hoặc dấu).',
    };
  }
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num < 1 || String(num) !== trimmed) {
    return {
      value: null,
      error: 'ID chuyên gia gốc phải nằm trong phạm vi số nguyên an toàn của hệ thống (>= 1).',
    };
  }
  return { value: num, error: null };
}

export function originDeclarationToFormState(
  origin: OriginDeclaration | null | undefined
): OriginDraftFormState {
  if (!origin) {
    return { ...INITIAL_ORIGIN_FORM_STATE };
  }
  const expertIdStr =
    typeof origin.originalExpertUserId === 'number' &&
    Number.isSafeInteger(origin.originalExpertUserId) &&
    origin.originalExpertUserId >= 1
      ? String(origin.originalExpertUserId)
      : '';
  return {
    originClass: origin.originClass ?? 'UNDETERMINED',
    authorState: origin.authorState ?? 'UNKNOWN',
    publicAuthorName: origin.publicAuthorName ?? '',
    declarationConfirmed: Boolean(origin.declarationConfirmed),
    displayAuthorized: Boolean(origin.displayAuthorized),
    authorshipEvidence: origin.authorshipEvidence ?? '',
    displayAuthorizationEvidence: origin.displayAuthorizationEvidence ?? '',
    originalExpertUserIdInput: expertIdStr,
  };
}

export function hasAnyOriginFormInput(state: OriginDraftFormState): boolean {
  return Boolean(
    (state.originClass && state.originClass !== 'UNDETERMINED') ||
      (state.authorState && state.authorState !== 'UNKNOWN') ||
      normalizeOriginText(state.publicAuthorName) ||
      state.declarationConfirmed ||
      state.displayAuthorized ||
      normalizeOriginText(state.authorshipEvidence) ||
      normalizeOriginText(state.displayAuthorizationEvidence) ||
      stripJavaWhitespace(state.originalExpertUserIdInput)
  );
}

/**
 * Validates draft-level constraints matching backend OriginDeclaration.parse().
 * Returns field errors keyed by `origin.<field>` and a normalized payload when valid.
 */
export function buildAndValidateDraftOrigin(state: OriginDraftFormState): {
  fieldErrors: Record<string, string>;
  payload: OriginDeclaration | null;
} {
  const fieldErrors: Record<string, string> = {};

  const nameErr = validateOriginTextField(state.publicAuthorName, {
    maxLength: ORIGIN_PUBLIC_AUTHOR_NAME_MAX,
    rejectIsoControl: true,
    label: 'Tên tác giả công khai',
  });
  if (nameErr) fieldErrors['origin.publicAuthorName'] = nameErr;

  const authEvErr = validateOriginTextField(state.authorshipEvidence, {
    maxLength: ORIGIN_EVIDENCE_MAX,
    rejectIsoControl: false,
    label: 'Bằng chứng tạo lập / sở hữu nguồn',
  });
  if (authEvErr) fieldErrors['origin.authorshipEvidence'] = authEvErr;

  const dispEvErr = validateOriginTextField(state.displayAuthorizationEvidence, {
    maxLength: ORIGIN_EVIDENCE_MAX,
    rejectIsoControl: false,
    label: 'Bằng chứng ủy quyền hiển thị tên',
  });
  if (dispEvErr) fieldErrors['origin.displayAuthorizationEvidence'] = dispEvErr;

  const parsedExpertId = parseOriginalExpertUserIdInput(state.originalExpertUserIdInput);
  if (parsedExpertId.error) {
    fieldErrors['origin.originalExpertUserId'] = parsedExpertId.error;
  }

  const originClass: OriginClass = state.originClass || 'UNDETERMINED';
  const authorState: AuthorState = state.authorState || 'UNKNOWN';
  const isNamed = authorState === 'NAMED';

  const normalizedPublicAuthorName = isNamed ? normalizeOriginText(state.publicAuthorName) : null;
  const normalizedDisplayAuthorized = isNamed ? Boolean(state.displayAuthorized) : false;

  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors, payload: null };
  }

  return {
    fieldErrors,
    payload: {
      originClass,
      authorState,
      publicAuthorName: normalizedPublicAuthorName,
      declarationConfirmed: Boolean(state.declarationConfirmed),
      displayAuthorized: normalizedDisplayAuthorized,
      authorshipEvidence: normalizeOriginText(state.authorshipEvidence),
      displayAuthorizationEvidence: normalizeOriginText(state.displayAuthorizationEvidence),
      originalExpertUserId: parsedExpertId.value,
    },
  };
}

/**
 * Validates strict submission constraints matching backend OriginService.requireSubmission().
 */
export function validateOriginForSubmission(
  origin: OriginDeclaration | null | undefined
): { isValid: boolean; issues: string[]; fieldErrors: Record<string, string> } {
  const issues: string[] = [];
  const fieldErrors: Record<string, string> = {};

  if (!origin) {
    issues.push('Chưa có khai báo xuất xứ tri thức (origin). Vui lòng bổ sung trước khi gửi thẩm định.');
    fieldErrors['origin'] = 'Bắt buộc khai báo xuất xứ trước khi gửi thẩm định.';
    return { isValid: false, issues, fieldErrors };
  }

  if (!origin.originClass || origin.originClass === 'UNDETERMINED') {
    const msg = 'Lớp nguồn gốc phải được xác định rõ (Chuyên gia cung cấp hoặc Tài liệu tham khảo), không được để Chưa xác định khi gửi thẩm định.';
    issues.push(msg);
    fieldErrors['origin.originClass'] = msg;
  }

  if (!origin.authorState) {
    const msg = 'Phải chọn trạng thái công bố tên tác giả.';
    issues.push(msg);
    fieldErrors['origin.authorState'] = msg;
  }

  if (!normalizeOriginText(origin.authorshipEvidence)) {
    const msg = 'Bắt buộc nhập bằng chứng tạo lập hoặc nguồn gốc sở hữu (nội bộ) trước khi gửi thẩm định.';
    issues.push(msg);
    fieldErrors['origin.authorshipEvidence'] = msg;
  }

  if (origin.authorState === 'NAMED') {
    if (!normalizeOriginText(origin.publicAuthorName)) {
      const msg = 'Khi chọn Công bố tên tác giả, bắt buộc phải nhập Tên tác giả công khai.';
      issues.push(msg);
      fieldErrors['origin.publicAuthorName'] = msg;
    }
    if (!origin.displayAuthorized) {
      const msg = 'Khi chọn Công bố tên tác giả, phải xác nhận đã có sự đồng ý/ủy quyền hiển thị tên.';
      issues.push(msg);
      fieldErrors['origin.displayAuthorized'] = msg;
    }
    if (!normalizeOriginText(origin.displayAuthorizationEvidence)) {
      const msg = 'Khi chọn Công bố tên tác giả, bắt buộc nhập bằng chứng ủy quyền hiển thị tên công khai.';
      issues.push(msg);
      fieldErrors['origin.displayAuthorizationEvidence'] = msg;
    }
  } else {
    if (origin.publicAuthorName !== null && origin.publicAuthorName !== undefined) {
      const msg = 'Khi chọn Ẩn tên hoặc Chưa xác định tác giả, tên tác giả công khai phải để trống.';
      issues.push(msg);
      fieldErrors['origin.publicAuthorName'] = msg;
    }
    if (origin.displayAuthorized) {
      const msg = 'Không được bật quyền hiển thị tên công khai khi tác giả đang ở trạng thái Ẩn tên hoặc Chưa xác định.';
      issues.push(msg);
      fieldErrors['origin.displayAuthorized'] = msg;
    }
  }

  if (!origin.declarationConfirmed) {
    const msg = 'Phải tích xác nhận cam kết khai báo xuất xứ trung thực trước khi gửi thẩm định.';
    issues.push(msg);
    fieldErrors['origin.declarationConfirmed'] = msg;
  }

  return {
    isValid: issues.length === 0,
    issues,
    fieldErrors,
  };
}

export interface PublicOriginPreview {
  originClassLabel: string;
  authorState: AuthorState | 'UNDECLARED';
  publicAuthorDisplay: string;
  isPublicNamed: boolean;
}

/**
 * Computes strictly sanitized public citation preview from OriginDeclaration.
 * Private fields (authorshipEvidence, displayAuthorizationEvidence, originalExpertUserId)
 * are never inspected or included.
 */
export function buildPublicOriginPreview(
  origin: OriginDeclaration | null | undefined
): PublicOriginPreview {
  if (!origin) {
    return {
      originClassLabel: ORIGIN_CLASS_CONFIG.UNDETERMINED.label,
      authorState: 'UNDECLARED',
      publicAuthorDisplay: 'Không hiển thị tên tác giả công khai',
      isPublicNamed: false,
    };
  }

  const originClassLabel =
    ORIGIN_CLASS_CONFIG[origin.originClass]?.label ?? ORIGIN_CLASS_CONFIG.UNDETERMINED.label;

  const cleanAuthor = normalizeOriginText(origin.publicAuthorName);
  if (origin.authorState === 'NAMED' && origin.displayAuthorized && cleanAuthor) {
    return {
      originClassLabel,
      authorState: 'NAMED',
      publicAuthorDisplay: cleanAuthor,
      isPublicNamed: true,
    };
  }

  return {
    originClassLabel,
    authorState: origin.authorState,
    publicAuthorDisplay: 'Không hiển thị tên tác giả công khai',
    isPublicNamed: false,
  };
}

export interface OriginApprovalBindingResult {
  canApprove: boolean;
  issues: string[];
  boundOriginHash: string | null;
}

/**
 * Validates that an ACTIVE revision has both a contract-valid OriginDeclaration
 * and a valid 64-hex SHA-256 originHash (plus explicit reviewer confirmation)
 * before permitting local APPROVED submission. Negative decisions (CHANGES_REQUESTED /
 * REJECTED) remain permitted so reviewers can request missing legacy origin details.
 */
export function validateOriginApprovalBinding(
  origin: OriginDeclaration | null | undefined,
  originHash: string | null | undefined,
  checkedOrigin: boolean
): OriginApprovalBindingResult {
  const issues: string[] = [];
  const submissionCheck = validateOriginForSubmission(origin);
  if (!submissionCheck.isValid) {
    issues.push(
      'Hồ sơ thiếu hoặc chưa hoàn tất khai báo xuất xứ hợp lệ nên chưa thể Phê duyệt; vui lòng chọn Yêu cầu chỉnh sửa để tác giả bổ sung xuất xứ ở bản nháp.'
    );
  }
  const validHash = isValidOriginHash(originHash);
  if (!validHash) {
    issues.push(
      'Phiên bản thiếu mã băm xuất xứ (originHash) hợp lệ nên chưa thể Phê duyệt; vui lòng chọn Yêu cầu chỉnh sửa để tác giả cập nhật xuất xứ.'
    );
  }
  if (!checkedOrigin) {
    issues.push('Phê duyệt yêu cầu xác nhận đã đối chiếu xuất xứ và bằng chứng tác giả.');
  }

  return {
    canApprove: issues.length === 0,
    issues,
    boundOriginHash: validHash ? originHash : null,
  };
}
