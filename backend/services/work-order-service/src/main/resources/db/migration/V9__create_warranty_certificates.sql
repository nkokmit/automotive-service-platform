-- Tạo bảng phiếu bảo hành.
--
-- Bối cảnh: phiếu bảo hành là "chứng nhận" cho từng hạng mục dịch vụ đã
-- hoàn thành trong một Work Order. Được sinh tự động khi phiếu chuyển sang
-- PENDING_PAYMENT (xem WorkOrderCompletionTransaction).
--
-- Vì sao đặt bảng ở work-order-service: phiếu bảo hành là CON của Work
-- Order (giống bảng `work_order_feedback` đã có), nên được FK nội bộ. Dữ
-- liệu khách hàng/xe/dịch vụ thuộc service khác → chỉ lưu UUID thuần,
-- không FK (GLOBAL_RULES §2).
CREATE TABLE `warranty_certificates` (
    `id`              VARCHAR(36)   NOT NULL,
    -- ID Work Order (cùng service) - dùng để tra cứu "phiếu bảo hành của phiếu
    -- sửa chữa này". KHÔNG có FK: xoá work_orders đã cascade qua estimates →
    -- work_order_services → bảng này, nên thêm FK thứ hai chỉ tạo thêm một
    -- đường cascade mà không bảo vệ thêm dữ liệu nào.
    `work_order_id`   VARCHAR(36)   NOT NULL,
    -- Dòng dịch vụ đã hoàn thành sinh ra phiếu bảo hành này.
    -- UNIQUE để chống sinh trùng khi hoàn thành phiếu nhiều lần.
    `service_line_id` VARCHAR(36)   NOT NULL,
    -- Cross-service (customer-vehicle-service): UUID thuần, KHÔNG FK.
    `customer_id`     VARCHAR(36)   NOT NULL,
    -- Cross-service (customer-vehicle-service): UUID thuần, KHÔNG FK.
    `vehicle_id`      VARCHAR(36)   NOT NULL,
    -- Cross-service (inventory-service): UUID thuần, KHÔNG FK.
    `service_id`      VARCHAR(36)   NOT NULL,

    -- Snapshot để dữ liệu không đổi theo thời gian (tên dịch vụ, mã phiếu,
    -- hạn bảo hành đã cam kết với khách).
    `service_name`    VARCHAR(150)  NOT NULL,
    `work_order_code` VARCHAR(50)   NOT NULL,
    `warranty_months` INT           NOT NULL,
    `issued_at`       DATETIME(6)   NOT NULL,
    `expires_at`      DATETIME(6)   NOT NULL,

    -- KHÔNG có cột trạng thái: trạng thái ACTIVE/EXPIRED được suy ra từ
    -- `expires_at` mỗi lần đọc (không có job quét đêm cập nhật). Lưu cột
    -- riêng sẽ lệch với trạng thái thật và làm bộ lọc theo trạng thái sai.

    `created_at`      DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_warranty_service_line` (`service_line_id`),
    KEY `idx_warranty_customer` (`customer_id`, `issued_at`),
    KEY `idx_warranty_work_order` (`work_order_id`),
    KEY `idx_warranty_vehicle` (`vehicle_id`),
    KEY `idx_warranty_expires_at` (`expires_at`),
    -- FK nội bộ tới dòng dịch vụ. Đây là đường xoá DUY NHẤT của bảng này:
    -- xoá báo giá → cascade xoá dòng dịch vụ → cascade xoá phiếu bảo hành sinh
    -- ra từ dòng đó. Không cần FK tới work_orders vì xoá work_orders đã
    -- cascade qua estimates → work_order_services → bảng này.
    CONSTRAINT `fk_warranty_service_line`
        FOREIGN KEY (`service_line_id`) REFERENCES `work_order_services` (`id`) ON DELETE CASCADE,
    CONSTRAINT `chk_warranty_months` CHECK (`warranty_months` > 0)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;