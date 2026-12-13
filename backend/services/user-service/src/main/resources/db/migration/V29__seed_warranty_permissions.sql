-- Permissions for the warranty certificate feature.
--
-- GLOBAL_RULES §7: every change creates a new migration, never edit an applied one.
--
-- Two separate authorities, mirroring the INVOICE_READ / INVOICE_READ_SELF
-- split (see V24):
--
--   WARRANTY_READ_SELF → GET /api/warranty-certificates/me
--                        (the signed-in customer's own warranty certificates)
--   WARRANTY_READ      → GET /api/warranty-certificates
--                        (the shop-wide list - admin/advisor screens)
--
-- Granting plain WARRANTY_READ to CUSTOMER is NOT an option: the same
-- authority opens the shop-wide list.
--
-- Permission IDs sit outside the ranges used by earlier migrations:
-- 0a1-0a2 = work order feedback, 0b1 = report, 0c1 = invoice self,
-- 0d1-0d2 = estimate self. This migration uses 0e1-0e2.

INSERT INTO permissions (id, name, display_name, description)
SELECT seed.id, seed.name, seed.display_name, seed.description
FROM (
    SELECT '30000000-0000-0000-0000-0000000000e1' AS id,
           'WARRANTY_READ_SELF' AS name,
           'Read own warranty certificates' AS display_name,
           'Read warranty certificates belonging to the customer profile of the signed-in account' AS description
    UNION ALL
    SELECT '30000000-0000-0000-0000-0000000000e2',
           'WARRANTY_READ',
           'Read warranty certificates',
           'Read the shop-wide list of warranty certificates'
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM permissions existing WHERE existing.name = seed.name);

-- CUSTOMER may read their own warranty certificates only.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name = 'WARRANTY_READ_SELF'
WHERE r.name = 'CUSTOMER'
  AND r.deleted_at IS NULL
  AND p.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions existing
      WHERE existing.role_id = r.id AND existing.permission_id = p.id
  );

-- ADMIN, MANAGER and SERVICE_ADVISOR may read the shop-wide list: advisors
-- need it when a customer comes back about a warranty claim.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name = 'WARRANTY_READ'
WHERE r.name IN ('ADMIN', 'MANAGER', 'SERVICE_ADVISOR')
  AND r.deleted_at IS NULL
  AND p.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions existing
      WHERE existing.role_id = r.id AND existing.permission_id = p.id
  );