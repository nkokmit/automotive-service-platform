-- Thêm snapshot hạn bảo hành vào dòng dịch vụ của Work Order.
--
-- Bối cảnh: hạn bảo hành do `inventory-service` sở hữu (`services.warranty_months`).
-- Khi tư vấn viên thêm dịch vụ vào báo giá, hạn bảo hành được chụp lại vào
-- dòng dịch vụ - để khi admin đổi hạn bảo hành của dịch vụ sau này, các
-- phiếu đã tạo vẫn giữ đúng hạn đã cam kết với khách.
--
-- Cột NOT NULL DEFAULT 0: dòng dịch vụ cũ (đã tồn tại trước migration) coi
-- như không có bảo hành → không sinh phiếu bảo hành.
ALTER TABLE `work_order_services`
    ADD COLUMN `warranty_months` INT NOT NULL DEFAULT 0 AFTER `total_price`;

ALTER TABLE `work_order_services`
    ADD CONSTRAINT `chk_wos_warranty_months` CHECK (`warranty_months` >= 0);