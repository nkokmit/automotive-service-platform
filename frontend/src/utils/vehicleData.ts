/**
 * Quy ước chung cho dữ liệu xe: biển số, hãng xe, dòng xe.
 *
 * <p>Bản backend tương ứng:
 * `customer-vehicle-service/.../common/VehicleDataNormalizer.java`. Hai bên
 * PHẢI cho ra cùng kết quả - sửa một bên thì sửa cả hai.
 *
 * <p>Quy ước:
 * <ul>
 *   <li><b>Biển số</b> → `30A-12345`: chữ hoa, gạch nối duy nhất ngay sau
 *       series (mã tỉnh + loại xe). Chấp nhận mọi kiểu gõ: `30a123.45`,
 *       `30a 12345`, `30A-123.45`, `30A 123-45`, `30A12345`.</li>
 *   <li><b>Hãng / dòng xe</b> → Title Case: `Toyota`, `Vios 1.5G`,
 *       `Mercedes-Benz`, `Mazda CX-5`. Giữ nguyên viết tắt (`BMW`, `SUV`,
 *       `AT`) và mã máy có chữ số (`1.5G`, `2.0AT`, `CX-5`).</li>
 *   <li><b>Không khớp quy ước</b> (biển ngoại giao, biển tạm) → chuẩn hoá
 *       được bao nhiêu thì làm bấy nhiêu, KHÔNG chặn người dùng.</li>
 * </ul>
 */

/**
 * Tên riêng cần giữ đúng chữ hoa nội bộ (không tự Title Case).
 * Key là dạng lowercase.
 */
const BRAND_CASING = new Map<string, string>([
  ["bmw", "BMW"],
  ["gmc", "GMC"],
  ["mg", "MG"],
  ["vinfast", "VinFast"],
  ["mercedes-benz", "Mercedes-Benz"],
  ["land rover", "Land Rover"],
  ["rolls-royce", "Rolls-Royce"],
  ["aston martin", "Aston Martin"],
  ["alfa romeo", "Alfa Romeo"],
]);

/**
 * Từ viết tắt toàn chữ cái - giữ nguyên chữ hoa ở mọi vị trí.
 */
const ABBREVIATIONS = new Set([
  "suv",
  "mpv",
  "at",
  "mt",
  "cvt",
  "abs",
  "esp",
  "awd",
  "fwd",
  "rwd",
  "gt",
  "amg",
  "abs",
  "ev",
  "phev",
  "hev",
  "vin",
]);

/**
 * Chuẩn hoá biển số xe về dạng `30A-12345`.
 *
 * <p>Quy tắc tách series khỏi số hiệu:
 * <ol>
 *   <li>Uppercase, bỏ dấu chấm (dấu phân cách hàng nghìn trong số hiệu:
 *       `123.45`).</li>
 *   <li>Tách theo khoảng trắng / `-` / `_` / `/`.</li>
 *   <li>Nếu mảnh đầu khớp series (1-3 số + 1-2 chữ cái + có thể 1 số) và các
 *       mảnh còn lại toàn chữ số → series là mảnh đầu, số hiệu là phần ghép
 *       lại.</li>
 *   <li>Nếu không có dấu phân cách → tách bằng regex trên cả chuỗi.</li>
 * </ol>
 *
 * <p>Ví dụ đều ra `30A-12345`: `30a123.45`, `30a 12345`, `30A-123.45`,
 * `30A 123-45`, `30A12345`.
 *
 * <p>Không khớp cấu trúc biển dân sự (VD biển ngoại giao `T60-1234`) → chỉ
 * uppercase + gộp khoảng trắng, giữ nguyên dấu phân cách gốc để không phá dữ
 * liệu đặc thù.
 */
export function normalizeLicensePlate(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";

  const upper = trimmed.toUpperCase();
  // Dấu chấm là phân cách hàng nghìn BÊN TRONG số hiệu ("123.45"), không phải
  // ranh giới series → bỏ trước khi tách.
  const withoutDots = upper.replace(/\./g, "");

  const tokens = withoutDots.split(/[\s\-_/]+/).filter(Boolean);
  if (tokens.length === 0) return "";

  // 1) Có dấu phân cách: mảnh đầu là series.
  if (tokens.length >= 2) {
    const series = tokens[0];
    const serial = tokens.slice(1).join("");
    if (/^\d{1,3}[A-Z]{1,2}\d?$/.test(series) && /^\d+$/.test(serial)) {
      return `${series}-${serial}`;
    }
  }

  // 2) Không có dấu phân cách: tách bằng regex.
  if (tokens.length === 1) {
    const match = withoutDots.match(/^(\d{1,3}[A-Z]{1,2})(\d+)$/);
    if (match) {
      return `${match[1]}-${match[2]}`;
    }
  }

  // 3) Không khớp biển dân sự → giữ nguyên hình thức gốc đã uppercase.
  return upper.replace(/\s+/g, " ");
}

/**
 * Kiểm tra chuỗi đã đúng quy ước biển số chưa (`30A-12345`).
 *
 * <p>Dùng cho test và cảnh báo mềm ở form - KHÔNG dùng để chặn submit.
 */
export function isCanonicalLicensePlate(
  value: string | null | undefined,
): boolean {
  return /^\d{1,3}[A-Z]{1,2}\d?-\d+$/.test((value ?? "").trim());
}

/**
 * Chuẩn hoá hãng xe / dòng xe về Title Case.
 *
 * <p>Ví dụ: `toyota` → `Toyota`, `vios 1.5g` → `Vios 1.5G`, `mazda cx-5` →
 * `Mazda CX-5`, `mercedes-benz` → `Mercedes-Benz`, `bmw` → `BMW`.
 */
export function normalizeVehicleName(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!trimmed) return "";

  // Cả cụm là tên riêng đặc biệt (VD "land rover") → trả đúng casing.
  const whole = BRAND_CASING.get(trimmed.toLowerCase());
  if (whole) return whole;

  return trimmed
    .split(" ")
    .map((word) => {
      // Từ chứa chữ số là mã máy / mã dòng (1.5G, 2.0AT, CX-5, VF8) → giữ
      // nguyên số, chỉ uppercase phần chữ để không phá mã.
      if (/\d/.test(word)) return word.toUpperCase();

      const single = BRAND_CASING.get(word.toLowerCase());
      if (single) return single;

      const lower = word.toLowerCase();
      if (ABBREVIATIONS.has(lower)) return word.toUpperCase();

      return word
        .split("-")
        .map((segment) => {
          if (!segment) return segment;
          const segLower = segment.toLowerCase();
          const brand = BRAND_CASING.get(segLower);
          if (brand) return brand;
          if (/\d/.test(segment)) return segment.toUpperCase();
          if (ABBREVIATIONS.has(segLower)) return segment.toUpperCase();
          return segLower.charAt(0).toUpperCase() + segLower.slice(1);
        })
        .join("-");
    })
    .join(" ");
}

/**
 * Chuẩn hoá VIN: bỏ khoảng trắng, uppercase. Không kiểm tra độ dài - việc đó
 * thuộc về form / validation.
 */
export function normalizeVin(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s/g, "").toUpperCase();
}
