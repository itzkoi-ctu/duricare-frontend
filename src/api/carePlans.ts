import axios from 'axios';
import client from './client';
import type {
  CapabilitiesView,
  CareApiErrorInfo,
  CarePlanDetail,
  CarePlanHeadRow,
  CareRuleSummary,
  CareTaskRow,
  CareZoneContext,
  OperationReceipt,
  ReminderPreferenceView,
  TaskEligibility,
} from '../types/carePlan';
import { isValidUuid } from '../utils/carePlanCanonical';
import { isCanonicalDecimalInt, isValidIsoDate } from '../utils/carePlanDecimal';

export interface CarePageResponse<T> {
  farmId?: string;
  zoneId?: string;
  items: T[];
  hasMore: boolean;
  nextAfterId: string | null;
}

export function parseCareApiError(error: unknown): CareApiErrorInfo {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? null;
    const data = error.response?.data as Record<string, unknown> | undefined;
    const code =
      (typeof data?.code === 'string' && data.code) ||
      (typeof data?.error === 'string' && data.error) ||
      error.code ||
      'NETWORK_ERROR';
    const field = typeof data?.field === 'string' ? data.field : null;
    const retryable = Boolean(data?.retryable);
    const readbackRequired =
      Boolean(data?.readbackRequired) ||
      status === null ||
      status >= 500 ||
      error.code === 'ECONNABORTED' ||
      error.code === 'ERR_NETWORK';

    return {
      status,
      code,
      field,
      retryable,
      readbackRequired,
      message: mapCareErrorCodeToMessage(code, field, status),
    };
  }
  const msg = error instanceof Error ? error.message : 'Lỗi không xác định';
  return {
    status: null,
    code: 'CLIENT_ERROR',
    field: null,
    retryable: false,
    readbackRequired: false,
    message: msg,
  };
}

export function mapCareErrorCodeToMessage(
  code: string,
  field: string | null,
  status: number | null
): string {
  switch (code) {
    case 'CCP_DISABLED':
      return 'Tính năng Lịch chăm sóc chưa được kích hoạt trên hệ thống.';
    case 'CCP_STORE_UNAVAILABLE':
    case 'CCP_SCHEMA_NOT_READY':
      return 'Dịch vụ thẩm định / lưu trữ tạm thời không khả dụng (503). Chưa thay đổi dữ liệu kế hoạch.';
    case 'CCP_NEEDS_INPUT':
      return 'Cần xác nhận hồ sơ khu vực và số cây thuần nhất trước khi tiếp tục.';
    case 'CCP_HISTORY_UNRECONCILED':
      return 'Lịch sử chăm sóc chưa được đối soát hoặc vừa có nhật ký mới làm tăng history_epoch.';
    case 'CCP_STALE_VERSION':
      return 'Dữ liệu đã thay đổi ở phiên khác (xung đột phiên bản). Giữ nguyên biểu mẫu để đối chiếu.';
    case 'CCP_STALE_CONTEXT':
      return 'Ngữ cảnh hồ sơ, khu vực hoặc chuỗi cải chính đã thay đổi. Vui lòng tải lại ngữ cảnh.';
    case 'CCP_PLAN_STATE':
      return 'Trạng thái kế hoạch hoặc công việc không cho phép thao tác này.';
    case 'CCP_BUDGET_EXCEEDED':
      return 'Tổng dinh dưỡng N / P₂O₅ / K₂O vượt ngưỡng trần an toàn của chu kỳ.';
    case 'CCP_NEEDS_AGRONOMIC_REVIEW':
      return 'Quy tắc nông học chưa được thẩm định, đã hết hạn hoặc đã bị thu hồi.';
    case 'CCP_RULE_NOT_APPLICABLE':
      return 'Ngày thực hiện hoặc khoảng cách giữa các lần bón không phù hợp với quy tắc đã duyệt.';
    case 'CCP_INVALID_RECIPE':
      return 'Công thức sản phẩm không khớp ngưỡng tối thiểu/tối đa cho mỗi cây hoặc thiếu bằng chứng nhãn.';
    case 'CCP_OPERATION_REUSE':
      return 'Mã thao tác (operationId) đã dùng cho nội dung khác. Không ghi đè lệnh cũ.';
    case 'CCP_VERSION_EXHAUSTED':
      return 'Phiên bản bản ghi đã đạt giới hạn tối đa.';
    case 'CCP_MANAGED_LOG':
      return 'Nhật ký này do Lịch chăm sóc quản lý; hãy dùng chức năng Cải chính thay vì sửa/xóa trực tiếp.';
    case 'CCP_INVALID_REQUEST':
      return field
        ? `Dữ liệu đầu vào không hợp lệ ở trường "${field}".`
        : 'Dữ liệu yêu cầu không hợp lệ.';
    case 'not_found':
      return 'Không tìm thấy bản ghi hoặc biên nhận thao tác trên máy chủ.';
    case 'forbidden':
      return 'Bạn không có quyền truy cập khu vực hoặc chức năng Lịch chăm sóc này.';
    case 'unauthorized':
      return 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.';
    default:
      if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
      if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
      if (status === 503) return 'Hệ thống tạm thời gián đoạn (503). Vui lòng thử lại sau.';
      return 'Không thể hoàn tất yêu cầu. Vui lòng kiểm tra kết nối và thử lại.';
  }
}

export async function getCareCapabilities(
  farmId: string,
  signal?: AbortSignal
): Promise<CapabilitiesView> {
  if (!isCanonicalDecimalInt(farmId, false)) {
    throw new Error('Invalid farmId');
  }
  const response = await client.get<CapabilitiesView>('/v2/care/capabilities', {
    params: { farmId },
    signal,
  });
  return response.data;
}

export async function getCareZoneContext(
  farmId: string,
  zoneId: string,
  signal?: AbortSignal
): Promise<CareZoneContext> {
  if (!isCanonicalDecimalInt(farmId, false) || !isCanonicalDecimalInt(zoneId, false)) {
    throw new Error('Invalid farmId or zoneId');
  }
  const response = await client.get<CareZoneContext>(
    `/v2/care/zones/${encodeURIComponent(zoneId)}/context`,
    {
      params: { farmId },
      signal,
    }
  );
  return response.data;
}

export async function getCarePlans(
  farmId: string,
  zoneId: string,
  afterId = '0',
  limit = 20,
  signal?: AbortSignal
): Promise<CarePageResponse<CarePlanHeadRow>> {
  const response = await client.get<CarePageResponse<CarePlanHeadRow>>('/v2/care/plans', {
    params: { farmId, zoneId, afterId, limit },
    signal,
  });
  return response.data;
}

export async function getCarePlanDetail(
  farmId: string,
  planId: string,
  zoneId?: string,
  signal?: AbortSignal
): Promise<CarePlanDetail> {
  if (!isValidUuid(planId)) {
    throw new Error('Invalid planId');
  }
  const response = await client.get<CarePlanDetail>(
    `/v2/care/plans/${encodeURIComponent(planId)}`,
    {
      params: { farmId, zoneId: zoneId ?? '0' },
      signal,
    }
  );
  return response.data;
}

export async function getCareTasks(
  farmId: string,
  zoneId: string,
  from: string,
  to: string,
  afterId = '0',
  limit = 20,
  signal?: AbortSignal
): Promise<CarePageResponse<CareTaskRow>> {
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) {
    throw new Error('Invalid date window');
  }
  const response = await client.get<CarePageResponse<CareTaskRow>>('/v2/care/tasks', {
    params: { farmId, zoneId, from, to, afterId, limit },
    signal,
  });
  return response.data;
}

export async function getTaskEligibility(
  farmId: string,
  taskId: string,
  zoneId?: string,
  signal?: AbortSignal
): Promise<TaskEligibility> {
  if (!isValidUuid(taskId)) {
    throw new Error('Invalid taskId');
  }
  const response = await client.get<TaskEligibility>(
    `/v2/care/tasks/${encodeURIComponent(taskId)}/eligibility`,
    {
      params: { farmId, zoneId: zoneId ?? '0' },
      signal,
    }
  );
  return response.data;
}

export async function getCareReminderPreference(
  farmId: string,
  zoneId: string,
  signal?: AbortSignal
): Promise<ReminderPreferenceView> {
  const response = await client.get<ReminderPreferenceView>(
    `/v2/care/zones/${encodeURIComponent(zoneId)}/reminder-preference`,
    {
      params: { farmId },
      signal,
    }
  );
  return response.data;
}

export async function getCareRules(
  farmId: string,
  zoneId: string,
  afterId = '0',
  limit = 20,
  signal?: AbortSignal
): Promise<CarePageResponse<CareRuleSummary>> {
  const response = await client.get<CarePageResponse<CareRuleSummary>>('/v2/care/rules', {
    params: { farmId, zoneId, afterId, limit },
    signal,
  });
  return response.data;
}

export async function executeCareOperationRaw(
  rawBodyJson: string,
  signal?: AbortSignal
): Promise<OperationReceipt> {
  const response = await client.post<OperationReceipt>('/v2/care/operations', rawBodyJson, {
    headers: { 'Content-Type': 'application/json' },
    transformRequest: [(data) => data],
    timeout: 15000,
    signal,
  });
  return response.data;
}

export async function getCareOperationReceipt(
  farmId: string,
  zoneId: string,
  operationId: string,
  signal?: AbortSignal
): Promise<OperationReceipt> {
  if (!isValidUuid(operationId)) {
    throw new Error('Invalid operationId');
  }
  const response = await client.get<OperationReceipt>(
    `/v2/care/operations/${encodeURIComponent(operationId)}`,
    {
      params: { farmId, zoneId },
      signal,
    }
  );
  return response.data;
}
