-- =============================================================================
-- Seed du lieu demo cho module PHI EU SU A CHUA (work-order-service)
--
-- Muc dich: tao san cac phieu o NHIEU trang thai de kiem thu duoc day du
-- vong doi nghiep vu ma khong phai nghi nhap tay tung buoc:
--
--   1. WO-DEMO-0001  CREATED          -> XOA PHIEU          (nut "Xoa phieu")
--   2. WO-DEMO-0002  DIAGNOSING       -> Tao bao gia ban dau, XOA PHIEU
--   3. WO-DEMO-0003  PENDING_APPROVAL -> XOA PHIEU
--   4. WO-DEMO-0004  IN_PROGRESS      -> Tao bao gia bo sung, HOA THANH THAY THO
--   5. WO-DEMO-0005  IN_PROGRESS      -> co bao gia ban dau + bao gia bo sung
--                                             (kiem tra thu tu bao gia)
--
-- Ma phieu dung dinh dang MOI (WO-YYYYMMDD-####) de kiem tra quy luat sinh ma.
-- Script IDEMPOTENT: chay lai nhieu lan khong sinh ban ghi trung.
--
-- Cach dung:
--   docker exec -i <mysql-container> mysql -uroot -p<password> \
--     < scripts/seed-work-order-demo.sql
-- =============================================================================

USE work_order_service;

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 0. DON DECH CU (neu chay lai nhieu lan)
-- -----------------------------------------------------------------------------
-- Dung dinh danh co dinh (90000000-...) de don dep chinh xac, khong phu thuoc
-- vao ma phieu - ma phieu doi theo ngay nen khong dua vao dieu kien LIKE.
--
-- Thu tu xoa: phu tung -> dich vu -> bao gia -> lich hen -> phieu.
-- (Lich hen phai xoa truoc phieu vi `work_orders.booking_id` co FK sang
--  `bookings`; dong thoi `bookings.work_order_id` tro nguoc ve phieu.)
DELETE p FROM work_order_parts p
  JOIN estimates e ON e.id = p.estimate_id
  JOIN work_orders w ON w.id = e.work_order_id
 WHERE w.id LIKE '90000000-0000-0000-0000-%';

DELETE s FROM work_order_services s
  JOIN estimates e ON e.id = s.estimate_id
  JOIN work_orders w ON w.id = e.work_order_id
 WHERE w.id LIKE '90000000-0000-0000-0000-%';

DELETE e FROM estimates e
  JOIN work_orders w ON w.id = e.work_order_id
 WHERE w.id LIKE '90000000-0000-0000-0000-%';

DELETE FROM work_order_status_history WHERE work_order_id IN (
    SELECT id FROM work_orders WHERE id LIKE '90000000-0000-0000-0000-%'
);

-- Vo lien ket truoc khi xoa phieu va lich hen.
UPDATE booking_service.bookings SET work_order_id = NULL
 WHERE id LIKE '90000000-0000-0000-0000-%';

DELETE FROM work_orders WHERE id LIKE '90000000-0000-0000-0000-%';

DELETE FROM booking_service.bookings WHERE id LIKE '90000000-0000-0000-0000-%';

-- -----------------------------------------------------------------------------
-- 1. BANG TAM: THAM SO DUNG
-- -----------------------------------------------------------------------------
-- Cac id ben duoi lay tu DB hien tai (customer_vehicle_service / inventory_service).
-- Neu chay tren moi truong khac, thay bang id tuong ung.
DROP TEMPORARY TABLE IF EXISTS tmp_demo_refs;
CREATE TEMPORARY TABLE tmp_demo_refs (
    role_key      VARCHAR(40)  NOT NULL,
    id            VARCHAR(36)  NOT NULL,
    name          VARCHAR(150) NOT NULL,
    unit_price    DECIMAL(12,2) NOT NULL,
    duration_min  INT          NOT NULL,
    required_techs INT         NOT NULL,
    PRIMARY KEY (role_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Khach hang + xe (customer_vehicle_service)
INSERT INTO tmp_demo_refs (role_key, id, name, unit_price, duration_min, required_techs) VALUES
 ('CUSTOMER','218cc1fc-932b-4149-a1a5-f2c9b83e7e1a','Khach hang demo',0,0,0),
 ('VEHICLE','d972076f-9d7c-4ad9-b2dd-674d29234e01','Xe demo',0,0,0);

-- Dich vu (inventory_service.services)
INSERT INTO tmp_demo_refs (role_key, id, name, unit_price, duration_min, required_techs) VALUES
 ('SVC_OIL','a4209aa3-99ff-4b8c-b894-b4b147831028','Thay loc dau & vong quay',500000.00,60,1),
 ('SVC_BRAKE','9b4acc54-4980-4bb4-9fee-6ecc0a9f5264','Thay dia phanh & mop phanh',1400000.00,120,2),
 ('SVC_AC','cebd9401-8eb1-46f5-bdc6-3e639b1d7248','Bao duong dieu hoa',650000.00,60,1);

-- -----------------------------------------------------------------------------
-- 2. TAO 5 LICH HEN (booking) TRONG booking_service
-- -----------------------------------------------------------------------------
-- Work Order luon tro ve 1 lich hen. Muon mo man hinh chi tiet phieu (hien
-- ten khach, bien so, thong tin xe) thi booking-service phai tra duoc ban ghi
-- do - nen script nay tao ca booking thật, trang thai CHECKED_IN (da nhan
-- xe), roi lien ket nguoc lai qua `work_order_id`.
--
-- Lich hen dat trong 5 ngay qua de khong anh huong bao cao lich hen sap toi.
DROP TEMPORARY TABLE IF EXISTS tmp_demo_bookings;
CREATE TEMPORARY TABLE tmp_demo_bookings (
    idx         INT          NOT NULL,
    id          VARCHAR(36)  NOT NULL,
    work_order_id VARCHAR(36) NOT NULL,
    customer_id VARCHAR(36)  NOT NULL,
    vehicle_id  VARCHAR(36)  NOT NULL,
    plate       VARCHAR(20)  NOT NULL,
    PRIMARY KEY (idx)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO tmp_demo_bookings (idx, id, work_order_id, customer_id, vehicle_id, plate) VALUES
 (1,'90000000-0000-0000-0000-0000000000b1','90000000-0000-0000-0000-000000000001',
     '218cc1fc-932b-4149-a1a5-f2c9b83e7e1a','d972076f-9d7c-4ad9-b2dd-674d29234e01','30A12345'),
 (2,'90000000-0000-0000-0000-0000000000b2','90000000-0000-0000-0000-000000000002',
     '218cc1fc-932b-4149-a1a5-f2c9b83e7e1a','d972076f-9d7c-4ad9-b2dd-674d29234e01','30A12345'),
 (3,'90000000-0000-0000-0000-0000000000b3','90000000-0000-0000-0000-000000000003',
     '218cc1fc-932b-4149-a1a5-f2c9b83e7e1a','d972076f-9d7c-4ad9-b2dd-674d29234e01','30A12345'),
 (4,'90000000-0000-0000-0000-0000000000b4','90000000-0000-0000-0000-000000000004',
     '218cc1fc-932b-4149-a1a5-f2c9b83e7e1a','d972076f-9d7c-4ad9-b2dd-674d29234e01','30A12345'),
 (5,'90000000-0000-0000-0000-0000000000b5','90000000-0000-0000-0000-000000000005',
     '218cc1fc-932b-4149-a1a5-f2c9b83e7e1a','d972076f-9d7c-4ad9-b2dd-674d29234e01','30A12345');

-- Xoa lich hen cu (neu chay lai nhieu lan). Phai xoa truoc khi tao Work Order
-- vi `work_orders.booking_id` co FK sang `bookings`.
--
-- Ghi chu: `bookings.id` dung collation mac dinh cua MySQL 9 (utf8mb4_0900)
-- khac voi bang tam (utf8mb4_unicode_ci) - nen ep collation khi so sanh de
-- tranh loi "Illegal mix of collations".
DELETE FROM booking_service.bookings WHERE id COLLATE utf8mb4_unicode_ci IN (
    SELECT id FROM tmp_demo_bookings
);

INSERT INTO booking_service.bookings
    (id, customer_id, vehicle_id, work_order_id, license_plate_snapshot,
     start_at, end_at, status, source, created_by, customer_note,
     created_at, updated_at, checked_in_at)
SELECT
    b.id, b.customer_id, b.vehicle_id, b.work_order_id, b.plate,
    TIMESTAMP(CURDATE(), '09:00:00') - INTERVAL (5 - b.idx) DAY,
    TIMESTAMP(CURDATE(), '11:00:00') - INTERVAL (5 - b.idx) DAY,
    'CHECKED_IN', 'WALK_IN', '10000000-0000-0000-0000-000000000001',
    'Lich hen demo de kiem thu phieu sua chua',
    NOW() - INTERVAL (5 - b.idx) DAY, NOW(),
    TIMESTAMP(CURDATE(), '09:00:00') - INTERVAL (5 - b.idx) DAY
FROM tmp_demo_bookings b;

-- -----------------------------------------------------------------------------
-- 2b. CHUYEN GIO LICH HEN SANG DUNG DUNG MÚI GIỜ XƯỞNG
-- -----------------------------------------------------------------------------
-- `bookings.start_at` là `Instant` (UTC) nhưng `TIMESTAMP(CURDATE(),'09:00:00')`
-- sinh ra 09:00 theo giờ **của máy chủ MySQL**. Hai giờ này lệch nhau 7 giờ
-- (Asia/Ho_Chi_Minh) → booking rơi ra ngoài ca làm việc (CA-FULL 08:00-17:00,
-- CA-TOI 17:00-21:00) → màn hình "phân công thợ" báo mọi người "ngoài ca".
--
-- Sửa: trừ 7 giờ để 09:00 giờ Việt Nam thành 02:00 UTC. Dùng biến
-- `SCHEDULE_OFFSET_HOURS` để không hard-code nếu sau này đổi múi giờ.
SET @SCHEDULE_OFFSET_HOURS := 7;

UPDATE booking_service.bookings
   SET start_at       = start_at       - INTERVAL @SCHEDULE_OFFSET_HOURS HOUR,
       end_at         = end_at         - INTERVAL @SCHEDULE_OFFSET_HOURS HOUR,
       checked_in_at  = checked_in_at  - INTERVAL @SCHEDULE_OFFSET_HOURS HOUR
 WHERE id COLLATE utf8mb4_unicode_ci IN (
       SELECT id FROM tmp_demo_bookings
 );

-- -----------------------------------------------------------------------------
-- 3. TAO 5 PHIEU SU A CHUA
-- -----------------------------------------------------------------------------
-- Ma phieu theo dinh dang moi: WO-<yyyyMMdd>-<seq 4 so>
-- seq bat dau tu 9000 de khong trung voi phieu thuong ngay.
DROP TEMPORARY TABLE IF EXISTS tmp_demo_work_orders;
CREATE TEMPORARY TABLE tmp_demo_work_orders (
    idx          INT          NOT NULL,
    id           VARCHAR(36)  NOT NULL,
    code         VARCHAR(50)  NOT NULL,
    booking_id   VARCHAR(36)  NOT NULL,
    advisor_id   VARCHAR(36)  NOT NULL,
    status       VARCHAR(30)  NOT NULL,
    odometer_in  INT          NOT NULL,
    note         VARCHAR(500) NOT NULL,
    PRIMARY KEY (idx)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO tmp_demo_work_orders
    (idx, id, code, booking_id, advisor_id, status, odometer_in, note)
VALUES
 (1,'90000000-0000-0000-0000-000000000001',
     CONCAT('WO-', DATE_FORMAT(CURDATE(), '%Y%m%d'), '-9001'),
     '90000000-0000-0000-0000-0000000000b1',
     '10000000-0000-0000-0000-000000000001','CREATED',45000,
     'Phieu moi tao - dung de thu XOA PHIEU'),
 (2,'90000000-0000-0000-0000-000000000002',
     CONCAT('WO-', DATE_FORMAT(CURDATE(), '%Y%m%d'), '-9002'),
     '90000000-0000-0000-0000-0000000000b2',
     '10000000-0000-0000-0000-000000000001','DIAGNOSING',45100,
     'Dang chan doan - tao bao gia ban dau roi thu XOA PHIEU'),
 (3,'90000000-0000-0000-0000-000000000003',
     CONCAT('WO-', DATE_FORMAT(CURDATE(), '%Y%m%d'), '-9003'),
     '90000000-0000-0000-0000-0000000000b3',
     '10000000-0000-0000-0000-000000000001','PENDING_APPROVAL',45200,
     'Cho duyet bao gia - thu XOA PHIEU'),
 (4,'90000000-0000-0000-0000-000000000004',
     CONCAT('WO-', DATE_FORMAT(CURDATE(), '%Y%m%d'), '-9004'),
     '90000000-0000-0000-0000-0000000000b4',
     '10000000-0000-0000-0000-000000000001','IN_PROGRESS',45300,
     'Dang sua xe - thu TAO BAO GIA BO SUNG va HOA THANH THAY THO'),
 (5,'90000000-0000-0000-0000-000000000005',
     CONCAT('WO-', DATE_FORMAT(CURDATE(), '%Y%m%d'), '-9005'),
     '90000000-0000-0000-0000-0000000000b5',
     '10000000-0000-0000-0000-000000000001','IN_PROGRESS',45400,
     'Dang sua xe - co bao gia ban dau + bao gia bo sung (kiem tra thu tu bao gia)');

INSERT INTO work_orders
    (id, code, booking_id, customer_id, vehicle_id, advisor_id, status,
     odometer_in, vehicle_condition, customer_note, created_at, updated_at)
SELECT
    wo.id, wo.code, wo.booking_id,
    -- Customer/vehicle demo: xem phan "BANG TAM: THAM SO DUNG" o tren.
    '218cc1fc-932b-4149-a1a5-f2c9b83e7e1a',
    'd972076f-9d7c-4ad9-b2dd-674d29234e01',
    wo.advisor_id, wo.status,
    wo.odometer_in, 'Xe vao xuong binh thuong', wo.note,
    NOW(), NOW()
FROM tmp_demo_work_orders wo
ON DUPLICATE KEY UPDATE
    status      = VALUES(status),
    odometer_in = VALUES(odometer_in),
    customer_note = VALUES(customer_note);

-- -----------------------------------------------------------------------------
-- 3. TAO BAO GIA + HANG MUC
-- -----------------------------------------------------------------------------
-- Phieu 2 (DIAGNOSING): 1 bao gia ban dau DRAFT -> nut "Tao bao gia bo sung"
--   khong dung (chi IN_PROGRESS moi tao duoc bo sung) nhung se thu tao bao gia
--   ban dau de kiem tra loi tao bao gia.
-- Phieu 3 (PENDING_APPROVAL): bao gia ban dau da gui duyet.
-- Phieu 4 (IN_PROGRESS): bao gia ban dau da duyet, san de tao bao gia BO SUNG.
-- Phieu 5 (IN_PROGRESS): bao gia ban dau + bao gia bo sung da co -> kiem tra
--   thu tu hien thi (báo giá bổ sung phải đứng trước).
DROP TEMPORARY TABLE IF EXISTS tmp_demo_estimates;
CREATE TEMPORARY TABLE tmp_demo_estimates (
    idx         INT          NOT NULL,
    id          VARCHAR(36)  NOT NULL,
    code        VARCHAR(50)  NOT NULL,
    work_order_id VARCHAR(36) NOT NULL,
    type        VARCHAR(20)  NOT NULL,
    status      VARCHAR(20)  NOT NULL,
    created_at  DATETIME     NOT NULL,
    PRIMARY KEY (idx)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO tmp_demo_estimates (idx, id, code, work_order_id, type, status, created_at) VALUES
 (1,'91000000-0000-0000-0000-000000000001',
     CONCAT('EST-', DATE_FORMAT(CURDATE(), '%Y%m%d'), '-9001'),
     '90000000-0000-0000-0000-000000000002','INITIAL','DRAFT', NOW()),
 (2,'91000000-0000-0000-0000-000000000002',
     CONCAT('EST-', DATE_FORMAT(CURDATE(), '%Y%m%d'), '-9002'),
     '90000000-0000-0000-0000-000000000003','INITIAL','PENDING_APPROVAL', NOW()),
 (3,'91000000-0000-0000-0000-000000000003',
     CONCAT('EST-', DATE_FORMAT(CURDATE(), '%Y%m%d'), '-9003'),
     '90000000-0000-0000-0000-000000000004','INITIAL','APPROVED', NOW()),
 (4,'91000000-0000-0000-0000-000000000004',
     CONCAT('EST-', DATE_FORMAT(CURDATE(), '%Y%m%d'), '-9004'),
     '90000000-0000-0000-0000-000000000005','INITIAL','APPROVED', NOW() - INTERVAL 2 HOUR),
 (5,'91000000-0000-0000-0000-000000000005',
     CONCAT('EST-', DATE_FORMAT(CURDATE(), '%Y%m%d'), '-9005'),
     '90000000-0000-0000-0000-000000000005','SUPPLEMENTARY','DRAFT', NOW() - INTERVAL 1 HOUR);

INSERT INTO estimates
    (id, code, work_order_id, type, status,
     total_labor_amount, total_parts_amount, total_amount,
     created_by, created_at, updated_at)
SELECT
    e.id, e.code, e.work_order_id, e.type, e.status,
    0.00, 0.00, 0.00,
    '10000000-0000-0000-0000-000000000001', e.created_at, e.created_at
FROM tmp_demo_estimates e
ON DUPLICATE KEY UPDATE
    status = VALUES(status);

-- -----------------------------------------------------------------------------
-- 4. TAO HANG MUC DICH VU
-- -----------------------------------------------------------------------------
-- Phieu 4: 1 hang muc APPROVED, 1 hang muc PENDING (chua duyet)
--   -> dung thu "HOAN THANH THAY THO": hang muc APPROVED se duoc dong nhat
--      thanh COMPLETED, hang muc PENDING se bi loai (khong tinh tien).
-- Phieu 5: hang muc COMPLETED (thu da lam xong) + 1 PENDING
DROP TEMPORARY TABLE IF EXISTS tmp_demo_services;
CREATE TEMPORARY TABLE tmp_demo_services (
    idx         INT          NOT NULL,
    id          VARCHAR(36)  NOT NULL,
    estimate_id VARCHAR(36)  NOT NULL,
    service_id  VARCHAR(36)  NOT NULL,
    snapshot_name VARCHAR(150) NOT NULL,
    duration_min INT         NOT NULL,
    required_techs INT       NOT NULL,
    unit_price  DECIMAL(12,2) NOT NULL,
    total_price DECIMAL(15,2) NOT NULL,
    status      VARCHAR(20)  NOT NULL,
    PRIMARY KEY (idx)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO tmp_demo_services
    (idx, id, estimate_id, service_id, snapshot_name, duration_min,
     required_techs, unit_price, total_price, status)
VALUES
 -- Phieu 4 - bao gia ban dau
 (1,'92000000-0000-0000-0000-000000000001',
     '91000000-0000-0000-0000-000000000003',
     'a4209aa3-99ff-4b8c-b894-b4b147831028','Thay loc dau & vong quay',60,1,
     500000.00,500000.00,'APPROVED'),
 (2,'92000000-0000-0000-0000-000000000002',
     '91000000-0000-0000-0000-000000000003',
     '9b4acc54-4980-4bb4-9fee-6ecc0a9f5264','Thay dia phanh & mop phanh',120,2,
     1400000.00,1400000.00,'PENDING'),
 -- Phieu 5 - bao gia ban dau (da duyet, hang muc da lam xong)
 (3,'92000000-0000-0000-0000-000000000003',
     '91000000-0000-0000-0000-000000000004',
     'cebd9401-8eb1-46f5-bdc6-3e639b1d7248','Bao duong dieu hoa',60,1,
     650000.00,650000.00,'COMPLETED'),
 -- Phieu 5 - bao gia bo sung (DRAFT, san de them phu tung)
 (4,'92000000-0000-0000-0000-000000000004',
     '91000000-0000-0000-0000-000000000005',
     '9b4acc54-4980-4bb4-9fee-6ecc0a9f5264','Thay dia phanh & mop phanh',120,2,
     1400000.00,1400000.00,'PENDING');

INSERT INTO work_order_services
    (id, estimate_id, service_id, snapshot_name, duration_minutes, required_techs,
     unit_price, total_price, status, assigned_tech_id, created_at, updated_at)
SELECT
    s.id, s.estimate_id, s.service_id, s.snapshot_name, s.duration_min,
    s.required_techs, s.unit_price, s.total_price, s.status,
    NULL, NOW(), NOW()
FROM tmp_demo_services s
ON DUPLICATE KEY UPDATE
    status      = VALUES(status),
    total_price = VALUES(total_price);

-- -----------------------------------------------------------------------------
-- 5. CAP NHAT TONG TIEN BAO GIA
-- -----------------------------------------------------------------------------
-- Ghi chu: MySQL khong ho tro `UPDATE ... FROM`, nen tinh tong o bang tam
-- roi JOIN nguoc lai de gan vao `estimates`.
-- Khong dung `IN (SELECT ... tmp_demo_estimates)` vi MySQL khong cho phep tham
-- chieu cung mot bang tam nhieu lan trong cung cau lenh - loc bang dinh danh
-- co dinh cua báo giá demo thay the.
DROP TEMPORARY TABLE IF EXISTS tmp_demo_totals;
CREATE TEMPORARY TABLE tmp_demo_totals (
    estimate_id VARCHAR(36)   NOT NULL,
    labor       DECIMAL(15,2) NOT NULL,
    parts       DECIMAL(15,2) NOT NULL,
    PRIMARY KEY (estimate_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO tmp_demo_totals (estimate_id, labor, parts)
SELECT items.estimate_id,
       SUM(CASE WHEN items.type = 'SERVICE' THEN items.total_price ELSE 0 END),
       SUM(CASE WHEN items.type = 'PART'    THEN items.total_price ELSE 0 END)
  FROM (
          SELECT s.estimate_id, 'SERVICE' AS type, s.total_price
            FROM work_order_services s
            JOIN estimates e2 ON e2.id = s.estimate_id
           WHERE e2.id LIKE '91000000-0000-0000-0000-%'
          UNION ALL
          SELECT p.estimate_id, 'PART' AS type, p.total_price
            FROM work_order_parts p
            JOIN estimates e3 ON e3.id = p.estimate_id
           WHERE e3.id LIKE '91000000-0000-0000-0000-%'
      ) items
 GROUP BY items.estimate_id;

UPDATE estimates e
  JOIN tmp_demo_totals agg ON agg.estimate_id = e.id
SET e.total_labor_amount = agg.labor,
    e.total_parts_amount = agg.parts,
    e.total_amount       = agg.labor + agg.parts,
    e.updated_at         = NOW();

-- -----------------------------------------------------------------------------
-- 6. KIEM TRA KET QUA
-- -----------------------------------------------------------------------------
SELECT code, status, odometer_in, customer_note
  FROM work_orders
 WHERE id LIKE '90000000-0000-0000-0000-%'
 ORDER BY code;

SELECT e.code, e.type, e.status, e.total_amount,
       (SELECT COUNT(*) FROM work_order_services s WHERE s.estimate_id = e.id) AS so_dich_vu
  FROM estimates e
 WHERE e.id LIKE '91000000-0000-0000-0000-%'
 ORDER BY e.type DESC, e.created_at DESC;

SELECT id, license_plate_snapshot, status, work_order_id
  FROM booking_service.bookings
 WHERE id LIKE '90000000-0000-0000-0000-%'
 ORDER BY id;

DROP TEMPORARY TABLE IF EXISTS tmp_demo_bookings;
DROP TEMPORARY TABLE IF EXISTS tmp_demo_work_orders;
DROP TEMPORARY TABLE IF EXISTS tmp_demo_estimates;
DROP TEMPORARY TABLE IF EXISTS tmp_demo_services;
DROP TEMPORARY TABLE IF EXISTS tmp_demo_totals;
DROP TEMPORARY TABLE IF EXISTS tmp_demo_refs;
