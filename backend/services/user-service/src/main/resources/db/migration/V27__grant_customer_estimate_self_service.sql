-- Customer self-service permissions for estimate review and approval.
-- These permissions are scoped by work-order ownership in work-order-service.
INSERT INTO permissions (id, name, display_name, description)
SELECT seed.id, seed.name, seed.display_name, seed.description
FROM (
    SELECT '30000000-0000-0000-0000-0000000000d1' AS id,
           'ESTIMATE_READ_SELF' AS name,
           'Read own estimates' AS display_name,
           'Read estimates belonging to the signed-in customer' AS description
    UNION ALL
    SELECT '30000000-0000-0000-0000-0000000000d2',
           'ESTIMATE_DECISION_SELF',
           'Decide own estimates',
           'Approve or reject estimate items belonging to the signed-in customer'
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM permissions existing WHERE existing.name = seed.name);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN ('ESTIMATE_READ_SELF', 'ESTIMATE_DECISION_SELF')
WHERE r.name = 'CUSTOMER'
  AND r.deleted_at IS NULL
  AND p.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions existing
      WHERE existing.role_id = r.id AND existing.permission_id = p.id
  );
