/**
 * Endpoint client cho `work-order-service` - Phiếu sửa chữa (Work Order).
 *
 * Nguồn: `work-order-service/WorkOrderController` + `EstimateController`
 *        + `WorkOrderServiceLineController` + `WorkOrderPartController`.
 *
 * Yêu cầu authority:
 *  - `WORK_ORDER_READ`            → GET /api/work-orders, /api/work-orders/{id}
 *  - `WORK_ORDER_CREATE`          → POST /api/work-orders
 *  - `WORK_ORDER_DIAGNOSIS_START` → POST /api/work-orders/{id}/start-diagnosis
 *  - `WORK_ORDER_COMPLETE`        → POST /api/work-orders/{id}/complete
 *  - `WORK_ORDER_CANCEL`          → POST /api/work-orders/{id}/cancel
 *  - `ESTIMATE_CREATE`            → POST /api/work-orders/{id}/estimates
 *  - `ESTIMATE_READ`              → GET /api/work-orders/{id}/estimates, /api/estimates/{id}
 *  - `ESTIMATE_UPDATE`            → thêm/gỡ service & part trong estimate
 *  - `ESTIMATE_SUBMIT`            → POST /api/estimates/{id}/submit
 *  - `ESTIMATE_DECISION_RECORD`   → PATCH /api/estimates/{id}/decision
 *  - `SERVICE_LINE_ASSIGN`        → PATCH /api/work-order-service-lines/{id}/assign
 *  - `SERVICE_LINE_READ_ASSIGNED` → GET /api/work-order-service-lines/me
 *  - `SERVICE_LINE_START`         → POST /api/work-order-service-lines/{id}/start
 *  - `SERVICE_LINE_COMPLETE`      → POST /api/work-order-service-lines/{id}/complete
 *  - `PART_ISSUE`                 → POST /api/work-orders/{id}/parts/{partLineId}/issue
 *  - `PART_RELEASE`               → POST /api/work-orders/{id}/parts/{partLineId}/release
 *
 * Đánh giá sau sửa chữa (`WorkOrderFeedbackController`) - KHÔNG dùng authority,
 * chỉ cần đã đăng nhập:
 *  - `GET  /api/work-orders/me/feedback-eligible` → phiếu CLOSED chưa đánh giá
 *  - `POST /api/work-orders/{id}/feedback`         → gửi đánh giá (rating 1..5)
 *  - `GET  /api/work-orders/reviews/summary`        → tổng hợp công khai (permitAll)
 *
 * Lưu ý hợp đồng quan trọng (đã đối chiếu với source backend):
 *  1. Phân công mechanic là **PATCH** `/assign` (không phải POST như ghi trong
 *     tài liệu cũ).
 *  2. `mechanicId` là **id hồ sơ nhân viên** (`staff.id`), không phải user id.
 *  3. `PATCH /api/estimates/{id}/decision` nhận mảng item quyết định; `itemId`
 *     là id của **service line / part line** trong estimate, không phải id
 *     catalog (`serviceId` / `partId`).
 *  4. Xoá service line / part line trả HTTP 204 (body rỗng).
 *  5. `POST /api/work-orders` là idempotent theo `bookingId`: nếu booking đã có
 *     Work Order thì trả HTTP 200 kèm phiếu cũ thay vì 201.
 *  6. Mỗi Work Order chỉ được đánh giá **một lần** (unique key ở DB). Lần
 *     đánh giá thứ hai → HTTP 409 với code 6003.
 */
import client from "../client";
import type {
  AddPartToEstimateRequest,
  AddServiceToEstimateRequest,
  AdminFeedbackPageResponse,
  AssignedServiceLineResponse,
  AvailableMechanicResponse,
  CreateEstimateRequest,
  CreateWorkOrderRequest,
  EstimateDecisionRequest,
  EstimateResponse,
  EstimateSummaryResponse,
  FeedbackEligiblePageResponse,
  HomepageReviewSummaryResponse,
  PartQuantityRequest,
  WorkOrderFeedbackResponse,
  WorkOrderPageResponse,
  WorkOrderPartLineResponse,
  WorkOrderResponse,
  WorkOrderServiceStatus,
  WorkOrderStatus,
} from "../types";

export interface ListWorkOrdersParams {
  status?: WorkOrderStatus;
  customerId?: string;
  vehicleId?: string;
  bookingId?: string;
  assignedTechId?: string;
  /** ISO-8601 instant. */
  from?: string;
  /** ISO-8601 instant. */
  to?: string;
  page?: number;
  size?: number;
}

// =========================
// Work Order
// =========================

export const workOrderApi = {
  /** Tìm kiếm Work Order. Trang 0-based, size tối đa 100. */
  listWorkOrders: async (
    params: ListWorkOrdersParams = {},
  ): Promise<WorkOrderPageResponse> => {
    return client.requestPage<WorkOrderPageResponse>("/api/work-orders", {
      status: params.status,
      customerId: params.customerId,
      vehicleId: params.vehicleId,
      bookingId: params.bookingId,
      assignedTechId: params.assignedTechId,
      from: params.from,
      to: params.to,
      page: params.page ?? 0,
      size: params.size ?? 20,
    });
  },

  /** Chi tiết một Work Order (kèm estimate và lịch sử trạng thái). */
  getWorkOrder: async (id: string): Promise<WorkOrderResponse> => {
    return client.request<WorkOrderResponse>(`/api/work-orders/${id}`);
  },

  /**
   * Tạo Work Order từ một booking đã check-in.
   *
   * Idempotent theo `bookingId`: nếu booking đã có phiếu, backend trả HTTP 200
   * kèm phiếu cũ. `odometerIn` bắt buộc và phải >= 0.
   */
  createWorkOrder: async (
    data: CreateWorkOrderRequest,
  ): Promise<WorkOrderResponse> => {
    return client.request<WorkOrderResponse>("/api/work-orders", {
      method: "POST",
      body: data,
    });
  },

  /** Chuyển Work Order CREATED → DIAGNOSING. */
  startDiagnosis: async (id: string): Promise<WorkOrderResponse> => {
    return client.request<WorkOrderResponse>(
      `/api/work-orders/${id}/start-diagnosis`,
      { method: "POST" },
    );
  },

  /**
   * Hoàn thành Work Order (IN_PROGRESS → COMPLETED → PENDING_PAYMENT).
   *
   * Chỉ thành công khi mọi service line đã COMPLETED hoặc REJECTED.
   */
  completeWorkOrder: async (id: string): Promise<WorkOrderResponse> => {
    return client.request<WorkOrderResponse>(`/api/work-orders/${id}/complete`, {
      method: "POST",
    });
  },

  /** Huỷ Work Order (chỉ từ CREATED, DIAGNOSING hoặc PENDING_APPROVAL). */
  cancelWorkOrder: async (id: string): Promise<WorkOrderResponse> => {
    return client.request<WorkOrderResponse>(`/api/work-orders/${id}/cancel`, {
      method: "POST",
    });
  },

  /**
   * Hoàn thành Work Order **thay kỹ thuật viên**.
   *
   * Dành cho tư vấn viên (role SERVICE_ADVISOR): đóng nốt các hạng mục dịch
   * vụ chưa được kỹ thuật viên bấm "Hoàn thành" rồi chuyển phiếu sang
   * COMPLETED → PENDING_PAYMENT. Hạng mục khách chưa duyệt được coi là
   * REJECTED nên không tính tiền.
   *
   * Yêu cầu authority: `WORK_ORDER_COMPLETE_FORCE`.
   */
  completeWorkOrderForce: async (id: string): Promise<WorkOrderResponse> => {
    return client.request<WorkOrderResponse>(
      `/api/work-orders/${id}/complete-force`,
      { method: "POST" },
    );
  },

  /**
   * Xoá Work Order.
   *
   * Chỉ xoá được phiếu chưa bắt đầu sửa xe (CREATED, DIAGNOSING hoặc
   * PENDING_APPROVAL). Phiếu đã sửa xe phải dùng `cancelWorkOrder` để giữ
   * dấu vết đối soát.
   *
   * Yêu cầu authority: `WORK_ORDER_DELETE`. HTTP 204 khi thành công.
   */
  deleteWorkOrder: async (id: string): Promise<void> => {
    await client.request<void>(`/api/work-orders/${id}`, { method: "DELETE" });
  },
};

// =========================
// Estimate
// =========================

export const estimateApi = {
  /** Tạo Estimate DRAFT cho một Work Order. */
  createEstimate: async (
    workOrderId: string,
    data: CreateEstimateRequest,
  ): Promise<EstimateResponse> => {
    return client.request<EstimateResponse>(
      `/api/work-orders/${workOrderId}/estimates`,
      { method: "POST", body: data },
    );
  },

  /** Cập nhật ghi chú giải thích cho báo giá DRAFT (ESTIMATE_UPDATE). */
  updateNote: async (
    estimateId: string,
    note: string | null,
  ): Promise<EstimateResponse> => {
    return client.request<EstimateResponse>(`/api/estimates/${estimateId}/note`, {
      method: "PATCH",
      body: { note },
    });
  },

  /** Danh sách estimate (summary) của một Work Order. */
  listByWorkOrder: async (
    workOrderId: string,
  ): Promise<EstimateSummaryResponse[]> => {
    return client.request<EstimateSummaryResponse[]>(
      `/api/work-orders/${workOrderId}/estimates`,
    );
  },

  /** Chi tiết một estimate (kèm service line và part line). */
  getEstimate: async (estimateId: string): Promise<EstimateResponse> => {
    return client.request<EstimateResponse>(`/api/estimates/${estimateId}`);
  },

  /** Báo giá đang chờ quyết định của khách hàng hiện tại. */
  getMyPending: async (): Promise<EstimateSummaryResponse[]> => {
    return client.request<EstimateSummaryResponse[]>("/api/estimates/me");
  },

  /** Chi tiết báo giá thuộc khách hàng hiện tại. */
  getMyEstimate: async (estimateId: string): Promise<EstimateResponse> => {
    return client.request<EstimateResponse>(`/api/estimates/me/${estimateId}`);
  },

  /** Gửi quyết định các hạng mục báo giá của khách hàng hiện tại. */
  decideMy: async (
    estimateId: string,
    data: EstimateDecisionRequest,
  ): Promise<EstimateResponse> => {
    return client.request<EstimateResponse>(
      `/api/estimates/me/${estimateId}/decision`,
      { method: "PATCH", body: data },
    );
  },

  /** Thêm dịch vụ vào estimate DRAFT (kèm BOM phụ tùng nếu có). */
  addService: async (
    estimateId: string,
    data: AddServiceToEstimateRequest,
  ): Promise<EstimateResponse> => {
    return client.request<EstimateResponse>(
      `/api/estimates/${estimateId}/services`,
      { method: "POST", body: data },
    );
  },

  /** Gỡ service line khỏi estimate. HTTP 204. */
  removeService: async (
    estimateId: string,
    serviceLineId: string,
  ): Promise<void> => {
    await client.request<void>(
      `/api/estimates/${estimateId}/services/${serviceLineId}`,
      { method: "DELETE" },
    );
  },

  /** Thêm phụ tùng vào estimate DRAFT. */
  addPart: async (
    estimateId: string,
    data: AddPartToEstimateRequest,
  ): Promise<EstimateResponse> => {
    return client.request<EstimateResponse>(
      `/api/estimates/${estimateId}/parts`,
      { method: "POST", body: data },
    );
  },

  /** Gỡ part line khỏi estimate. HTTP 204. */
  removePart: async (
    estimateId: string,
    partLineId: string,
  ): Promise<void> => {
    await client.request<void>(
      `/api/estimates/${estimateId}/parts/${partLineId}`,
      { method: "DELETE" },
    );
  },

  /**
   * Xoá cả một estimate (kèm các dòng dịch vụ và phụ tùng bên trong).
   *
   * Dùng để dọn báo giá bổ sung bị gửi nhầm. Chỉ xoá được estimate ở DRAFT
   * hoặc PENDING_APPROVAL (khách chưa quyết định); báo giá ban đầu đã dùng
   * để sửa xe thì không được xoá.
   *
   * Yêu cầu authority: `ESTIMATE_DELETE`. HTTP 204 khi thành công.
   */
  delete: async (estimateId: string): Promise<void> => {
    await client.request<void>(`/api/estimates/${estimateId}`, {
      method: "DELETE",
    });
  },

  /** Gửi estimate DRAFT để khách duyệt (PENDING_APPROVAL). */
  submit: async (estimateId: string): Promise<EstimateResponse> => {
    return client.request<EstimateResponse>(`/api/estimates/${estimateId}/submit`, {
      method: "POST",
    });
  },

  /**
   * Ghi nhận quyết định của khách cho từng item trong estimate.
   *
   * Chỉ gọi được khi estimate ở PENDING_APPROVAL và phải quyết định **tất cả**
   * item còn PENDING - nếu còn item PENDING thì backend giữ nguyên trạng thái.
   */
  decide: async (
    estimateId: string,
    data: EstimateDecisionRequest,
  ): Promise<EstimateResponse> => {
    return client.request<EstimateResponse>(
      `/api/estimates/${estimateId}/decision`,
      { method: "PATCH", body: data },
    );
  },
};

// =========================
// Service line (phân công & tiến độ)
// =========================

export const workOrderServiceLineApi = {
  /**
   * Phân công service line cho kỹ thuật viên.
   *
   * Backend dùng **PATCH** (tài liệu cũ ghi POST - sai).
   * `mechanicIds` là các id hồ sơ nhân viên (`staff.id`), không phải user id.
   * Số lượng phải đúng bằng `requiredTechs` của dịch vụ.
   *
   * Backend áp dụng ràng buộc cứng và trả HTTP 409 khi:
   *  - 6109 - nhân viên không phải kỹ thuật viên
   *  - 6110 - nhân viên không có ca làm việc phủ khung giờ
   *  - 6111 - nhân viên đang bận (trùng giờ với phiếu khác)
   *  - 6112 - số kỹ thuật viên không đúng `requiredTechs`
   */
  assign: async (
    serviceLineId: string,
    mechanicIds: string[],
  ): Promise<AssignedServiceLineResponse> => {
    return client.request<AssignedServiceLineResponse>(
      `/api/work-order-service-lines/${serviceLineId}/assign`,
      { method: "PATCH", body: { mechanicIds } },
    );
  },

  /**
   * Danh sách kỹ thuật viên kèm trạng thái rảnh/bận cho dòng dịch vụ.
   *
   * Chỉ để hiển thị - backend vẫn enforce lại khi gán.
   */
  listAvailableMechanics: async (
    serviceLineId: string,
  ): Promise<AvailableMechanicResponse[]> => {
    return client.request<AvailableMechanicResponse[]>(
      `/api/work-order-service-lines/${serviceLineId}/available-mechanics`,
    );
  },

  /** Các service line được giao cho chính tài khoản đang đăng nhập. */
  listMyLines: async (
    status?: WorkOrderServiceStatus,
  ): Promise<AssignedServiceLineResponse[]> => {
    return client.request<AssignedServiceLineResponse[]>(
      `/api/work-order-service-lines/me${status ? `?status=${status}` : ""}`,
    );
  },

  /** Bắt đầu làm service line (APPROVED → IN_PROGRESS). */
  start: async (
    serviceLineId: string,
  ): Promise<AssignedServiceLineResponse> => {
    return client.request<AssignedServiceLineResponse>(
      `/api/work-order-service-lines/${serviceLineId}/start`,
      { method: "POST" },
    );
  },

  /** Hoàn thành service line (IN_PROGRESS → COMPLETED). */
  complete: async (
    serviceLineId: string,
  ): Promise<AssignedServiceLineResponse> => {
    return client.request<AssignedServiceLineResponse>(
      `/api/work-order-service-lines/${serviceLineId}/complete`,
      { method: "POST" },
    );
  },

  /**
   * Hoàn thành service line **thay kỹ thuật viên** được phân công.
   *
   * Dành cho tư vấn viên khi thợ đã làm xong hạng mục nhưng chưa cập nhật
   * hệ thống. Chuyển APPROVED hoặc IN_PROGRESS → COMPLETED.
   *
   * Yêu cầu authority: `SERVICE_LINE_COMPLETE_FORCE`.
   */
  completeForce: async (
    serviceLineId: string,
  ): Promise<AssignedServiceLineResponse> => {
    return client.request<AssignedServiceLineResponse>(
      `/api/work-order-service-lines/${serviceLineId}/complete-force`,
      { method: "POST" },
    );
  },
};

// =========================
// Phụ tùng trong Work Order
// =========================

export const workOrderPartApi = {
  /** Xuất phụ tùng từ reservation (PART_ISSUE). */
  issue: async (
    workOrderId: string,
    partLineId: string,
    quantity: number,
  ): Promise<WorkOrderPartLineResponse> => {
    return client.request<WorkOrderPartLineResponse>(
      `/api/work-orders/${workOrderId}/parts/${partLineId}/issue`,
      { method: "POST", body: { quantity } satisfies PartQuantityRequest },
    );
  },

  /** Giải phóng reservation phụ tùng (PART_RELEASE). */
  release: async (
    workOrderId: string,
    partLineId: string,
    quantity: number,
  ): Promise<WorkOrderPartLineResponse> => {
    return client.request<WorkOrderPartLineResponse>(
      `/api/work-orders/${workOrderId}/parts/${partLineId}/release`,
      { method: "POST", body: { quantity } satisfies PartQuantityRequest },
    );
  },
};

// =========================
// Đánh giá sau sửa chữa (Work Order Feedback)
// =========================
//
// Nguồn: `work-order-service/WorkOrderFeedbackController`.
//
// Cả 3 endpoint này dùng `@PreAuthorize("isAuthenticated()")` (hoặc
// `permitAll()` cho summary) - KHÔNG cần authority riêng. Backend tự ánh xạ
// `userId` trong JWT → customer id qua customer-vehicle-service, rồi chỉ cho
// khách đánh giá đúng phiếu của mình.

export interface CreateWorkOrderFeedbackRequest {
  /** 1..5 - điểm tổng của cả phiếu. */
  rating: number;
  /** Tối đa 1000 ký tự. */
  comment?: string | null;
  /**
   * Điểm riêng từng dịch vụ (tuỳ chọn). Chỉ chấm được dòng dịch vụ đã hoàn
   * thành thuộc đúng phiếu này; mỗi dòng tối đa một lần.
   */
  serviceRatings?: ServiceRatingInput[] | null;
}

/** Một dòng dịch vụ khách muốn chấm điểm riêng. */
export interface ServiceRatingInput {
  serviceLineId: string;
  /** 1..5. */
  rating: number;
}

export const workOrderFeedbackApi = {
  /**
   * Các Work Order của chính khách đã CLOSED mà CHƯA được đánh giá.
   *
   * Chỉ trả `workOrderId` + `workOrderCode` - không có thông tin xe/dịch vụ.
   * Trang 0-based, size tối đa 100.
   */
  getEligibleWorkOrders: async (
    page = 0,
    size = 20,
  ): Promise<FeedbackEligiblePageResponse> => {
    return client.requestPage<FeedbackEligiblePageResponse>(
      "/api/work-orders/me/feedback-eligible",
      { page, size },
    );
  },

  /**
   * Gửi đánh giá cho một Work Order đã CLOSED.
   *
   * Mỗi phiếu chỉ đánh giá được một lần → gọi lần hai sẽ nhận HTTP 409
   * (ErrorCode 6003 `WORK_ORDER_FEEDBACK_ALREADY_EXISTS`).
   */
  submitFeedback: async (
    workOrderId: string,
    data: CreateWorkOrderFeedbackRequest,
  ): Promise<WorkOrderFeedbackResponse> => {
    return client.request<WorkOrderFeedbackResponse>(
      `/api/work-orders/${workOrderId}/feedback`,
      { method: "POST", body: data },
    );
  },

  /**
   * Tổng hợp đánh giá công khai cho trang chủ.
   *
   * Endpoint này `permitAll()` - khách chưa đăng nhập vẫn xem được.
   * `limit` 1..10 (backend chặn ngoài khoảng này → 400).
   */
  getHomepageSummary: async (
    limit = 5,
  ): Promise<HomepageReviewSummaryResponse> => {
    return client.request<HomepageReviewSummaryResponse>(
      `/api/work-orders/reviews/summary?limit=${limit}`,
    );
  },

  getServiceSummary: async (
    serviceId: string,
    limit = 5,
  ): Promise<HomepageReviewSummaryResponse> => {
    return client.request<HomepageReviewSummaryResponse>(
      `/api/work-orders/services/${serviceId}/reviews/summary?limit=${limit}`,
    );
  },
};

// ── API quản trị đánh giá ────────────────────────────────────────────────────
//
// Nguồn: `work-order-service/AdminWorkOrderFeedbackController`.
//
// Yêu cầu authority:
//  - `WORK_ORDER_FEEDBACK_READ`   → GET    /api/admin/work-order-feedbacks
//  - `WORK_ORDER_FEEDBACK_DELETE` → DELETE /api/admin/work-order-feedbacks/{id}
export const adminWorkOrderFeedbackApi = {
  /**
   * Danh sách đánh giá của toàn cửa hàng, có phân trang.
   *
   * @param rating lọc theo mức sao cụ thể (1..5). Bỏ qua để xem tất cả.
   */
  list: async (
    params: { rating?: number; page?: number; size?: number } = {},
  ): Promise<AdminFeedbackPageResponse> => {
    return client.requestPage<AdminFeedbackPageResponse>(
      "/api/admin/work-order-feedbacks",
      {
        rating: params.rating,
        page: params.page ?? 0,
        size: params.size ?? 20,
      },
    );
  },

  /**
   * Xoá một đánh giá (vd: nhận xét vi phạm).
   *
   * Xoá xong thì khách có thể đánh giá lại phiếu sửa chữa đó.
   */
  delete: async (feedbackId: string): Promise<void> => {
    await client.request<void>(`/api/admin/work-order-feedbacks/${feedbackId}`, {
      method: "DELETE",
    });
  },
};
