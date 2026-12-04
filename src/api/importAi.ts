/**
 * KNOWLEDGE-IMPORT-AI-001 (KIA-1 / C0-v3) HTTP API Client & Safe Error Mapper
 * Reuses shared Axios instance with CSRF, memory-only bearer token, and single 401 refresh recovery.
 */

import axios from 'axios';
import client from './client';
import { t } from '../i18n';
import type {
  AiCancelRequest,
  AiCapabilities,
  AiCreateRequest,
  AiJobResponse,
  AiJobView,
  AiSourceMap,
  ParsedAiError,
} from '../types/importAi';

interface BackendAiErrorBody {
  error?: string;
  code?: string;
  message?: string;
  fieldErrors?: Array<{ field?: string; message?: string }>;
}

function parseRetryAfter(headerValue: unknown): number | undefined {
  if (typeof headerValue !== 'string' && typeof headerValue !== 'number') {
    return undefined;
  }
  const str = String(headerValue).trim();
  if (/^[0-9]+$/.test(str)) {
    const secs = Number(str);
    if (Number.isSafeInteger(secs) && secs > 0) {
      return Math.min(secs, 300);
    }
  }
  const dateMs = Date.parse(str);
  if (!Number.isNaN(dateMs)) {
    const delta = Math.ceil((dateMs - Date.now()) / 1000);
    if (delta > 0) {
      return Math.min(delta, 300);
    }
  }
  return undefined;
}

/**
 * Semantic error mapping by machine-readable backend code & status BEFORE generic messages.
 * Never exposes raw stack traces or provider diagnostics in user-facing copy.
 */
export function parseAiError(err: unknown, fallback = 'Không thể thực hiện gợi ý AI.'): ParsedAiError {
  if (axios.isAxiosError(err)) {
    if (!err.response) {
      return {
        status: 0,
        error: 'network_uncertain',
        code: 'network_uncertain',
        message: t('Kết nối tạm gián đoạn hoặc quá thời gian chờ. Chưa rõ máy chủ đã tiếp nhận yêu cầu hay chưa; vui lòng kiểm tra kết quả trước.'),
        isUncertainNetwork: true,
        isAuthError: false,
        isPermissionError: false,
      };
    }

    const status = err.response.status;
    const data = (err.response.data || {}) as BackendAiErrorBody;
    const rawCode = data.code || (status === 403 ? 'forbidden' : status === 401 ? 'unauthorized' : 'internal_error');
    const retryAfterSeconds = parseRetryAfter(err.response.headers?.['retry-after']);

    let message = t(fallback);

    if (status === 401) {
      return {
        status,
        error: 'unauthorized',
        code: 'unauthorized',
        message: t('Phiên đăng nhập đã hết hạn hoặc chưa xác thực. Vui lòng đăng nhập lại bằng cùng tài khoản để kiểm tra kết quả.'),
        isUncertainNetwork: false,
        isAuthError: true,
        isPermissionError: false,
      };
    }

    if (status === 403 || rawCode === 'forbidden') {
      return {
        status: 403,
        error: 'forbidden',
        code: 'forbidden',
        message: t('Bạn không có quyền truy cập gợi ý AI cho phiên nhập này (chỉ tài khoản ADMIN hoặc Chuyên gia đã xác thực sở hữu phiên).'),
        isUncertainNetwork: false,
        isAuthError: false,
        isPermissionError: true,
      };
    }

    switch (rawCode) {
      case 'ai_disabled':
        message = t('Gợi ý AI chưa khả dụng. Bạn vẫn nhập thủ công được.');
        break;
      case 'ai_schema_not_ready':
        message = t('Dịch vụ AI chưa sẵn sàng cấu hình trên máy chủ. Bạn vẫn có thể tiếp tục nhập thủ công.');
        break;
      case 'ai_provider_unavailable':
        message = t('Dịch vụ nhà cung cấp AI hiện tạm thời không khả dụng. Vui lòng chuyển sang nhập thủ công hoặc kiểm tra lại sau.');
        break;
      case 'ai_recovery_required':
        message = t('Tác vụ trước đó đang cần kiểm tra đối chiếu an toàn. Không thể tạo yêu cầu AI mới; bạn vẫn có thể nhập thủ công.');
        break;
      case 'import_not_found':
        message = t('Không tìm thấy phiên nhập thuộc quyền sở hữu của bạn.');
        break;
      case 'import_expired':
        message = t('Phiên nhập đã hết hạn (TTL 30 phút). Tải lại tài liệu để tạo bản xem trước mới; không gia hạn thời hạn cũ.');
        break;
      case 'import_consumed':
        message = t('Phiên nhập này đã được xác nhận tạo bản nháp và không thể gợi ý lại.');
        break;
      case 'import_cancelled':
        message = t('Phiên nhập đã bị hủy và không còn khả dụng.');
        break;
      case 'stale_version':
        message = t('Phiên bản của phiên nhập hoặc tác vụ đã thay đổi. Vui lòng kiểm tra trạng thái hiện tại trước khi thao tác.');
        break;
      case 'stale_selection':
        message = t('Ngữ cảnh tài liệu hoặc bản đồ khối đã thay đổi. Hãy đối chiếu lại phạm vi nguồn.');
        break;
      case 'idempotency_conflict':
        message = t('Mã tác vụ trùng lặp với nội dung khác. Không ghi đè; giữ nguyên tác vụ gốc hoặc chọn phạm vi mới sau khi kiểm tra.');
        break;
      case 'preview_near_expiry':
        message = t('Bản xem trước sắp hết hạn (còn dưới 65 giây), không đủ thời gian an toàn cho tác vụ AI. Bạn vẫn có thể lưu bản nháp thủ công.');
        break;
      case 'actor_busy':
        message = t('Bạn đang có một tác vụ AI khác đang chạy hoặc chờ xử lý. Hãy kiểm tra hoặc hủy tác vụ đó trước.');
        break;
      case 'queue_full':
        message = t('Hàng đợi xử lý AI hiện đang đầy. Vui lòng chờ giây lát hoặc nhập thủ công.');
        break;
      case 'job_limit':
        message = t('Đã đạt giới hạn số lần gợi ý AI cho tài liệu này hoặc hạn mức trong ngày.');
        break;
      case 'job_not_found':
        message = t('Chưa tìm thấy tác vụ AI khớp mã đã gửi trên máy chủ.');
        break;
      case 'actor_changed':
        message = t('Quyền hoặc thông tin tài khoản của bạn đã thay đổi. Nội dung gợi ý không còn khả dụng cho phiên này.');
        break;
      case 'map_limit':
        message = t('Tài liệu vượt quá giới hạn phân khối AI (tối đa 4.000 khối). Vui lòng tiếp tục biên tập thủ công.');
        break;
      case 'selection_too_large':
      case 'request_too_large':
        message = t('Phạm vi đã chọn vượt quá giới hạn kích thước cho một lần gửi AI. Vui lòng chọn khoảng khối nhỏ hơn.');
        break;
      case 'invalid_range':
        message = t('Phạm vi khối nguồn không hợp lệ hoặc chứa khối không thể chọn tự động.');
        break;
      case 'consent_required':
        message = t('Cần xác nhận đồng ý gửi phần văn bản đã chọn trước khi thực hiện gợi ý.');
        break;
      case 'invalid_request':
        message = t('Yêu cầu gợi ý AI không hợp lệ theo chuẩn hợp đồng.');
        break;
      default:
        if (status === 429) {
          const secs = retryAfterSeconds ?? 5;
          message = t('Hệ thống AI đang giới hạn tần suất yêu cầu. Tạm chờ {0} giây trước khi kiểm tra lại.', [secs]);
        } else if (status === 503) {
          message = t('Dịch vụ gợi ý AI tạm thời không khả dụng (503). Kiểm tra tính khả dụng hoặc chuyển sang nhập thủ công.');
        } else if (status >= 500) {
          return {
            status,
            error: data.error || 'knowledge_import_ai_error',
            code: rawCode,
            message: t('Máy chủ gặp sự cố khi xử lý yêu cầu. Nếu vừa gửi lệnh tạo, vui lòng kiểm tra kết quả trước khi thử lại.'),
            retryAfterSeconds,
            isUncertainNetwork: true,
            isAuthError: false,
            isPermissionError: false,
          };
        }
        break;
    }

    return {
      status,
      error: data.error || 'knowledge_import_ai_error',
      code: rawCode,
      message,
      retryAfterSeconds: status === 429 ? (retryAfterSeconds ?? 5) : retryAfterSeconds,
      isUncertainNetwork: false,
      isAuthError: false,
      isPermissionError: false,
    };
  }

  return {
    status: 0,
    error: 'unknown_error',
    code: 'network_uncertain',
    message: t(fallback),
    isUncertainNetwork: true,
    isAuthError: false,
    isPermissionError: false,
  };
}

export async function getAiCapabilities(
  importId: string,
  signal?: AbortSignal
): Promise<AiCapabilities> {
  const res = await client.get<AiCapabilities>(
    `/knowledge/imports/${encodeURIComponent(importId)}/ai-suggestions/capabilities`,
    { signal }
  );
  return res.data;
}

export async function getAiSourceMap(
  importId: string,
  signal?: AbortSignal
): Promise<AiSourceMap> {
  const res = await client.get<AiSourceMap>(
    `/knowledge/imports/${encodeURIComponent(importId)}/ai-suggestions/source-map`,
    { signal }
  );
  return res.data;
}

export interface CreateAiJobApiResult {
  status: number;
  replayed: boolean;
  data: AiJobResponse;
}

export async function createAiSuggestionJob(
  importId: string,
  body: AiCreateRequest,
  signal?: AbortSignal
): Promise<CreateAiJobApiResult> {
  const res = await client.post<AiJobResponse>(
    `/knowledge/imports/${encodeURIComponent(importId)}/ai-suggestions`,
    body,
    { signal }
  );
  return {
    status: res.status,
    replayed: res.status === 200,
    data: res.data,
  };
}

export async function getAiSuggestionJob(
  importId: string,
  operationId: string,
  signal?: AbortSignal
): Promise<AiJobResponse> {
  const res = await client.get<AiJobResponse>(
    `/knowledge/imports/${encodeURIComponent(importId)}/ai-suggestions/${encodeURIComponent(operationId)}`,
    { signal }
  );
  return res.data;
}

export async function cancelAiSuggestionJob(
  importId: string,
  operationId: string,
  body: AiCancelRequest,
  signal?: AbortSignal
): Promise<AiJobView> {
  const res = await client.post<AiJobView>(
    `/knowledge/imports/${encodeURIComponent(importId)}/ai-suggestions/${encodeURIComponent(operationId)}/cancel`,
    body,
    { signal }
  );
  return res.data;
}
