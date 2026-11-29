-- Permissions cho xoá phiếu sửa chữa và báo giá.
--
-- WORK_ORDER_DELETE → xoá phiếu sửa chữa (chỉ khi phiếu chưa bắt đầu sửa xe)
-- ESTIMATE_DELETE   → xoá báo giá (chủ yếu là báo giá bổ sung gửi nhầm)
--
-- ADMIN, MANAGER và SERVICE_ADVISOR đều nhận cả hai quyền: tư vấn viên là
-- người trực tiếp tạo phiếu và báo giá nên cần dọn bản ghi nhầm mà không
-- phải nhờ quản lý. MECHANIC không nhận vì không phải người tạo phiếu.

INSERT INTO permissions (id, name, display_name, description)
SELECT seed.id, seed.name, seed.display_name, seed.display_name
FROM (
    SELECT '30000000-0000-0000-0000-0000000000a5' AS id,
           'WORK_ORDER_DELETE' AS name, 'Delete work orders' AS display_name
    UNION ALL SELECT '30000000-0000-0000-0000-0000000000a6',
           'ESTIMATE_DELETE', 'Delete estimates'
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM permissions existing WHERE existing.name = seed.name);

-- ADMIN, MANAGER và SERVICE_ADVISOR có thể xoá phiếu và báo giá.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN ('WORK_ORDER_DELETE', 'ESTIMATE_DELETE')
WHERE r.name IN ('ADMIN', 'MANAGER', 'SERVICE_ADVISOR')
  AND r.deleted_at IS NULL
  AND p.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions existing
      WHERE existing.role_id = r.id AND existing.permission_id = p.id
  );
