-- Permissions cho tư vấn viên (SERVICE_ADVISOR) hoàn thành phiếu sửa chữa thay
-- kỹ thuật viên.
--
-- WORK_ORDER_COMPLETE_FORCE   → hoàn thành phiếu sửa chữa khi các hạng mục
--                                dịch vụ chưa được kỹ thuật viên bấm "Hoàn thành"
-- SERVICE_LINE_COMPLETE_FORCE → đánh dấu hoàn thành một hạng mục dịch vụ thay
--                                kỹ thuật viên được phân công
--
-- ADMIN, MANAGER và SERVICE_ADVISOR đều nhận cả hai quyền. MECHANIC không
-- được nhận: kỹ thuật viên chỉ hoàn thành hạng mục của chính mình.

INSERT INTO permissions (id, name, display_name, description)
SELECT seed.id, seed.name, seed.display_name, seed.display_name
FROM (
    SELECT '30000000-0000-0000-0000-0000000000a3' AS id,
           'WORK_ORDER_COMPLETE_FORCE' AS name,
           'Complete work orders on behalf of technicians' AS display_name
    UNION ALL SELECT '30000000-0000-0000-0000-0000000000a4',
           'SERVICE_LINE_COMPLETE_FORCE', 'Complete service lines on behalf of technicians'
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM permissions existing WHERE existing.name = seed.name);

-- ADMIN, MANAGER và SERVICE_ADVISOR có thể hoàn thành hộ kỹ thuật viên.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN (
    'WORK_ORDER_COMPLETE_FORCE', 'SERVICE_LINE_COMPLETE_FORCE'
)
WHERE r.name IN ('ADMIN', 'MANAGER', 'SERVICE_ADVISOR')
  AND r.deleted_at IS NULL
  AND p.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions existing
      WHERE existing.role_id = r.id AND existing.permission_id = p.id
  );
