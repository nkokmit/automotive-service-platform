/**
 * Types phản ánh response thật của AI services.
 *
 * Nguồn: ai-services/damage-detection-service/app/schemas.py và
 *        ai-services/agent-service/app/routers/chat.py.
 */
import client from "../client";

// ── Damage Detection ──────────────────────────────────────────────────────────

export type DamageClassName =
  | "dent"
  | "scratch"
  | "crack"
  | "glass shatter"
  | "lamp broken"
  | "tire flat"
  | "glass_damage"
  | "lamp_damage"
  | "tire_damage"
  | "rust"
  | "deformation";

export type Severity = "low" | "medium" | "high";
export type OverallSeverity = "none" | "low" | "medium" | "high" | "critical";
export type VehicleSegment = "economy" | "standard" | "suv_mpv" | "luxury";

export interface RecommendedItem {
  id: string;
  service_id?: string;
  code?: string;
  name: string;
  item_type: "service" | "part" | string;
  category: string;
  estimated_price_vnd: number;
  duration_minutes?: number;
  pricing_source?: "EXACT" | "BRAND" | "BASE" | string;
  damage_class?: string;
  link: string;
  reason: string;
}

export interface DamageRegion {
  class_name: DamageClassName | string;
  class_label_vi?: string;
  class_id: number;
  confidence: number;
  /** [x1, y1, x2, y2] đã được chuẩn hoá trong khoảng 0–1. */
  bbox: [number, number, number, number];
  bbox_area_ratio?: number;
  /** Số pixel thực tế của mask phân đoạn hư hỏng. */
  mask_area_px?: number;
  /** Tỉ lệ diện tích hư hỏng thực tế so với toàn bộ ảnh (từ mask segmentation). */
  area_ratio: number;
  /** Diện tích vật lý thực tế ước tính theo cm². */
  estimated_area_cm2?: number;
  /** Kích thước bao tương đương (rộng × cao cm). */
  dimensions_cm_str?: string;
  severity: Severity;
  /** Chi phí chuẩn cơ sở trước khi nhân hệ số dòng xe. */
  base_cost_vnd?: number;
  /** Chi phí sửa chữa ước tính (VNĐ) tính theo diện tích hư hỏng & hệ số dòng xe. */
  estimated_cost_vnd?: number;
  min_cost_vnd?: number;
  max_cost_vnd?: number;
  /** Ghi chú công thức tính giá theo diện tích (cm²) và hệ số dòng xe. */
  unit_price_note?: string;
  /** Đánh giá kỹ thuật và phương án khắc phục đề xuất. */
  repair_recommendation?: string;
  /** Thứ tự ảnh (1-based) khi phân tích nhiều ảnh cùng lúc. */
  image_index?: number;
  /** Nguồn hiệu chuẩn thước đo vật lý: wheel | license_plate | heuristic. */
  calibration_source?: string;
  /** Mã dịch vụ DB đã đồng bộ đơn giá (nếu có). */
  db_service_code?: string;
}

export interface PerImageDetectionResult {
  image_index: number;
  num_detections: number;
  overall_severity: OverallSeverity | string;
  annotated_image_base64?: string;
  image_width: number;
  image_height: number;
  total_estimated_area_cm2?: number;
  total_estimated_cost_vnd?: number;
  summary?: string;
  validation_message?: string;
  calibration_source?: string;
}

export interface DetectionResponse {
  success: boolean;
  validation_status?: "OK" | "NO_DAMAGE" | "NOT_A_VEHICLE" | "INVALID_IMAGE" | string;
  validation_message?: string;
  num_detections: number;
  damages: DamageRegion[];
  overall_severity: OverallSeverity;
  vehicle_info?: string;
  vehicle_segment?: VehicleSegment | string;
  segment_label_vi?: string;
  price_multiplier?: number;
  total_area_ratio?: number;
  total_mask_area_px?: number;
  total_estimated_area_cm2?: number;
  subtotal_cost_vnd?: number;
  combo_discount_vnd?: number;
  combo_discount_note?: string;
  total_estimated_cost_vnd?: number;
  total_min_cost_vnd?: number;
  total_max_cost_vnd?: number;
  recommended_items?: RecommendedItem[];
  db_pricing_applied?: boolean;
  db_reference_total_vnd?: number;
  matched_vehicle_brand?: string;
  matched_vehicle_model?: string;
  overall_assessment?: string;
  /** Câu tóm tắt bằng tiếng Việt do service build sẵn. */
  summary: string;
  image_width: number;
  image_height: number;
  processing_time_ms: number;
  /** Ảnh JPEG đã vẽ mask phân đoạn bán trong suốt + bounding box (dạng base64). */
  annotated_image_base64?: string;
  /** Số ảnh đã phân tích tổng hợp (mặc định 1). */
  image_count?: number;
  /** Kết quả chi tiết từng ảnh khi người dùng gửi nhiều ảnh. */
  image_results?: PerImageDetectionResult[];
  /** Nguồn hiệu chuẩn tỷ lệ ảnh tổng hợp: wheel | license_plate | heuristic. */
  calibration_source?: string;
  /** Cảnh báo khi nhiều ảnh có khả năng chụp trùng cùng 1 vết ở 2 góc khác nhau. */
  possible_duplicate_groups?: string[];
}

// ── Chat (LangGraph ReAct Agent) ──────────────────────────────────────────────

export interface ChatToolCallInfo {
  /** Tên tool được gọi - vd: search_used_cars, check_slots. */
  name: string;
}

export interface ChatSource {
  title: string;
  url: string;
  slug?: string | null;
  category?: string | null;
  source?: string | null;
}

export interface ChatResponse {
  session_id: string;
  /** Câu trả lời cuối cùng của agent (tiếng Việt). */
  response: string;
  /** Các tool đã được gọi trong lượt này, không trùng lặp. */
  tool_calls: string[];
  /** Kết quả phân tích diện tích hư hỏng & báo giá nếu người dùng gửi kèm ảnh xe. */
  damage_report?: DetectionResponse | null;
  /** Danh sách nguồn bài viết tham khảo (khi hỏi tin tức / cẩm nang). */
  sources?: ChatSource[];
}

// ── API surface ──────────────────────────────────────────────────────────────

export interface ChatRequest {
  message: string;
  session_id?: string;
  user_id?: string;
  image_url?: string;
  image_base64?: string;
  images_base64?: string[];
  image_urls?: string[];
  vehicle_brand?: string;
  vehicle_segment?: string;
  /** Bật SSE streaming. Mặc định false - nếu true cần dùng `streamChat()`. */
  stream?: boolean;
}

export interface VehicleImageValidationResponse {
  is_vehicle: boolean;
  detected_subject: string;
  is_clear_enough: boolean;
  reason_vi: string;
}

export const damageApi = {
  /** Kiểm tra ảnh có phải xe ô tô hay không qua Vision của agent-service. */
  validateVehicleImage(imageBase64: string): Promise<VehicleImageValidationResponse> {
    return client.request<VehicleImageValidationResponse>(
      "/ai/validate-vehicle-image",
      {
        method: "POST",
        body: { image_base64: imageBase64 },
      },
    );
  },

  /**
   * Upload file trực tiếp tới damage-detection-service.
   * Endpoint backend: `POST /api/v1/detect/upload` (multipart).
   */
  upload(
    file: File,
    confThreshold?: number,
    vehicleBrand?: string,
    vehicleSegment?: string,
  ): Promise<DetectionResponse> {
    const form = new FormData();
    form.append("file", file);
    if (typeof confThreshold === "number") {
      form.append("conf_threshold", String(confThreshold));
    }
    if (vehicleBrand && vehicleBrand.trim()) {
      form.append("vehicle_brand", vehicleBrand.trim());
    }
    if (vehicleSegment && vehicleSegment.trim()) {
      form.append("vehicle_segment", vehicleSegment.trim());
    }
    return client.request<DetectionResponse>("/ai/detect/upload", {
      method: "POST",
      formData: form,
    });
  },

  /**
   * Gửi nhiều ảnh hư hỏng trong 1 request để backend tổng hợp chung diện tích,
   * chiết khấu combo toàn cục và phát hiện trùng góc chụp.
   * Endpoint backend: `POST /api/v1/detect/upload-batch` (multipart).
   */
  uploadBatch(
    files: File[],
    confThreshold?: number,
    vehicleBrand?: string,
    vehicleSegment?: string,
  ): Promise<DetectionResponse> {
    const form = new FormData();
    for (const file of files) {
      form.append("files", file);
    }
    if (typeof confThreshold === "number") {
      form.append("conf_threshold", String(confThreshold));
    }
    if (vehicleBrand && vehicleBrand.trim()) {
      form.append("vehicle_brand", vehicleBrand.trim());
    }
    if (vehicleSegment && vehicleSegment.trim()) {
      form.append("vehicle_segment", vehicleSegment.trim());
    }
    return client.request<DetectionResponse>("/ai/detect/upload-batch", {
      method: "POST",
      formData: form,
    });
  },

  /**
   * Gửi ảnh từ URL công khai.
   * Endpoint backend: `POST /api/v1/detect` (application/json).
   */
  fromUrl(
    imageUrl: string,
    confThreshold?: number,
    vehicleBrand?: string,
    vehicleSegment?: string,
  ): Promise<DetectionResponse> {
    return client.request<DetectionResponse>("/ai/detect", {
      method: "POST",
      body: {
        image_url: imageUrl,
        ...(typeof confThreshold === "number"
          ? { conf_threshold: confThreshold }
          : {}),
        ...(vehicleBrand ? { vehicle_brand: vehicleBrand } : {}),
        ...(vehicleSegment ? { vehicle_segment: vehicleSegment } : {}),
      },
    });
  },
};

export const agentApi = {
  /**
   * Gửi câu hỏi tới AI Agent. KHÔNG hỗ trợ streaming ở đây - nếu cần SSE,
   * dùng `streamChat()`.
   */
  send(req: ChatRequest): Promise<ChatResponse> {
    if (req.stream) {
      throw new Error(
        "stream=true yêu cầu streamChat() - req này là một lời gọi blocking",
      );
    }
    return client.request<ChatResponse>("/ai/chat", {
      method: "POST",
      body: { ...req, stream: false },
    });
  },

  toMessage(role: "user" | "assistant", content: string, toolCalls: string[] = []) {
    return {
      role,
      content,
      toolCalls,
    };
  },
};

// ── Admin & Manager Copilot (/api/v1/admin/*) ────────────────────────────────

export type AdminActionType =
  | "ASSIGN_TECHNICIAN"
  | "CREATE_DRAFT_PO"
  | "CREATE_DRAFT_NEWS";

export type AdminActionStatus = "PENDING" | "EXECUTED" | "CANCELLED";

export interface AdminPendingAction {
  action_id: string;
  action_type: AdminActionType;
  title: string;
  summary: string;
  details: string[];
  required_authority: string;
  target_link: string;
  status: AdminActionStatus;
  execution_message?: string;
}

export interface AdminChatRequest {
  message: string;
  session_id?: string;
}

export interface AdminChatResponse {
  session_id: string;
  response: string;
  tool_calls: string[];
  pending_actions: AdminPendingAction[];
}

export interface AdminActionDecisionResponse {
  action_id: string;
  status: AdminActionStatus | string;
  message: string;
  target_link?: string | null;
}

export const adminAgentApi = {
  /** Gửi truy vấn điều hành (yêu cầu JWT có ROLE_ADMIN hoặc ROLE_MANAGER). */
  send(req: AdminChatRequest): Promise<AdminChatResponse> {
    return client.request<AdminChatResponse>("/ai/admin/chat", {
      method: "POST",
      body: req,
    });
  },

  /** Xác nhận thực thi thao tác do AI đề xuất. */
  executeAction(actionId: string): Promise<AdminActionDecisionResponse> {
    return client.request<AdminActionDecisionResponse>(
      `/ai/admin/actions/${encodeURIComponent(actionId)}/execute`,
      { method: "POST" },
    );
  },

  /** Huỷ bỏ thẻ đề xuất thao tác. */
  cancelAction(actionId: string): Promise<AdminActionDecisionResponse> {
    return client.request<AdminActionDecisionResponse>(
      `/ai/admin/actions/${encodeURIComponent(actionId)}/cancel`,
      { method: "POST" },
    );
  },

  /** Xoá lịch sử hội thoại điều hành trên server. */
  resetSession(sessionId: string): Promise<{ session_id: string; status: string }> {
    return client.request<{ session_id: string; status: string }>(
      `/ai/admin/chat/${encodeURIComponent(sessionId)}`,
      { method: "DELETE" },
    );
  },
};
