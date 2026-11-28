/**
 * Hiển thị mã hóa đơn / phiếu sửa chữa theo cách đọc được cho khách hàng.
 *
 * Backend vẫn sinh mã dài dạng `INV-<uuid>` và `WO-<uuid>`. Do đó không đổi
 * database, chỉ đổi cách hiển thị ở UI: phần chính là chuỗi ngày tháng
 * ("Hóa đơn ngày 28/11/2026"), mã gốc được giữ lại để đối soát với xưởng.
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
 * Mã rút gọn từ mã đầy đủ, ví dụ `INV-3f2b1c4d-...` → `INV-3f2b`.
 *
 * <p>Chỉ lấy phần định danh theo dấu `-`, bỏ qua phần UUID còn lại.
 */
export function shortCode(code?: string | null): string {
  if (!code) return "";
  const trimmed = code.trim();
  const dash = trimmed.indexOf("-");
  if (dash <= 0 || dash === trimmed.length - 1) return trimmed;
  return trimmed.slice(0, dash + 5);
}
