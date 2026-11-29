-- =============================================================================
-- Seed du lieu demo cho LUONG NHAN SU (staff-service)
--
-- Muc dich: tao nhieu nhan vien + nhieu ca lam viec de kiem thu:
--   1. Man hinh "Lich trinh nhan vien" (/admin/staff/:staffId/schedule)
--   2. Man hinh "Bang lich trinh xuong" (/admin/schedule)
--   3. Tra cuu nhan vien dang ranh (/api/staff/availability)
--   4. Phan cong ky thuat vien trong phieu sua chua (/admin/work-orders)
--
-- Script IDEMPOTENT: chay lai nhieu lan khong sinh ban ghi trung.
--
-- Cach dung:
--   docker exec -i <mysql-container> mysql -uroot -p<password> \
--     < scripts/seed-staff-schedule-demo.sql
-- =============================================================================

USE staff_service;

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 0. DON DECH CU
-- -----------------------------------------------------------------------------
-- Tai khoan nguoi dung trong user_service cung bi xoa de lan chay lai khong
-- gap loi "email trung" hay "username trung".
DELETE FROM user_service.user_roles
 WHERE user_id IN (SELECT id FROM user_service.users WHERE id LIKE 'a3000000-%');

DELETE FROM user_service.users WHERE id LIKE 'a3000000-%';

-- Xoa lich trinh lap lai truoc, sau do xoa nhan vien (FK ON DELETE RESTRICT).
DELETE FROM staff_recurring_schedules WHERE staff_id LIKE 'a2000000-%';
DELETE FROM staff_absences            WHERE staff_id LIKE 'a2000000-%';
DELETE FROM staff_schedule_exceptions WHERE staff_id LIKE 'a2000000-%';

DELETE FROM staff_members WHERE id LIKE 'a2000000-%';

-- -----------------------------------------------------------------------------
-- 1. CA LAM VIEC
-- -----------------------------------------------------------------------------
-- `chk_work_shifts_same_day` yeu cau start_time < end_time.
-- CA-2 (Ca chieu) co san nhung dang bi tat -> bat lai cho dung nghiep vu.
INSERT INTO work_shifts (id, code, name, start_time, end_time, is_active, created_at, updated_at)
VALUES
 ('a1000000-0000-0000-0000-000000000001','CA-SANG','Ca sang (08:00-12:00)','08:00:00','12:00:00',TRUE,NOW(),NOW()),
 ('a1000000-0000-0000-0000-000000000002','CA-CHIEU','Ca chieu (13:00-17:00)','13:00:00','17:00:00',TRUE,NOW(),NOW()),
 ('a1000000-0000-0000-0000-000000000003','CA-TOI','Ca toi (17:00-21:00)','17:00:00','21:00:00',TRUE,NOW(),NOW()),
 ('a1000000-0000-0000-0000-000000000004','CA-FULL','Ca hanh (08:00-17:00)','08:00:00','17:00:00',TRUE,NOW(),NOW()),
 ('a1000000-0000-0000-0000-000000000005','CA-NGHIA','Ca nghi dinh duong','09:00:00','18:00:00',FALSE,NOW(),NOW())
ON DUPLICATE KEY UPDATE
    name       = VALUES(name),
    start_time = VALUES(start_time),
    end_time   = VALUES(end_time),
    is_active  = VALUES(is_active);

-- Bat lai "Ca chieu" co san (id goc la cua moi truong nen tim theo code).
UPDATE work_shifts SET is_active = TRUE WHERE code = 'CA-2';

-- -----------------------------------------------------------------------------
-- 2. TAI KHOAN NGUOI DUNG (role MECHANIC) — de dang nhap /admin/work-orders/mine
-- -----------------------------------------------------------------------------
-- Password tat ca la `Admin@123` (BCrypt, giong tai khoan `admin` co san).
INSERT INTO user_service.users (id, username, password, email, full_name, is_active)
VALUES
 ('a3000000-0000-0000-0000-000000000001','kt01','$2a$10$HfBpqLTTBM0DCHSJirRJV.tGduBg/nN5IG7tspi.J3v3pt97nneXC','kt01@autocare.vn','Ky Thuat Vien 01',TRUE),
 ('a3000000-0000-0000-0000-000000000002','kt02','$2a$10$HfBpqLTTBM0DCHSJirRJV.tGduBg/nN5IG7tspi.J3v3pt97nneXC','kt02@autocare.vn','Ky Thuat Vien 02',TRUE),
 ('a3000000-0000-0000-0000-000000000003','kt03','$2a$10$HfBpqLTTBM0DCHSJirRJV.tGduBg/nN5IG7tspi.J3v3pt97nneXC','kt03@autocare.vn','Ky Thuat Vien 03',TRUE),
 ('a3000000-0000-0000-0000-000000000004','kt04','$2a$10$HfBpqLTTBM0DCHSJirRJV.tGduBg/nN5IG7tspi.J3v3pt97nneXC','kt04@autocare.vn','Ky Thuat Vien 04',TRUE),
 ('a3000000-0000-0000-0000-000000000005','kt05','$2a$10$HfBpqLTTBM0DCHSJirRJV.tGduBg/nN5IG7tspi.J3v3pt97nneXC','kt05@autocare.vn','Ky Thuat Vien 05',TRUE),
 ('a3000000-0000-0000-0000-000000000006','kt06','$2a$10$HfBpqLTTBM0DCHSJirRJV.tGduBg/nN5IG7tspi.J3v3pt97nneXC','kt06@autocare.vn','Ky Thuat Vien 06',TRUE),
 ('a3000000-0000-0000-0000-000000000007','kt07','$2a$10$HfBpqLTTBM0DCHSJirRJV.tGduBg/nN5IG7tspi.J3v3pt97nneXC','kt07@autocare.vn','Ky Thuat Vien 07',TRUE),
 ('a3000000-0000-0000-0000-000000000008','tv01','$2a$10$HfBpqLTTBM0DCHSJirRJV.tGduBg/nN5IG7tspi.J3v3pt97nneXC','tv01@autocare.vn','Tu Van Vien 01',TRUE)
ON DUPLICATE KEY UPDATE
    full_name = VALUES(full_name),
    is_active = TRUE;

INSERT INTO user_service.user_roles (user_id, role_id)
SELECT u.id, r.id
  FROM user_service.users u
  JOIN user_service.roles r ON r.name = 'MECHANIC' AND r.deleted_at IS NULL
 WHERE u.id LIKE 'a3000000-%'
   AND u.username LIKE 'kt%'
   AND NOT EXISTS (
        SELECT 1 FROM user_service.user_roles existing
         WHERE existing.user_id = u.id AND existing.role_id = r.id);

INSERT INTO user_service.user_roles (user_id, role_id)
SELECT u.id, r.id
  FROM user_service.users u
  JOIN user_service.roles r ON r.name = 'SERVICE_ADVISOR' AND r.deleted_at IS NULL
 WHERE u.id = 'a3000000-0000-0000-0000-000000000008'
   AND NOT EXISTS (
        SELECT 1 FROM user_service.user_roles existing
         WHERE existing.user_id = u.id AND existing.role_id = r.id);

-- -----------------------------------------------------------------------------
-- 3. HO SO NHAN VIEN
-- -----------------------------------------------------------------------------
-- `position` phai chua khoa "KY THUAT" de frontend (AdminWorkOrderDetail) loc
-- dung danh sach ky thuat vien. NV-... la nhan vien khong phai tho (dung de
-- kiem thu viec dropdown phan cong co loc sai hay khong).
INSERT INTO staff_members
    (id, user_id, employee_code, full_name, phone, email, position, is_active, created_at, updated_at)
VALUES
 ('a2000000-0000-0000-0000-000000000001','a3000000-0000-0000-0000-000000000001','NV-KT01','Nguyen Van Ky 01','0901000001','kt01@autocare.vn','Ky thuat vien',TRUE,NOW(),NOW()),
 ('a2000000-0000-0000-0000-000000000002','a3000000-0000-0000-0000-000000000002','NV-KT02','Tran Van Ky 02','0901000002','kt02@autocare.vn','Ky thuat vien',TRUE,NOW(),NOW()),
 ('a2000000-0000-0000-0000-000000000003','a3000000-0000-0000-0000-000000000003','NV-KT03','Le Van Ky 03','0901000003','kt03@autocare.vn','Ky thuat vien',TRUE,NOW(),NOW()),
 ('a2000000-0000-0000-0000-000000000004','a3000000-0000-0000-0000-000000000004','NV-KT04','Pham Van Ky 04','0901000004','kt04@autocare.vn','Ky thuat vien chinh',TRUE,NOW(),NOW()),
 ('a2000000-0000-0000-0000-000000000005','a3000000-0000-0000-0000-000000000005','NV-KT05','Do Van Ky 05','0901000005','kt05@autocare.vn','Ky thuat vien',TRUE,NOW(),NOW()),
 ('a2000000-0000-0000-0000-000000000006','a3000000-0000-0000-0000-000000000006','NV-KT06','Bui Van Ky 06','0901000006','kt06@autocare.vn','Ky thuat vien',TRUE,NOW(),NOW()),
 ('a2000000-0000-0000-0000-000000000007',NULL                                  ,'NV-KT07','Ho Van Ky 07','0901000007',NULL                    ,'Ky thuat vien',TRUE,NOW(),NOW()),
 ('a2000000-0000-0000-0000-000000000008','a3000000-0000-0000-0000-000000000008','NV-TV01','Vo Thi Tu Van 01','0902000008','tv01@autocare.vn','Tu van vien',TRUE,NOW(),NOW())
ON DUPLICATE KEY UPDATE
    user_id    = VALUES(user_id),
    full_name  = VALUES(full_name),
    phone      = VALUES(phone),
    email      = VALUES(email),
    position   = VALUES(position),
    is_active  = TRUE;

-- -----------------------------------------------------------------------------
-- 4. LICH TRINH LAP LAI (theo tuần)
-- -----------------------------------------------------------------------------
-- day_of_week: 1 = Thu Hai ... 7 = Chu Nhat (khop java.time.DayOfWeek).
-- effective_from = 2026-11-01 => ap dung cho moi truong hien tai.
--
-- Ky thuat vien 01: sang 2 ngay + chieu 3 ngay + toi 2 ngay
-- Ky thuat vien 02: chi ca sang (Mon-Fri)
-- Ky thuat vien 03: chi ca chieu (Mon-Fri)
-- Ky thuat vien 04: ca hanh 08:00-17:00 (Mon-Sat)
-- Ky thuat vien 05: sang + chieu (ca gap trua) -> it rong
-- Ky thuat vien 06: toi (Mon-Fri)
-- Ky thuat vien 07: ca sang + ca toi -> co ca gap o giua
-- Tu van vien 01: ca sang (de thay dropdown phan cong co bao gio danh sach "ky thuat vien")
DROP TEMPORARY TABLE IF EXISTS tmp_seed_recurring;
CREATE TEMPORARY TABLE tmp_seed_recurring (
    staff_id VARCHAR(36) NOT NULL,
    shift_id VARCHAR(36) NOT NULL,
    dow      TINYINT      NOT NULL,
    PRIMARY KEY (staff_id, shift_id, dow)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO tmp_seed_recurring (staff_id, shift_id, dow) VALUES
 -- KT01
 ('a2000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001',1),
 ('a2000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001',3),
 ('a2000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001',5),
 ('a2000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000002',2),
 ('a2000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000002',4),
 ('a2000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000003',6),
 ('a2000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000003',7),
 -- KT02 (chi ca sang)
 ('a2000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001',1),
 ('a2000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001',2),
 ('a2000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001',3),
 ('a2000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001',4),
 ('a2000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001',5),
 -- KT03 (chi ca chieu)
 ('a2000000-0000-0000-0000-000000000003','a1000000-0000-0000-0000-000000000002',1),
 ('a2000000-0000-0000-0000-000000000003','a1000000-0000-0000-0000-000000000002',2),
 ('a2000000-0000-0000-0000-000000000003','a1000000-0000-0000-0000-000000000002',3),
 ('a2000000-0000-0000-0000-000000000003','a1000000-0000-0000-0000-000000000002',4),
 ('a2000000-0000-0000-0000-000000000003','a1000000-0000-0000-0000-000000000002',5),
 -- KT04 (ca hanh, Mon-Sat)
 ('a2000000-0000-0000-0000-000000000004','a1000000-0000-0000-0000-000000000004',1),
 ('a2000000-0000-0000-0000-000000000004','a1000000-0000-0000-0000-000000000004',2),
 ('a2000000-0000-0000-0000-000000000004','a1000000-0000-0000-0000-000000000004',3),
 ('a2000000-0000-0000-0000-000000000004','a1000000-0000-0000-0000-000000000004',4),
 ('a2000000-0000-0000-0000-000000000004','a1000000-0000-0000-0000-000000000004',5),
 ('a2000000-0000-0000-0000-000000000004','a1000000-0000-0000-0000-000000000004',6),
 -- KT05 (sang + chieu)
 ('a2000000-0000-0000-0000-000000000005','a1000000-0000-0000-0000-000000000001',1),
 ('a2000000-0000-0000-0000-000000000005','a1000000-0000-0000-0000-000000000001',2),
 ('a2000000-0000-0000-0000-000000000005','a1000000-0000-0000-0000-000000000001',3),
 ('a2000000-0000-0000-0000-000000000005','a1000000-0000-0000-0000-000000000002',3),
 ('a2000000-0000-0000-0000-000000000005','a1000000-0000-0000-0000-000000000002',4),
 ('a2000000-0000-0000-0000-000000000005','a1000000-0000-0000-0000-000000000002',5),
 -- KT06 (ca toi)
 ('a2000000-0000-0000-0000-000000000006','a1000000-0000-0000-0000-000000000003',1),
 ('a2000000-0000-0000-0000-000000000006','a1000000-0000-0000-0000-000000000003',2),
 ('a2000000-0000-0000-0000-000000000006','a1000000-0000-0000-0000-000000000003',3),
 ('a2000000-0000-0000-0000-000000000006','a1000000-0000-0000-0000-000000000003',4),
 ('a2000000-0000-0000-0000-000000000006','a1000000-0000-0000-0000-000000000003',5),
 -- KT07 (sang + toi, co gap giua)
 ('a2000000-0000-0000-0000-000000000007','a1000000-0000-0000-0000-000000000001',1),
 ('a2000000-0000-0000-0000-000000000007','a1000000-0000-0000-0000-000000000001',2),
 ('a2000000-0000-0000-0000-000000000007','a1000000-0000-0000-0000-000000000001',3),
 ('a2000000-0000-0000-0000-000000000007','a1000000-0000-0000-0000-000000000003',4),
 ('a2000000-0000-0000-0000-000000000007','a1000000-0000-0000-0000-000000000003',5),
 -- Tu van vien 01 (de thay dropdown phan cong co bao gio "ky thuat vien")
 ('a2000000-0000-0000-0000-000000000008','a1000000-0000-0000-0000-000000000001',1),
 ('a2000000-0000-0000-0000-000000000008','a1000000-0000-0000-0000-000000000001',2),
 ('a2000000-0000-0000-0000-000000000008','a1000000-0000-0000-0000-000000000001',3),
 ('a2000000-0000-0000-0000-000000000008','a1000000-0000-0000-0000-000000000001',4),
 ('a2000000-0000-0000-0000-000000000008','a1000000-0000-0000-0000-000000000001',5);

INSERT INTO staff_recurring_schedules
    (id, staff_id, shift_id, day_of_week, effective_from, effective_to, created_at, updated_at)
SELECT CONCAT('a4000000-0000-0000-0000-', LPAD(ROW_NUMBER() OVER (ORDER BY t.staff_id, t.shift_id, t.dow), 12, '0')),
       t.staff_id, t.shift_id, t.dow, '2026-11-01', NULL, NOW(), NOW()
  FROM tmp_seed_recurring t
ON DUPLICATE KEY UPDATE
    shift_id = VALUES(shift_id);

-- -----------------------------------------------------------------------------
-- 5. NGAY NGHI (nguoi quen nhip -> khong con "ranh")
-- -----------------------------------------------------------------------------
-- KT02 nghi 1/12 va KT05 nghi 2/12 -> de kiem thu khoang rong bi cat ra.
INSERT INTO staff_absences
    (id, staff_id, start_at, end_at, absence_type, reason, recorded_by, created_at)
VALUES
 ('a5000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000002',
     '2026-12-01 00:00:00','2026-12-02 00:00:00','ANNUAL_LEAVE','Nghi phep nam',NULL,NOW()),
 ('a5000000-0000-0000-0000-000000000002','a2000000-0000-0000-0000-000000000005',
     '2026-12-02 00:00:00','2026-12-03 00:00:00','SICK_LEAVE','Nghi om',NULL,NOW())
ON DUPLICATE KEY UPDATE
    end_at       = VALUES(end_at),
    absence_type = VALUES(absence_type),
    reason       = VALUES(reason);

-- -----------------------------------------------------------------------------
-- 6. NGOAI LEM LICH TRINH (huỷ ca / them ca cho 1 ngay)
-- -----------------------------------------------------------------------------
-- KT01: huoc ca sang cua 02/12 -> nganh nhip 02/12 khong co ca sang.
-- KT04: them ca toi ngay 03/12 (ca hanh da chay 08:00-17:00).
INSERT INTO staff_schedule_exceptions
    (id, staff_id, shift_id, exception_date, exception_type, reason, created_by, created_at, updated_at)
VALUES
 ('a6000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001',
     'a1000000-0000-0000-0000-000000000001','2026-12-02','CANCEL_SHIFT','Nghi tang',NULL,NOW(),NOW()),
 ('a6000000-0000-0000-0000-000000000002','a2000000-0000-0000-0000-000000000004',
     'a1000000-0000-0000-0000-000000000003','2026-12-03','ADD_SHIFT','Lam them gio',NULL,NOW(),NOW())
ON DUPLICATE KEY UPDATE
    exception_type = VALUES(exception_type),
    reason         = VALUES(reason);

DROP TEMPORARY TABLE IF EXISTS tmp_seed_recurring;

-- -----------------------------------------------------------------------------
-- 7. KIEM TRA KET QUA
-- -----------------------------------------------------------------------------
SELECT employee_code, full_name, position, is_active
  FROM staff_members
 WHERE id LIKE 'a2000000-%'
 ORDER BY employee_code;

SELECT s.employee_code, COUNT(r.id) AS so_ca_trong_tuan
  FROM staff_members s
  LEFT JOIN staff_recurring_schedules r ON r.staff_id = s.id
 WHERE s.id LIKE 'a2000000-%'
 GROUP BY s.employee_code
 ORDER BY s.employee_code;
