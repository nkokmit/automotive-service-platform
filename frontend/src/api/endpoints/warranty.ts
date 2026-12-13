/**
 * Endpoint client cho phiếu bảo hành (`work-order-service`).
 *
 * Phiếu bảo hành được sinh TỰ ĐỘNG khi Work Order hoàn thành - mỗi hạng
 * mục dịch vụ có bảo hành (> 0 tháng) tạo một phiếu. Không có API tạo/xoá:
 * hạn bảo hành là cam kết đã ghi với khách.
 *
 * Yêu cầu authority:
 *  - `WARRANTY_READ_SELF` → GET /api/warranty-certificates/me (phiếu của tôi)
 *  - `WARRANTY_READ`      → GET /api/warranty-certificates (toàn cửa hàng)
 *
 * Lưu ý: `WarrantyCertificatePageResponse` không phải `PageResponse` của
 * Spring Data - không có `hasNext`/`hasPrevious`.
 */
import client from "../client";
import type {
  WarrantyCertificatePageResponse,
  WarrantyStatus,
} from "../types";

export interface ListWarrantyCertificatesParams {
  /** Lọc theo trạng thái - bỏ trống = không lọc. */
  status?: WarrantyStatus;
  page?: number;
  size?: number;
}

export const warrantyApi = {
  /** Phiếu bảo hành của khách hàng đang đăng nhập. */
  getMyCertificates: async (
    page = 0,
    size = 20,
  ): Promise<WarrantyCertificatePageResponse> => {
    return client.requestPage<WarrantyCertificatePageResponse>(
      "/api/warranty-certificates/me",
      { page, size },
    );
  },

  /** Toàn bộ phiếu bảo hành của cửa hàng (quản trị). */
  listCertificates: async (
    params: ListWarrantyCertificatesParams = {},
  ): Promise<WarrantyCertificatePageResponse> => {
    return client.requestPage<WarrantyCertificatePageResponse>(
      "/api/warranty-certificates",
      {
        status: params.status,
        page: params.page ?? 0,
        size: params.size ?? 20,
      },
    );
  },
};