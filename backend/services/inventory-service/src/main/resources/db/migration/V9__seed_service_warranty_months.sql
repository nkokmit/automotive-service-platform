-- Gán hạn bảo hành mặc định cho danh mục dịch vụ đã seed.
--
-- Bối cảnh: cột `warranty_months` được thêm ở V8 với giá trị mặc định 0
-- (không bảo hành). Dịch vụ mới tạo qua form quản trị sẽ có hạn do admin
-- nhập; migration này gán hạn khởi đầu cho các dịch vụ đã có sẵn trong
-- catalog để dữ liệu demo/demo scenario sinh được phiếu bảo hành.
--
-- Nguyên tắc đặt hạn:
--   - Dịch vụ chẩn đoán/kiểm tra (chỉ tư vấn, không thay thế linh kiện): 0 tháng.
--   - Bảo dưỡng định kỳ (dầu, lọc, vệ sinh): 1-3 tháng.
--   - Thay thế linh kiện phụ tùng: 6-12 tháng.
--   - Sơn/đồ sơn, gò thân vỏ: 12-24 tháng.
--   - Thay kính/đèn/chi tiết ngoại thất mới: 12 tháng.
--
-- UPDATE theo `code` (khóa nghiệp vụ ổn định) nên chạy lại nhiều lần vẫn
-- cho kết quả như nhất.
UPDATE `services` SET `warranty_months` = 0 WHERE `code` IN (
    'CHAN_DOAN_TONG_QUAT', 'KIEM_TRA_DEN_BAO_LOI', 'KIEM_TRA_XE_KHONG_NO',
    'KIEM_TRA_TIEN_CHUYEN', 'KIEM_TRA_TIEN_MUA', 'KIEM_TRA_RUNG_GIAT',
    'KIEM_TRA_CHAY_DAU', 'KIEM_TRA_PHANH', 'KIEM_TRA_DIEN', 'KIEM_TRA_DIEU_HOA',
    'KIEM_TRA_SAU_SUA_CHUA'
);

UPDATE `services` SET `warranty_months` = 1 WHERE `code` IN (
    'VE_SINH_KIM_PHUN', 'VE_SINH_BUOM_GA', 'VE_SINH_KHOANG_DONG_CO',
    'BAO_DUONG_PHANH', 'THAY_DAU_PHANH', 'SUA_CHUA_PHANH_TAY',
    'CAN_CHINH_THUOC_LAI', 'CAN_BANG_DONG_BANH', 'TIEN_LAI_DIA_PHANH'
);

UPDATE `services` SET `warranty_months` = 3 WHERE `code` IN (
    'THAY_DAU_HOP_SO', 'THAY_LOC_GIO_DIEU_HOA', 'THAY_DAY_CAM'
);

UPDATE `services` SET `warranty_months` = 6 WHERE `code` IN (
    'SUA_CHUA_DONG_CO_CO_BAN', 'SUA_CHUA_XUPAP', 'SUA_CHUA_KHONG_TAI',
    'SUA_CHUA_RO_DAU', 'SUA_CHUA_HE_THONG_LAM_MAT', 'SUA_CHUA_TURBO',
    'SUA_MAY_DE', 'SUA_MAY_PHAT', 'SUA_HE_THONG_DEN', 'SUA_CUA_KINH_DIEN',
    'NAP_GAS_DIEU_HOA', 'SUA_MAY_NEN_DIEU_HOA', 'SUA_CHUA_LY_HOP',
    'SUA_HOP_SO', 'SUA_TRUC_TRUYEN_DONG', 'THAY_MA_PHANH', 'THAY_DIA_PHANH'
);

UPDATE `services` SET `warranty_months` = 12 WHERE `code` IN (
    'THAY_PHUOC', 'THAY_ROTYN', 'THAY_BAC_CAO_SU_GAM', 'THAY_AC_QUY',
    'SUA_VET_XUOC', 'SON_CAN_VA', 'SUA_CAN_BUMPER', 'GO_MOP_THAN_VO',
    'SUA_KINH_CHAN_GIO', 'SUA_KINH_CUA_SO', 'SUA_GUONG_CHIEU_HAU',
    'SUA_CUM_DEN_NGOAI_THAT', 'SUA_TAY_NAM_CUA', 'CAN_CHINH_CUA_XE',
    'SUA_NAP_CAPO_CUA_HAU', 'SUA_CAN_XE_SAU_VA_CHAM',
    'CHONG_DOT_NUOC_THAN_VO', 'PHUC_HOI_NHE_NGOAI_THAT',
    'THAY_KINH_CHAN_GIO', 'THAY_KINH_HAU', 'THAY_KINH_CUA_SO',
    'THAY_GUONG_CHIEU_HAU', 'THAY_CUM_DEN_PHA', 'THAY_CUM_DEN_HAU',
    'THAY_CAN_TRUOC_SAU', 'THAY_TAI_XE', 'THAY_NAP_CAPO', 'THAY_CUA_XE',
    'VA_DAP_LOP'
);