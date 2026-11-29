-- =============================================================================
-- Lịch trình & phân công kỹ thuật viên: ràng buộc cứng.
--
-- 1. `work_order_services.planned_start_at` / `planned_end_at`
--    Khung giờ dự kiến mà dòng dịch vụ chiếm của kỹ thuật viên. Được chốt
--    lúc phân công (copy từ `booking.start_at` + `duration_minutes`), dùng để
--    phát hiện xung đột giờ khi gán trùng thợ cho hai phiếu cùng lúc.
--
-- 2. `work_order_service_line_technicians`
--    Thay thế mô hình "1 dòng = 1 thợ" (`assigned_tech_id`) bằng "1 dòng = N
--    thợ", khớp với `required_techs` của dịch vụ. `assigned_tech_id` được giữ
--    lại làm "thợ chính" (primary) để không phá vỡ mã cũ.
--
-- 3. `work_order_service_line_technicians` là nguồn sự thật cho việc kiểm
--    tra xung đột; `assigned_tech_id` vẫn được đồng bộ để các màn hình cũ
--    (danh sách "Việc của tôi", lọc theo `assignedTechId`) hoạt động đúng.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Khung giờ dự kiến của dòng dịch vụ
-- -----------------------------------------------------------------------------
ALTER TABLE `work_order_services`
    ADD COLUMN `planned_start_at` DATETIME NULL COMMENT 'UTC instant; khung giờ dự kiến khi phân công',
    ADD COLUMN `planned_end_at` DATETIME NULL COMMENT 'UTC instant; khung giờ dự kiến khi phân công',
    ADD KEY `idx_wos_planned_window` (`planned_start_at`, `planned_end_at`),
    ADD KEY `idx_wos_assigned_tech_planned` (`assigned_tech_id`, `planned_start_at`);

-- -----------------------------------------------------------------------------
-- 2. Danh sách kỹ thuật viên được phân công cho dòng dịch vụ
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `work_order_service_line_technicians` (
    `service_line_id` VARCHAR(36) NOT NULL,
    `staff_id`        VARCHAR(36) NOT NULL,
    `is_primary`      BOOLEAN      NOT NULL DEFAULT FALSE,
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`service_line_id`, `staff_id`),
    KEY `idx_woslt_staff` (`staff_id`),
    CONSTRAINT `fk_woslt_service_line`
        FOREIGN KEY (`service_line_id`) REFERENCES `work_order_services` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 3. Backfill từ `assigned_tech_id` (dữ liệu cũ)
-- -----------------------------------------------------------------------------
-- Mọi dòng đang có thợ được gán sẽ trở thành 1 dòng trong bảng con, với thợ
-- đó là "thợ chính". Dòng `assigned_tech_id` trùng thì bỏ qua (idempotent).
INSERT INTO `work_order_service_line_technicians` (`service_line_id`, `staff_id`, `is_primary`)
SELECT wos.id, wos.assigned_tech_id, TRUE
  FROM `work_order_services` wos
 WHERE wos.assigned_tech_id IS NOT NULL
ON DUPLICATE KEY UPDATE
    `is_primary` = VALUES(`is_primary`);
