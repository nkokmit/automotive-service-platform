import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  IconWrench,
  IconSearch,
  IconRefresh,
  IconWarning,
  IconCar,
  IconUsers,
  IconClock,
  IconTrash,
} from "../../components/icons";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import { useToast } from "../../components/Toast";
import Pagination, { useClientPagination } from "../../components/Pagination";
import { workOrderApi } from "../../api/endpoints/workOrder";
import { hasTokenAuthority } from "../../api/session";
import AdminWorkOrderDetail from "./AdminWorkOrderDetail";
import type {
  WorkOrderListItemResponse,
  WorkOrderResponse,
  WorkOrderStatus,
} from "../../api/types";

// =========================
// AdminWorkOrders - Phiếu sửa chữa
// Nguồn dữ liệu: GET /api/work-orders (cần authority WORK_ORDER_READ)
// Phiếu chỉ được tạo từ /admin/bookings (nút "Nhận xe"), nên trang này
// không có nút tạo phiếu.
// =========================

const STATUS_FILTERS: { id: "all" | WorkOrderStatus; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "CREATED", label: "Mới tạo" },
  { id: "DIAGNOSING", label: "Đang chẩn đoán" },
  { id: "PENDING_APPROVAL", label: "Chờ duyệt" },
  { id: "IN_PROGRESS", label: "Đang sửa" },
  { id: "PENDING_PAYMENT", label: "Chờ thanh toán" },
  { id: "CLOSED", label: "Hoàn thành" },
  { id: "CANCELED", label: "Đã huỷ" },
];

/** Phiếu chưa bắt đầu sửa xe thì mới xoá được (khớp với quy tắc backend). */
const DELETABLE_STATUSES: WorkOrderStatus[] = [
  "CREATED",
  "DIAGNOSING",
  "PENDING_APPROVAL",
];

const STATUS_TONE: Record<
  WorkOrderStatus,
  "default" | "primary" | "warning" | "accent"
> = {
  CREATED: "default",
  DIAGNOSING: "primary",
  PENDING_APPROVAL: "warning",
  IN_PROGRESS: "primary",
  COMPLETED: "warning",
  PENDING_PAYMENT: "warning",
  CLOSED: "accent",
  CANCELED: "default",
};

const STATUS_LABEL: Record<WorkOrderStatus, string> = {
  CREATED: "Mới tạo",
  DIAGNOSING: "Đang chẩn đoán",
  PENDING_APPROVAL: "Chờ duyệt",
  IN_PROGRESS: "Đang sửa",
  COMPLETED: "Chờ thanh toán",
  PENDING_PAYMENT: "Chờ thanh toán",
  CLOSED: "Hoàn thành",
  CANCELED: "Đã huỷ",
};

function fmtTime(iso?: string | null) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

/** Tên xe hiển thị: biển số + hãng/dòng (ưu tiên snapshot lúc tạo phiếu). */
function vehicleLabel(w: WorkOrderResponse): string {
  const v = w.vehicle;
  const plate = v?.licensePlate ?? "";
  const model = [w.vehicleBrandSnapshot ?? v?.make, w.vehicleModelSnapshot ?? v?.model]
    .filter(Boolean)
    .join(" ");
  return [plate, model].filter(Boolean).join(" · ") || "—";
}

export default function AdminWorkOrders() {
  const t = useToast();
  const [search, setSearch] = useState("");
  const [activeStatus, setActiveStatus] = useState<"all" | WorkOrderStatus>(
    "all",
  );
  const [items, setItems] = useState<WorkOrderListItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Id của phiếu đang mở chi tiết. */
  const [detailId, setDetailId] = useState<string | null>(null);
  /** Tên xe / khách lấy từ chi tiết (API list chỉ trả id). */
  const [names, setNames] = useState<Record<string, { vehicle: string; customer: string }>>({});

  const [params] = useSearchParams();
  const urlQuery = params.get("q") ?? "";
  useEffect(() => {
    if (urlQuery) setSearch(urlQuery);
  }, [urlQuery]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await workOrderApi.listWorkOrders({
        status: activeStatus === "all" ? undefined : activeStatus,
        size: 50,
      });
      setItems(page.items ?? []);
    } catch (err) {
      setItems([]);
      setError(
        err instanceof Error
          ? err.message
          : "Không tải được danh sách phiếu sửa chữa từ máy chủ",
      );
    } finally {
      setLoading(false);
    }
  }, [activeStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!search.trim()) return items;
    const s = search.trim().toLowerCase();
    return items.filter(
      (w) =>
        w.code?.toLowerCase().includes(s) ||
        w.bookingId?.toLowerCase().includes(s) ||
        w.customerId?.toLowerCase().includes(s) ||
        names[w.id]?.customer.toLowerCase().includes(s),
    );
  }, [items, search, names]);

  // Phân trang phía client: 10 phiếu/trang.
  const { page, setPage, pageSize, paged, total } = useClientPagination(filtered, {
    resetKey: `${activeStatus}|${search}`,
  });

  /** Tải tên xe/khách cho các phiếu đang hiện trên trang (lazy, có cache). */
  useEffect(() => {
    const missing = paged.filter((w) => !names[w.id]);
    if (!missing.length) return;
    let alive = true;
    void Promise.all(
      missing.map(async (w) => {
        try {
          const full = await workOrderApi.getWorkOrder(w.id);
          return [w.id, {
            vehicle: vehicleLabel(full),
            customer: full.customer?.fullName ?? "—",
          }] as const;
        } catch {
          return [w.id, { vehicle: "—", customer: "—" }] as const;
        }
      }),
    ).then((entries) => {
      if (alive) setNames((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    });
    return () => { alive = false; };
  }, [paged, names]);

  // Xoá phiếu: cần authority WORK_ORDER_DELETE và phiếu chưa bắt đầu sửa xe.
  const canDelete = hasTokenAuthority("WORK_ORDER_DELETE");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = useCallback(
    async (id: string, code: string) => {
      if (
        !window.confirm(
          `Xoá phiếu ${code}?\n\n` +
            "Phiếu và toàn bộ báo giá, hạng mục sẽ bị xoá vĩnh viễn. " +
            "Phụ tùng đang giữ chỗ trong kho sẽ được trả lại.",
        )
      )
        return;
      setDeletingId(id);
      try {
        await workOrderApi.deleteWorkOrder(id);
        t.success(`Đã xoá phiếu ${code}`);
        void load();
      } catch (err) {
        t.error(
          err instanceof Error
            ? err.message
            : "Không xoá được phiếu sửa chữa. Có thể phiếu đã bắt đầu sửa xe.",
        );
      } finally {
        setDeletingId(null);
      }
    },
    [load, t],
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <IconWrench size={20} />
            </span>
            Phiếu sửa chữa (Work Order)
          </h1>
          <p className="text-sm text-ink-muted mt-1">{items.length} phiếu</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void load()}
          disabled={loading}
        >
          <IconRefresh size={14} className={loading ? "animate-spin" : ""} />
          Làm mới
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="flex-1 max-w-md flex items-center gap-2 h-11 px-3 rounded-xl border border-ink/15 bg-white focus-within:border-primary">
          <IconSearch size={16} className="text-ink-muted" />
          <input
            type="text"
            placeholder="Tìm mã phiếu, xe, khách hàng..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-transparent outline-none text-sm"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s.id}
              onClick={() => setActiveStatus(s.id)}
              className={[
                "text-sm font-medium px-3 py-2 rounded-xl transition-colors",
                activeStatus === s.id
                  ? "bg-primary text-white"
                  : "bg-white border border-ink/10 text-ink-muted hover:border-primary/40",
              ].join(" ")}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-ink/8 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-ink-muted">
            Đang tải phiếu sửa chữa...
          </div>
        ) : error ? (
          <div className="p-10 text-center">
            <p className="font-semibold mb-2">
              Không tải được danh sách phiếu sửa chữa
            </p>
            <p className="text-sm text-ink-light mb-5">{error}</p>
            <Button variant="outline" onClick={() => void load()}>
              <IconRefresh size={14} /> Thử lại
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-muted">
            Không có phiếu sửa chữa nào phù hợp.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted uppercase border-b border-ink/8 bg-bgsoft/30">
                  <th className="font-medium px-4 py-3">Mã phiếu</th>
                  <th className="font-medium px-4 py-3 hidden md:table-cell">
                    Xe / Khách
                  </th>
                  <th className="font-medium px-4 py-3 text-right hidden lg:table-cell">
                    ODO vào
                  </th>
                  <th className="font-medium px-4 py-3 hidden md:table-cell">
                    Tạo lúc
                  </th>
                  <th className="font-medium px-4 py-3 text-center">Trạng thái</th>
                  <th className="font-medium px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((w) => (
                  <tr
                    key={w.id}
                    className="border-b border-ink/5 hover:bg-bgsoft/40"
                  >
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setDetailId(w.id)}
                        className="font-mono font-bold text-primary hover:underline"
                      >
                        {w.code}
                      </button>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell text-xs text-ink-light">
                      <div className="flex items-center gap-1">
                        <IconCar size={11} />
                        <span className="line-clamp-1">{names[w.id]?.vehicle ?? "Đang tải..."}</span>
                      </div>
                      <div className="flex items-center gap-1 mt-0.5">
                        <IconUsers size={11} />
                        <span className="line-clamp-1">{names[w.id]?.customer ?? "Đang tải..."}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-xs whitespace-nowrap hidden lg:table-cell">
                      {w.odometerIn != null
                        ? `${w.odometerIn.toLocaleString("vi-VN")} km`
                        : "-"}
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell text-xs text-ink-muted whitespace-nowrap">
                      <span className="flex items-center gap-1">
                        <IconClock size={11} />
                        {fmtTime(w.createdAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge tone={STATUS_TONE[w.status] ?? "default"}>
                        {STATUS_LABEL[w.status] ?? w.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setDetailId(w.id)}
                        >
                          Chi tiết
                        </Button>
                        {canDelete &&
                          DELETABLE_STATUSES.includes(w.status) && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-600 border-red-200 hover:bg-red-50"
                              disabled={deletingId === w.id}
                              title="Xoá phiếu (chỉ khi chưa bắt đầu sửa xe)"
                              onClick={() =>
                                void handleDelete(w.id, w.code ?? "phiếu sửa chữa")
                              }
                            >
                              <IconTrash size={13} />
                            </Button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={total}
          onPageChange={setPage}
          itemLabel="phiếu"
        />
      </div>

      {error && (
        <p className="text-xs text-ink-muted flex items-center gap-1">
          <IconWarning size={12} />
          Nếu bạn thấy lỗi quyền truy cập, hãy đăng nhập bằng tài khoản ADMIN /
          MANAGER / SERVICE_ADVISOR (cần authority WORK_ORDER_READ).
        </p>
      )}

      {/* Modal chi tiết */}
      {detailId && (
        <AdminWorkOrderDetail
          workOrderId={detailId}
          onClose={() => setDetailId(null)}
          onChanged={() => void load()}
        />
      )}
    </div>
  );
}
