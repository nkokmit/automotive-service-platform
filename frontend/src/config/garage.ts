/**
 * Hồ sơ garage - nguồn dữ liệu DUY NHẤT cho thông tin gara của web.
 *
 * Trước đây web là marketplace đa garage: mỗi dịch vụ mang `provider.city`,
 * `provider.rating`… và trang list có bộ lọc "Khu vực". Nay web phục vụ
 * đúng MỘT xưởng sửa chữa - "AutoCare Workshop" - nên toàn bộ thông tin
 * nhà xưởng gom về đây để UI chỉ cần import một chỗ.
 *
 * Backend hiện KHÔNG có bảng `garage` (đã kiểm tra: booking-service,
 * staff-service, inventory-service, work-order-service đều không có
 * `garageId`). Vì vậy hồ sơ này là hằng số phía frontend, không đồng bộ DB.
 * Khi backend có bảng garage, chỉ cần thay `GARAGE` bằng API call.
 */

export interface GarageProfile {
  /** Tên hiển thị đầy đủ. */
  name: string;
  /** Tên thương hiệu (logo, tiêu đề tab). */
  brand: string;
  /** Mô tả ngắn - dùng ở hero, meta description. */
  tagline: string;
  /** Mô tả dài - dùng ở trang giới thiệu / footer. */
  description: string;

  address: string;
  city: string;
  district: string;
  phone: string;
  hotline: string;
  email: string;

  /** Giờ mở cửa (dạng hiển thị). */
  workingHours: string;
  /** Giờ mở cửa ngắn - dùng cho header card. */
  workingHoursShort: string;
  /** Số kỹ thuật viên tại xưởng. */
  technicians: number;
  /** Số bãi sửa chữa. */
  bays: number;
  /** Số năm hoạt động. */
  yearsActive: number;

  amenities: string[];
  /** Ảnh đại diện xưởng. */
  image: string;
  gallery: string[];

  /** Link bản đồ (Google Maps) - mở ở tab mới. */
  mapUrl: string;
  /** Link gọi nhanh. */
  telHref: string;
  /** Link nhắn tin Zalo. */
  zaloUrl: string;
}

const IMG = (seed: string) =>
  `https://images.unsplash.com/${seed}?auto=format&fit=crop&w=1200&q=70`;

export const GARAGE: GarageProfile = {
  name: "AutoCare Workshop",
  brand: "AutoCare",
  tagline: "Xưởng sửa chữa ô tô chuyên nghiệp tại Hà Nội",
  description:
    "AutoCare Workshop là xưởng bảo dưỡng và sửa chữa ô tô chuyên nghiệp với đội ngũ kỹ thuật viên hơn 10 năm kinh nghiệm. Chúng tôi cam kết phụ tùng chính hãng, báo giá minh bạch và bảo hành rõ ràng trên mọi dịch vụ.",

  address: "96A Đ. Trần Phú",
  city: "Hà Nội",
  district: "Hà Đông",
  phone: "0973 034 843",
  hotline: "1900 6868",
  email: "support@autocare.vn",

  workingHours: "08:00 - 19:00 (T2 - CN)",
  workingHoursShort: "08:00 - 19:00",
  technicians: 8,
  bays: 6,
  yearsActive: 11,

  amenities: [
    "Wifi miễn phí",
    "Phòng chờ máy lạnh",
    "Cà phê miễn phí",
    "Camera an ninh",
    "Chỗ đậu xe rộng",
    "Wi-Fi phục vụ cà phê",
  ],

  image: IMG("photo-1486006920555-c77dcf18193c"),
  gallery: [
    IMG("photo-1486006920555-c77dcf18193c"),
    "/images/services/engine-repair.jpg",
    IMG("photo-1492144534655-ae79c964c9d7"),
  ],

  mapUrl: "https://maps.google.com/?q=96A+Tran+Phu+Ha+Dong+Ha+Noi",
  telHref: "tel:0973034843",
  zaloUrl: "https://zalo.me/0973034843",
};

/**
 * Ảnh placeholder theo nhóm dịch vụ - backend chưa trả field `image` cho
 * service/part nên catalog thật cần ảnh dự phòng cho tới khi có media service.
 */
export const SERVICE_IMAGE_FALLBACK = "/images/services/oil-maintenance.jpg";

const SERVICE_IMAGE_POOL = [
  "/images/services/oil-maintenance.jpg",
  "/images/services/ac-service.jpg",
  "/images/services/brake-tire.jpg",
  "/images/services/engine-repair.jpg",
  "/images/services/suspension-chassis.jpg",
  "/images/services/diagnostic-check.jpg",
  "/images/services/transmission-gearbox.jpg",
  "/images/services/paint-body.jpg",
  "/images/services/exterior-lights.jpg",
  "/images/services/electrical-battery.jpg",
] as const;

export const SERVICE_IMAGE_BY_CATEGORY: Record<string, string> = {
  "Bảo dưỡng chung": "/images/services/oil-maintenance.jpg",
  "Bảo dưỡng và phục hồi": "/images/services/oil-maintenance.jpg",
  "Chẩn đoán và kiểm tra": "/images/services/diagnostic-check.jpg",
  "Lốp & phanh": "/images/services/brake-tire.jpg",
  "Sơn & thân vỏ": "/images/services/paint-body.jpg",
  "Sửa chữa": "/images/services/engine-repair.jpg",
  "Sửa chữa gầm và lái": "/images/services/suspension-chassis.jpg",
  "Sửa chữa hệ thống phanh": "/images/services/brake-tire.jpg",
  "Sửa chữa hộp số và truyền động": "/images/services/transmission-gearbox.jpg",
  "Sửa chữa ngoại thất": "/images/services/exterior-lights.jpg",
  "Sửa chữa điện và điều hòa": "/images/services/electrical-battery.jpg",
  "Sửa chữa động cơ": "/images/services/engine-repair.jpg",
  "Điện - Điều hòa": "/images/services/ac-service.jpg",
};

const SERVICE_KEYWORD_IMAGES: Array<{ keywords: string[]; image: string }> = [
  {
    keywords: ["điều hòa", "dàn lạnh", "lốc lạnh", "ga lạnh", "máy lạnh", "a/c"],
    image: "/images/services/ac-service.jpg",
  },
  {
    keywords: ["ắc quy", "bình điện", "máy phát", "củ đề", "hệ thống điện", "điện"],
    image: "/images/services/electrical-battery.jpg",
  },
  {
    keywords: ["phanh", "má phanh", "đĩa phanh", "lốp", "mâm", "cân bằng động"],
    image: "/images/services/brake-tire.jpg",
  },
  {
    keywords: ["hộp số", "truyền động", "ly hợp", "côn", "cầu sau", "vi sai"],
    image: "/images/services/transmission-gearbox.jpg",
  },
  {
    keywords: ["gầm", "lái", "thước lái", "giảm xóc", "phuộc", "hệ thống treo", "rotin", "càng a"],
    image: "/images/services/suspension-chassis.jpg",
  },
  {
    keywords: ["sơn", "thân vỏ", "đồng sơn", "móp", "trầy", "đánh bóng", "phủ ceramic"],
    image: "/images/services/paint-body.jpg",
  },
  {
    keywords: ["ngoại thất", "đèn pha", "đèn hậu", "đèn", "kính", "gương", "cản", "gạt mưa"],
    image: "/images/services/exterior-lights.jpg",
  },
  {
    keywords: ["chẩn đoán", "kiểm tra", "đọc lỗi", "obd", "tổng quát", "đăng kiểm"],
    image: "/images/services/diagnostic-check.jpg",
  },
  {
    keywords: ["động cơ", "máy", "bugi", "kim phun", "làm mát", "két nước", "dây curoa"],
    image: "/images/services/engine-repair.jpg",
  },
  {
    keywords: ["thay dầu", "dầu nhớt", "lọc dầu", "lọc gió", "bảo dưỡng"],
    image: "/images/services/oil-maintenance.jpg",
  },
];

/**
 * Ảnh dịch vụ theo tên dịch vụ và tên nhóm:
 * 1. Ưu tiên khớp từ khóa sát nhất trên tên dịch vụ (vd: "Bảo dưỡng điều hòa" → ảnh điều hòa).
 * 2. Tiếp theo khớp theo bảng nhóm dịch vụ `SERVICE_IMAGE_BY_CATEGORY`.
 * 3. Khớp từ khóa trên tên nhóm, cuối cùng hash ổn định vào `SERVICE_IMAGE_POOL`.
 */
export function serviceImageFor(
  category?: string | null,
  serviceName?: string | null,
): string {
  const nameLower = serviceName?.trim().toLowerCase() ?? "";
  if (nameLower) {
    const byName = SERVICE_KEYWORD_IMAGES.find((rule) =>
      rule.keywords.some((kw) => nameLower.includes(kw)),
    );
    if (byName) return byName.image;
  }

  const normalized = category?.trim();
  if (!normalized) return SERVICE_IMAGE_FALLBACK;

  const direct = SERVICE_IMAGE_BY_CATEGORY[normalized];
  if (direct) return direct;

  const catLower = normalized.toLowerCase();
  const key = Object.keys(SERVICE_IMAGE_BY_CATEGORY).find(
    (k) => k.toLowerCase() === catLower,
  );
  if (key) return SERVICE_IMAGE_BY_CATEGORY[key];

  const byCatKw = SERVICE_KEYWORD_IMAGES.find((rule) =>
    rule.keywords.some((kw) => catLower.includes(kw)),
  );
  if (byCatKw) return byCatKw.image;

  let hash = 0;
  for (let i = 0; i < catLower.length; i += 1) {
    hash = (hash * 31 + catLower.charCodeAt(i)) >>> 0;
  }
  return SERVICE_IMAGE_POOL[hash % SERVICE_IMAGE_POOL.length];
}

export const PART_IMAGE_FALLBACK: Record<string, string> = {
  "Lốp xe": "/images/services/brake-tire.jpg",
  "Ắc quy": "/images/services/electrical-battery.jpg",
  "Dầu nhớt": "/images/services/oil-maintenance.jpg",
  "Lọc dầu / Lọc gió": "/images/services/oil-maintenance.jpg",
  "Đèn / Pha": "/images/services/exterior-lights.jpg",
  "Nội thất": "/images/services/ac-service.jpg",
  "Phụ kiện ngoại thất": "/images/services/paint-body.jpg",
  "Phanh": "/images/services/brake-tire.jpg",
};

export const PART_IMAGE_DEFAULT = "/images/services/oil-maintenance.jpg";

/** Ảnh dự phòng cho phụ tùng theo tên nhóm (khớp case-insensitive). */
export function partImageFor(category?: string | null): string {
  if (!category) return PART_IMAGE_DEFAULT;
  const direct = PART_IMAGE_FALLBACK[category];
  if (direct) return direct;
  const key = Object.keys(PART_IMAGE_FALLBACK).find(
    (k) => k.toLowerCase() === category.trim().toLowerCase(),
  );
  return key ? PART_IMAGE_FALLBACK[key] : PART_IMAGE_DEFAULT;
}
