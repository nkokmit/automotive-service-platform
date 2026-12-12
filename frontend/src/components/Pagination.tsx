import { useEffect, useState } from "react";
import { IconChevronLeft, IconChevronRight } from "./icons";

/** Số dòng mỗi trang mặc định của mọi danh sách admin. */
export const DEFAULT_PAGE_SIZE = 10;

/**
 * Pagination - dải phân trang dùng chung cho mọi danh sách admin.
 *
 * <p>Hiển thị: số dòng đang xem / tổng + nút ← + các số trang + nút →.
 *
 * <p>Áp dụng cho danh sách tải hết về client (tìm kiếm/lọc phía client): page
 * cha tự cắt mảng bằng `paginateSlice` và truyền tổng số dòng qua `totalItems`.
 */
export interface PaginationProps {
  /** Trang hiện tại, tính từ 1. */
  page: number;
  /** Số dòng mỗi trang. */
  pageSize: number;
  /** Tổng số dòng của toàn bộ danh sách (sau khi lọc). */
  totalItems: number;
  onPageChange: (page: number) => void;
  /**
   * Số nút số trang tối đa hiển thị (chưa tính 2 nút điều hướng).
   * Mặc định 7 - đủ cho màn hình hẹp.
   */
  maxPageButtons?: number;
  /** Nhãn đơn vị dòng. Mặc định "bản ghi". */
  itemLabel?: string;
  /** Ẩn khi chỉ có 1 trang. Mặc định true. */
  hideOnSinglePage?: boolean;
  className?: string;
}

/**
 * Cửa sổ số trang cần hiển thị, có "…" khi danh sách dài.
 *
 * <p>Luôn giữ trang đầu, trang cuối và một cửa sổ quanh trang hiện tại để
 * dải nút không bị tràn khi có hàng chục trang.
 */
export function getPageWindow(
  current: number,
  total: number,
  maxButtons: number,
): (number | "ellipsis")[] {
  if (total <= maxButtons) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  // Chừa chỗ cho trang đầu + trang cuối + 2 dấu "…".
  const windowSize = Math.max(3, maxButtons - 4);
  let start = current - Math.floor(windowSize / 2);
  let end = start + windowSize - 1;

  if (start < 2) {
    start = 2;
    end = start + windowSize - 1;
  }
  if (end > total - 1) {
    end = total - 1;
    start = end - windowSize + 1;
  }
  if (start < 2) start = 2;

  const pages: (number | "ellipsis")[] = [1];
  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

/** Cắt mảng theo trang (1-based). */
export function paginateSlice<T>(items: T[], page: number, pageSize: number): T[] {
  const safePage = Math.max(1, page);
  const start = (safePage - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

/**
 * Quản lý trạng thái phân trang cho danh sách tải/lọc phía client.
 *
 * <p>Tự đưa về trang 1 khi `resetKey` đổi (từ khoá tìm kiếm, tab, bộ lọc) và
 * khi tổng số dòng co lại (xoá bản ghi ở trang cuối).
 */
export function useClientPagination<T>(
  items: T[],
  options: { pageSize?: number; resetKey?: unknown } = {},
) {
  const { pageSize = DEFAULT_PAGE_SIZE, resetKey } = options;
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [resetKey]);

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  return {
    page,
    setPage,
    pageSize,
    total,
    totalPages,
    paged: paginateSlice(items, page, pageSize),
  };
}

const btnBase =
  "inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-sm font-medium transition-colors";

export default function Pagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  maxPageButtons = 7,
  itemLabel = "bản ghi",
  hideOnSinglePage = true,
  className = "",
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  if (hideOnSinglePage && totalPages <= 1) return null;

  const current = Math.min(Math.max(1, page), totalPages);
  const from = totalItems === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(current * pageSize, totalItems);
  const pages = getPageWindow(current, totalPages, maxPageButtons);

  const go = (p: number) => {
    const next = Math.min(Math.max(1, p), totalPages);
    if (next !== current) onPageChange(next);
  };

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border-t border-ink/8 px-4 py-3 text-xs text-ink-muted ${className}`}
    >
      <span>
        Hiển thị{" "}
        <strong className="text-ink">
          {from}–{to}
        </strong>{" "}
        / {totalItems} {itemLabel}
      </span>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => go(current - 1)}
          disabled={current <= 1}
          aria-label="Trang trước"
          className={`${btnBase} border-ink/10 bg-white text-ink-muted hover:bg-bgsoft disabled:cursor-not-allowed disabled:opacity-40`}
        >
          <IconChevronLeft size={16} />
        </button>

        {pages.map((p, idx) =>
          p === "ellipsis" ? (
            <span key={`e-${idx}`} className="select-none px-1 text-ink-muted">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => go(p)}
              aria-current={p === current ? "page" : undefined}
              className={`${btnBase} ${
                p === current
                  ? "border-primary bg-primary text-white shadow-sm"
                  : "border-ink/10 bg-white text-ink-muted hover:bg-bgsoft"
              }`}
            >
              {p}
            </button>
          ),
        )}

        <button
          type="button"
          onClick={() => go(current + 1)}
          disabled={current >= totalPages}
          aria-label="Trang sau"
          className={`${btnBase} border-ink/10 bg-white text-ink-muted hover:bg-bgsoft disabled:cursor-not-allowed disabled:opacity-40`}
        >
          <IconChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
