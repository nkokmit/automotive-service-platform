package com.example.work_order_service.enums;

/**
 * Trạng thái của một phiếu bảo hành.
 *
 * <p>Chỉ có hai trạng thái vì phạm vi phiên bản đầu chỉ là "cấp chứng nhận
 * bảo hành": không có quy trình khiếu nại / đổi trả.
 */
public enum WarrantyStatus {
    /**
     * Phiếu bảo hành còn hiệu lực.
     */
    ACTIVE,

    /**
     * Phiếu bảo hành đã quá hạn.
     */
    EXPIRED
}