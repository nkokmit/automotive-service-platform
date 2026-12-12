-- Đánh giá theo TỪNG dịch vụ trong một phiếu sửa chữa.
--
-- Trước đây khách chỉ đánh giá được cả phiếu (1 sao + 1 nhận xét). Hệ quả là
-- thống kê "theo dịch vụ" phải suy điểm chung của phiếu cho mọi dòng dịch vụ đã
-- hoàn thành - một khách chê dịch vụ A cũng kéo điểm dịch vụ B xuống.
--
-- Bảng này cho phép chấm riêng từng dòng, KHÔNG thay thế đánh giá tổng
-- (`work_order_feedback.rating` vẫn là điểm chung của cả phiếu):
--   - khách có thể chỉ chấm tổng, không chấm từng dịch vụ;
--   - khách có thể vừa chấm tổng vừa chấm từng dịch vụ;
--   - mỗi dòng dịch vụ chỉ được chấm một lần cho mỗi đánh giá của phiếu.
--
-- service_id được snapshot từ work_order_service_lines tại thời điểm chấm để
-- thống kê theo dịch vụ không phụ thuộc vào việc dòng có còn bị sửa hay không.
CREATE TABLE `work_order_service_feedback` (
    `id`               VARCHAR(36) NOT NULL,
    `feedback_id`      VARCHAR(36) NOT NULL,
    `service_line_id`  VARCHAR(36) NOT NULL,
    `service_id`       VARCHAR(36) NOT NULL,
    `rating`           INT         NOT NULL,
    `created_at`       DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_service_feedback_line` (`feedback_id`, `service_line_id`),
    KEY `idx_service_feedback_service` (`service_id`),
    CONSTRAINT `fk_service_feedback_feedback`
        FOREIGN KEY (`feedback_id`) REFERENCES `work_order_feedback` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_service_feedback_service_line`
        FOREIGN KEY (`service_line_id`) REFERENCES `work_order_services` (`id`) ON DELETE CASCADE,
    CONSTRAINT `chk_service_feedback_rating` CHECK (`rating` BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
