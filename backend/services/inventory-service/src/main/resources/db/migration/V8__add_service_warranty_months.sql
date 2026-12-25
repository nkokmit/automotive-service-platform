-- Thêm hạn bảo hành (tháng) cho dịch vụ.
--
-- Bối cảnh: frontend đã hiển thị "Bảo hành N tháng" cho từng dịch vụ
-- (frontend/src/data/catalogTypes.ts - `warrantyMonths`) nhưng backend không
-- có cột này, nên giá trị bị hard-code 3 tháng cho mọi dịch vụ
-- (frontend/src/data/catalog.tsx - `mapService`).
--
-- `work-order-service` đọc cột này qua API nội bộ
-- (`GET /internal/services/{id}`) để snapshot hạn bảo hành vào dòng dịch vụ
-- của Work Order, rồi sinh phiếu bảo hành khi phiếu hoàn thành.
--
-- 0 = không bảo hành (mặc định) → không sinh phiếu bảo hành.
-- Cột đã được thêm bởi lần chạy trước (Flyway ghi failed ở bước constraint).
-- MySQL 9 không hỗ trợ ADD CONSTRAINT IF NOT EXISTS, nên dùng MODIFY idempotent.
ALTER TABLE `services`
    MODIFY COLUMN `warranty_months` INT NOT NULL DEFAULT 0 AFTER `base_labor_price`;