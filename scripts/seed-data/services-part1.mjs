/**
 * 100 dịch vụ - phần 1/2 (SVC-BD-01 .. SVC-DH-05, 50 dịch vụ).
 *
 * Định dạng: [code, name, categoryCode, durationMinutes, requiredTechs,
 *             baseLaborPrice, partSkus[]]
 *
 * `partSkus` là định mức phụ tùng mặc định áp cho mọi xe. Dịch vụ thuần công
 * (kiểm tra, chẩn đoán, cân chỉnh) dùng mảng rỗng.
 */
export const SERVICES_PART_1 = [
  // ── Bảo dưỡng định kỳ (10) ────────────────────────────────────────────────
  ["SVC-BD-01", "Thay dầu động cơ & lọc dầu", "BAODUONG", 45, 1, 450000, ["P-DAU-5W30", "P-LOC-DAU-STD"]],
  ["SVC-BD-02", "Bảo dưỡng định kỳ 10.000 km", "BAODUONG", 90, 1, 890000, ["P-DAU-5W30", "P-LOC-DAU-STD", "P-LOC-GIO"]],
  ["SVC-BD-03", "Bảo dưỡng định kỳ 20.000 km", "BAODUONG", 120, 1, 1450000, ["P-DAU-5W30", "P-LOC-DAU-PRM", "P-LOC-GIO", "P-LOC-DH"]],
  ["SVC-BD-04", "Bảo dưỡng định kỳ 40.000 km", "BAODUONG", 180, 2, 2250000, ["P-DAU-5W30", "P-LOC-DAU-PRM", "P-LOC-GIO", "P-LOC-XANG", "P-DC-BUGI-ITH"]],
  ["SVC-BD-05", "Bảo dưỡng định kỳ 60.000 km", "BAODUONG", 240, 2, 3150000, ["P-DAU-5W30", "P-LOC-DAU-PRM", "P-LOC-GIO", "P-LOC-XANG", "P-DC-BUGI-ITH", "P-TH-NUOC-MAT"]],
  ["SVC-BD-06", "Bảo dưỡng định kỳ 80.000 km", "BAODUONG", 300, 2, 3980000, ["P-DAU-5W30", "P-LOC-DAU-PRM", "P-LOC-GIO", "P-LOC-XANG", "P-DC-BUGI-ITH", "P-DC-CUROA-TONG", "P-TH-NUOC-MAT"]],
  ["SVC-BD-07", "Bảo dưỡng định kỳ 100.000 km", "BAODUONG", 360, 3, 4850000, ["P-DAU-5W30", "P-LOC-DAU-PRM", "P-LOC-GIO", "P-LOC-XANG", "P-DC-BUGI-ITH", "P-DC-CUROA-CAM", "P-DC-BOM-NUOC", "P-TH-NUOC-MAT"]],
  ["SVC-BD-08", "Thay dầu hộp số tự động ATF", "BAODUONG", 120, 1, 1250000, ["P-DAU-ATF", "P-LOC-HOP-SO"]],
  ["SVC-BD-09", "Thay dầu hộp số CVT", "BAODUONG", 120, 1, 1320000, ["P-DAU-CVT", "P-LOC-HOP-SO"]],
  ["SVC-BD-10", "Thay dầu cầu và vi sai", "BAODUONG", 90, 1, 780000, ["P-DAU-CAU"]],

  // ── Sửa chữa máy & gầm (10) ───────────────────────────────────────────────
  ["SVC-MG-01", "Thay giảm chấn trước (một bên)", "MAYGAM", 120, 1, 1450000, ["P-GAM-GIAM-CHAN-TRUOC"]],
  ["SVC-MG-02", "Thay cặp giảm chấn trước", "MAYGAM", 180, 2, 2450000, ["P-GAM-GIAM-CHAN-TRUOC", "P-GAM-GOI-DO"]],
  ["SVC-MG-03", "Thay cặp giảm chấn sau", "MAYGAM", 150, 2, 2180000, ["P-GAM-GIAM-CHAN-SAU", "P-GAM-GOI-DO"]],
  ["SVC-MG-04", "Thay lò xo giảm chấn", "MAYGAM", 150, 1, 1650000, ["P-GAM-LO-XO"]],
  ["SVC-MG-05", "Thay rô tuyn lái", "MAYGAM", 120, 1, 1250000, ["P-GAM-RO-TUYN-LAI"]],
  ["SVC-MG-06", "Thay rô tuyn cân bằng", "MAYGAM", 90, 1, 980000, ["P-GAM-RO-TUYN-CAN", "P-GAM-CAO-SU-CAN"]],
  ["SVC-MG-07", "Thay cao su cân bằng", "MAYGAM", 90, 1, 890000, ["P-GAM-CAO-SU-CAN"]],
  ["SVC-MG-08", "Thay bạc đạn moay ơ", "MAYGAM", 150, 1, 1980000, ["P-GAM-BAC-DAN"]],
  ["SVC-MG-09", "Thay dây curoa cam & căng cam", "MAYGAM", 240, 2, 2850000, ["P-DC-CUROA-CAM"]],
  ["SVC-MG-10", "Thay dây curoa tổng", "MAYGAM", 90, 1, 890000, ["P-DC-CUROA-TONG"]],

  // ── Hệ thống phanh (10) ───────────────────────────────────────────────────
  ["SVC-PH-01", "Thay má phanh trước", "PHANH", 90, 1, 890000, ["P-PHANH-MA-TRUOC"]],
  ["SVC-PH-02", "Thay má phanh sau", "PHANH", 90, 1, 850000, ["P-PHANH-MA-SAU"]],
  ["SVC-PH-03", "Thay má phanh trước & sau", "PHANH", 150, 1, 1450000, ["P-PHANH-MA-TRUOC", "P-PHANH-MA-SAU"]],
  ["SVC-PH-04", "Thay đĩa phanh trước", "PHANH", 120, 1, 1250000, ["P-PHANH-DIA-TRUOC", "P-PHANH-MA-TRUOC"]],
  ["SVC-PH-05", "Thay đĩa phanh sau", "PHANH", 120, 1, 1180000, ["P-PHANH-DIA-SAU", "P-PHANH-MA-SAU"]],
  ["SVC-PH-06", "Thay heo phanh trước", "PHANH", 150, 1, 1680000, ["P-PHANH-HEO-TRUOC", "P-DAU-PHANH"]],
  ["SVC-PH-07", "Thay heo phanh sau", "PHANH", 150, 1, 1580000, ["P-PHANH-HEO-SAU", "P-DAU-PHANH"]],
  ["SVC-PH-08", "Thay dầu phanh & xả khí", "PHANH", 60, 1, 380000, ["P-DAU-PHANH"]],
  ["SVC-PH-09", "Bảo dưỡng hệ thống phanh toàn bộ", "PHANH", 180, 1, 1580000, ["P-DAU-PHANH", "P-PHANH-BU-LONG"]],
  ["SVC-PH-10", "Sửa chữa đường ống phanh rò rỉ", "PHANH", 240, 2, 2250000, ["P-DAU-PHANH", "P-PHANH-BU-LONG"]],

  // ── Lốp & cân chỉnh (8) ───────────────────────────────────────────────────
  ["SVC-LP-01", "Thay lốp (một bánh)", "LOP", 45, 1, 180000, []],
  ["SVC-LP-02", "Thay lốp (bốn bánh)", "LOP", 90, 2, 620000, []],
  ["SVC-LP-03", "Cân bằng động bốn bánh", "LOP", 60, 1, 320000, []],
  ["SVC-LP-04", "Cân chỉnh góc đặt bánh xe (3D)", "LOP", 90, 1, 680000, []],
  ["SVC-LP-05", "Đảo lốp định kỳ", "LOP", 45, 1, 220000, []],
  ["SVC-LP-06", "Vá lốp không săm", "LOP", 30, 1, 120000, []],
  ["SVC-LP-07", "Thay van và bơm lốp", "LOP", 30, 1, 150000, []],
  ["SVC-LP-08", "Kiểm tra & cân chỉnh áp suất lốp", "LOP", 20, 1, 80000, []],

  // ── Điện & ắc quy (8) ─────────────────────────────────────────────────────
  ["SVC-DI-01", "Thay ắc quy 12V 60Ah", "DIEN", 30, 1, 180000, ["P-DIEN-ACQUY-60"]],
  ["SVC-DI-02", "Thay ắc quy 12V 70Ah", "DIEN", 30, 1, 180000, ["P-DIEN-ACQUY-70"]],
  ["SVC-DI-03", "Thay ắc quy AGM start-stop", "DIEN", 45, 1, 250000, ["P-DIEN-ACQUY-AGM"]],
  ["SVC-DI-04", "Thay máy phát điện", "DIEN", 240, 2, 2850000, ["P-DIEN-MAY-PHAT"]],
  ["SVC-DI-05", "Thay mô tơ đề", "DIEN", 210, 2, 2450000, ["P-DIEN-MO-TO-DE"]],
  ["SVC-DI-06", "Chẩn đoán hệ thống điện bằng máy", "DIEN", 60, 1, 450000, []],
  ["SVC-DI-07", "Sửa chữa hệ thống sạc", "DIEN", 180, 2, 1850000, ["P-DIEN-CAU-CHI"]],
  ["SVC-DI-08", "Vệ sinh & siết cọc bình", "DIEN", 30, 1, 120000, []],
];

/** 100 dịch vụ - phần 2/2 do file `services-part2.mjs` cung cấp. */
export const SERVICES_PART_1_COUNT = SERVICES_PART_1.length;
