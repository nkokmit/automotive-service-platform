-- Bổ sung bảng giá dịch vụ theo hãng xe và dòng xe cho các nhóm dịch vụ xử lý hư hỏng ngoại thất
-- khớp trực tiếp với 6 lớp nhận diện AI (dent, scratch, crack, glass shatter, lamp broken, tire flat).
--
-- Hệ số giá tham khảo theo phân khúc:
--   - Economy (hạng A / mini):     0.85x
--   - Standard (Sedan/Hatchback):  1.00x
--   - SUV / MPV / Bán tải / D:     1.30x
--   - Luxury (xe sang):            2.20x
-- Giá được làm tròn đến hàng chục nghìn VNĐ để dễ đọc và khớp thực tế xưởng.

INSERT INTO `service_vehicle_pricings`
    (`id`, `service_id`, `brand`, `model`, `unit_price`, `duration_minutes`, `created_at`, `updated_at`)
SELECT
    UUID(),
    s.`id`,
    v.`brand`,
    v.`model`,
    ROUND((s.`base_labor_price` * v.`price_factor`) / 10000) * 10000,
    GREATEST(30, ROUND((s.`duration_minutes` * v.`duration_factor`) / 15) * 15),
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM `services` s
CROSS JOIN (
    -- Economy (0.85x)
    SELECT 'KIA' AS `brand`, 'MORNING' AS `model`, 0.85 AS `price_factor`, 0.90 AS `duration_factor`
    UNION ALL SELECT 'HYUNDAI', 'GRAND I10', 0.85, 0.90
    UNION ALL SELECT 'TOYOTA', 'WIGO', 0.85, 0.90
    UNION ALL SELECT 'HONDA', 'BRIO', 0.85, 0.90
    UNION ALL SELECT 'VINFAST', 'FADIL', 0.85, 0.90
    UNION ALL SELECT 'VINFAST', 'VF3', 0.85, 0.90
    UNION ALL SELECT 'VINFAST', 'VF5', 0.90, 0.95
    -- Standard / Brand defaults (1.00x)
    UNION ALL SELECT 'TOYOTA', 'ALL', 1.00, 1.00
    UNION ALL SELECT 'TOYOTA', 'VIOS', 1.00, 1.00
    UNION ALL SELECT 'HONDA', 'ALL', 1.00, 1.00
    UNION ALL SELECT 'HONDA', 'CITY', 1.00, 1.00
    UNION ALL SELECT 'HONDA', 'CIVIC', 1.10, 1.00
    UNION ALL SELECT 'HYUNDAI', 'ALL', 1.00, 1.00
    UNION ALL SELECT 'HYUNDAI', 'ACCENT', 1.00, 1.00
    UNION ALL SELECT 'HYUNDAI', 'ELANTRA', 1.05, 1.00
    UNION ALL SELECT 'KIA', 'ALL', 1.00, 1.00
    UNION ALL SELECT 'MAZDA', 'ALL', 1.05, 1.00
    UNION ALL SELECT 'MAZDA', '3', 1.05, 1.00
    UNION ALL SELECT 'MITSUBISHI', 'ALL', 1.05, 1.00
    UNION ALL SELECT 'VINFAST', 'ALL', 1.05, 1.00
    UNION ALL SELECT 'VINFAST', 'VF6', 1.10, 1.00
    UNION ALL SELECT 'VINFAST', 'VF7', 1.15, 1.05
    -- SUV / MPV / Pickup / D-segment (1.25x - 1.35x)
    UNION ALL SELECT 'TOYOTA', 'CAMRY', 1.30, 1.10
    UNION ALL SELECT 'TOYOTA', 'COROLLA CROSS', 1.25, 1.10
    UNION ALL SELECT 'TOYOTA', 'FORTUNER', 1.35, 1.15
    UNION ALL SELECT 'TOYOTA', 'INNOVA', 1.30, 1.10
    UNION ALL SELECT 'HONDA', 'CR-V', 1.30, 1.10
    UNION ALL SELECT 'HONDA', 'HR-V', 1.20, 1.05
    UNION ALL SELECT 'MAZDA', 'CX-5', 1.30, 1.10
    UNION ALL SELECT 'MAZDA', 'CX-8', 1.35, 1.15
    UNION ALL SELECT 'HYUNDAI', 'SANTAFE', 1.35, 1.15
    UNION ALL SELECT 'HYUNDAI', 'TUCSON', 1.25, 1.10
    UNION ALL SELECT 'HYUNDAI', 'CRETA', 1.15, 1.05
    UNION ALL SELECT 'KIA', 'SORENTO', 1.35, 1.15
    UNION ALL SELECT 'KIA', 'SELTOS', 1.20, 1.05
    UNION ALL SELECT 'KIA', 'CARNIVAL', 1.40, 1.20
    UNION ALL SELECT 'MITSUBISHI', 'XPANDER', 1.20, 1.05
    UNION ALL SELECT 'MITSUBISHI', 'XFORCE', 1.20, 1.05
    UNION ALL SELECT 'FORD', 'ALL', 1.25, 1.10
    UNION ALL SELECT 'FORD', 'RANGER', 1.35, 1.15
    UNION ALL SELECT 'FORD', 'EVEREST', 1.35, 1.15
    UNION ALL SELECT 'FORD', 'TERRITORY', 1.25, 1.10
    UNION ALL SELECT 'VINFAST', 'VF8', 1.35, 1.15
    UNION ALL SELECT 'VINFAST', 'VF9', 1.45, 1.20
    -- Luxury (2.00x - 2.40x)
    UNION ALL SELECT 'MERCEDES-BENZ', 'ALL', 2.20, 1.25
    UNION ALL SELECT 'MERCEDES-BENZ', 'C200', 2.10, 1.20
    UNION ALL SELECT 'MERCEDES-BENZ', 'C300', 2.20, 1.25
    UNION ALL SELECT 'MERCEDES-BENZ', 'E200', 2.30, 1.25
    UNION ALL SELECT 'MERCEDES-BENZ', 'E300', 2.40, 1.30
    UNION ALL SELECT 'MERCEDES-BENZ', 'GLC', 2.35, 1.30
    UNION ALL SELECT 'BMW', 'ALL', 2.20, 1.25
    UNION ALL SELECT 'BMW', '320I', 2.15, 1.20
    UNION ALL SELECT 'BMW', 'X3', 2.30, 1.25
    UNION ALL SELECT 'BMW', 'X5', 2.45, 1.30
    UNION ALL SELECT 'AUDI', 'ALL', 2.20, 1.25
    UNION ALL SELECT 'LEXUS', 'ALL', 2.25, 1.25
    UNION ALL SELECT 'LEXUS', 'RX350', 2.35, 1.30
    UNION ALL SELECT 'VOLVO', 'ALL', 2.10, 1.20
    UNION ALL SELECT 'PORSCHE', 'ALL', 2.80, 1.40
    UNION ALL SELECT 'LAND ROVER', 'ALL', 2.50, 1.35
) v
WHERE s.`code` IN (
    -- 6 nhóm dịch vụ chính & bổ trợ cho 6 lớp nhận diện hư hỏng AI
    'GO_MOP_THAN_VO',           -- dent
    'SON_CAN_VA',               -- dent (nhẹ/cục bộ)
    'SUA_VET_XUOC',             -- scratch
    'PHUC_HOI_NHE_NGOAI_THAT',  -- scratch (nhẹ)
    'SVC-POLISH',               -- scratch (đánh bóng)
    'SUA_CAN_BUMPER',           -- crack
    'THAY_CAN_TRUOC_SAU',       -- crack (nặng)
    'SUA_KINH_CHAN_GIO',        -- glass shatter
    'THAY_KINH_CHAN_GIO',       -- glass shatter (thay mới)
    'SUA_CUM_DEN_NGOAI_THAT',   -- lamp broken
    'THAY_CUM_DEN_PHA',         -- lamp broken (thay cụm đèn pha)
    'THAY_CUM_DEN_HAU',         -- lamp broken (thay cụm đèn hậu)
    'VA_DAP_LOP',               -- tire flat
    'CAN_BANG_DONG_BANH'        -- tire flat (cân bằng động)
)
ON DUPLICATE KEY UPDATE
    `unit_price` = VALUES(`unit_price`),
    `duration_minutes` = VALUES(`duration_minutes`),
    `updated_at` = CURRENT_TIMESTAMP;
