import { useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  IconSearch,
  IconFilter,
  IconPlus,
  IconEdit,
  IconTrash,
  IconEye,
  IconEyeOff,
  IconClose,
  IconCheck,
  IconMore,
  IconCopy,
  IconRefresh,
} from "./icons";
import Card from "./Card";
import Button from "./Button";
import Input from "./Input";
import Pagination, { paginateSlice } from "./Pagination";
import { useToast } from "./Toast";

// =========================
// AdminTable - table CRUD dùng chung cho admin pages
// - Tìm kiếm + Filter chips
// - Table với custom cell renderers
// - Row actions: View / Edit / Delete
// - Modal form thêm/sửa
// =========================

export interface AdminTableColumn<T> {
  key: string;
  label: string;
  width?: string;
  align?: "left" | "center" | "right";
  render: (row: T) => ReactNode;
  /** Mobile hiển thị như label hay ẩn */
  hideOnMobile?: boolean;
}

export interface AdminTableProps<T extends { id: string }> {
  title: string;
  subtitle?: string;
  /** Icon cho header */
  icon: ReactNode;
  data: T[];
  columns: AdminTableColumn<T>[];
  /** Tên trường dùng cho tìm kiếm (VD: "name") */
  searchKey?: keyof T;
  /**
   * Nhiều trường cùng lúc được tìm (VD: ca làm việc tìm theo "mã" và "tên").
   *
   * <p>Khi có, `searchKey` bị bỏ qua. Tìm kiếm vẫn chạy ở client trên tập dữ
   * liệu đã tải - hợp với các danh sách nhỏ (ca làm việc, nhóm danh mục).
   */
  searchKeys?: (keyof T)[];
  /**
   * Placeholder của ô tìm kiếm trong bảng.
   *
   * <p>Mặc định `Tìm {title.toLowerCase()}...`. Dùng khi tiêu đề bảng không
   * phải tên đối tượng (VD: bảng "Quản lý phụ tùng" nhưng ô tìm kiếm nên
   * ghi "Tìm phụ tùng theo tên").
   */
  searchPlaceholder?: string;
  /** Filter chips (nhãn + predicate) */
  filters?: AdminTableFilter<T>[];
  /**
   * Filter chip do page cha điều khiển (VD: lọc "Sắp hết hàng" ở **server**
   * qua `?lowStockOnly=true` - không thể diễn bằng predicate client-side).
   *
   * <p>Chip sẽ hiện bên cạnh các filter mặc định.
   */
  serverFilters?: {
    id: string;
    label: string;
    active: boolean;
    onToggle: () => void;
    title?: string;
  }[];
  /** Add button label + handler */
  addLabel?: string;
  /**
   * Nút "Làm mới" ở góc phải header.
   *
   * <p>Các trang dùng `AdminTable` làm bảng duy nhất sẽ có nút làm mới đặt
   * cạnh nút thêm - đồng nhất với các trang tự dựng bảng.
   */
  onRefresh?: () => void;
  /** Đang tải lại - quay spinner trên nút làm mới. */
  refreshing?: boolean;
  /**
   * Giá trị khởi tạo cho form khi bấm "Thêm mới".
   *
   * <p>Dùng khi admin bấm "Thêm dịch vụ" từ trong một nhóm dịch vụ - nhóm đó
   * sẽ được chọn sẵn trong dropdown "Danh mục".
   */
  initialValues?: Record<string, string | number>;
  /**
   * Tín hiệu mở form thêm mới từ bên ngoài.
   *
   * <p>Mỗi lần giá trị này thay đổi, `AdminTable` tự mở modal thêm. Dùng khi
   * admin bấm "Thêm dịch vụ" từ trong danh sách dịch vụ của một nhóm (panel
   * quản lý nhóm nằm ngoài bảng nên không gọi được `handleAddClick`).
   */
  openAddSignal?: number;
  /** Form modal khi thêm/sửa */
  form: AdminFormProps<T> | null;
  onAdd?: () => void;
  onEdit?: (row: T) => void;
  /**
   * Xoá một dòng.
   *
   * - Nếu hàm trả về `void` → dòng bị gỡ khỏi bảng sau khi hàm hoàn tất.
   * - Nếu hàm trả về một dòng (VD: bản ghi đã bị vô hiệu hóa) → dòng đó sẽ
   *   thay thế dòng cũ trong bảng.
   */
  onDelete?: (row: T) => void | T | Promise<void | T>;
  onView?: (row: T) => void;
  /**
   * Bật/tắt trạng thái hiển thị của một dòng.
   *
   * <p>Dùng cho các bản ghi có cờ `isActive` (dịch vụ, phụ tùng, nhà cung cấp):
   * nút bật/tắt được vẽ ở cột "Hành động" để admin không phải mở form sửa.
   *
   * <p>Chỉ cần truyền khi admin **được phép ghi** - nếu không thì nút hiện ra
   * mà bấm xong không có tác dụng.
   */
  toggleActive?: {
    /** Trạng thái hiện tại của dòng (`true` = đang hiển thị). */
    isActive: (row: T) => boolean;
    /**
     * Đổi trạng thái - nhận giá trị `next` cần đặt.
     *
     * <p>Nếu trả về bản ghi đã cập nhật thì dòng trong bảng được thay thế;
     * nếu trả về `void` thì AdminTable tự cập nhật cờ `isActive` nếu dòng có
     * trường đó.
     */
    toggle: (row: T, next: boolean) => void | T | Promise<void | T>;
    /** Nhãn nút khi dòng đang ẩn (mặc định "Hiện lại"). */
    showLabel?: string;
    /** Nhãn nút khi dòng đang hiển thị (mặc định "Ẩn"). */
    hideLabel?: string;
    /**
     * Không hiện toast mặc định của `AdminTable`.
     *
     * <p>Dùng khi page cha đã tự hiện toast với ngữ ngữ riêng (VD: ca làm
     * việc dùng "Tạm ngưng ca" / "Kích hoạt ca" thay vì "Ẩn" / "Hiển thị").
     */
    silent?: boolean;
  };
  /**
   * Nhân bản một dòng.
   *
   * - Nếu hàm trả về `void` → AdminTable tự tạo bản sao cục bộ.
   * - Nếu hàm trả về Promise → AdminTable chờ xong; bản ghi trả về sẽ được
   *   thêm vào bảng (dành cho nhân bản qua API).
   */
  onDuplicate?: (row: T) => void | T | Promise<void | T>;
  /**
   * Ẩn nút "..." (More actions) trong cột Hành động.
   *
   * <p>Dùng cho bảng đã có đủ nút Xem/Sửa/Xoá riêng và thấy menu thừa.
   * Mặc định `false` - các bảng khác vẫn giữ menu Nhân bản.
   */
  hideMoreActions?: boolean;
  /** Empty state message */
  emptyMessage?: string;
  /**
   * Chỉ đọc - ẩn toàn bộ nút thao tác ghi (Thêm / Sửa / Xoá / Nhân bản).
   *
   * <p>Dùng khi người dùng chỉ có authority đọc (VD: `PART_READ` mà không
   * có `PART_WRITE`). Không dựa vào việc `form = null` vì nút "Thêm mới" và
   * nút "Sửa" trong cột hành động vẫn hiện - người dùng bấm vào sẽ không có
   * gì xảy ra.
   */
  readOnly?: boolean;
  /** Được gọi mỗi khi danh sách rows nội bộ thay đổi (thêm/sửa/xoá). */
  onRowsChange?: (rows: T[]) => void;
  /**
   * Số dòng mỗi trang. Mặc định 10.
   *
   * <p>Bảng tự cắt danh sách sau khi tìm kiếm/lọc và vẽ dải phân trang
   * (số trang + nút trước/sau) ở chân bảng thay vì để admin cuộn hàng trăm
   * dòng. Truyền `0` để tắt phân trang và hiển thị toàn bộ.
   */
  pageSize?: number;
  /** Nhãn đơn vị dòng ở chân bảng. Mặc định "bản ghi". */
  itemLabel?: string;
}

export interface AdminTableFilter<T> {
  id: string;
  label: string;
  predicate: (row: T) => boolean;
}

export function AdminTable<T extends { id: string }>({
  title,
  subtitle,
  icon,
  data,
  columns,
  searchKey,
  searchKeys,
  searchPlaceholder,
  filters = [],
  serverFilters = [],
  addLabel = "Thêm mới",
  onRefresh,
  refreshing = false,
  initialValues,
  openAddSignal,
  form,
  onAdd,
  onEdit,
  onDelete,
  onView,
  onDuplicate,
  hideMoreActions = false,
  toggleActive,
  emptyMessage = "Không có dữ liệu phù hợp.",
  readOnly = false,
  onRowsChange,
  pageSize = 10,
  itemLabel = "bản ghi",
}: AdminTableProps<T>) {
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [activeRow, setActiveRow] = useState<T | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formMode, setFormMode] = useState<"add" | "edit">("add");
  const [deleteConfirm, setDeleteConfirm] = useState<T | null>(null);
  /** Handler xoá do page cha cung cấp (gọi API). null = xoá nội bộ. */
  const [externalDelete, setExternalDelete] = useState<
    ((row: T) => void | T | Promise<void | T>) | null
  >(null);
  const [deleting, setDeleting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const t = useToast();

  // Đọc `?q=` từ URL (ô tìm kiếm trên topbar admin điều hướng tới đây)
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get("q") ?? "";
  useEffect(() => {
    if (urlQuery) setSearch(urlQuery);
  }, [urlQuery]);

  // Rows nội bộ - cho phép thêm/sửa/xoá thật sự thay vì chỉ toast "mock".
  // Đồng bộ lại khi prop `data` đổi (ví dụ catalog reload từ API).
  const [rows, setRows] = useState<T[]>(data);
  useEffect(() => {
    setRows(data);
  }, [data]);

  /** Cập nhật rows và báo ra ngoài để page cha đồng bộ. */
  const updateRows = (updater: (prev: T[]) => T[]) => {
    setRows((prev) => {
      const next = updater(prev);
      onRowsChange?.(next);
      return next;
    });
  };

  // Filter + search
  const filtered = rows.filter((row) => {
    // Search - theo một hoặc nhiều trường.
    if (search) {
      const keys = searchKeys?.length
        ? searchKeys
        : searchKey
          ? [searchKey]
          : [];
      if (keys.length > 0) {
        const q = search.toLowerCase();
        const hit = keys.some((k) =>
          String(row[k] ?? "").toLowerCase().includes(q),
        );
        if (!hit) return false;
      }
    }
    // Filter
    if (activeFilter !== "all") {
      const f = filters.find((f) => f.id === activeFilter);
      if (f && !f.predicate(row)) return false;
    }
    return true;
  });

  // Phân trang phía client: mỗi trang `pageSize` dòng (0 = tắt phân trang).
  const paged = pageSize > 0 ? paginateSlice(filtered, page, pageSize) : filtered;

  // Đổi từ khoá tìm kiếm hoặc bộ lọc → quay về trang 1 để không bị "trống trang".
  useEffect(() => {
    setPage(1);
  }, [search, activeFilter]);

  // Xoá/lọc bớt dòng có thể làm trang hiện tại vượt quá tổng số trang.
  const totalPages = Math.max(1, Math.ceil(filtered.length / Math.max(1, pageSize)));
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const handleAddClick = () => {
    if (onAdd) {
      onAdd();
      return;
    }
    setFormMode("add");
    setActiveRow(null);
    setShowForm(true);
  };

  // Mở form thêm mới khi `openAddSignal` tăng (tín hiệu từ bên ngoài).
  // Bỏ qua lần render đầu tiên (signal = undefined) để không mở form oan.
  const prevSignal = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (openAddSignal === undefined) return;
    if (prevSignal.current === undefined) {
      prevSignal.current = openAddSignal;
      return;
    }
    if (prevSignal.current !== openAddSignal) {
      prevSignal.current = openAddSignal;
      setFormMode("add");
      setActiveRow(null);
      setShowForm(true);
    }
  }, [openAddSignal]);

  const handleEditClick = (row: T) => {
    if (onEdit) {
      onEdit(row);
      return;
    }
    setFormMode("edit");
    setActiveRow(row);
    setShowForm(true);
  };

  const handleDeleteClick = (row: T) => {
    if (onDelete) {
      // Page cha xử lý việc gọi API - hiện modal xác nhận, chờ promise xong.
      // Phải bọc trong arrow function: nếu truyền thẳng `onDelete` vào
      // `setState`, React coi nó là updater function và gọi ngay với state
      // cũ (`null`), khiến handler bị chạy sai và lỗi "handler is not a function".
      setExternalDelete(() => onDelete);
      setDeleteConfirm(row);
      return;
    }
    setDeleteConfirm(row);
  };

  const confirmDelete = async () => {
    if (!deleteConfirm) return;
    const target = deleteConfirm;
    const label = String(
      (target as Record<string, unknown>)["name"] ?? target.id,
    );
    const handler = externalDelete;

    if (handler) {
      setDeleting(true);
      try {
        const result = await handler(target);
        if (result && typeof result === "object" && "id" in result) {
          // Handler trả về bản ghi đã thay đổi (VD: vô hiệu hóa) → thay thế.
          updateRows((prev) =>
            prev.map((r) => (r.id === target.id ? result : r)),
          );
        } else {
          updateRows((prev) => prev.filter((r) => r.id !== target.id));
        }
        t.success(`Đã xoá "${label}"`);
      } catch (err) {
        t.error(
          err instanceof Error ? err.message : `Không xoá được "${label}"`,
        );
      } finally {
        setDeleting(false);
        setDeleteConfirm(null);
        setExternalDelete(null);
      }
      return;
    }

    updateRows((prev) => prev.filter((r) => r.id !== target.id));
    setDeleteConfirm(null);
    t.success(`Đã xoá "${label}"`);
  };

  /** Bật/tắt trạng thái hiển thị của dòng (dịch vụ / phụ tùng / nhà cung cấp). */
  const toggleRowActive = async (row: T) => {
    if (!toggleActive) return;
    const next = !toggleActive.isActive(row);
    const label = String(
      (row as Record<string, unknown>)["name"] ?? row.id,
    );
    try {
      const result = await toggleActive.toggle(row, next);
      if (result && typeof result === "object" && "id" in result) {
        updateRows((prev) => prev.map((r) => (r.id === row.id ? result : r)));
      } else {
        // Không có bản ghi mới → tự cập nhật cờ `isActive` nếu dòng có trường.
        updateRows((prev) =>
          prev.map((r) =>
            r.id === row.id && "isActive" in (r as object)
              ? { ...r, isActive: next }
              : r,
          ),
        );
      }
      if (!toggleActive.silent) {
        t.success(
          next
            ? `Đã hiển thị "${label}"`
            : `Đã ẩn "${label}"`,
        );
      }
    } catch (err) {
      t.error(
        err instanceof Error
          ? err.message
          : `Không đổi được trạng thái "${label}"`,
      );
    }
  };
  /** Nhân bản một dòng (More actions → Nhân bản). */
  const duplicateRow = async (row: T) => {
    const label = String((row as Record<string, unknown>)["name"] ?? row.id);

    if (onDuplicate) {
      setSubmitting(true);
      try {
        const result = await onDuplicate(row);
        if (result && typeof result === "object" && "id" in result) {
          updateRows((prev) => [result, ...prev]);
        }
        t.success(`Đã nhân bản "${label}"`);
      } catch (err) {
        t.error(
          err instanceof Error
            ? err.message
            : `Không nhân bản được "${label}"`,
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const clone = {
      ...(row as Record<string, unknown>),
      id: `${row.id}-copy-${Date.now().toString().slice(-6)}`,
      name: `${label} (bản sao)`,
    } as unknown as T;
    updateRows((prev) => [clone, ...prev]);
    t.success(`Đã nhân bản "${label}"`);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              {icon}
            </span>
            {title}
          </h1>
          {subtitle && (
            <p className="text-sm text-ink-muted mt-1">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onRefresh && (
            <Button variant="outline" size="sm" onClick={onRefresh}>
              <IconRefresh size={14} className={refreshing ? "animate-spin" : ""} />
              Làm mới
            </Button>
          )}
          {!readOnly && (
            <Button onClick={handleAddClick}>
              <IconPlus size={16} />
              {addLabel}
            </Button>
          )}
        </div>
      </div>

      {/* Search + Filters bar */}
      <Card hover={false}>
        <div className="p-3 flex items-center gap-2 flex-wrap">
          <div className="flex-1 min-w-[200px]">
            <Input
              placeholder={searchPlaceholder ?? `Tìm ${title.toLowerCase()}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<IconSearch size={16} />}
            />
          </div>
          {(filters.length > 0 || serverFilters.length > 0) && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs text-ink-muted inline-flex items-center gap-1 px-2">
                <IconFilter size={12} />
                Lọc:
              </span>
              {filters.length > 0 && (
                <>
                  <FilterChip
                    active={activeFilter === "all"}
                    onClick={() => setActiveFilter("all")}
                    label="Tất cả"
                  />
                  {filters.map((f) => (
                    <FilterChip
                      key={f.id}
                      active={activeFilter === f.id}
                      onClick={() => setActiveFilter(f.id)}
                      label={f.label}
                    />
                  ))}
                </>
              )}
              {serverFilters.map((f) => (
                <button
                  key={f.id}
                  onClick={f.onToggle}
                  title={f.title}
                  className={[
                    "text-xs font-medium px-2.5 py-1 rounded-full transition-colors whitespace-nowrap",
                    f.active
                      ? "bg-primary text-white"
                      : "bg-bgsoft text-ink-muted hover:bg-ink/10",
                  ].join(" ")}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </Card>

      {/* Table */}
      <Card hover={false}>
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-muted">
            {emptyMessage}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted uppercase border-b border-ink/8">
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      style={col.width ? { width: col.width } : undefined}
                      className={[
                        "font-medium px-4 py-3 whitespace-nowrap",
                        col.align === "right" && "text-right",
                        col.align === "center" && "text-center",
                        col.hideOnMobile && "hidden md:table-cell",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {col.label}
                    </th>
                  ))}
                  {!readOnly && (
                    <th className="font-medium px-4 py-3 text-right">Hành động</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {paged.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-ink/5 hover:bg-bgsoft/40 transition-colors"
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={[
                          "px-4 py-3 align-middle",
                          col.align === "right" && "text-right",
                          col.align === "center" && "text-center",
                          col.hideOnMobile && "hidden md:table-cell",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                    {!readOnly && (
                      <td className="px-4 py-3 text-right">
                        <RowActions
                          hideMoreActions={hideMoreActions}
                          onView={onView ? () => onView(row) : undefined}
                          onEdit={() => handleEditClick(row)}
                          onDelete={() => handleDeleteClick(row)}
                          onDuplicate={() => void duplicateRow(row)}
                          toggleActive={
                            toggleActive
                              ? {
                                  active: toggleActive.isActive(row),
                                  onToggle: () => void toggleRowActive(row),
                                  showLabel: toggleActive.showLabel,
                                  hideLabel: toggleActive.hideLabel,
                                }
                              : undefined
                          }
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {/* Footer count + phân trang */}
        {pageSize > 0 ? (
          <Pagination
            page={page}
            pageSize={pageSize}
            totalItems={filtered.length}
            onPageChange={setPage}
            itemLabel={itemLabel}
          />
        ) : (
          <div className="flex items-center justify-between border-t border-ink/8 px-4 py-3 text-xs text-ink-muted">
            <span>
              Hiển thị <strong className="text-ink">{filtered.length}</strong> / {rows.length} bản ghi
            </span>
          </div>
        )}
      </Card>

      {/* Add/Edit form modal */}
      {showForm && form && (
        <FormModal
          mode={formMode}
          initial={activeRow}
          initialValues={formMode === "add" ? initialValues : undefined}
          title={formMode === "add" ? form.addTitle : form.editTitle}
          onClose={() => setShowForm(false)}
          onSubmit={async (values) => {
            setSubmitting(true);
            try {
              const result = await form.onSubmit(
                values,
                formMode === "edit" ? activeRow : null,
              );

              if (result && typeof result === "object" && "id" in result) {
                if (formMode === "edit" && activeRow) {
                  updateRows((prev) =>
                    prev.map((r) => (r.id === activeRow.id ? result : r)),
                  );
                } else {
                  updateRows((prev) => [result, ...prev]);
                }
              } else if (formMode === "edit" && activeRow) {
                updateRows((prev) =>
                  prev.map((r) =>
                    r.id === activeRow.id
                      ? ({ ...r, ...values } as unknown as T)
                      : r,
                  ),
                );
              } else {
                const newRow = {
                  ...values,
                  id: `new-${Date.now().toString().slice(-8)}`,
                } as unknown as T;
                updateRows((prev) => [newRow, ...prev]);
              }
              setShowForm(false);
              t.success(
                formMode === "add" ? "Đã thêm bản ghi mới" : "Đã cập nhật",
              );
            } catch (err) {
              t.error(
                err instanceof Error
                  ? err.message
                  : "Không lưu được bản ghi. Vui lòng thử lại.",
              );
            } finally {
              setSubmitting(false);
            }
          }}
          submitting={submitting}
          fields={form.fields}
        />
      )}

      {/* Delete confirm modal */}
      {deleteConfirm && (
        <ConfirmModal
          title="Xác nhận xoá?"
          description={
            <>
              Bạn có chắc muốn xoá{" "}
              <strong>
                "{String((deleteConfirm as Record<string, unknown>)["name"] ?? deleteConfirm.id)}"
              </strong>
              ? Hành động này không thể hoàn tác.
            </>
          }
          confirmLabel="Xoá"
          confirmTone="danger"
          loading={deleting}
          onClose={() => setDeleteConfirm(null)}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  );
}

// =========================
// Subcomponents
// =========================

function FilterChip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={[
        "text-xs font-medium px-2.5 py-1 rounded-full transition-colors",
        active
          ? "bg-primary text-white"
          : "bg-bgsoft text-ink-muted hover:bg-ink/10",
      ].join(" ")}
    >
      {label}
    </button>
  );
}

function RowActions({
  onView,
  onEdit,
  onDelete,
  onDuplicate,
  hideMoreActions = false,
  toggleActive,
}: {
  onView?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
  hideMoreActions?: boolean;
  toggleActive?: {
    active: boolean;
    onToggle: () => void;
    showLabel?: string;
    hideLabel?: string;
  };
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Đóng menu khi click ra ngoài hoặc nhấn Esc
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="inline-flex items-center gap-1">
      {onView && (
        <button
          onClick={onView}
          className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted hover:text-primary"
          title="Xem"
        >
          <IconEye size={15} />
        </button>
      )}
      {onEdit && (
        <button
          onClick={onEdit}
          className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted hover:text-primary"
          title="Sửa"
        >
          <IconEdit size={15} />
        </button>
      )}
      {toggleActive && (
        <button
          onClick={toggleActive.onToggle}
          className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted hover:text-primary"
          title={
            toggleActive.active
              ? (toggleActive.hideLabel ?? "Ẩn")
              : (toggleActive.showLabel ?? "Hiện lại")
          }
          aria-label={
            toggleActive.active
              ? (toggleActive.hideLabel ?? "Ẩn")
              : (toggleActive.showLabel ?? "Hiện lại")
          }
        >
          {toggleActive.active ? <IconEyeOff size={15} /> : <IconEye size={15} />}
        </button>
      )}
      {onDelete && (
        <button
          onClick={onDelete}
          className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted hover:text-red-500"
          title="Xoá"
        >
          <IconTrash size={15} />
        </button>
      )}

      {/* More actions dropdown - ẩn được ở bảng đã có đủ nút riêng */}
      {!hideMoreActions && (
      <div ref={menuRef} className="relative">
        <button
          onClick={() => setOpen((v) => !v)}
          className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted"
          title="Thao tác khác"
          aria-haspopup="menu"
          aria-expanded={open}
        >
          <IconMore size={15} />
        </button>

        {open && (
          <div
            role="menu"
            className="absolute right-0 top-full mt-1 w-44 bg-white rounded-xl border border-ink/10 shadow-cardHover py-1 z-30"
          >
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onEdit?.();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-bgsoft"
            >
              <IconEdit size={14} /> Sửa
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onDuplicate?.();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-bgsoft"
            >
              <IconCopy size={14} /> Nhân bản
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onView?.();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-bgsoft"
            >
              <IconEye size={14} /> Xem chi tiết
            </button>
            {toggleActive && (
              <button
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  toggleActive.onToggle();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-bgsoft"
              >
                {toggleActive.active ? (
                  <>
                    <IconEyeOff size={14} /> {toggleActive.hideLabel ?? "Ẩn"}
                  </>
                ) : (
                  <>
                    <IconEye size={14} /> {toggleActive.showLabel ?? "Hiện lại"}
                  </>
                )}
              </button>
            )}
            <div className="h-px bg-ink/8 my-1" />
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onDelete?.();
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50"
            >
              <IconTrash size={14} /> Xoá
            </button>
          </div>
        )}
      </div>
      )}
    </div>
  );
}

// =========================
// Form Modal
// =========================

export interface AdminFormField {
  key: string;
  label: string;
  type: "text" | "number" | "textarea" | "select";
  placeholder?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  rows?: number;
  /**
   * Chỉ hiển thị ở những chế độ này. Bỏ trống = hiển thị ở cả thêm và sửa.
   *
   * <p>Ví dụ: tồn kho ban đầu chỉ có ở chế độ "add", còn điều chỉnh tồn
   * kho chỉ có ở chế độ "edit".
   */
  modes?: ("add" | "edit")[];
  /**
   * Trường chỉ đọc - dùng cho giá trị hệ thống tự sinh (VD: SKU, mã đơn).
   * Giá trị hiển thị lấy từ {@link derive} nếu có, không tính vào dữ liệu gửi.
   */
  readonly?: boolean;
  /**
   * Tính giá trị hiển thị từ các trường khác trong form (VD: xem trước SKU
   * sẽ được backend tự sinh từ tên sản phẩm).
   */
  derive?: (
    values: Record<string, string | number>,
    mode: "add" | "edit",
  ) => string;
  /** Gợi ý nhỏ hiển thị dưới ô nhập. */
  hint?: string;
  /**
   * Nút phụ hiển thị bên cạnh ô nhập (chỉ dùng cho `type: "select"`).
   *
   * <p>Dùng cho trường "Danh mục" của màn quản lý dịch vụ: nút "＋ Thêm nhóm"
   * mở modal tạo nhóm dịch vụ ngay tại chỗ, thay vì bắt admin rời trang sang
   * `/admin/categories`.
   *
   * <p>Callback nhận 2 giá trị: `onDone` (danh sách option mới sau khi thêm)
   * và `onCancel` (đóng mà không thay đổi gì).
   */
  action?: (ctx: {
    onDone: (options: { value: string; label: string }[]) => void;
    onCancel: () => void;
  }) => ReactNode;
}

export interface AdminFormProps<T> {
  addTitle: string;
  editTitle: string;
  fields: AdminFormField[];
  /**
   * Xử lý lưu.
   *
   * - Trả về `void` → AdminTable tự cập nhật bảng bằng dữ liệu form (optimistic).
   * - Trả về một object có `id` → AdminTable dùng luôn object đó làm dòng mới /
   *   dòng đã cập nhật (dành cho khi dữ liệu lưu qua API, id do server sinh).
   * - Trả về Promise → AdminTable chờ xong mới đóng modal; lỗi sẽ được hiện
   *   bằng toast và modal vẫn mở.
   */
  onSubmit: (
    values: Record<string, string | number>,
    initial: T | null,
  ) => void | T | Promise<void | T>;
}

export function FormModal({
  mode,
  initial,
  initialValues,
  title,
  fields,
  onClose,
  onSubmit,
  submitting = false,
}: {
  mode: "add" | "edit";
  initial: Record<string, unknown> | null;
  /** Giá trị khởi tạo khi thêm mới (prefill). */
  initialValues?: Record<string, string | number>;
  title: string;
  fields: AdminFormField[];
  onClose: () => void;
  onSubmit: (values: Record<string, string | number>) => void | Promise<void>;
  submitting?: boolean;
}) {
  // Chỉ hiển thị trường thuộc chế độ hiện tại (thêm / sửa).
  const visibleFields = fields.filter(
    (f) => !f.modes || f.modes.includes(mode),
  );

  const [values, setValues] = useState<Record<string, string | number>>(() => {
    const init: Record<string, string | number> = {};
    for (const f of visibleFields) {
      // Ưu tiên `initialValues` (prefill khi thêm mới), sau đó mới tới dữ
      // liệu của bản ghi đang sửa.
      const prefilled = initialValues?.[f.key];
      const v = prefilled ?? initial?.[f.key];
      init[f.key] = v === undefined || v === null ? "" : String(v);
    }
    return init;
  });

  /**
   * Option động cho các field `select` có nút phụ (VD: danh mục dịch vụ).
   *
   * <p>Khi admin bấm "＋ Thêm nhóm" và tạo xong, danh sách option trong
   * dropdown được cập nhật ngay mà không cần đóng/mở lại modal form.
   */
  const [dynamicOptions, setDynamicOptions] = useState<
    Record<string, { value: string; label: string }[]>
  >({});

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    void onSubmit(values);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-y-auto shadow-2xl"
      >
        <div className="flex items-center justify-between p-5 border-b border-ink/8 sticky top-0 bg-white">
          <h3 className="font-bold text-base">
            {mode === "add" ? "" : ""}
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted"
          >
            <IconClose size={18} />
          </button>
        </div>
        <div className="p-5 md:p-6 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
          {visibleFields.map((f) => {
            const derived = f.derive ? f.derive(values, mode) : undefined;
            const displayValue =
              f.readonly && derived !== undefined ? derived : String(values[f.key] ?? "");
            return (
              <div key={f.key} className={f.type === "textarea" ? "md:col-span-2" : ""}>
                <label className="text-sm font-medium text-ink mb-1.5 block">
                  {f.label}
                  {f.required && <span className="text-red-500"> *</span>}
                </label>
                {f.type === "textarea" ? (
                  <textarea
                    value={displayValue}
                    disabled={f.readonly}
                    onChange={(e) =>
                      setValues({ ...values, [f.key]: e.target.value })
                    }
                    placeholder={f.placeholder}
                    rows={f.rows ?? 3}
                    className="w-full px-3 py-2 rounded-xl border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none disabled:bg-bgsoft disabled:text-ink-muted"
                  />
                ) : f.type === "select" ? (
                  <div className="flex items-start gap-2">
                    <select
                      value={displayValue}
                      disabled={f.readonly}
                      onChange={(e) =>
                        setValues({ ...values, [f.key]: e.target.value })
                      }
                      className="flex-1 min-w-0 h-11 px-3 rounded-xl border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none disabled:bg-bgsoft disabled:text-ink-muted"
                    >
                      <option value="">Chọn</option>
                      {(dynamicOptions[f.key] ?? f.options)?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    {f.action && (
                      <div className="shrink-0">
                        {f.action({
                          onDone: (options) => {
                            setDynamicOptions((prev) => ({
                              ...prev,
                              [f.key]: options,
                            }));
                          },
                          onCancel: () => {},
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <Input
                    type={f.type}
                    placeholder={f.placeholder}
                    value={displayValue}
                    disabled={f.readonly}
                    onChange={(e) =>
                      setValues({
                        ...values,
                        [f.key]:
                          f.type === "number"
                            ? Number(e.target.value)
                            : e.target.value,
                      })
                    }
                  />
                )}
                {f.hint && (
                  <span className="text-xs text-ink-muted">{f.hint}</span>
                )}
              </div>
            );
          })}
        </div>
        <div className="p-5 border-t border-ink/8 flex gap-2 justify-end sticky bottom-0 bg-white">
          <Button variant="outline" type="button" onClick={onClose} disabled={submitting}>
            Huỷ
          </Button>
          <Button type="submit" disabled={submitting}>
            <IconCheck size={14} />
            {submitting
              ? "Đang lưu..."
              : mode === "add"
                ? "Thêm"
                : "Cập nhật"}
          </Button>
        </div>
      </form>
    </div>
  );
}

// =========================
// Confirm Modal (dùng chung cho delete, deactivate, etc.)
// =========================

export function ConfirmModal({
  title,
  description,
  confirmLabel = "Xác nhận",
  cancelLabel = "Huỷ",
  confirmTone = "primary",
  loading = false,
  onClose,
  onConfirm,
}: {
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmTone?: "primary" | "danger";
  /** Đang xử lý → disable nút xác nhận. */
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
      onClick={loading ? undefined : onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-md p-6"
      >
        <h3 className="font-bold text-lg mb-2">{title}</h3>
        <p className="text-sm text-ink-light mb-6">{description}</p>
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            onClick={onConfirm}
            disabled={loading}
            className={confirmTone === "danger" ? "bg-red-500 hover:bg-red-600 text-white" : ""}
          >
            {loading ? "Đang xử lý..." : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

// Suppress unused warning
// (Badge re-exported elsewhere if needed)
