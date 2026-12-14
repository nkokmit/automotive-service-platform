-- Tạo 2 bảng danh mục triệu chứng (`symptoms`) và bảng nối gợi ý dịch vụ (`symptom_service_suggestions`).
-- Dữ liệu gợi ý chỉ mang tính tham khảo (RECOMMENDED / OPTIONAL), không khóa cứng vào booking hay báo giá.

CREATE TABLE IF NOT EXISTS `symptoms` (
    `id` VARCHAR(36) NOT NULL,
    `code` VARCHAR(60) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `keywords` TEXT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_symptoms_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `symptom_service_suggestions` (
    `id` VARCHAR(36) NOT NULL,
    `symptom_id` VARCHAR(36) NOT NULL,
    `service_id` VARCHAR(36) NOT NULL,
    `suggestion_type` VARCHAR(20) NOT NULL DEFAULT 'OPTIONAL',
    `priority` INT NOT NULL DEFAULT 1,
    `reason` VARCHAR(300) NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_sss_symptom_service` (`symptom_id`, `service_id`),
    KEY `idx_sss_symptom_priority` (`symptom_id`, `priority`),
    CONSTRAINT `fk_sss_symptom` FOREIGN KEY (`symptom_id`) REFERENCES `symptoms` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_sss_service` FOREIGN KEY (`service_id`) REFERENCES `services` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Seed 16 triệu chứng phổ biến tại xưởng
INSERT INTO `symptoms` (`id`, `code`, `name`, `keywords`, `is_active`)
VALUES
    ('c1000000-0000-4000-8000-000000000001', 'PHANH_KEU_RUNG', 'Phanh kêu rít, rung hoặc đạp phanh sâu', 'phanh, thắng, kêu rít, cót két, đạp phanh mềm, má phanh, đĩa phanh, lệch phanh', TRUE),
    ('c1000000-0000-4000-8000-000000000002', 'DIEU_HOA_KHONG_MAT', 'Điều hòa không mát, có mùi hoặc yếu gió', 'điều hòa, máy lạnh, không mát, nóng, có mùi hôi, gas điều hòa, lọc gió điều hòa', TRUE),
    ('c1000000-0000-4000-8000-000000000003', 'XE_RUNG_GIAT', 'Xe rung giật khi tăng tốc hoặc garanti không đều', 'rung, giật, chết máy, hụt ga, garanti, bỏ máy, yếu máy, kim phun, bướm ga', TRUE),
    ('c1000000-0000-4000-8000-000000000004', 'DEN_BAO_LOI', 'Bật đèn báo lỗi động cơ / cảnh báo trên táp lô', 'đèn báo lỗi, check engine, cá vàng, abs, túi khí, táp lô, obd, báo lỗi', TRUE),
    ('c1000000-0000-4000-8000-000000000005', 'KHO_NO_AC_QUY', 'Xe khó nổ, đề yếu hoặc không khởi động được', 'khó nổ, không nổ, đề yếu, không đề được, ắc quy, hết bình, máy đề, máy phát', TRUE),
    ('c1000000-0000-4000-8000-000000000006', 'RO_RI_DAU_NUOC', 'Xe chảy dầu gầm, hao nước làm mát hoặc quá nhiệt', 'rò dầu, chảy dầu, nhớt, nước làm mát, quá nhiệt, nóng máy, sôi nước, két nước', TRUE),
    ('c1000000-0000-4000-8000-000000000007', 'KEU_GAM_LECH_LAI', 'Kêu lọc cọc gầm, rung vô lăng hoặc lệch lái', 'gầm, lọc cọc, xóc, phuộc, giảm xóc, thước lái, lệch lái, rô tuyn, rung vô lăng', TRUE),
    ('c1000000-0000-4000-8000-000000000008', 'HOP_SO_GIAT_TRUOT', 'Hộp số giật, khó vào số hoặc trượt số', 'hộp số, sang số giật, trượt số, ly hợp, côn, dầu hộp số, khó vào số', TRUE),
    ('c1000000-0000-4000-8000-000000000009', 'MOP_THAN_VO', 'Thân vỏ, cửa hoặc nắp capo bị móp méo', 'móp, móp méo, lõm, va chạm, cấn, gò, pdr, thân vỏ, dent', TRUE),
    ('c1000000-0000-4000-8000-000000000010', 'TRAY_XUOC_SON', 'Xe bị trầy xước sơn, bạc màu hoặc quẹt nhẹ', 'xước, trầy xước, trầy sơn, quẹt, đánh bóng, sơn dặm, scratch', TRUE),
    ('c1000000-0000-4000-8000-000000000011', 'NUT_VO_CAN', 'Cản trước/sau bị nứt, vỡ hoặc lệch ngàm', 'nứt cản, vỡ cản, ba đờ sốc, bumper, crack, hở cản', TRUE),
    ('c1000000-0000-4000-8000-000000000012', 'NUT_VO_KINH', 'Kính chắn gió hoặc kính cửa bị nứt, vỡ', 'kính, vỡ kính, nứt kính, kính chắn gió, kính cửa, glass shatter', TRUE),
    ('c1000000-0000-4000-8000-000000000013', 'VO_HONG_DEN', 'Đèn pha/hậu bị vỡ, hấp hơi nước hoặc không sáng', 'đèn, vỡ đèn, đèn pha, đèn hậu, xi nhan, bóng đèn, lamp broken', TRUE),
    ('c1000000-0000-4000-8000-000000000014', 'XEP_NO_LOP', 'Lốp bị xẹp, dính đinh, phồng hoặc rách hông', 'lốp, vỏ xe, xẹp lốp, thủng lốp, dính đinh, nổ lốp, rách lốp, tire flat, van lốp', TRUE),
    ('c1000000-0000-4000-8000-000000000015', 'CUA_KINH_DIEN_KET', 'Kính điện lên xuống kẹt hoặc khóa cửa lỗi', 'kính điện, lên kính, khóa cửa, tay nắm, gương chiếu hậu, gập gương', TRUE),
    ('c1000000-0000-4000-8000-000000000016', 'KIEM_TRA_AN_TOAN', 'Chuẩn bị đi xa hoặc cần kiểm tra tổng quát xe', 'đi xa, đường dài, tổng quát, bảo dưỡng định kỳ, kiểm tra xe cũ, mua xe', TRUE)
ON DUPLICATE KEY UPDATE
    `name` = VALUES(`name`),
    `keywords` = VALUES(`keywords`),
    `is_active` = VALUES(`is_active`),
    `updated_at` = CURRENT_TIMESTAMP;

-- Seed ánh xạ gợi ý (RECOMMENDED = nên kiểm tra/làm trước, OPTIONAL = tùy chọn tùy kiểm tra thực tế)
INSERT INTO `symptom_service_suggestions` (`id`, `symptom_id`, `service_id`, `suggestion_type`, `priority`, `reason`)
SELECT UUID(), sy.`id`, sv.`id`, m.`suggestion_type`, m.`priority`, m.`reason`
FROM (
    -- 1. Phanh kêu / rung
    SELECT 'PHANH_KEU_RUNG' AS sym_code, 'KIEM_TRA_PHANH' AS svc_code, 'RECOMMENDED' AS suggestion_type, 1 AS priority, 'Nên kiểm tra tiếng kêu & độ mòn cụm phanh trước khi quyết định thay thế.' AS reason
    UNION ALL SELECT 'PHANH_KEU_RUNG', 'BAO_DUONG_PHANH', 'OPTIONAL', 2, 'Vệ sinh cụm phanh & bôi trơn chốt trượt nếu phanh chỉ bẩn/kẹt nhẹ.'
    UNION ALL SELECT 'PHANH_KEU_RUNG', 'THAY_MA_PHANH', 'OPTIONAL', 3, 'Áp dụng nếu má phanh đã mòn gần hết giới hạn an toàn.'
    UNION ALL SELECT 'PHANH_KEU_RUNG', 'TIEN_LAI_DIA_PHANH', 'OPTIONAL', 4, 'Khắc phục hiện tượng rung bàn đạp khi đĩa phanh bị xước/đảo nhẹ.'
    UNION ALL SELECT 'PHANH_KEU_RUNG', 'THAY_DAU_PHANH', 'OPTIONAL', 5, 'Xả gió & thay dầu phanh nếu bàn đạp phanh bị mềm, sâu.'
    -- 2. Điều hòa không mát
    UNION ALL SELECT 'DIEU_HOA_KHONG_MAT', 'KIEM_TRA_DIEU_HOA', 'RECOMMENDED', 1, 'Kiểm tra áp suất gas, rò rỉ và hoạt động máy nén trước khi nạp gas.'
    UNION ALL SELECT 'DIEU_HOA_KHONG_MAT', 'THAY_LOC_GIO_DIEU_HOA', 'OPTIONAL', 2, 'Thay lọc gió nếu gió yếu hoặc cabin có mùi ẩm mốc.'
    UNION ALL SELECT 'DIEU_HOA_KHONG_MAT', 'NAP_GAS_DIEU_HOA', 'OPTIONAL', 3, 'Bổ sung gas lạnh nếu hệ thống thiếu gas.'
    UNION ALL SELECT 'DIEU_HOA_KHONG_MAT', 'SUA_MAY_NEN_DIEU_HOA', 'OPTIONAL', 4, 'Chỉ cần nếu kiểm tra phát hiện lốc/máy nén điều hòa yếu hoặc hỏng.'
    -- 3. Xe rung giật
    UNION ALL SELECT 'XE_RUNG_GIAT', 'KIEM_TRA_RUNG_GIAT', 'RECOMMENDED', 1, 'Khoanh vùng nguyên nhân rung động cơ, đánh lửa hay nhiên liệu.'
    UNION ALL SELECT 'XE_RUNG_GIAT', 'VE_SINH_BUOM_GA', 'OPTIONAL', 2, 'Khắc phục garanti không ổn định do bướm ga bám muội than.'
    UNION ALL SELECT 'XE_RUNG_GIAT', 'VE_SINH_KIM_PHUN', 'OPTIONAL', 3, 'Làm sạch kim phun nếu xe hụt ga hoặc tiêu hao nhiên liệu cao.'
    UNION ALL SELECT 'XE_RUNG_GIAT', 'SUA_CHUA_KHONG_TAI', 'OPTIONAL', 4, 'Xử lý chuyên sâu nếu xe thường xuyên rung mạnh hoặc chết máy.'
    -- 4. Đèn báo lỗi
    UNION ALL SELECT 'DEN_BAO_LOI', 'KIEM_TRA_DEN_BAO_LOI', 'RECOMMENDED', 1, 'Đọc mã lỗi cụ thể kích hoạt đèn cảnh báo trên táp lô.'
    UNION ALL SELECT 'DEN_BAO_LOI', 'CHAN_DOAN_TONG_QUAT', 'OPTIONAL', 2, 'Quét toàn bộ hệ thống OBD (động cơ, ABS, túi khí, điện tử).'
    -- 5. Khó nổ / ắc quy
    UNION ALL SELECT 'KHO_NO_AC_QUY', 'KIEM_TRA_XE_KHONG_NO', 'RECOMMENDED', 1, 'Đo bình ắc quy, dòng sạc và kiểm tra máy đề trước khi thay phụ tùng.'
    UNION ALL SELECT 'KHO_NO_AC_QUY', 'THAY_AC_QUY', 'OPTIONAL', 2, 'Thay bình mới nếu ắc quy yếu/chai không giữ điện.'
    UNION ALL SELECT 'KHO_NO_AC_QUY', 'SUA_MAY_DE', 'OPTIONAL', 3, 'Sửa máy đề nếu bình còn tốt nhưng đề kêu lạch cạch/yếu.'
    UNION ALL SELECT 'KHO_NO_AC_QUY', 'SUA_MAY_PHAT', 'OPTIONAL', 4, 'Sửa máy phát nếu hệ thống sạc không đủ điện áp.'
    -- 6. Rò rỉ dầu / nước làm mát
    UNION ALL SELECT 'RO_RI_DAU_NUOC', 'KIEM_TRA_CHAY_DAU', 'RECOMMENDED', 1, 'Xác định chính xác vị trí rò dầu hoặc rò nước làm mát.'
    UNION ALL SELECT 'RO_RI_DAU_NUOC', 'SUA_CHUA_RO_DAU', 'OPTIONAL', 2, 'Xử lý phớt/gioăng nắp máy hoặc đáy các-te nếu rò dầu động cơ.'
    UNION ALL SELECT 'RO_RI_DAU_NUOC', 'SUA_CHUA_HE_THONG_LAM_MAT', 'OPTIONAL', 3, 'Kiểm tra két nước, van hằng nhiệt, đường ống nếu xe nóng máy.'
    -- 7. Kêu gầm / lệch lái
    UNION ALL SELECT 'KEU_GAM_LECH_LAI', 'CAN_CHINH_THUOC_LAI', 'RECOMMENDED', 1, 'Cân chỉnh góc đặt bánh xe nếu xe bị lệch lái hoặc mòn lốp không đều.'
    UNION ALL SELECT 'KEU_GAM_LECH_LAI', 'CAN_BANG_DONG_BANH', 'OPTIONAL', 2, 'Cân bằng động bánh xe nếu rung vô lăng ở tốc độ cao.'
    UNION ALL SELECT 'KEU_GAM_LECH_LAI', 'THAY_ROTYN', 'OPTIONAL', 3, 'Thay rô tuyn nếu gầm phát tiếng kêu lọc cọc khi qua ổ gà.'
    UNION ALL SELECT 'KEU_GAM_LECH_LAI', 'THAY_PHUOC', 'OPTIONAL', 4, 'Thay giảm xóc nếu phuộc chảy dầu hoặc xe bồng bềnh.'
    UNION ALL SELECT 'KEU_GAM_LECH_LAI', 'SUA_CHUA_TAY_LAI', 'OPTIONAL', 5, 'Kiểm tra thước lái nếu vô lăng rơ nặng hoặc chảy dầu trợ lực.'
    -- 8. Hộp số giật / trượt
    UNION ALL SELECT 'HOP_SO_GIAT_TRUOT', 'THAY_DAU_HOP_SO', 'RECOMMENDED', 1, 'Kiểm tra & thay dầu hộp số nếu đã quá hạn bảo dưỡng.'
    UNION ALL SELECT 'HOP_SO_GIAT_TRUOT', 'SUA_HOP_SO', 'OPTIONAL', 2, 'Chẩn đoán & sửa chuyên sâu nếu hộp số trượt số hoặc giật mạnh.'
    UNION ALL SELECT 'HOP_SO_GIAT_TRUOT', 'SUA_CHUA_LY_HOP', 'OPTIONAL', 3, 'Áp dụng cho xe số sàn bị trượt côn hoặc khó sang số.'
    -- 9. Móp thân vỏ
    UNION ALL SELECT 'MOP_THAN_VO', 'GO_MOP_KHONG_SON', 'RECOMMENDED', 1, 'Móp nhẹ chưa tróc sơn — kéo móp PDR giữ nguyên sơn zin, tiết kiệm nhất.'
    UNION ALL SELECT 'MOP_THAN_VO', 'GO_MOP_THAN_VO', 'OPTIONAL', 2, 'Móp vừa cần gò nắn phục hồi chi tiết thân vỏ.'
    UNION ALL SELECT 'MOP_THAN_VO', 'GO_MOP_NANG_SON_CHI_TIET', 'OPTIONAL', 3, 'Móp nặng biến dạng sâu cần nắn khung vỏ & sơn lại toàn chi tiết.'
    -- 10. Trầy xước sơn
    UNION ALL SELECT 'TRAY_XUOC_SON', 'PHUC_HOI_NHE_NGOAI_THAT', 'RECOMMENDED', 1, 'Xước nhẹ lớp bóng — đánh bóng xóa xước nhanh, không cần sơn.'
    UNION ALL SELECT 'TRAY_XUOC_SON', 'SON_DAM_CUC_BO', 'OPTIONAL', 2, 'Xước vừa vào lớp sơn màu — sơn dặm cục bộ 1 vùng.'
    UNION ALL SELECT 'TRAY_XUOC_SON', 'SUA_VET_XUOC', 'OPTIONAL', 3, 'Trầy xước rộng cần sơn sửa lại toàn bề mặt 1 chi tiết.'
    UNION ALL SELECT 'TRAY_XUOC_SON', 'SON_PHUC_HOI_SAU', 'OPTIONAL', 4, 'Xước sâu chạm tôn hoặc nhiều vị trí cần làm nền chống gỉ & sơn chuyên sâu.'
    -- 11. Nứt vỡ cản
    UNION ALL SELECT 'NUT_VO_CAN', 'SUA_CAN_BUMPER', 'RECOMMENDED', 1, 'Hàn phục hồi & căn chỉnh cản nếu vết nứt còn xử lý được.'
    UNION ALL SELECT 'NUT_VO_CAN', 'THAY_CAN_TRUOC_SAU', 'OPTIONAL', 2, 'Thay cản mới nếu cản vỡ nặng hoặc gãy toàn bộ chân ngàm.'
    -- 12. Nứt vỡ kính
    UNION ALL SELECT 'NUT_VO_KINH', 'SUA_KINH_CHAN_GIO', 'RECOMMENDED', 1, 'Kiểm tra xử lý vết nứt nhỏ hoặc thấm nước quanh mép kính.'
    UNION ALL SELECT 'NUT_VO_KINH', 'THAY_KINH_CHAN_GIO', 'OPTIONAL', 2, 'Thay kính chắn gió mới nếu vết nứt dài hoặc vỡ lớn.'
    UNION ALL SELECT 'NUT_VO_KINH', 'THAY_KINH_CUA_SO', 'OPTIONAL', 3, 'Áp dụng nếu vị trí vỡ là kính cửa sổ.'
    -- 13. Vỡ / hỏng đèn
    UNION ALL SELECT 'VO_HONG_DEN', 'SUA_CUM_DEN_NGOAI_THAT', 'RECOMMENDED', 1, 'Xử lý đèn hấp hơi nước, nứt nhẹ hoặc lỏng chân đèn.'
    UNION ALL SELECT 'VO_HONG_DEN', 'SUA_HE_THONG_DEN', 'OPTIONAL', 2, 'Kiểm tra mạch điện/bóng đèn nếu đèn chỉ không sáng, không vỡ vỏ.'
    UNION ALL SELECT 'VO_HONG_DEN', 'THAY_CUM_DEN_PHA', 'OPTIONAL', 3, 'Thay cụm đèn pha mới nếu vỡ nặng chóa/mặt kính đèn.'
    UNION ALL SELECT 'VO_HONG_DEN', 'THAY_CUM_DEN_HAU', 'OPTIONAL', 4, 'Thay cụm đèn hậu mới nếu hư hỏng ở cụm đèn sau.'
    -- 14. Xẹp / nổ lốp
    UNION ALL SELECT 'XEP_NO_LOP', 'VA_DAP_LOP', 'RECOMMENDED', 1, 'Xẹp nhẹ/dính đinh mặt lốp — vá trong (vá nấm) & kiểm tra rò khí.'
    UNION ALL SELECT 'XEP_NO_LOP', 'THAY_LOP_DU_PHONG', 'OPTIONAL', 2, 'Kiểm tra rò van, cong mâm & lắp lốp dự phòng.'
    UNION ALL SELECT 'XEP_NO_LOP', 'THAY_LOP_MOI', 'OPTIONAL', 3, 'Thay 1 lốp mới kèm cân bằng động nếu rách hông, phồng hoặc nổ lốp.'
    -- 15. Cửa kính điện / gương
    UNION ALL SELECT 'CUA_KINH_DIEN_KET', 'SUA_CUA_KINH_DIEN', 'RECOMMENDED', 1, 'Kiểm tra mô tơ nâng kính, công tắc và khóa cửa trung tâm.'
    UNION ALL SELECT 'CUA_KINH_DIEN_KET', 'SUA_TAY_NAM_CUA', 'OPTIONAL', 2, 'Sửa tay nắm hoặc bản lề cửa bị kẹt.'
    UNION ALL SELECT 'CUA_KINH_DIEN_KET', 'SUA_GUONG_CHIEU_HAU', 'OPTIONAL', 3, 'Xử lý gương không gập hoặc chỉnh điện không hoạt động.'
    -- 16. Kiểm tra an toàn / đi xa
    UNION ALL SELECT 'KIEM_TRA_AN_TOAN', 'KIEM_TRA_TIEN_CHUYEN', 'RECOMMENDED', 1, 'Kiểm tra phanh, lốp, dung dịch, đèn trước hành trình dài.'
    UNION ALL SELECT 'KIEM_TRA_AN_TOAN', 'CHAN_DOAN_TONG_QUAT', 'OPTIONAL', 2, 'Quét mã lỗi OBD tổng quát toàn xe.'
    UNION ALL SELECT 'KIEM_TRA_AN_TOAN', 'KIEM_TRA_TIEN_MUA', 'OPTIONAL', 3, 'Đánh giá kỹ thuật chuyên sâu nếu bạn đang kiểm tra xe cũ trước khi mua.'
) m
JOIN `symptoms` sy ON sy.`code` = m.`sym_code`
JOIN `services` sv ON sv.`code` = m.`svc_code`
ON DUPLICATE KEY UPDATE
    `suggestion_type` = VALUES(`suggestion_type`),
    `priority` = VALUES(`priority`),
    `reason` = VALUES(`reason`);
