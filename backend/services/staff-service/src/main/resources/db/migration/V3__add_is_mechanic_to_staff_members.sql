-- Đánh dấu nhân viên là kỹ thuật viên (được phép được phân công việc sửa chữa).
--
-- Trước đây `work-order-service` chỉ kiểm tra nhân viên "đang hoạt động" rồi cho
-- phân công, nên tư vấn viên / thu ngân cũng có thể bị gán làm thợ. Cột này là
-- ràng buộc cứng ở phía backend: `work-order-service` sẽ từ chối phân công
-- cho nhân viên có `is_mechanic = FALSE`.
--
-- Backfill: suy ra từ `position` cho các hồ sơ đã có, để dữ liệu cũ không bị
-- "mất quyền" thợ một cách âm thầm. Sau đó admin có thể sửa lại trong UI.
ALTER TABLE `staff_members`
    ADD COLUMN `is_mechanic` BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE `staff_members`
SET `is_mechanic` = TRUE
WHERE `position` IS NOT NULL
  AND (
        UPPER(`position`) LIKE '%MECHANIC%'
     OR UPPER(`position`) LIKE '%TECHNICIAN%'
     OR UPPER(`position`) LIKE '%KY THUAT%'
     OR UPPER(`position`) LIKE '%KYTECH%'
  );

-- Cho phép admin sửa cờ này khi tạo/sửa hồ sơ nhân viên.
