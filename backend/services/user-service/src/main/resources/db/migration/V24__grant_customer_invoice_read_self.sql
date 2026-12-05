-- Grant customers read access to their OWN invoices only.
--
-- GLOBAL_RULES §7: every change creates a new migration, never edit an applied one.
--
-- Background:
-- V15 seeded INVOICE_READ / INVOICE_WRITE / PAYMENT_* and granted INVOICE_READ to
-- ADMIN, MANAGER and CASHIER only. CUSTOMER never had it, so
-- `GET /api/invoices/me` (the customer's invoice history on /profile) returned
-- 403 and the customer could not see any invoice at all.
--
-- Granting plain INVOICE_READ to CUSTOMER is NOT an option: the same authority
-- also opens `GET /api/invoices`, which lists every invoice in the shop.
--
-- So this migration introduces a separate, self-scoped authority:
--
--   INVOICE_READ_SELF → GET /api/invoices/me       (own invoice history)
--                       GET /api/invoices/me/{id}  (own invoice detail)
--
-- The backend enforces ownership by resolving the caller's account to a
-- customer profile and comparing it with `invoices.customer_id`; a mismatch
-- yields 404 (not 403) so the existence of someone else's invoice is not
-- disclosed.
--
-- Permission ID sits outside the ranges already used by earlier migrations:
-- 076-080 = billing, 081-083 = notification, 091-097 = news, 0a1-0a2 = work
-- order feedback, 0b1 = report.

INSERT INTO permissions (id, name, display_name, description)
SELECT seed.id, seed.name, seed.display_name, seed.description
FROM (
    SELECT '30000000-0000-0000-0000-0000000000c1' AS id,
           'INVOICE_READ_SELF' AS name,
           'Read own invoices' AS display_name,
           'Read invoices and invoice details belonging to the customer profile of the signed-in account' AS description
) AS seed
WHERE NOT EXISTS (SELECT 1 FROM permissions existing WHERE existing.name = seed.name);

-- CUSTOMER may read their own invoices. Deliberately NOT INVOICE_READ:
-- that authority opens the shop-wide invoice list.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name = 'INVOICE_READ_SELF'
WHERE r.name = 'CUSTOMER'
  AND r.deleted_at IS NULL
  AND p.deleted_at IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions existing
      WHERE existing.role_id = r.id AND existing.permission_id = p.id
  );
