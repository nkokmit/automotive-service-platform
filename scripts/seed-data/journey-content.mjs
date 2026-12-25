/**
 * Nội dung đánh giá + ghi chú dùng cho 100 hành trình lịch sử.
 *
 * Tách riêng khỏi logic seed để dễ soát câu chữ và mở rộng. Câu bình luận
 * được viết theo văn phong khách Việt thật: ngắn, có khi chỉ 4-8 chữ, đôi khi
 * nêu chi tiết kỹ thuật. Tránh câu văn mẫu giống nhau hàng loạt.
 */

/** Đánh giá 5 sao — khách hài lòng, chủ yếu là lời khen ngắn. */
export const COMMENT_5 = [
  "Dịch vụ rất tốt, nhân viên tư vấn nhiệt tình.",
  "Làm nhanh, giá hợp lý. Sẽ quay lại.",
  "Kỹ thuật viên giải thích rõ ràng từng hạng mục trước khi làm.",
  "Xưởng sạch sẽ, chỗ chờ máy lạnh thoải mái.",
  "Báo giá trước rồi mới làm, không phát sinh. Rất chuyên nghiệp.",
  "Xe chạy êm hẳn sau khi bảo dưỡng. Cảm ơn xưởng.",
  "Đặt lịch online tiện, đến là làm luôn không phải chờ.",
  "Nhân viên gọi nhắc lịch bảo dưỡng đúng hẹn, chu đáo.",
  "Thay nhớt với kiểm tra tổng quát, làm kỹ hơn chỗ cũ của tôi.",
  "Có gửi ảnh tình trạng xe trước khi sửa nên rất yên tâm.",
  "Giá niêm yết rõ ràng, không mặc cả. Hài lòng.",
  "Làm xong còn rửa xe sạch sẽ, chi tiết nhỏ mà đáng giá.",
  "Tư vấn không cố bán thêm dịch vụ không cần thiết. Điểm cộng.",
  "Xưởng rộng, có chỗ đậu xe thoải mái.",
  "Kỹ thuật viên trẻ nhưng tay nghề tốt, giải thích dễ hiểu.",
  "Đúng giờ như đã hẹn, không phải chờ lâu.",
  "Hệ thống điều hòa được vệ sinh xong mát hơn thấy rõ.",
  "Bảo dưỡng 40.000 km làm đầy đủ các mục, có checklist bàn giao.",
  "Lần đầu đến mà ấn tượng, sẽ giới thiệu cho đồng nghiệp.",
  "Thay má phanh xong phanh ăn hơn hẳn, không còn tiếng kêu.",
];

/** Đánh giá 4 sao — hài lòng nhưng còn điểm trừ nhỏ, văn phong góp ý. */
export const COMMENT_4 = [
  "Làm tốt nhưng phải chờ hơi lâu so với giờ hẹn.",
  "Chất lượng ổn, giá hơi cao so với mặt bằng chung.",
  "Kỹ thuật tốt, chỉ là chỗ chờ hơi ồn.",
  "Dịch vụ ổn, nhân viên đông khách nên trả lời hơi chậm.",
  "Xe chạy tốt sau khi sửa, nhưng chưa được rửa lại.",
  "Ổn, nhưng thông báo tiến độ nên cập nhật thường xuyên hơn.",
  "Hài lòng về tay nghề, trừ điểm vì làm trễ 40 phút.",
  "Chất lượng đúng như mô tả, chỉ tiếc là phụ tùng phải chờ đặt.",
  "Kỹ thuật viên nhiệt tình, mỗi tội khâu thanh toán hơi lâu.",
  "Làm kỹ và đúng hạng mục, giá nên có thêm ưu đãi cho khách quen.",
];

/** Cảnh báo tình trạng xe — dùng cho cột vehicle_condition của phiếu. */
export const TINH_TRANG_XE = [
  "Xe sạch, không móp, nội thất còn tốt.",
  "Trầy xước nhẹ cản trước bên phải (khách đã biết).",
  "Lốp trước mòn khoảng 40%, cần theo dõi.",
  "Nắp capo có vết trầy do va quẹt nhẹ.",
  "Kính chắn gió có vết nứt nhỏ bên phụ.",
  "Xe có mùi ẩm trong khoang nội thất, cần kiểm tra.",
  "Cản sau trầy xước, không ảnh hưởng kết cấu.",
  "Đèn pha bên trái hơi ố, đã báo khách.",
  "Có tiếng kêu lạ khi qua gờ giảm tốc.",
  "Xe mới rửa, không có hư hỏng ngoại thất.",
];

/** Ghi chú của khách khi mang xe đến. */
export const GHI_CHU_KHACH = [
  "Xe chạy bình thường, làm bảo dưỡng định kỳ.",
  "Có tiếng kêu ở gầm trước khi qua đường xấu.",
  "Điều hòa mát yếu hơn bình thường.",
  "Đèn báo check engine sáng vài hôm nay.",
  "Vô lăng hơi rung khi chạy trên 80 km/h.",
  "Phanh có tiếng rít khi dừng xe.",
  "Muốn kiểm tra tổng quát trước chuyến đi xa.",
  "Xe hao xăng hơn bình thường gần đây.",
  "Cần thay nhớt và kiểm tra nước làm mát.",
  "Xe vào số hơi giật khi khởi hành.",
  "Muốn kiểm tra lốp và cân chỉnh thước lái.",
  "Xe bị rung khi phanh gấp.",
  "Kiểm tra ắc quy vì có lúc đề khó nổ.",
  "Muốn vệ sinh nội thất và đánh bóng sơn.",
  "Xe bị móp cửa sau bên lái, cần gò sơn.",
];

/** Lý do hủy (dùng khi tạo vài hành trình bị hủy giữa chừng). */
export const LY_DO_HUY = [
  "Khách báo bận, xin dời sang tuần sau.",
  "Khách đổi ý, không sửa nữa.",
  "Xe được đưa sang xưởng khác gần nhà hơn.",
];

/** Ghi chú nội bộ của xưởng khi hoàn thành phiếu. */
export const GHI_CHU_XUONG = [
  "Đã kiểm tra và thay thế đúng hạng mục, chạy thử 5 km ổn định.",
  "Hoàn tất, đã bàn giao checklist cho khách.",
  "Sửa xong, có hướng dẫn khách theo dõi thêm 1.000 km.",
  "Đã thay phụ tùng chính hãng, có tem bảo hành.",
  "Hoàn thành đúng hẹn, khách đã kiểm tra xe trước khi nhận.",
];
