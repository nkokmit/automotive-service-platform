-- Bổ sung danh mục dịch vụ sửa chữa, chẩn đoán và xử lý hư hỏng xe.
--
-- Các mã danh mục và dịch vụ là khóa nghiệp vụ ổn định; migration an toàn
-- khi chạy cùng catalog đã tồn tại. Mức giá là giá công lao động ước tính
-- bằng VND, chưa bao gồm phụ tùng. Giá theo hãng mặc định khớp với giá công.

INSERT INTO `service_categories` (`id`, `code`, `name`, `description`, `created_at`)
VALUES
    ('a7000000-0000-4000-8000-000000000001', 'CHAN_DOAN', 'Chẩn đoán và kiểm tra', 'Kiểm tra, đọc lỗi và xác định nguyên nhân hư hỏng các hệ thống trên xe.', CURRENT_TIMESTAMP(6)),
    ('a7000000-0000-4000-8000-000000000002', 'SUA_CHUA_DONG_CO', 'Sửa chữa động cơ', 'Sửa chữa động cơ, hệ thống nhiên liệu, làm mát và tăng áp.', CURRENT_TIMESTAMP(6)),
    ('a7000000-0000-4000-8000-000000000003', 'SUA_CHUA_PHANH', 'Sửa chữa hệ thống phanh', 'Kiểm tra, bảo dưỡng và khắc phục hư hỏng hệ thống phanh.', CURRENT_TIMESTAMP(6)),
    ('a7000000-0000-4000-8000-000000000004', 'SUA_CHUA_GAM', 'Sửa chữa gầm và lái', 'Sửa chữa hệ thống treo, hệ thống lái, truyền động và bánh xe.', CURRENT_TIMESTAMP(6)),
    ('a7000000-0000-4000-8000-000000000005', 'SUA_CHUA_DIEN', 'Sửa chữa điện và điều hòa', 'Chẩn đoán và sửa chữa điện, điện tử, ắc quy, máy phát và điều hòa.', CURRENT_TIMESTAMP(6)),
    ('a7000000-0000-4000-8000-000000000006', 'DONG_SON_THAN_VO', 'Đồng sơn và thân vỏ', 'Sửa chữa thân vỏ, va chạm và phục hồi bề mặt sơn xe.', CURRENT_TIMESTAMP(6)),
    ('a7000000-0000-4000-8000-000000000007', 'SUA_CHUA_HOP_SO', 'Sửa chữa hộp số và truyền động', 'Kiểm tra và sửa chữa hộp số, ly hợp, vi sai và trục truyền động.', CURRENT_TIMESTAMP(6)),
    ('a7000000-0000-4000-8000-000000000008', 'BAO_DUONG_SAU_SUA', 'Bảo dưỡng và phục hồi', 'Vệ sinh, thay thế vật tư và bảo dưỡng các hệ thống sau sửa chữa.', CURRENT_TIMESTAMP(6)),
    ('a7000000-0000-4000-8000-000000000009', 'SUA_CHUA_NGOAI_THAT', 'Sửa chữa ngoại thất', 'Khắc phục hư hỏng kính, gương, đèn, tay nắm, cửa, nắp capo và chi tiết ngoại thất sau va quẹt hoặc va chạm.', CURRENT_TIMESTAMP(6))
ON DUPLICATE KEY UPDATE
    `name` = VALUES(`name`),
    `description` = VALUES(`description`);

INSERT INTO `services`
    (`id`, `category_id`, `code`, `name`, `description`, `duration_minutes`, `required_techs`, `base_labor_price`, `is_active`, `created_at`, `updated_at`)
VALUES
    ('a7100000-0000-4000-8000-000000000001', 'a7000000-0000-4000-8000-000000000001', 'CHAN_DOAN_TONG_QUAT', 'Chẩn đoán tổng quát bằng máy OBD', 'Đọc mã lỗi động cơ, ABS, túi khí và các hệ thống điện tử bằng thiết bị chẩn đoán.', 60, 1, 350000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000002', 'a7000000-0000-4000-8000-000000000001', 'KIEM_TRA_DEN_BAO_LOI', 'Kiểm tra đèn cảnh báo trên bảng táp lô', 'Kiểm tra nguyên nhân đèn báo động cơ, áp suất dầu, nhiệt độ hoặc hệ thống điện bật sáng.', 45, 1, 250000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000003', 'a7000000-0000-4000-8000-000000000001', 'KIEM_TRA_XE_KHONG_NO', 'Kiểm tra xe khó nổ hoặc không khởi động', 'Kiểm tra ắc quy, máy đề, hệ thống đánh lửa, nhiên liệu và các tín hiệu cảm biến.', 60, 1, 300000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000004', 'a7000000-0000-4000-8000-000000000001', 'KIEM_TRA_TIEN_CHUYEN', 'Kiểm tra xe trước chuyến đi xa', 'Kiểm tra phanh, lốp, động cơ, dung dịch, đèn và các hạng mục an toàn trước hành trình.', 60, 1, 300000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000005', 'a7000000-0000-4000-8000-000000000001', 'KIEM_TRA_TIEN_MUA', 'Kiểm tra kỹ thuật xe trước khi mua', 'Đánh giá tổng quát động cơ, gầm, thân vỏ, điện và hộp số trước khi giao dịch.', 120, 2, 800000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000006', 'a7000000-0000-4000-8000-000000000001', 'KIEM_TRA_RUNG_GIAT', 'Chẩn đoán xe rung, giật bất thường', 'Khoanh vùng nguyên nhân rung động cơ, rung vô lăng hoặc xe giật khi tăng tốc.', 60, 1, 350000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000007', 'a7000000-0000-4000-8000-000000000001', 'KIEM_TRA_CHAY_DAU', 'Kiểm tra rò rỉ dầu và dung dịch', 'Xác định vị trí rò dầu động cơ, dầu hộp số, nước làm mát hoặc dầu phanh.', 60, 1, 300000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000008', 'a7000000-0000-4000-8000-000000000001', 'KIEM_TRA_PHANH', 'Chẩn đoán tiếng kêu và lỗi phanh', 'Kiểm tra tiếng rít, rung, lệch hướng, bàn đạp mềm và đèn cảnh báo phanh.', 45, 1, 200000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000009', 'a7000000-0000-4000-8000-000000000001', 'KIEM_TRA_DIEN', 'Chẩn đoán sự cố điện ô tô', 'Đo và kiểm tra nguồn điện, cầu chì, rơ le, dây dẫn và mạch tiêu thụ điện.', 60, 1, 300000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000010', 'a7000000-0000-4000-8000-000000000001', 'KIEM_TRA_DIEU_HOA', 'Kiểm tra điều hòa không mát', 'Kiểm tra áp suất gas, máy nén, quạt, lọc gió và mạch điều khiển điều hòa.', 45, 1, 200000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000011', 'a7000000-0000-4000-8000-000000000002', 'SUA_CHUA_DONG_CO_CO_BAN', 'Sửa chữa động cơ và thay gioăng', 'Tháo lắp và sửa các vị trí hư hỏng, rò dầu hoặc rò nước trên động cơ.', 360, 2, 2500000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000012', 'a7000000-0000-4000-8000-000000000002', 'SUA_CHUA_XUPAP', 'Kiểm tra và sửa chữa xupap', 'Kiểm tra tiếng gõ, khả năng đóng kín và tình trạng hoạt động của cụm xupap.', 300, 2, 2200000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000013', 'a7000000-0000-4000-8000-000000000002', 'SUA_CHUA_KHONG_TAI', 'Khắc phục động cơ rung giật và chết máy', 'Kiểm tra và khắc phục động cơ rung, vòng tua không ổn định hoặc chết máy.', 180, 1, 1200000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000014', 'a7000000-0000-4000-8000-000000000002', 'SUA_CHUA_RO_DAU', 'Khắc phục động cơ rò rỉ dầu', 'Xác định và sửa các vị trí rò dầu ở nắp máy, đáy các te hoặc phớt động cơ.', 180, 1, 1000000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000015', 'a7000000-0000-4000-8000-000000000002', 'SUA_CHUA_HE_THONG_LAM_MAT', 'Sửa chữa hệ thống làm mát động cơ', 'Kiểm tra két nước, van hằng nhiệt, quạt và đường ống khi xe bị quá nhiệt.', 180, 1, 1200000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000016', 'a7000000-0000-4000-8000-000000000002', 'SUA_CHUA_TURBO', 'Kiểm tra và sửa chữa turbo', 'Kiểm tra áp suất tăng áp, đường dầu, tiếng kêu và tình trạng hoạt động turbo.', 240, 2, 1800000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000017', 'a7000000-0000-4000-8000-000000000002', 'VE_SINH_KIM_PHUN', 'Vệ sinh kim phun và hệ thống nhiên liệu', 'Làm sạch kim phun và kiểm tra các dấu hiệu tắc nghẽn hoặc cung cấp nhiên liệu kém.', 120, 1, 700000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000018', 'a7000000-0000-4000-8000-000000000002', 'VE_SINH_BUOM_GA', 'Vệ sinh họng ga và đường nạp', 'Vệ sinh bướm ga, họng ga và đường khí nạp để khắc phục garanti không ổn định.', 90, 1, 500000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000019', 'a7000000-0000-4000-8000-000000000002', 'THAY_DAY_CAM', 'Thay dây cam và kiểm tra hệ thống cam', 'Thay thế dây đai cam và kiểm tra các chi tiết dẫn động theo tình trạng xe.', 300, 2, 1800000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000020', 'a7000000-0000-4000-8000-000000000003', 'THAY_MA_PHANH', 'Thay má phanh trước hoặc sau', 'Tháo lắp má phanh và kiểm tra tình trạng làm việc của cụm phanh.', 90, 1, 450000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000021', 'a7000000-0000-4000-8000-000000000003', 'TIEN_LAI_DIA_PHANH', 'Tiện láng đĩa phanh', 'Kiểm tra độ đảo và phục hồi bề mặt đĩa phanh bị rung hoặc xước nhẹ.', 120, 1, 600000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000022', 'a7000000-0000-4000-8000-000000000003', 'THAY_DIA_PHANH', 'Thay đĩa phanh', 'Tháo lắp đĩa phanh và kiểm tra độ đồng tâm của cụm bánh xe.', 120, 1, 550000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000023', 'a7000000-0000-4000-8000-000000000003', 'BAO_DUONG_PHANH', 'Bảo dưỡng và vệ sinh cụm phanh', 'Vệ sinh cụm phanh, kiểm tra chốt trượt và tình trạng mòn của các chi tiết.', 90, 1, 350000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000024', 'a7000000-0000-4000-8000-000000000003', 'THAY_DAU_PHANH', 'Thay dầu và xả e phanh', 'Thay dầu phanh và xả khí trong đường ống phanh để khôi phục độ nhạy bàn đạp.', 90, 1, 400000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000025', 'a7000000-0000-4000-8000-000000000003', 'SUA_CHUA_PHANH_TAY', 'Kiểm tra và chỉnh phanh tay', 'Kiểm tra cơ cấu phanh tay và điều chỉnh hành trình phanh.', 60, 1, 250000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000026', 'a7000000-0000-4000-8000-000000000004', 'THAY_PHUOC', 'Thay giảm xóc trước hoặc sau', 'Tháo lắp giảm xóc hỏng và kiểm tra tình trạng hoạt động hệ thống treo.', 180, 2, 950000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000027', 'a7000000-0000-4000-8000-000000000004', 'THAY_ROTYN', 'Thay rô tuyn và rotuyn cân bằng', 'Thay rô tuyn bị rơ, lỏng hoặc hư hỏng gây tiếng kêu gầm.', 120, 1, 650000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000028', 'a7000000-0000-4000-8000-000000000004', 'CAN_CHINH_THUOC_LAI', 'Cân chỉnh góc đặt bánh xe', 'Cân chỉnh góc đặt bánh xe nhằm xử lý hiện tượng lệch lái và mòn lốp.', 90, 1, 500000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000029', 'a7000000-0000-4000-8000-000000000004', 'SUA_CHUA_TAY_LAI', 'Kiểm tra và sửa chữa thước lái', 'Kiểm tra tiếng kêu, rơ vô lăng và rò dầu ở hệ thống trợ lực lái.', 240, 2, 1500000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000030', 'a7000000-0000-4000-8000-000000000004', 'THAY_BAC_CAO_SU_GAM', 'Thay cao su và bạc gầm', 'Kiểm tra và thay các bạc cao su gầm lão hóa gây rung hoặc tiếng kêu.', 180, 2, 1100000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000031', 'a7000000-0000-4000-8000-000000000004', 'VA_DAP_LOP', 'Vá lốp và kiểm tra rò khí', 'Xử lý lốp bị đâm thủng và kiểm tra áp suất, khả năng giữ hơi.', 45, 1, 100000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000032', 'a7000000-0000-4000-8000-000000000004', 'CAN_BANG_DONG_BANH', 'Cân bằng động bánh xe', 'Cân bằng động bánh xe để khắc phục rung vô lăng và thân xe ở tốc độ cao.', 60, 1, 200000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000033', 'a7000000-0000-4000-8000-000000000005', 'THAY_AC_QUY', 'Thay ắc quy ô tô', 'Kiểm tra hệ thống sạc, tháo lắp và kiểm tra ắc quy mới.', 30, 1, 150000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000034', 'a7000000-0000-4000-8000-000000000005', 'SUA_MAY_DE', 'Sửa chữa máy đề', 'Kiểm tra và sửa máy đề khi xe đề yếu, phát tiếng kêu hoặc không khởi động.', 180, 1, 900000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000035', 'a7000000-0000-4000-8000-000000000005', 'SUA_MAY_PHAT', 'Sửa chữa máy phát điện', 'Kiểm tra điện áp sạc, dây curoa và khắc phục lỗi máy phát.', 180, 1, 1000000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000036', 'a7000000-0000-4000-8000-000000000005', 'SUA_HE_THONG_DEN', 'Sửa chữa hệ thống đèn ô tô', 'Kiểm tra và xử lý đèn không sáng, chập chờn hoặc lỗi mạch chiếu sáng.', 90, 1, 400000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000037', 'a7000000-0000-4000-8000-000000000005', 'SUA_CUA_KINH_DIEN', 'Sửa chữa kính điện và khóa cửa', 'Khắc phục cửa kính, mô tơ nâng kính, khóa cửa hoặc điều khiển trung tâm.', 120, 1, 600000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000038', 'a7000000-0000-4000-8000-000000000005', 'NAP_GAS_DIEU_HOA', 'Kiểm tra và nạp gas điều hòa', 'Kiểm tra rò rỉ và bổ sung gas điều hòa theo tình trạng hệ thống.', 60, 1, 450000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000039', 'a7000000-0000-4000-8000-000000000005', 'SUA_MAY_NEN_DIEU_HOA', 'Kiểm tra máy nén điều hòa', 'Chẩn đoán máy nén, dây curoa và hệ thống điều khiển điều hòa.', 180, 1, 1100000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000040', 'a7000000-0000-4000-8000-000000000006', 'SUA_VET_XUOC', 'Sơn sửa vết trầy xước thân xe', 'Xử lý bề mặt và sơn sửa khu vực trầy xước theo mức độ hư hỏng.', 240, 2, 1800000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000041', 'a7000000-0000-4000-8000-000000000006', 'SON_CAN_VA', 'Sơn cục bộ và xử lý vết cấn', 'Sửa vết cấn, móp nhẹ và hoàn thiện bề mặt sơn từng chi tiết.', 300, 2, 2200000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000042', 'a7000000-0000-4000-8000-000000000006', 'SUA_CAN_BUMPER', 'Sửa chữa cản trước hoặc sau', 'Phục hồi và căn chỉnh cản va bị trầy, nứt hoặc lệch do va chạm.', 240, 2, 1500000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000043', 'a7000000-0000-4000-8000-000000000006', 'GO_MOP_THAN_VO', 'Gò và phục hồi chi tiết thân vỏ', 'Nắn chỉnh các chi tiết thân vỏ bị móp méo nhẹ sau va chạm.', 360, 2, 2500000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000044', 'a7000000-0000-4000-8000-000000000007', 'SUA_CHUA_LY_HOP', 'Kiểm tra và sửa chữa ly hợp', 'Kiểm tra hiện tượng trượt, rung hoặc khó sang số và xử lý cụm ly hợp.', 300, 2, 2000000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000045', 'a7000000-0000-4000-8000-000000000007', 'SUA_HOP_SO', 'Kiểm tra và sửa chữa hộp số', 'Chẩn đoán hộp số khó vào số, trượt số, giật số hoặc rò rỉ dầu.', 360, 2, 2800000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000046', 'a7000000-0000-4000-8000-000000000007', 'THAY_DAU_HOP_SO', 'Thay dầu hộp số', 'Thay dầu hộp số và kiểm tra tình trạng vận hành sau khi bảo dưỡng.', 120, 1, 450000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000047', 'a7000000-0000-4000-8000-000000000007', 'SUA_TRUC_TRUYEN_DONG', 'Kiểm tra và sửa trục truyền động', 'Kiểm tra khớp nối, cao su và tiếng kêu bất thường ở trục truyền động.', 180, 2, 1200000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000048', 'a7000000-0000-4000-8000-000000000008', 'VE_SINH_KHOANG_DONG_CO', 'Vệ sinh khoang động cơ', 'Vệ sinh khoang máy và kiểm tra sơ bộ tình trạng đường ống, dây điện.', 60, 1, 250000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000049', 'a7000000-0000-4000-8000-000000000008', 'THAY_LOC_GIO_DIEU_HOA', 'Thay lọc gió điều hòa', 'Kiểm tra và thay lọc gió để cải thiện lưu lượng gió và chất lượng không khí.', 30, 1, 100000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000050', 'a7000000-0000-4000-8000-000000000008', 'KIEM_TRA_SAU_SUA_CHUA', 'Kiểm tra và chạy thử sau sửa chữa', 'Kiểm tra chức năng và vận hành thử sau khi hoàn thành các hạng mục sửa chữa.', 45, 1, 200000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000051', 'a7000000-0000-4000-8000-000000000009', 'SUA_KINH_CHAN_GIO', 'Sửa chữa hoặc thay kính chắn gió', 'Tháo lắp và khắc phục kính chắn gió bị nứt, vỡ hoặc thấm nước quanh mép kính.', 180, 2, 900000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000052', 'a7000000-0000-4000-8000-000000000009', 'SUA_KINH_CUA_SO', 'Sửa chữa hoặc thay kính cửa sổ', 'Sửa cơ cấu hoặc thay kính cửa bị kẹt, vỡ và kiểm tra độ kín sau khi lắp.', 150, 1, 750000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000053', 'a7000000-0000-4000-8000-000000000009', 'SUA_GUONG_CHIEU_HAU', 'Sửa chữa gương chiếu hậu', 'Khắc phục gương bị gãy, lỏng, không gập hoặc không điều chỉnh được.', 90, 1, 450000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000054', 'a7000000-0000-4000-8000-000000000009', 'SUA_CUM_DEN_NGOAI_THAT', 'Sửa chữa cụm đèn ngoại thất', 'Khắc phục đèn pha, đèn hậu, đèn xi nhan bị nứt, hấp hơi nước hoặc lỏng chân đèn.', 120, 1, 550000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000055', 'a7000000-0000-4000-8000-000000000009', 'SUA_TAY_NAM_CUA', 'Sửa chữa tay nắm và bản lề cửa', 'Sửa tay nắm, khóa hoặc bản lề cửa bị kẹt, lỏng và khó đóng mở.', 120, 1, 500000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000056', 'a7000000-0000-4000-8000-000000000009', 'CAN_CHINH_CUA_XE', 'Căn chỉnh cửa và xử lý khe hở thân xe', 'Điều chỉnh cửa bị xệ, đóng không kín hoặc lệch khe hở sau va chạm.', 180, 2, 900000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000057', 'a7000000-0000-4000-8000-000000000009', 'SUA_NAP_CAPO_CUA_HAU', 'Sửa chữa nắp capo và cửa hậu', 'Căn chỉnh bản lề, khóa và cơ cấu đóng mở nắp capo hoặc cửa hậu.', 180, 2, 850000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000058', 'a7000000-0000-4000-8000-000000000009', 'SUA_CAN_XE_SAU_VA_CHAM', 'Sửa chữa ngoại thất sau va chạm', 'Kiểm tra và phục hồi các chi tiết ngoại thất hư hỏng do va quẹt hoặc va chạm nhẹ.', 360, 2, 2500000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000059', 'a7000000-0000-4000-8000-000000000009', 'CHONG_DOT_NUOC_THAN_VO', 'Khắc phục thấm nước và lọt gió thân xe', 'Kiểm tra gioăng kính, gioăng cửa và xử lý tiếng gió hoặc nước lọt vào cabin.', 150, 1, 700000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000060', 'a7000000-0000-4000-8000-000000000009', 'PHUC_HOI_NHE_CHI_TIET_NGOAI_THAT', 'Phục hồi và đánh bóng chi tiết ngoại thất', 'Làm sạch, xử lý xước nhẹ và phục hồi bề mặt nhựa hoặc kim loại ngoại thất.', 120, 1, 550000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000061', 'a7000000-0000-4000-8000-000000000009', 'THAY_KINH_CHAN_GIO', 'Thay mới kính chắn gió', 'Tháo kính chắn gió cũ, lắp kính mới và kiểm tra độ kín, khả năng chống nước.', 180, 2, 1200000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000062', 'a7000000-0000-4000-8000-000000000009', 'THAY_KINH_HAU', 'Thay mới kính hậu', 'Thay kính hậu bị nứt hoặc vỡ và kiểm tra hoạt động sấy kính sau lắp đặt.', 180, 2, 1000000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000063', 'a7000000-0000-4000-8000-000000000009', 'THAY_KINH_CUA_SO', 'Thay mới kính cửa sổ', 'Tháo lắp kính cửa sổ bị vỡ và kiểm tra ray kính, gioăng cùng cơ cấu nâng hạ.', 150, 1, 650000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000064', 'a7000000-0000-4000-8000-000000000009', 'THAY_GUONG_CHIEU_HAU', 'Thay mới gương chiếu hậu', 'Tháo lắp gương chiếu hậu mới và kiểm tra chức năng chỉnh điện, gập điện nếu có.', 90, 1, 350000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000065', 'a7000000-0000-4000-8000-000000000009', 'THAY_CUM_DEN_PHA', 'Thay mới cụm đèn pha', 'Thay cụm đèn pha bị nứt, vỡ hoặc hư hỏng và căn chỉnh hướng chiếu sáng.', 120, 1, 450000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000066', 'a7000000-0000-4000-8000-000000000009', 'THAY_CUM_DEN_HAU', 'Thay mới cụm đèn hậu', 'Tháo lắp cụm đèn hậu mới và kiểm tra đèn phanh, đèn hậu và đèn xi nhan.', 90, 1, 350000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000067', 'a7000000-0000-4000-8000-000000000009', 'THAY_CAN_TRUOC_SAU', 'Thay mới cản trước hoặc cản sau', 'Tháo lắp cản bị nứt, vỡ hoặc biến dạng và căn chỉnh các điểm bắt cản.', 240, 2, 1000000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000068', 'a7000000-0000-4000-8000-000000000009', 'THAY_TAI_XE', 'Thay mới tai xe hoặc dè chắn bùn', 'Thay tai xe hoặc dè chắn bùn hư hỏng, căn chỉnh khớp nối và hoàn thiện vị trí lắp.', 300, 2, 1800000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000069', 'a7000000-0000-4000-8000-000000000009', 'THAY_NAP_CAPO', 'Thay mới nắp capo', 'Tháo lắp nắp capo bị biến dạng và căn chỉnh bản lề, chốt khóa, khe hở thân xe.', 300, 2, 1500000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6)),
    ('a7100000-0000-4000-8000-000000000070', 'a7000000-0000-4000-8000-000000000009', 'THAY_CUA_XE', 'Thay mới cửa xe', 'Tháo lắp cửa xe bị hư hỏng và căn chỉnh bản lề, khóa, kính cùng khe hở thân xe.', 360, 2, 2000000, TRUE, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6))
ON DUPLICATE KEY UPDATE
    `category_id` = VALUES(`category_id`),
    `name` = VALUES(`name`),
    `description` = VALUES(`description`),
    `duration_minutes` = VALUES(`duration_minutes`),
    `required_techs` = VALUES(`required_techs`),
    `base_labor_price` = VALUES(`base_labor_price`),
    `is_active` = VALUES(`is_active`),
    `updated_at` = CURRENT_TIMESTAMP(6);

INSERT INTO `service_vehicle_pricings`
    (`id`, `service_id`, `brand`, `model`, `unit_price`, `duration_minutes`, `created_at`, `updated_at`)
SELECT
    CONCAT('a7200000-0000-4000-8000-', RIGHT(s.`id`, 12)),
    s.`id`,
    'ALL',
    'ALL',
    s.`base_labor_price`,
    s.`duration_minutes`,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM `services` s
WHERE s.`category_id` BETWEEN
    'a7000000-0000-4000-8000-000000000001'
    AND 'a7000000-0000-4000-8000-000000000009'
ON DUPLICATE KEY UPDATE
    `unit_price` = VALUES(`unit_price`),
    `duration_minutes` = VALUES(`duration_minutes`),
    `updated_at` = CURRENT_TIMESTAMP;