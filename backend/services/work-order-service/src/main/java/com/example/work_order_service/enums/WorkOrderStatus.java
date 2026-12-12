package com.example.work_order_service.enums;

public enum WorkOrderStatus {
    CREATED,
    DIAGNOSING,
    PENDING_APPROVAL,
    IN_PROGRESS,
    /**
     * @deprecated Không còn được ghi vào DB: sửa xong là chuyển thẳng sang
     * {@link #PENDING_PAYMENT}. Giữ lại hằng số để dữ liệu lịch sử cũ (và
     * work order đang ở trạng thái này trước khi deploy) vẫn đọc được.
     */
    @Deprecated
    COMPLETED,
    PENDING_PAYMENT,
    CLOSED,
    CANCELED
}
