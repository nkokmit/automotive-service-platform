-- Bổ sung các gói dịch vụ phân cấp theo mức độ (nhẹ / vừa / nặng) cho 3 nhóm:
--   1. Móp méo thân vỏ (dent):
--      - GO_MOP_KHONG_SON          : Móp nhẹ - kéo móp không sơn (PDR)
--      - GO_MOP_THAN_VO            : Móp vừa - gò nắn & phục hồi chi tiết thân vỏ (đã có ở V7)
--      - GO_MOP_NANG_SON_CHI_TIET  : Móp nặng - gò nắn khung vỏ & sơn lại toàn chi tiết
--   2. Sơn & trầy xước (scratch):
--      - PHUC_HOI_NHE_NGOAI_THAT   : Xước nhẹ lớp bóng - đánh bóng xóa xước (đã có ở V7)
--      - SON_DAM_CUC_BO            : Xước vừa - sơn dặm cục bộ 1 vùng
--      - SUA_VET_XUOC              : Xước rộng - sơn sửa chi tiết thân xe (đã có ở V7)
--      - SON_PHUC_HOI_SAU          : Xước sâu vào tôn / nhiều vị trí - làm nền & sơn phục hồi chuyên sâu
--   3. Lốp xe (tire flat):
--      - VA_DAP_LOP                : Xẹp nhẹ / dính đinh - vá lốp trong (vá nấm) & kiểm tra rò khí (đã có ở V7)
--      - THAY_LOP_DU_PHONG         : Xử lý xẹp lốp khẩn cấp - kiểm tra mâm/van & thay lốp dự phòng
--      - THAY_LOP_MOI              : Rách hông / nổ lốp / mòn quá giới hạn - thay mới 1 lốp kèm cân bằng động
--
-- Đồng thời nạp bảng giá chi tiết theo hãng & dòng xe (`service_vehicle_pricings`) để AI tư vấn chính xác.

INSERT INTO `services`
    (`id`, `category_id`, `code`, `name`, `description`, `duration_minutes`, `required_techs`, `base_labor_price`, `warranty_months`, `is_active`, `created_at`, `updated_at`)
VALUES
    -- Móp méo (dent)
    ('a7100000-0000-4000-8000-000000000071', 'a7000000-0000-4000-8000-000000000006', 'GO_MOP_KHONG_SON', 'Kéo móp không sơn PDR (móp nhẹ)', 'Phục hồi vết móp nhẹ chưa tróc sơn bằng kỹ thuật PDR giữ nguyên lớp sơn zin.', 90, 1, 600000, 6, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000072', 'a7000000-0000-4000-8000-000000000006', 'GO_MOP_NANG_SON_CHI_TIET', 'Gò nắn móp nặng & sơn lại toàn chi tiết', 'Nắn chỉnh biến dạng nặng ở cửa/cản/tai xe, làm nền bả matit và sơn hấp phòng kín toàn chi tiết.', 420, 2, 3800000, 12, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    -- Sơn & trầy xước (scratch)
    ('a7100000-0000-4000-8000-000000000073', 'a7000000-0000-4000-8000-000000000006', 'SON_DAM_CUC_BO', 'Sơn dặm cục bộ vết xước vừa', 'Xử lý vết xước đã ăn vào lớp sơn màu ở 1 góc cản/cánh cửa, pha màu vi tính và sơn dặm cục bộ.', 150, 1, 950000, 12, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000074', 'a7000000-0000-4000-8000-000000000006', 'SON_PHUC_HOI_SAU', 'Sơn phục hồi chuyên sâu (xước sâu / nhiều chi tiết)', 'Xử lý vết xước sâu chạm tôn hoặc trầy diện rộng, chống gỉ, làm nền và sơn hấp 2K hoàn thiện.', 360, 2, 3200000, 12, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    -- Lốp xe (tire flat)
    ('a7100000-0000-4000-8000-000000000075', 'a7000000-0000-4000-8000-000000000004', 'THAY_LOP_DU_PHONG', 'Kiểm tra mâm lốp, xử lý van & thay lốp dự phòng', 'Kiểm tra rò van, cong mâm, lắp lốp dự phòng an toàn và kiểm tra áp suất 4 bánh.', 45, 1, 350000, 1, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000076', 'a7000000-0000-4000-8000-000000000004', 'THAY_LOP_MOI', 'Thay mới lốp ô tô (1 bánh) & cân bằng động', 'Tháo lắp thay mới 1 lốp bị rách hông, phồng hoặc nổ lốp (đã gồm công thay & cân bằng động bánh xe).', 60, 1, 1800000, 12, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6))
ON DUPLICATE KEY UPDATE
    `category_id` = VALUES(`category_id`),
    `name` = VALUES(`name`),
    `description` = VALUES(`description`),
    `duration_minutes` = VALUES(`duration_minutes`),
    `required_techs` = VALUES(`required_techs`),
    `base_labor_price` = VALUES(`base_labor_price`),
    `warranty_months` = VALUES(`warranty_months`),
    `is_active` = VALUES(`is_active`),
    `updated_at` = CURRENT_TIMESTAMP(6);

-- Giá mặc định ALL/ALL cho 6 dịch vụ mới
INSERT INTO `service_vehicle_pricings`
    (`id`, `service_id`, `brand`, `model`, `unit_price`, `duration_minutes`, `created_at`, `updated_at`)
SELECT
    UUID(),
    s.`id`,
    'ALL',
    'ALL',
    s.`base_labor_price`,
    s.`duration_minutes`,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM `services` s
WHERE s.`code` IN (
    'GO_MOP_KHONG_SON',
    'GO_MOP_NANG_SON_CHI_TIET',
    'SON_DAM_CUC_BO',
    'SON_PHUC_HOI_SAU',
    'THAY_LOP_DU_PHONG',
    'THAY_LOP_MOI'
)
ON DUPLICATE KEY UPDATE
    `unit_price` = VALUES(`unit_price`),
    `duration_minutes` = VALUES(`duration_minutes`),
    `updated_at` = CURRENT_TIMESTAMP;

-- Giá theo hãng & dòng xe cho 6 dịch vụ phân cấp mới (khớp 60+ cấu hình xe)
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
    SELECT 'KIA' AS `brand`, 'MORNING' AS `model`, 0.85 AS `price_factor`, 0.90 AS `duration_factor`
    UNION ALL SELECT 'HYUNDAI', 'GRAND I10', 0.85, 0.90
    UNION ALL SELECT 'TOYOTA', 'WIGO', 0.85, 0.90
    UNION ALL SELECT 'HONDA', 'BRIO', 0.85, 0.90
    UNION ALL SELECT 'VINFAST', 'FADIL', 0.85, 0.90
    UNION ALL SELECT 'VINFAST', 'VF3', 0.85, 0.90
    UNION ALL SELECT 'VINFAST', 'VF5', 0.90, 0.95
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
    'GO_MOP_KHONG_SON',
    'GO_MOP_NANG_SON_CHI_TIET',
    'SON_DAM_CUC_BO',
    'SON_PHUC_HOI_SAU',
    'THAY_LOP_DU_PHONG',
    'THAY_LOP_MOI'
)
ON DUPLICATE KEY UPDATE
    `unit_price` = VALUES(`unit_price`),
    `duration_minutes` = VALUES(`duration_minutes`),
    `updated_at` = CURRENT_TIMESTAMP;
