/**
 * 100 dịch vụ - phần 2/2 (54 dịch vụ còn lại).
 *
 * Định dạng: [code, name, categoryCode, durationMinutes, requiredTechs,
 *             baseLaborPrice, partSkus[]]
 */
export const SERVICES_PART_2 = [
  // ── Điều hòa (9) ──────────────────────────────────────────────────────────
  ["SVC-DH-01", "Bảo dưỡng điều hòa toàn bộ", "DIEUHOA", 90, 1, 650000, ["P-DH-LOC-GIO"]],
  ["SVC-DH-02", "Nạp ga điều hòa R134a", "DIEUHOA", 60, 1, 380000, ["P-DH-GA-R134"]],
  ["SVC-DH-03", "Nạp ga điều hòa R1234yf", "DIEUHOA", 60, 1, 480000, ["P-DH-GA-R1234YF"]],
  ["SVC-DH-04", "Thay lọc gió điều hòa", "DIEUHOA", 30, 1, 150000, ["P-DH-LOC-GIO"]],
  ["SVC-DH-05", "Thay lốc điều hòa", "DIEUHOA", 300, 2, 3450000, ["P-DH-LOC-DIEU-HOA", "P-DH-GA-R134", "P-DH-LOC-LANH"]],
  ["SVC-DH-06", "Thay dàn nóng điều hòa", "DIEUHOA", 240, 2, 2250000, ["P-DH-DAN-NONG", "P-DH-GA-R134"]],
  ["SVC-DH-07", "Thay quạt dàn nóng", "DIEUHOA", 120, 1, 780000, ["P-DH-QUAT-DAN-NONG"]],
  ["SVC-DH-08", "Thay lọc lạnh (phanh lọc)", "DIEUHOA", 90, 1, 620000, ["P-DH-LOC-LANH", "P-DH-GA-R134"]],
  ["SVC-DH-09", "Sửa chữa rò rỉ ga điều hòa", "DIEUHOA", 180, 1, 1250000, ["P-DH-GA-R134"]],

  // ── Sơn & thân vỏ (10) ────────────────────────────────────────────────────
  ["SVC-SV-01", "Sơn lại cản trước", "SONTHANVO", 480, 2, 2850000, ["P-TV-SON-LOT", "P-TV-SON-MAU", "P-TV-SON-BONG"]],
  ["SVC-SV-02", "Sơn lại cản sau", "SONTHANVO", 480, 2, 2850000, ["P-TV-SON-LOT", "P-TV-SON-MAU", "P-TV-SON-BONG"]],
  ["SVC-SV-03", "Sơn lại cánh cửa", "SONTHANVO", 600, 2, 3450000, ["P-TV-SON-LOT", "P-TV-SON-MAU", "P-TV-SON-BONG"]],
  ["SVC-SV-04", "Sơn lại nắp ca-pô", "SONTHANVO", 600, 2, 3650000, ["P-TV-SON-LOT", "P-TV-SON-MAU", "P-TV-SON-BONG"]],
  ["SVC-SV-05", "Gò và sơn phục hồi cản", "SONTHANVO", 720, 2, 4250000, ["P-TV-BOT-BA", "P-TV-SON-LOT", "P-TV-SON-MAU", "P-TV-SON-BONG"]],
  ["SVC-SV-06", "Sơn phục hồi toàn thân", "SONTHANVO", 2880, 3, 18500000, ["P-TV-SON-LOT", "P-TV-SON-MAU", "P-TV-SON-BONG", "P-TV-BOT-BA"]],
  ["SVC-SV-07", "Hàn kéo nắn khung thân vỏ", "SONTHANVO", 960, 3, 6850000, ["P-TV-BOT-BA", "P-TV-SON-LOT", "P-TV-SON-MAU"]],
  ["SVC-SV-08", "Đánh bóng & phục hồi sơn", "SONTHANVO", 180, 1, 1850000, ["P-NT-DANH-BONG"]],
  ["SVC-SV-09", "Xử lý gỉ sét gầm xe", "SONTHANVO", 480, 2, 3450000, ["P-TV-SON-LOT"]],
  ["SVC-SV-10", "Dán keo bảo vệ thân xe (PPF)", "SONTHANVO", 720, 2, 12500000, ["P-TV-BOT-BA"]],

  // ── Nội thất & detailing (8) ───────────────────────────────────────────────
  ["SVC-NT-01", "Vệ sinh nội thất toàn bộ", "NOITHAT", 240, 2, 1850000, ["P-NT-VE-SINH", "P-NT-KHAN-VI-SOI"]],
  ["SVC-NT-02", "Vệ sinh nội thất cơ bản", "NOITHAT", 120, 1, 850000, ["P-NT-VE-SINH", "P-NT-KHAN-VI-SOI"]],
  ["SVC-NT-03", "Rửa xe & hút bụi cao cấp", "NOITHAT", 90, 1, 380000, ["P-NT-VE-SINH"]],
  ["SVC-NT-04", "Xử lý mùi hôi nội thất", "NOITHAT", 120, 1, 750000, ["P-NT-VE-SINH"]],
  ["SVC-NT-05", "Bọc ghế da cao cấp", "NOITHAT", 1440, 3, 2850000, ["P-NT-BOC-GHE-DA"]],
  ["SVC-NT-06", "Lắp thảm lót sàn", "NOITHAT", 60, 1, 280000, ["P-NT-THAM-LOT"]],
  ["SVC-NT-07", "Đánh bóng và phủ ceramic nội thất", "NOITHAT", 300, 2, 3850000, ["P-NT-DANH-BONG", "P-NT-VE-SINH"]],
  ["SVC-NT-08", "Vệ sinh khoang động cơ", "NOITHAT", 90, 1, 550000, ["P-TH-VS-DONG-CO"]],

  // ── Kính & gạt mưa (7) ────────────────────────────────────────────────────
  ["SVC-KI-01", "Thay kính chắn gió trước", "KINH", 240, 2, 2450000, ["P-TV-KINH-LAI", "P-TH-KEO-RON"]],
  ["SVC-KI-02", "Thay kính hậu", "KINH", 180, 2, 1850000, ["P-TH-KEO-RON"]],
  ["SVC-KI-03", "Thay gạt mưa (cặp)", "KINH", 30, 1, 120000, ["P-TV-GAT-MUA"]],
  ["SVC-KI-04", "Thay gương hậu điện", "KINH", 120, 1, 850000, ["P-TV-GUONG-HAU"]],
  ["SVC-KI-05", "Xử lý rò rỉ nước vào kính", "KINH", 240, 1, 1450000, ["P-TH-KEO-RON"]],
  ["SVC-KI-06", "Thay cảm biến gạt mưa tự động", "KINH", 90, 1, 620000, ["P-TV-CAM-BIEN-MUA"]],
  ["SVC-KI-07", "Đánh bóng kính chắn gió", "KINH", 90, 1, 480000, ["P-NT-DANH-BONG"]],

  // ── Đèn & tín hiệu (7) ────────────────────────────────────────────────────
  ["SVC-DN-01", "Nâng cấp đèn LED H4", "DEN", 90, 2, 580000, ["P-DIEN-BONG-LED-H4"]],
  ["SVC-DN-02", "Nâng cấp đèn LED H7", "DEN", 90, 2, 580000, ["P-DIEN-BONG-LED-H7"]],
  ["SVC-DN-03", "Thay bóng đèn pha (một bên)", "DEN", 45, 1, 220000, []],
  ["SVC-DN-04", "Thay cụm đèn hậu", "DEN", 120, 1, 680000, []],
  ["SVC-DN-05", "Sửa chữa hệ thống đèn tín hiệu", "DEN", 150, 1, 850000, ["P-DIEN-CAU-CHI"]],
  ["SVC-DN-06", "Căn chỉnh góc chiếu đèn pha", "DEN", 45, 1, 280000, []],
  ["SVC-DN-07", "Lắp đèn sương mù", "DEN", 120, 1, 780000, []],

  // ── Kiểm tra chẩn đoán (8) ────────────────────────────────────────────────
  ["SVC-CD-01", "Đọc lỗi bằng máy chẩn đoán", "CHANDOAN", 45, 1, 350000, []],
  ["SVC-CD-02", "Kiểm tra tổng quát 50 hạng mục", "CHANDOAN", 90, 1, 680000, []],
  ["SVC-CD-03", "Kiểm tra trước chuyến đi dài", "CHANDOAN", 60, 1, 450000, []],
  ["SVC-CD-04", "Chẩn đoán tiếng ồn gầm xe", "CHANDOAN", 120, 1, 780000, []],
  ["SVC-CD-05", "Chẩn đoán rung lắc vô lăng", "CHANDOAN", 120, 1, 780000, []],
  ["SVC-CD-06", "Kiểm tra và tư vấn mua xe cũ", "CHANDOAN", 180, 1, 1250000, []],
  ["SVC-CD-07", "Kiểm tra khí thải & bảo vệ môi trường", "CHANDOAN", 60, 1, 480000, []],
  ["SVC-CD-08", "Tư vấn kỹ thuật & lập kế hoạch bảo dưỡng", "CHANDOAN", 30, 1, 200000, []],

  // ── Truyền động & hộp số (5) ──────────────────────────────────────────────
  ["SVC-TD-01", "Bảo dưỡng hộp số tự động", "TRUYENDONG", 180, 2, 1850000, ["P-DAU-ATF", "P-LOC-HOP-SO"]],
  ["SVC-TD-02", "Bảo dưỡng hộp số CVT", "TRUYENDONG", 180, 2, 1950000, ["P-DAU-CVT", "P-LOC-HOP-SO"]],
  ["SVC-TD-03", "Thay dầu trợ lực lái", "TRUYENDONG", 90, 1, 650000, ["P-DAU-TRO-LUC"]],
  ["SVC-TD-04", "Sửa chữa rò rỉ dầu hộp số", "TRUYENDONG", 300, 2, 3250000, ["P-DAU-ATF", "P-TH-KEO-RON"]],
  ["SVC-TD-05", "Kiểm tra và thay bơm trợ lực lái", "TRUYENDONG", 240, 2, 2650000, ["P-DAU-TRO-LUC", "P-DC-BINH-DAU-TRO-LUC"]],
];
