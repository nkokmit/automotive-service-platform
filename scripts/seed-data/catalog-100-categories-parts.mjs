/**
 * Danh mục + phụ tùng cho seed 100 dịch vụ.
 *
 * Quy ước SKU: `<nhóm>-<chi tiết>`, không trùng `uk_parts_sku`.
 */

/** Nhóm dịch vụ: [code, name, description]. */
export const SERVICE_CATEGORIES = [
  ["BAODUONG", "Bảo dưỡng định kỳ", "Bảo dưỡng theo mốc km và khuyến cáo nhà sản xuất."],
  ["MAYGAM", "Sửa chữa máy & gầm", "Khắc phục hư hỏng động cơ, hệ thống treo và khung gầm."],
  ["PHANH", "Hệ thống phanh", "Bảo dưỡng, thay thế má phanh, đĩa phanh và dầu phanh."],
  ["LOP", "Lốp & cân chỉnh", "Thay lốp, cân bằng động và cân chỉnh góc đặt bánh xe."],
  ["DIEN", "Điện & ắc quy", "Chẩn đoán hệ thống điện, máy phát, đề và ắc quy."],
  ["DIEUHOA", "Điều hòa", "Bảo dưỡng, nạp ga và sửa chữa hệ thống điều hòa."],
  ["SONTHANVO", "Sơn & thân vỏ", "Sơn, gò hàn và phục hồi thân vỏ trong phòng sơn kín."],
  ["NOITHAT", "Nội thất & detailing", "Vệ sinh nội thất, đánh bóng và chăm sóc bề mặt sơn."],
  ["KINH", "Kính & gạt mưa", "Thay kính chắn gió, gạt mưa và xử lý rò rỉ."],
  ["DEN", "Đèn & tín hiệu", "Sửa chữa, nâng cấp đèn chiếu sáng và đèn tín hiệu."],
  ["CHANDOAN", "Kiểm tra chẩn đoán", "Đọc lỗi, kiểm tra tổng quát và tư vấn kỹ thuật."],
  ["TRUYENDONG", "Truyền động & hộp số", "Bảo dưỡng hộp số, cầu, trục và hệ thống dẫn động."],
];

/** Nhóm phụ tùng: [code, name, description]. */
export const PART_CATEGORIES = [
  ["DAUNHOT", "Dầu nhớt & phụ gia", "Dầu động cơ, dầu hộp số, dầu phanh và phụ gia."],
  ["LOC", "Lọc các loại", "Lọc dầu, lọc gió, lọc nhiên liệu và lọc điều hòa."],
  ["PHANH", "Phanh", "Má phanh, đĩa phanh, heo phanh và dầu phanh."],
  ["GAM", "Gầm & treo", "Giảm chấn, phuộc, rô tuyn, cao su cân bằng."],
  ["DONGCO", "Động cơ", "Dây curoa, bugi, bơm nước, gioăng và van."],
  ["DIEN", "Điện & ắc quy", "Ắc quy, máy phát, mô tơ đề, bóng đèn, cảm biến."],
  ["DIEUHOA", "Điều hòa", "Ga lạnh, lốc điều hòa, lọc gió điều hòa."],
  ["THANVO", "Thân vỏ & kính", "Kính, gạt mưa, gương, vật tư sơn."],
  ["NOITHAT", "Nội thất", "Bọc ghế, thảm lót và dung dịch vệ sinh nội thất."],
  ["TIEUHAO", "Vật tư tiêu hao", "Nước làm mát, nước rửa kính, keo, bu lông, mỡ."],
];

/**
 * Phụ tùng: [sku, name, partCategoryCode, brand, unit, sellingPrice, minStock].
 */
export const PARTS = [
  // Dầu nhớt & phụ gia
  ["P-DAU-5W30", "Dầu động cơ tổng hợp 5W-30 (4L)", "DAUNHOT", "Castrol", "Can", 890000, 20],
  ["P-DAU-0W20", "Dầu động cơ tổng hợp 0W-20 (4L)", "DAUNHOT", "Mobil 1", "Can", 1150000, 15],
  ["P-DAU-10W40", "Dầu động cơ bán tổng hợp 10W-40 (4L)", "DAUNHOT", "Shell", "Can", 620000, 25],
  ["P-DAU-ATF", "Dầu hộp số tự động ATF (4L)", "DAUNHOT", "Idemitsu", "Can", 1450000, 10],
  ["P-DAU-CVT", "Dầu hộp số CVT (4L)", "DAUNHOT", "Toyota", "Can", 1580000, 10],
  ["P-DAU-PHANH", "Dầu phanh DOT4 (0.5L)", "DAUNHOT", "Bosch", "Chai", 185000, 20],
  ["P-DAU-TRO-LUC", "Dầu trợ lực lái (1L)", "DAUNHOT", "Caltex", "Chai", 295000, 10],
  ["P-DAU-CAU", "Dầu cầu và vi sai (1L)", "DAUNHOT", "Total", "Chai", 420000, 10],

  // Lọc
  ["P-LOC-DAU-STD", "Lọc dầu động cơ (tiêu chuẩn)", "LOC", "Mahle", "Cái", 185000, 30],
  ["P-LOC-DAU-PRM", "Lọc dầu động cơ (cao cấp)", "LOC", "Mann-Filter", "Cái", 320000, 20],
  ["P-LOC-GIO", "Lọc gió động cơ", "LOC", "Mahle", "Cái", 280000, 25],
  ["P-LOC-XANG", "Lọc nhiên liệu xăng", "LOC", "Denso", "Cái", 450000, 15],
  ["P-LOC-DAU-DIESEL", "Lọc nhiên liệu diesel", "LOC", "Denso", "Cái", 680000, 12],
  ["P-LOC-DH", "Lọc gió điều hòa", "LOC", "Denso", "Cái", 320000, 25],
  ["P-LOC-HOP-SO", "Lọc dầu hộp số", "LOC", "Aisin", "Cái", 590000, 10],

  // Phanh
  ["P-PHANH-MA-TRUOC", "Má phanh trước (bộ)", "PHANH", "Brembo", "Bộ", 1250000, 15],
  ["P-PHANH-MA-SAU", "Má phanh sau (bộ)", "PHANH", "Brembo", "Bộ", 980000, 15],
  ["P-PHANH-DIA-TRUOC", "Đĩa phanh trước", "PHANH", "Brembo", "Cái", 1850000, 10],
  ["P-PHANH-DIA-SAU", "Đĩa phanh sau", "PHANH", "Brembo", "Cái", 1420000, 8],
  ["P-PHANH-HEO-TRUOC", "Heo phanh trước", "PHANH", "Nissin", "Cái", 2650000, 6],
  ["P-PHANH-HEO-SAU", "Heo phanh sau", "PHANH", "Nissin", "Cái", 2150000, 6],
  ["P-PHANH-BU-LONG", "Bu lông heo phanh (bộ)", "PHANH", "OEM", "Bộ", 120000, 20],

  // Gầm & treo
  ["P-GAM-GIAM-CHAN-TRUOC", "Giảm chấn trước", "GAM", "KYB", "Cái", 1850000, 10],
  ["P-GAM-GIAM-CHAN-SAU", "Giảm chấn sau", "GAM", "KYB", "Cái", 1520000, 10],
  ["P-GAM-LO-XO", "Lò xo giảm chấn", "GAM", "OEM", "Cái", 890000, 8],
  ["P-GAM-RO-TUYN-LAI", "Rô tuyn lái", "GAM", "555", "Cái", 620000, 12],
  ["P-GAM-RO-TUYN-CAN", "Rô tuyn cân bằng", "GAM", "555", "Cái", 380000, 15],
  ["P-GAM-CAO-SU-CAN", "Cao su cân bằng", "GAM", "OEM", "Cái", 260000, 15],
  ["P-GAM-BAC-DAN", "Bạc đạn moay ơ", "GAM", "NSK", "Cái", 890000, 10],
  ["P-GAM-GOI-DO", "Gối đỡ giảm chấn", "GAM", "OEM", "Cái", 460000, 12],

  // Động cơ
  ["P-DC-CUROA-CAM", "Dây curoa cam", "DONGCO", "Gates", "Cái", 1250000, 8],
  ["P-DC-CUROA-TONG", "Dây curoa tổng", "DONGCO", "Mitsuboshi", "Cái", 580000, 12],
  ["P-DC-BUGI-ITH", "Bugi iridium (bộ 4)", "DONGCO", "NGK", "Bộ", 1450000, 10],
  ["P-DC-BUGI-STD", "Bugi tiêu chuẩn (bộ 4)", "DONGCO", "Denso", "Bộ", 620000, 15],
  ["P-DC-BOM-NUOC", "Bơm nước làm mát", "DONGCO", "Aisin", "Cái", 1650000, 8],
  ["P-DC-GIOANG-NAP", "Gioăng nắp máy", "DONGCO", "OEM", "Cái", 780000, 8],
  ["P-DC-VAN-HANG-NHIET", "Van hằng nhiệt", "DONGCO", "Tama", "Cái", 450000, 10],
  ["P-DC-BINH-DAU-TRO-LUC", "Bình dầu trợ lực lái", "DONGCO", "OEM", "Cái", 920000, 6],

  // Điện
  ["P-DIEN-ACQUY-60", "Ắc quy 12V 60Ah", "DIEN", "GS", "Bình", 1850000, 12],
  ["P-DIEN-ACQUY-70", "Ắc quy 12V 70Ah", "DIEN", "GS", "Bình", 2250000, 10],
  ["P-DIEN-ACQUY-AGM", "Ắc quy AGM start-stop", "DIEN", "Varta", "Bình", 3450000, 6],
  ["P-DIEN-MAY-PHAT", "Máy phát điện", "DIEN", "Denso", "Cái", 4650000, 5],
  ["P-DIEN-MO-TO-DE", "Mô tơ đề", "DIEN", "Denso", "Cái", 3850000, 5],
  ["P-DIEN-BONG-LED-H4", "Bóng đèn LED H4 (cặp)", "DIEN", "Philips", "Cặp", 1250000, 15],
  ["P-DIEN-BONG-LED-H7", "Bóng đèn LED H7 (cặp)", "DIEN", "Philips", "Cặp", 1350000, 15],
  ["P-DIEN-CAU-CHI", "Bộ cầu chì dự phòng", "DIEN", "OEM", "Bộ", 85000, 30],
  ["P-DIEN-CAM-BIEN-OXY", "Cảm biến oxy", "DIEN", "Denso", "Cái", 2450000, 6],

  // Điều hòa
  ["P-DH-GA-R134", "Ga lạnh R134a (bình)", "DIEUHOA", "Honeywell", "Bình", 680000, 15],
  ["P-DH-GA-R1234YF", "Ga lạnh R1234yf", "DIEUHOA", "Chemours", "Bình", 1450000, 8],
  ["P-DH-LOC-GIO", "Lọc gió điều hòa than hoạt tính", "DIEUHOA", "Denso", "Cái", 420000, 20],
  ["P-DH-LOC-LANH", "Lọc lạnh (phanh lọc)", "DIEUHOA", "Denso", "Cái", 380000, 15],
  ["P-DH-DAN-NONG", "Dàn nóng điều hòa", "DIEUHOA", "OEM", "Cái", 2850000, 5],
  ["P-DH-LOC-DIEU-HOA", "Lốc điều hòa", "DIEUHOA", "Denso", "Cái", 6850000, 4],
  ["P-DH-QUAT-DAN-NONG", "Quạt dàn nóng", "DIEUHOA", "OEM", "Cái", 1650000, 6],

  // Thân vỏ & kính
  ["P-TV-KINH-LAI", "Kính chắn gió trước", "THANVO", "Saint-Gobain", "Tấm", 4850000, 4],
  ["P-TV-GAT-MUA", "Gạt mưa (cặp)", "THANVO", "Bosch", "Cặp", 480000, 25],
  ["P-TV-GUONG-HAU", "Gương hậu điện", "THANVO", "OEM", "Cái", 1950000, 5],
  ["P-TV-SON-LOT", "Sơn lót chống gỉ (1L)", "THANVO", "PPG", "Lon", 620000, 15],
  ["P-TV-SON-MAU", "Sơn màu (1L)", "THANVO", "PPG", "Lon", 780000, 15],
  ["P-TV-SON-BONG", "Sơn bóng clear coat (1L)", "THANVO", "PPG", "Lon", 690000, 15],
  ["P-TV-BOT-BA", "Bột bả và keo trám", "THANVO", "3M", "Hộp", 340000, 12],
  ["P-TV-CAM-BIEN-MUA", "Cảm biến gạt mưa tự động", "THANVO", "OEM", "Cái", 1250000, 5],

  // Nội thất
  ["P-NT-VE-SINH", "Dung dịch vệ sinh nội thất (1L)", "NOITHAT", "Sonax", "Chai", 285000, 20],
  ["P-NT-DANH-BONG", "Xi đánh bóng sơn", "NOITHAT", "Meguiar's", "Hộp", 520000, 15],
  ["P-NT-KHAN-VI-SOI", "Khăn lau vi sợi (bộ 5)", "NOITHAT", "3M", "Bộ", 180000, 25],
  ["P-NT-BOC-GHE-DA", "Bọc ghế da cao cấp", "NOITHAT", "OEM", "Bộ", 8500000, 3],
  ["P-NT-THAM-LOT", "Thảm lót sàn", "NOITHAT", "OEM", "Bộ", 1250000, 8],

  // Vật tư tiêu hao
  ["P-TH-NUOC-MAT", "Nước làm mát động cơ (4L)", "TIEUHAO", "Caltex", "Can", 385000, 25],
  ["P-TH-NUOC-RUA-KINH", "Nước rửa kính (2L)", "TIEUHAO", "Sonax", "Can", 95000, 30],
  ["P-TH-KEO-RON", "Keo ron và keo dán kính", "TIEUHAO", "3M", "Tuýp", 210000, 20],
  ["P-TH-BU-LONG-OC", "Bộ bu lông ốc tiêu chuẩn", "TIEUHAO", "OEM", "Bộ", 150000, 25],
  ["P-TH-MO-BOI-TRON", "Mỡ bôi trơn đa dụng", "TIEUHAO", "Castrol", "Hộp", 165000, 20],
  ["P-TH-VS-DONG-CO", "Dung dịch vệ sinh động cơ", "TIEUHAO", "Liqui Moly", "Chai", 380000, 15],
];

/**
 * Hãng + dòng xe phổ biến thị trường Việt Nam.
 *
 * [brand, model, priceMultiplier] - hệ số giá công so với xe phổ thông.
 *
 * Key phải khớp `vehicles.make/model` sau khi `normalizeVehicleName` (Title
 * Case) rồi uppercase lên: "Mercedes-Benz" → "MERCEDES-BENZ".
 */
export const VEHICLES = [
  ["TOYOTA", "VIOS", 1.0],
  ["TOYOTA", "CAMRY", 1.35],
  ["TOYOTA", "COROLLA CROSS", 1.2],
  ["HONDA", "CITY", 1.0],
  ["HONDA", "CR-V", 1.3],
  ["MAZDA", "MAZDA3", 1.05],
  ["MAZDA", "CX-5", 1.3],
  ["HYUNDAI", "ACCENT", 0.95],
  ["HYUNDAI", "TUCSON", 1.25],
  ["KIA", "MORNING", 0.85],
  ["KIA", "SORENTO", 1.35],
  ["FORD", "RANGER", 1.3],
  ["MITSUBISHI", "XPANDER", 1.0],
  ["VINFAST", "VF 8", 1.4],
  ["MERCEDES-BENZ", "C200", 1.9],
  ["BMW", "320I", 2.0],
];
