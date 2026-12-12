-- Local development only: 3 clearly labelled demo reviews per active service.
-- Re-runnable; creates separate CLOSED orders without changing existing feedback.
-- Run against work_order_service on a local database with inventory_service present.
SET NAMES utf8mb4;
START TRANSACTION;
CREATE TEMPORARY TABLE review_demo_template AS
SELECT w.customer_id, w.vehicle_id, w.advisor_id
FROM work_orders w JOIN work_order_feedback f ON f.work_order_id = w.id
WHERE w.status = 'CLOSED'
ORDER BY f.created_at DESC LIMIT 1;
CREATE TEMPORARY TABLE review_demo_rows AS
SELECT s.id AS service_id, s.name AS service_name, s.duration_minutes,
       s.required_techs, s.base_labor_price, n.number,
       CONCAT('DEMO-RV-', LEFT(REPLACE(s.id, '-', ''), 12), '-', n.number) AS demo_code,
       UUID() AS order_id, UUID() AS booking_id, UUID() AS estimate_id,
       UUID() AS line_id, UUID() AS feedback_id
FROM inventory_service.services s
CROSS JOIN (SELECT 1 AS number UNION ALL SELECT 2 UNION ALL SELECT 3) n
WHERE s.is_active = 1
AND NOT EXISTS (
    SELECT 1 FROM work_orders w
    WHERE w.code = CONCAT('DEMO-RV-', LEFT(REPLACE(s.id, '-', ''), 12), '-', n.number) COLLATE utf8mb4_unicode_ci
);
INSERT INTO work_orders
(id, code, booking_id, customer_id, vehicle_id, advisor_id, status, odometer_in,
 vehicle_condition, customer_note, created_at, updated_at)
SELECT r.order_id, r.demo_code, r.booking_id, t.customer_id, t.vehicle_id,
       t.advisor_id, 'CLOSED', 50000, '[DEMO] Phiếu minh họa đánh giá dịch vụ',
       '[DEMO] Dữ liệu phát triển, không phải giao dịch khách hàng thực tế',
       DATE_SUB(UTC_TIMESTAMP(), INTERVAL r.number DAY), UTC_TIMESTAMP()
FROM review_demo_rows r CROSS JOIN review_demo_template t;
INSERT INTO estimates
(id, code, work_order_id, type, status, total_labor_amount, total_parts_amount,
 total_amount, created_by, created_at, updated_at)
SELECT r.estimate_id, CONCAT(r.demo_code, '-EST'), r.order_id, 'INITIAL', 'APPROVED',
       r.base_labor_price, 0, r.base_labor_price, t.advisor_id,
       DATE_SUB(UTC_TIMESTAMP(), INTERVAL r.number DAY), UTC_TIMESTAMP()
FROM review_demo_rows r CROSS JOIN review_demo_template t;
INSERT INTO work_order_services
(id, estimate_id, service_id, snapshot_name, duration_minutes, required_techs,
 unit_price, total_price, status, completed_at, created_at, updated_at)
SELECT r.line_id, r.estimate_id, r.service_id, r.service_name, r.duration_minutes,
       r.required_techs, r.base_labor_price, r.base_labor_price, 'COMPLETED',
       DATE_SUB(UTC_TIMESTAMP(), INTERVAL r.number DAY),
       DATE_SUB(UTC_TIMESTAMP(), INTERVAL r.number DAY), UTC_TIMESTAMP()
FROM review_demo_rows r CROSS JOIN review_demo_template t;
INSERT INTO work_order_feedback
(id, work_order_id, customer_id, rating, comment_text, created_at, updated_at)
SELECT r.feedback_id, r.order_id, t.customer_id,
       CASE r.number WHEN 2 THEN 4 ELSE 5 END,
       CASE r.number
           WHEN 1 THEN '[DEMO] Kỹ thuật viên tư vấn rõ ràng, thực hiện cẩn thận và giao xe đúng hẹn.'
           WHEN 2 THEN '[DEMO] Dịch vụ tốt, chi phí được báo trước. Thời gian chờ hơi lâu vào cuối tuần.'
           ELSE '[DEMO] Xe hoạt động ổn định sau khi làm dịch vụ, nhân viên hướng dẫn bảo dưỡng đầy đủ.'
       END,
       DATE_SUB(UTC_TIMESTAMP(), INTERVAL r.number DAY), UTC_TIMESTAMP()
FROM review_demo_rows r CROSS JOIN review_demo_template t;
SELECT COUNT(*) AS added_demo_reviews FROM review_demo_rows r
CROSS JOIN review_demo_template t;
DROP TEMPORARY TABLE review_demo_rows;
DROP TEMPORARY TABLE review_demo_template;
COMMIT;
