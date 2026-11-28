/**
 * Kiểm tra chuỗi có phải UUID hợp lệ hay không.
 *
 * Backend `booking-service` nhận `@RequestParam("serviceIds") List<UUID>` và
 * `@RequestBody List<UUID>` — nếu gửi chuỗi không phải UUID (như `id` của dữ
 * liệu mẫu: `"sv1"`), Spring không bind được và trả 400 "Tham số 'serviceIds'
 * phải là List".
 *
 * Kiểm tra ở frontend để không gửi request chắc chắn thất bại, thay vì để
 * người dùng thấy thông báo lỗi kỹ thuật.
 */
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): boolean {
  return typeof value === "string" && UUID_PATTERN.test(value);
}
