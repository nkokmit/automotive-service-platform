/**
 * Seed thêm bài viết tin tức ô tô thực tế vào news-service (idempotent theo slug).
 *
 * Chạy:
 *   node scripts/seed-news.mjs
 */

const GATEWAY = process.env.API_GATEWAY_URL || "http://localhost:8000";
const NEWS_BASE = process.env.NEWS_SERVICE_URL || "http://localhost:8089";
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Admin@123";

const ARTICLES = [
  {
    categoryCode: "MAINTENANCE",
    slug: "lich-bao-duong-dinh-ky-cac-moc-5000-40000-km",
    title: "Lịch bảo dưỡng ô tô định kỳ chi tiết từ mốc 5.000 km đến 40.000 km",
    summary:
      "Tổng hợp đầy đủ các hạng mục cần kiểm tra và thay thế ở từng mốc 5.000 km, 10.000 km, 20.000 km và 40.000 km giúp động cơ bền bỉ và tiết kiệm chi phí sửa chữa.",
    content:
      "<p>Tuân thủ đúng lịch bảo dưỡng định kỳ là cách tốt nhất để duy trì hiệu suất vận hành, đảm bảo an toàn và giữ giá trị bán lại cho ô tô.</p>" +
      "<h3>1. Mốc 5.000 km (Bảo dưỡng cấp 1)</h3>" +
      "<p>Thay dầu động cơ, vệ sinh lọc gió động cơ và lọc gió điều hòa, kiểm tra mức nước làm mát, nước rửa kính, áp suất lốp và hệ thống đèn.</p>" +
      "<h3>2. Mốc 10.000 km (Bảo dưỡng cấp 2)</h3>" +
      "<p>Thay dầu máy, thay lọc dầu động cơ, đảo lốp và cân bằng động, kiểm tra độ dày má phanh và hệ thống treo.</p>" +
      "<h3>3. Mốc 20.000 km (Bảo dưỡng cấp 3)</h3>" +
      "<p>Thay lọc gió động cơ, lọc gió điều hòa, vệ sinh họng ga và kim phun, bảo dưỡng phanh 4 bánh và kiểm tra ắc quy.</p>" +
      "<h3>4. Mốc 40.000 km (Bảo dưỡng cấp 4 - Bảo dưỡng lớn)</h3>" +
      "<p>Thay dầu hộp số, dầu phanh, nước làm mát, lọc nhiên liệu, kiểm tra bugi, dây curoa và hệ thống gầm toàn diện.</p>",
    thumbnailUrl:
      "https://images.unsplash.com/photo-1487754180451-c456f719a1fc?auto=format&fit=crop&w=1200&q=60",
    authorName: "Kỹ thuật viên trưởng AutoCare",
    featured: true,
  },
  {
    categoryCode: "MAINTENANCE",
    slug: "kinh-nghiem-chon-dau-nhot-va-thoi-diem-thay-dau-chuan",
    title: "Cách chọn độ nhớt dầu động cơ (0W-20, 5W-30) và thời điểm thay dầu chuẩn",
    summary:
      "Giải thích ý nghĩa chỉ số SAE 0W-20, 5W-30, 5W-40 và cách chọn dầu tổng hợp toàn phần phù hợp với điều kiện khí hậu và giao thông đô thị Việt Nam.",
    content:
      "<p>Dầu nhớt đóng vai trò bôi trơn, làm mát và làm sạch cặn bẩn bên trong động cơ. Chọn sai độ nhớt có thể làm tăng tiêu hao nhiên liệu và mài mòn chi tiết máy.</p>" +
      "<ul>" +
      "<li><strong>0W-20 / 5W-30:</strong> Phù hợp với các dòng xe đời mới (Toyota, Honda, Mazda, Hyundai...) cần độ loãng tốt, tiết kiệm xăng.</li>" +
      "<li><strong>5W-40 / 10W-40:</strong> Thường dùng cho xe động cơ tăng áp, xe Đức hoặc xe đã vận hành trên 100.000 km.</li>" +
      "</ul>" +
      "<p>Với dầu gốc khoáng nên thay sau mỗi <strong>5.000 km</strong>; dầu tổng hợp toàn phần (Fully Synthetic) có thể kéo dài tới <strong>8.000 – 10.000 km</strong> hoặc tối đa 6–12 tháng.</p>",
    thumbnailUrl:
      "https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&w=1200&q=60",
    authorName: "Cố vấn dịch vụ AutoCare",
    featured: false,
  },
  {
    categoryCode: "MAINTENANCE",
    slug: "khi-nao-can-thay-ma-phanh-va-lang-dia-phanh-o-to",
    title: "Khi nào cần thay má phanh và láng đĩa phanh? 4 dấu hiệu cảnh báo sớm",
    summary:
      "Nhận biết tiếng kêu ken két, vô lăng rung khi đạp phanh và độ dày má phanh tối thiểu 3mm để đảm bảo an toàn tuyệt đối trên mọi hành trình.",
    content:
      "<p>Hệ thống phanh là trang bị an toàn quan trọng nhất trên ô tô. Chủ xe nên đưa xe kiểm tra ngay khi thấy các biểu hiện sau:</p>" +
      "<ol>" +
      "<li><strong>Tiếng rít kim loại khi rà phanh:</strong> Thanh báo mòn trên má phanh đã chạm vào đĩa phanh.</li>" +
      "<li><strong>Chân phanh sâu hoặc có cảm giác mềm:</strong> Có thể dầu phanh bị lẫn khí, ẩm hoặc rò rỉ đường ống.</li>" +
      "<li><strong>Rung vô lăng khi phanh ở tốc độ cao:</strong> Đĩa phanh bị cong vênh, cần kiểm tra để láng đĩa hoặc thay mới.</li>" +
      "<li><strong>Độ dày má phanh dưới 3mm:</strong> Nên thay bộ má phanh chính hãng và vệ sinh ắc phanh định kỳ mỗi 20.000 km.</li>" +
      "</ol>",
    thumbnailUrl:
      "https://images.unsplash.com/photo-1580273916550-e323be2ae537?auto=format&fit=crop&w=1200&q=60",
    authorName: "Kỹ thuật viên trưởng AutoCare",
    featured: false,
  },
  {
    categoryCode: "MAINTENANCE",
    slug: "huong-dan-cham-soc-lop-xe-va-ap-suat-lop-tieu-chuan",
    title: "Hướng dẫn kiểm tra áp suất lốp, đảo lốp và tuổi thọ lốp ô tô an toàn",
    summary:
      "Bơm lốp đúng áp suất tiêu chuẩn (2.2 – 2.4 bar), đảo lốp mỗi 10.000 km và nhận biết thời điểm cần thay lốp mới khi gai mòn tới vạch TWI.",
    content:
      "<p>Lốp xe là bộ phận duy nhất tiếp xúc trực tiếp với mặt đường. Bơm lốp quá non làm tăng tiêu hao nhiên liệu và nóng hông lốp, còn bơm quá căng khiến xe xóc và mòn giữa mặt lốp.</p>" +
      "<p><strong>3 nguyên tắc vàng chăm sóc lốp:</strong></p>" +
      "<ul>" +
      "<li>Kiểm tra áp suất lốp 2 tuần/lần lúc lốp nguội, đối chiếu tem thông số dán ở cột B cửa lái (thường 2.2 – 2.4 bar cho sedan/CUV).</li>" +
      "<li>Đảo lốp và cân bằng động mỗi <strong>10.000 km</strong>, căn chỉnh độ chụm thước lái mỗi <strong>20.000 km</strong>.</li>" +
      "<li>Thay lốp mới khi chiều sâu gai dưới 1.6 mm hoặc lốp đã quá 5–6 năm kể từ tuần sản xuất (mã DOT trên thành lốp).</li>" +
      "</ul>",
    thumbnailUrl:
      "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=1200&q=60",
    authorName: "Cố vấn dịch vụ AutoCare",
    featured: false,
  },
  {
    categoryCode: "NEWS",
    slug: "xu-huong-xe-hybrid-tai-viet-nam-cuoi-nam-2026",
    title: "Xu hướng xe Hybrid tăng tốc tại Việt Nam: Tiết kiệm 35% nhiên liệu đô thị",
    summary:
      "Các mẫu xe Hybrid của Toyota, Honda và Hyundai ghi nhận doanh số tăng mạnh nhờ khả năng tiết kiệm xăng vượt trội và không phụ thuộc trạm sạc.",
    content:
      "<p>Trong năm 2026, phân khúc xe xăng lai điện (HEV) trở thành lựa chọn hàng đầu của khách hàng gia đình tại các đô thị lớn như Hà Nội và TP. Hồ Chí Minh.</p>" +
      "<p>Nhờ mô-tơ điện hỗ trợ ở dải tốc độ thấp khi di chuyển giờ cao điểm, xe Hybrid giúp giảm từ <strong>30% đến 40% mức tiêu thụ nhiên liệu</strong> so với phiên bản máy xăng thuần túy.</p>" +
      "<p>Về bảo dưỡng, xe Hybrid chỉ cần lưu ý vệ sinh lưới lọc gió làm mát pin Hybrid định kỳ mỗi 10.000 – 20.000 km bên cạnh các hạng mục bảo dưỡng động cơ thông thường.</p>",
    thumbnailUrl:
      "https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?auto=format&fit=crop&w=1200&q=60",
    authorName: "Ban biên tập AutoCare",
    featured: true,
  },
  {
    categoryCode: "TECH",
    slug: "ung-dung-ai-giam-dinh-hu-hong-than-vo-o-to-bang-anh",
    title: "AutoCare ứng dụng AI thị giác máy tính giám định vết móp xước trong 1 giây",
    summary:
      "Khách hàng chỉ cần chụp ảnh vết trầy xước hoặc móp thân vỏ gửi lên trợ lý AI để nhận bản phân đoạn diện tích (cm²) và báo giá sửa chữa minh bạch tức thì.",
    content:
      "<p>Hệ thống <strong>AutoCare AI</strong> tích hợp mô hình phân đoạn ảnh YOLOv8-seg giúp tự động nhận diện 6 nhóm tổn thương ngoại thất phổ biến: móp méo (dent), trầy xước sơn (scratch), nứt cản (crack), vỡ kính, vỡ cụm đèn và xẹp lốp.</p>" +
      "<p>Từ vùng mặt nạ pixel thực tế, hệ thống quy đổi sang diện tích ước tính (cm²), áp dụng hệ số vật tư theo đúng phân khúc xe (Hạng A, Sedan phổ thông, SUV hay Xe sang) và đề xuất đặt lịch đồng sơn ngay trên khung chat.</p>",
    thumbnailUrl:
      "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=60",
    authorName: "Đội ngũ Công nghệ AutoCare",
    featured: true,
  },
  {
    categoryCode: "TECH",
    slug: "bao-duong-pin-va-he-thong-lam-mat-tren-xe-dien-ev",
    title: "Cẩm nang bảo dưỡng xe điện (EV): Những hạng mục vẫn cần kiểm tra định kỳ",
    summary:
      "Dù không cần thay dầu máy hay bugi, xe điện vẫn cần bảo dưỡng định kỳ nước làm mát pin, dầu hộp giảm tốc, phanh tái sinh và lốp chịu tải cao.",
    content:
      "<p>Nhiều chủ xe điện lầm tưởng xe EV không cần bảo dưỡng định kỳ. Thực tế, chi phí bảo dưỡng xe điện thấp hơn khoảng 40% so với xe xăng nhưng vẫn có 4 hạng mục quan trọng:</p>" +
      "<ul>" +
      "<li><strong>Hệ thống làm mát pin cao áp:</strong> Kiểm tra và thay dung dịch làm mát chuyên dụng theo khuyến cáo hãng để giữ tuổi thọ cell pin.</li>" +
      "<li><strong>Lốp xe:</strong> Xe điện có trọng lượng lớn và mô-men xoắn tức thời nên lốp mòn nhanh hơn - cần đảo lốp đều mỗi 10.000 km.</li>" +
      "<li><strong>Hệ thống phanh:</strong> Do dùng phanh tái sinh nhiều, cụm phanh cơ dễ bị kẹt ắc phanh nếu không vệ sinh và thay dầu phanh mỗi 2 năm.</li>" +
      "<li><strong>Lọc gió điều hòa & ắc quy 12V:</strong> Thay lọc gió mỗi 15.000 km và kiểm tra điện áp bình 12V định kỳ.</li>" +
      "</ul>",
    thumbnailUrl:
      "https://images.unsplash.com/photo-1593941707874-ef25b8b4a92b?auto=format&fit=crop&w=1200&q=60",
    authorName: "Đội ngũ Công nghệ AutoCare",
    featured: false,
  },
  {
    categoryCode: "PROMOTION",
    slug: "combo-bao-duong-cuoi-nam-mien-phi-kiem-tra-25-hang-muc",
    title: "Combo chăm sóc xe cuối năm: Miễn phí kiểm tra 25 hạng mục & giảm 15% đồng sơn",
    summary:
      "Đặt lịch trực tuyến qua AutoCare trước các chuyến đi dài cuối năm để nhận gói kiểm tra an toàn 25 điểm miễn phí và chiết khấu 15% khi làm combo đồng sơn.",
    content:
      "<p>Chuẩn bị cho mùa cao điểm di chuyển cuối năm, AutoCare triển khai chương trình tri ân khách hàng đặt lịch trực tuyến qua website hoặc Trợ lý AI AutoCare:</p>" +
      "<ul>" +
      "<li><strong>Miễn phí 100%</strong> gói kiểm tra an toàn 25 hạng mục (phanh, lốp, ắc quy, đèn, gầm, điều hòa, đọc lỗi OBD).</li>" +
      "<li><strong>Giảm 10% – 15%</strong> chi phí làm đồng sơn khi xử lý gộp từ 2 vùng trầy xước/móp méo trở lên.</li>" +
      "<li><strong>Tặng vệ sinh khoang máy hoặc khử mùi nội thất</strong> cho hóa đơn bảo dưỡng từ 3.000.000 VNĐ.</li>" +
      "</ul>" +
      "<p>Khách hàng có thể hỏi trực tiếp Trợ lý AI trên hệ thống để xem khung giờ trống và đặt lịch nhanh chỉ trong 30 giây.</p>",
    thumbnailUrl:
      "https://images.unsplash.com/photo-1625047509168-a7026f36de04?auto=format&fit=crop&w=1200&q=60",
    authorName: "Ban chăm sóc khách hàng",
    featured: true,
  },
];

async function requestJson(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`HTTP ${res.status} (${url}): ${text.slice(0, 200)}`);
  }
  if (!res.ok || (typeof json.code === "number" && json.code !== 0)) {
    throw new Error(`API error ${res.status} (${url}): ${json.message || text}`);
  }
  return json.result;
}

async function main() {
  console.log(`1. Đăng nhập admin tại ${GATEWAY}/api/auth/login ...`);
  const auth = await requestJson(`${GATEWAY}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD }),
  });
  const token = auth.accessToken || auth.token;
  if (!token) throw new Error("Không lấy được accessToken từ /api/auth/login");
  const authHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  console.log(`2. Lấy danh mục tin tức từ ${NEWS_BASE}/api/news-categories/all ...`);
  const categories = await requestJson(`${NEWS_BASE}/api/news-categories/all`, {
    headers: authHeaders,
  });
  const catByCode = new Map(categories.map((c) => [c.code, c.id]));

  console.log(`3. Kiểm tra bài viết đã có ...`);
  const existingPage = await requestJson(`${NEWS_BASE}/api/news-articles/admin?size=100`, {
    headers: authHeaders,
  });
  const existingSlugs = new Set((existingPage.items || []).map((a) => a.slug));

  let created = 0;
  let skipped = 0;
  for (const art of ARTICLES) {
    if (existingSlugs.has(art.slug)) {
      console.log(`   [SKIP] Đã tồn tại: ${art.slug}`);
      skipped++;
      continue;
    }
    const categoryId = catByCode.get(art.categoryCode);
    if (!categoryId) {
      console.warn(`   [WARN] Không thấy danh mục ${art.categoryCode}, bỏ qua ${art.slug}`);
      continue;
    }
    const createdArt = await requestJson(`${NEWS_BASE}/api/news-articles`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        categoryId,
        title: art.title,
        slug: art.slug,
        summary: art.summary,
        content: art.content,
        thumbnailUrl: art.thumbnailUrl,
        authorName: art.authorName,
        status: "PUBLISHED",
        featured: art.featured,
      }),
    });
    if (createdArt.status !== "PUBLISHED") {
      await requestJson(`${NEWS_BASE}/api/news-articles/${createdArt.id}/publish`, {
        method: "POST",
        headers: authHeaders,
      });
    }
    console.log(`   [OK] Đã thêm & xuất bản: ${art.title}`);
    created++;
  }

  console.log(`\nHoàn tất! Đã thêm mới ${created} bài, bỏ qua ${skipped} bài đã có.`);
}

main().catch((err) => {
  console.error("Seed news thất bại:", err.message);
  process.exit(1);
});
