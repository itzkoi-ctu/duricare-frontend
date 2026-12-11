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
import {
  type CareAiExecutionChainView,
  type CareAiRuleDetailView,
  type CareAiView,
  validateAndParseCareAiView,
  validateCareAiExecutionChainView,
} from '../types/careAiProposal';
import { isValidUuid } from '../utils/carePlanCanonical';
import { isCanonicalDecimalInt, isValidIsoDate } from '../utils/carePlanDecimal';
import { parseProspectiveBudget } from '../utils/prospectiveBudget';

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
    case 'CCPA_DISABLED':
      return 'Chức năng tạo đề xuất AI mới hiện đang tắt trên hệ thống.';
    case 'CCPA_SCHEMA_NOT_READY':
      return 'Dịch vụ gặp sự cố khi kiểm tra hoặc lưu đề xuất. Chưa tạo lịch mới. Giữ nguyên nội dung và mã yêu cầu nếu đã gửi.';
    case 'CCPA_STORE_UNAVAILABLE':
      return 'Dịch vụ đề xuất AI tạm thời chưa sẵn sàng (503). Giữ nguyên nội dung và mã yêu cầu nếu đã gửi.';
    case 'CCPA_NEEDS_INPUT':
      return 'Thiếu dữ liệu đầu vào đã kiểm chứng (hồ sơ nhóm cây, chu kỳ đối soát, dữ liệu đo đạt phương pháp hoặc ngưỡng quy tắc phù hợp).';
    case 'CCPA_NO_APPROVED_ENVELOPE':
      return 'Chưa có khung liều lượng được thẩm định tương thích với hồ sơ và thời gian đã chọn.';
    case 'CCPA_EVIDENCE_UNAVAILABLE':
      return 'Nguồn tri thức truy xuất không còn hợp lệ hoặc chưa xác minh được xuất xứ.';
    case 'CCPA_INVALID_OUTPUT':
      return 'Đầu ra của mô hình AI không khớp cấu trúc quy định. Không có bản nháp hợp lệ nào được tạo.';
    case 'CCPA_PROVIDER_FAILED':
      return 'Dịch vụ mô hình AI gặp lỗi kết nối hoặc tạm gián đoạn từ nhà cung cấp. Vui lòng thử yêu cầu mới sau hoặc lập lịch thủ công.';
    case 'CCPA_PROVIDER_UNKNOWN':
      return 'Lượt gọi nhà cung cấp AI chưa rõ kết quả. Không tự động gọi lại; hãy kiểm tra trạng thái yêu cầu.';
    case 'CCPA_VALIDATION_FAILED':
      return 'Đề xuất AI không đạt kiểm tra liều lượng, ngày dự kiến, khoảng cách giữa các lần hoặc ngân sách chu kỳ.';
    case 'CCPA_STALE_CONTEXT':
      return 'Hồ sơ, lịch sử, ngân sách, thời tiết hoặc nguồn tri thức đã thay đổi so với đề xuất. Đã khóa tạo bản nháp.';
    case 'CCPA_ALREADY_ADOPTED':
      return 'Đề xuất AI này đã được tiếp nhận thành bản nháp trước đó.';
    case 'CCPA_EXPIRED':
      return 'Đề xuất AI đã hết hạn hiệu lực (30 phút) và không thể tiếp nhận thành bản nháp.';
    case 'CCPA_BUDGET_EXHAUSTED':
    case 'CCPA_BUSY':
      return 'Đã đạt giới hạn lượt yêu cầu AI trong ngày (UTC) hoặc đang có yêu cầu AI khác đang xử lý cho tài khoản/nông trại. Bạn vẫn mở lại được đề xuất đã có.';
    case 'CCPA_WINDOW_OUTSIDE_CYCLE':
      return 'Khoảng ngày yêu cầu nằm ngoài chu kỳ chăm sóc hiện tại (ngày kết thúc chu kỳ là mốc loại trừ). Vui lòng chỉnh lại Từ ngày / Đến ngày hoặc đối soát chu kỳ mới.';
    case 'CCPA_OPERATION_REUSE':
      return 'Mã yêu cầu AI (operationId) đã được dùng cho nội dung khác. Không ghi đè yêu cầu cũ.';
    case 'CCPA_INVALID_REQUEST':
      return field
        ? `Yêu cầu đề xuất AI không hợp lệ ở trường "${field}".`
        : 'Dữ liệu yêu cầu đề xuất AI không hợp lệ.';
    case 'not_found':
      return 'Không tìm thấy bản ghi hoặc biên nhận thao tác trên máy chủ.';
    case 'forbidden':
      return 'Bạn không có quyền truy cập khu vực hoặc chức năng Lịch chăm sóc này.';
    case 'unauthorized':
      return 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.';
    default:
      if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
      if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
      if (status === 422) return 'Yêu cầu chưa đáp ứng điều kiện chu kỳ hoặc dữ liệu đầu vào (422).';
      if (status === 429)
        return 'Đã đạt giới hạn lượt yêu cầu AI trong ngày (UTC) hoặc đang có yêu cầu AI đang xử lý (429).';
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
  signal?: AbortSignal,
  replacingPlanId?: string | null
): Promise<CarePlanDetail> {
  if (!isValidUuid(planId)) {
    throw new Error('Invalid planId');
  }
  const normalizedReplacing =
    typeof replacingPlanId === 'string' && replacingPlanId.trim().length > 0
      ? replacingPlanId.trim().toLowerCase()
      : null;
  if (normalizedReplacing && !isValidUuid(normalizedReplacing)) {
    throw new Error('Invalid replacingPlanId');
  }
  const params: Record<string, string> = { farmId, zoneId: zoneId ?? '0' };
  if (normalizedReplacing) {
    params.replacingPlanId = normalizedReplacing;
  }
  const response = await client.get<CarePlanDetail>(
    `/v2/care/plans/${encodeURIComponent(planId)}`,
    {
      params,
      signal,
    }
  );
  const rawData = response.data as CarePlanDetail & { prospectiveBudget?: unknown };
  const parsedPreview = parseProspectiveBudget(rawData?.prospectiveBudget);
  return {
    ...rawData,
    prospectiveBudget: parsedPreview.preview,
    prospectiveBudgetParseState: parsedPreview.state,
  };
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

export async function getCareRuleDetail(
  farmId: string,
  zoneId: string,
  ruleRevisionId: string,
  forDate?: string,
  signal?: AbortSignal
): Promise<CareAiRuleDetailView> {
  if (
    !isCanonicalDecimalInt(farmId, false) ||
    !isCanonicalDecimalInt(zoneId, false) ||
    !isValidUuid(ruleRevisionId)
  ) {
    throw new Error('Invalid farmId, zoneId or ruleRevisionId');
  }
  const params: Record<string, string> = { farmId, zoneId };
  if (forDate) {
    if (!isValidIsoDate(forDate)) {
      throw new Error('Invalid forDate');
    }
    params.forDate = forDate;
  }
  const response = await client.get<CareAiRuleDetailView>(
    `/v2/care/rules/${encodeURIComponent(ruleRevisionId)}`,
    { params, signal }
  );
  return response.data;
}

export async function getCareTaskExecutions(
  farmId: string,
  zoneId: string,
  taskId: string,
  signal?: AbortSignal
): Promise<CareAiExecutionChainView> {
  if (
    !isCanonicalDecimalInt(farmId, false) ||
    !isCanonicalDecimalInt(zoneId, false) ||
    !isValidUuid(taskId)
  ) {
    throw new Error('Invalid farmId, zoneId or taskId');
  }
  const response = await client.get<unknown>(
    `/v2/care/tasks/${encodeURIComponent(taskId)}/executions`,
    {
      params: { farmId, zoneId },
      signal,
    }
  );
  return validateCareAiExecutionChainView(response.data);
}

export async function admitAiCareProposalRaw(
  rawBodyJson: string,
  signal?: AbortSignal
): Promise<{ view: CareAiView; replay: boolean }> {
  const response = await client.post<unknown>('/v2/care/ai-proposals', rawBodyJson, {
    headers: { 'Content-Type': 'application/json' },
    transformRequest: [(data) => data],
    timeout: 15000,
    signal,
  });
  return {
    view: validateAndParseCareAiView(response.data),
    replay: response.status === 200,
  };
}

export async function getAiCareProposal(
  farmId: string,
  zoneId: string,
  proposalId: string,
  signal?: AbortSignal
): Promise<CareAiView> {
  if (
    !isCanonicalDecimalInt(farmId, false) ||
    !isCanonicalDecimalInt(zoneId, false) ||
    !isValidUuid(proposalId)
  ) {
    throw new Error('Invalid farmId, zoneId or proposalId');
  }
  const response = await client.get<unknown>(
    `/v2/care/ai-proposals/${encodeURIComponent(proposalId)}`,
    {
      params: { farmId, zoneId },
      signal,
    }
  );
  return validateAndParseCareAiView(response.data);
}

export async function cancelAiCareProposal(
  farmId: string,
  zoneId: string,
  proposalId: string,
  expectedVersion: string,
  signal?: AbortSignal
): Promise<CareAiView> {
  if (
    !isCanonicalDecimalInt(farmId, false) ||
    !isCanonicalDecimalInt(zoneId, false) ||
    !isValidUuid(proposalId) ||
    !isCanonicalDecimalInt(expectedVersion, false)
  ) {
    throw new Error('Invalid cancel parameters');
  }
  const rawBody = JSON.stringify({ farmId, zoneId, expectedVersion });
  const response = await client.post<unknown>(
    `/v2/care/ai-proposals/${encodeURIComponent(proposalId)}/cancel`,
    rawBody,
    {
      headers: { 'Content-Type': 'application/json' },
      transformRequest: [(data) => data],
      timeout: 15000,
      signal,
    }
  );
  return validateAndParseCareAiView(response.data);
}
