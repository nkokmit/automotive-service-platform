-- Cho tư vấn viên (SERVICE_ADVISOR) cập nhật bảng giá dịch vụ ngay tại phiếu
-- sửa chữa.
--
-- BỐI CẢNH NGHIỆP VỤ
-- Dịch vụ có 3 tầng giá: EXACT (hãng + dòng xe) → BRAND (hãng, model = ALL)
-- → BASE (base_labor_price của dịch vụ). Khi xe đang sửa chưa có giá riêng,
-- phiếu rơi về BASE. Trước đây tư vấn viên phải rời phiếu, sang
-- "Dịch vụ → tab Giá theo xe", lưu, rồi quay lại chọn lại dịch vụ - vừa mất
-- bước vừa mất ngữ cảnh phiếu (màn chi tiết phiếu là modal, đổi route là
-- unmount toàn bộ state). Nay khối "Lưu giá vào bảng giá dịch vụ" trong panel
-- thêm dịch vụ gọi trực tiếp PUT /api/services/{id}/pricings.
--
-- VÌ SAO LÀ SERVICE_WRITE (không phải quyền hẹp riêng)
-- Quyết định của chủ dự án: dùng lại SERVICE_WRITE thay vì tạo permission hẹp
-- SERVICE_PRICING_WRITE. Hệ quả cần biết: quyền này KHÔNG chỉ mở endpoint
-- /pricings mà mở toàn bộ ServiceController ghi (tạo/sửa/xoá dịch vụ, nhóm
-- dịch vụ, BOM phụ tùng). Nếu sau này cần siết lại, hãy tách permission hẹp
-- và thu hồi dòng role_permissions dưới đây.
--
-- Chỉ SERVICE_ADVISOR nhận trong migration này. ADMIN và MANAGER đã có
-- SERVICE_WRITE từ V10__seed_inventory_service_permissions.sql; MECHANIC cố ý
-- không nhận (thợ không quản lý giá bán).

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name = 'SERVICE_WRITE'
WHERE r.name = 'SERVICE_ADVISOR'
  AND r.deleted_at IS NULL
  AND p.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions existing
      WHERE existing.role_id = r.id AND existing.permission_id = p.id
  );
