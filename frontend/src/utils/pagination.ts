import type { PageResponse } from "../api/types";

/**
 * Backend giới hạn `size <= 100` (@Max(100) trong các controller). Với các
 * danh sách load một lần (catalog khách, bảng quản trị) phải đi hết các trang,
 * nếu không sẽ cắt mất phần đuôi (ví dụ 184 dịch vụ thì chỉ thấy 100).
 */
export async function fetchAllPages<T>(
  fetchPage: (page: number) => Promise<PageResponse<T>>,
  pageSize = 100,
): Promise<PageResponse<T>> {
  const first = await fetchPage(0);
  const items = [...first.items];
  let page = first.page;
  while (first.hasNext && items.length < first.totalElements) {
    page += 1;
    const next = await fetchPage(page);
    if (next.items.length === 0) break;
    items.push(...next.items);
  }
  return { ...first, items, page: 0, size: items.length, hasNext: false };
}
