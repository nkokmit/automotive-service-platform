/**
 * Hiển thị mã hóa đơn / phiếu sửa chữa theo cách đọc được cho khách hàng.
 *
 * Backend sinh mã theo quy luật `<TIỀN TỐ>-<yyyyMMdd>-<số thứ tự>`:
 *   - `WO-20261129-0001`  → phiếu sửa chữa
 *   - `EST-20261129-0001` → báo giá
 *   - `INV-20261129-0001` → hóa đơn
 *
 * Mã đã ngắn và dễ đọc nên hiển thị trực tiếp; phần chính vẫn là nhãn theo
 * ngày ("Hóa đơn ngày 28/11/2026") để khách dễ nhận ra chứng từ cần xem.
 */
import { formatDateVN } from "./format";

/**
 * Chuỗi hiển thị chính cho một chứng từ có ngày.
 *
 * <p>Nếu không lấy được ngày thì fallback về mã rút gọn để vẫn còn thông
 * tin, không bao giờ hiện "Ngày ..." rỗng.
 */
export function friendlyDocLabel(
  kind: "invoice" | "workOrder",
  iso: string | null | undefined,
  code?: string | null,
): string {
  const date = formatDateVN(iso);
  if (date) {
    return kind === "invoice"
      ? `Hóa đơn ngày ${date}`
      : `Phiếu sửa chữa ngày ${date}`;
  }
  return shortCode(code);
}

/**
 * Mã rút gọn để hiển thị.
 *
 * <p>Mã mới (`WO-20261129-0001`) đã vừa đủ ngắn nên giữ nguyên. Mã cũ sinh
 * từ UUID (`WO-3f2b1c4d-…`) vẫn còn trong dữ liệu lịch sử nên được rút gọn
 * lại cho dễ đọc.
 */
export function shortCode(code?: string | null): string {
  if (!code) return "";
  const trimmed = code.trim();
  // Mã theo quy luật mới: giữ nguyên.
  if (/^[A-Z]{2,4}-\d{8}-\d{4,}$/.test(trimmed)) return trimmed;
  // Mã cũ dạng UUID: chỉ lấy phần định danh theo dấu `-`.
  const dash = trimmed.indexOf("-");
  if (dash <= 0 || dash === trimmed.length - 1) return trimmed;
  return trimmed.slice(0, dash + 5);
}
