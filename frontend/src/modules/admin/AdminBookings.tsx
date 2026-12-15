import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  IconCalendar,
  IconCar,
  IconClock,
  IconSearch,
  IconRefresh,
  IconCheckCircle,
  IconClose,
  IconWarning,
  IconUsers,
  IconWrench,
  IconPlus,
} from "../../components/icons";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card from "../../components/Card";
import { ConfirmModal } from "../../components/AdminTable";
import Pagination, { useClientPagination } from "../../components/Pagination";
import { useToast } from "../../components/Toast";
import { staffBookingApi } from "../../api/endpoints/booking";
import { customerVehicleApi } from "../../api/endpoints/customerVehicle";
import AddVehicleModal from "./AddVehicleModal";
import CreateBookingModal from "./CreateBookingModal";
import { workOrderApi } from "../../api/endpoints/workOrder";
import { hasTokenAuthority } from "../../api/session";
import { parseDamageImageUrls } from "../../utils/damagePricing";
import type {
  BookingStatus,
  BookingSource,
  StaffBookingResponse,
  VehicleResponse,
  WorkOrderListItemResponse,
} from "../../api/types";

// =========================
// AdminBookings - Lịch hẹn xưởng
// Nguồn dữ liệu: GET /api/staff/bookings (cần authority BOOKING_READ)
// =========================

const STATUS_FILTERS: { id: "all" | BookingStatus; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "CONFIRMED", label: "Đã xác nhận" },
  { id: "CHECKED_IN", label: "Đã nhận xe" },
  { id: "FULFILLED", label: "Hoàn thành" },
  { id: "CANCELLED", label: "Đã huỷ" },
  { id: "NO_SHOW", label: "Không đến" },
];

/**
 * Bộ lọc theo kênh tạo lịch hẹn.
 *
 * <p>`ONLINE` = khách tự đặt qua web, `PHONE` = nhân viên tạo hộ khi khách gọi
 * điện, `WALK_IN` = nhân viên tạo hộ khi khách đến quầy. Hai kênh sau chỉ
 * tạo được qua màn "Thêm lịch hẹn xưởng" (xem `CreateBookingModal`).
 */
const SOURCE_FILTERS: { id: "all" | BookingSource; label: string }[] = [
  { id: "all", label: "Mọi nguồn" },
  { id: "ONLINE", label: "Online" },
  { id: "PHONE", label: "Điện thoại" },
  { id: "WALK_IN", label: "Tại xưởng" },
];

/** Nhãn hiển thị của từng kênh trong cột "Nguồn". */
const SOURCE_LABEL: Record<BookingSource, string> = {
  ONLINE: "Online",
  PHONE: "Điện thoại",
  WALK_IN: "Tại xưởng",
};

const STATUS_TONE: Record<
  BookingStatus,
  "default" | "primary" | "warning" | "accent"
> = {
  CONFIRMED: "primary",
  CHECKED_IN: "accent",
  FULFILLED: "accent",
  CANCELLED: "default",
  NO_SHOW: "warning",
};

const STATUS_LABEL: Record<BookingStatus, string> = {
  CONFIRMED: "Đã xác nhận",
  CHECKED_IN: "Đã nhận xe",
  FULFILLED: "Hoàn thành",
  CANCELLED: "Đã huỷ",
  NO_SHOW: "Không đến",
};

function fmtTime(iso: string) {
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

export default function AdminBookings() {
  const t = useToast();
  const [search, setSearch] = useState("");
  const [activeStatus, setActiveStatus] = useState<"all" | BookingStatus>("all");
  /** Lọc theo kênh tạo lịch hẹn - `all` = không lọc. */
  const [activeSource, setActiveSource] = useState<"all" | BookingSource>("all");
  const [bookings, setBookings] = useState<StaffBookingResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [workOrders, setWorkOrders] = useState<WorkOrderListItemResponse[]>([]);
  /** Lịch hẹn đang mở modal tiếp nhận xe. */
  const [checkInFor, setCheckInFor] = useState<StaffBookingResponse | null>(null);
  /** Lịch hẹn đang chờ xác nhận huỷ. */
  const [cancelTarget, setCancelTarget] = useState<StaffBookingResponse | null>(null);
  /** Mở modal tạo lịch hẹn hộ khách (kênh Điện thoại / Tại xưởng). */
  const [creating, setCreating] = useState(false);
  /** Lightbox xem nhanh nhiều ảnh hư hỏng khách gửi. */
  const [galleryPreview, setGalleryPreview] = useState<{
    urls: string[];
    index: number;
    title: string;
  } | null>(null);

  /**
   * Quyền tạo lịch hẹn hộ khách - `BOOKING_CREATE`.
   *
   * <p>Backend `POST /api/staff/bookings` yêu cầu đúng quyền này (xem
   * `StaffBookingController.create`). Ẩn nút khi thiếu quyền để tránh bấm
   * vào rồi nhận 403 - backend vẫn là nơi thực thi thật.
   */
  const canCreateBooking = hasTokenAuthority("BOOKING_CREATE");

  // Nhận `?q=` từ ô tìm kiếm trên topbar admin
  const [params] = useSearchParams();
  const urlQuery = params.get("q") ?? "";
  useEffect(() => {
    if (urlQuery) setSearch(urlQuery);
  }, [urlQuery]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await staffBookingApi.listBookings({
        status: activeStatus === "all" ? undefined : activeStatus,
        size: 50,
      });
      setBookings(page.items ?? []);
    } catch (err) {
      setBookings([]);
      setError(
        err instanceof Error
          ? err.message
          : "Không tải được lịch hẹn từ máy chủ",
      );
    } finally {
      setLoading(false);
    }
  }, [activeStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  // Work Order liên quan - GET /api/work-orders (cần WORK_ORDER_READ).
  useEffect(() => {
    let cancelled = false;
    workOrderApi
      .listWorkOrders({ size: 50 })
      .then((page) => {
        if (!cancelled) setWorkOrders(page.items ?? []);
      })
      .catch(() => {
        if (!cancelled) setWorkOrders([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Lọc theo từ khoá + kênh tạo lịch hẹn.
   *
   * <p>Kênh lọc ở client (không gửi `source` lên API) để số đếm trên nút
   * bộ lọc luôn khớp với danh sách đang hiển thị - nếu gửi lên server thì
   * số đếm sẽ là tổng toàn hệ thống chứ không phải tập đang lọc theo trạng
   * thái.
   */
  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (activeSource !== "all" && b.source !== activeSource) return false;
      if (!s) return true;
      return (
        b.licensePlateSnapshot?.toLowerCase().includes(s) ||
        b.vehicleBrandSnapshot?.toLowerCase().includes(s) ||
        b.vehicleModelSnapshot?.toLowerCase().includes(s) ||
        b.symptomSummary?.toLowerCase().includes(s) ||
        b.customerNote?.toLowerCase().includes(s) ||
        b.services.some((sv) =>
          sv.serviceNameSnapshot?.toLowerCase().includes(s),
        )
      );
    });
  }, [bookings, search, activeSource]);

  // Phân trang phía client: 10 lịch hẹn/trang.
  const { page, setPage, pageSize, paged, total } = useClientPagination(filtered, {
    resetKey: `${activeSource}|${search}|${activeStatus}`,
  });

  /** Đếm theo kênh - dùng cho số liệu trên bộ lọc "Nguồn". */
  const sourceCounts = useMemo(() => {
    const bySource = new Map<BookingSource, number>();
    for (const b of bookings) {
      bySource.set(b.source, (bySource.get(b.source) ?? 0) + 1);
    }
    const nonOnline =
      (bySource.get("PHONE") ?? 0) + (bySource.get("WALK_IN") ?? 0);
    return { bySource, nonOnline, total: bookings.length };
  }, [bookings]);

  const handleStatus = async (
    booking: StaffBookingResponse,
    status: BookingStatus,
  ) => {
    setBusyId(booking.id);
    try {
      const updated = await staffBookingApi.updateStatus(booking.id, status);
      setBookings((prev) =>
        prev.map((b) => (b.id === booking.id ? { ...b, ...updated } : b)),
      );
      t.success(`Đã cập nhật lịch hẹn → ${STATUS_LABEL[status]}`);
    } catch (err) {
      t.error(
        err instanceof Error
          ? err.message
          : "Không cập nhật được trạng thái lịch hẹn",
      );
    } finally {
      setBusyId(null);
    }
  };

  /**
   * Tìm phiếu sửa chữa của một lịch hẹn.
   *
   * Ưu tiên `workOrderId` mà booking trả về; nếu chưa có (sự kiện check-in
   * chưa được xử lý xong) thì tra theo `bookingId` - không phụ thuộc vào
   * trang danh sách Work Order đang tải (giới hạn 50 bản ghi).
   */
  const findWorkOrderOf = async (
    booking: StaffBookingResponse,
  ): Promise<WorkOrderListItemResponse | undefined> => {
    if (booking.workOrderId) {
      const known = workOrders.find((w) => w.id === booking.workOrderId);
      if (known) return known;
    }
    const page = await workOrderApi.listWorkOrders({
      bookingId: booking.id,
      size: 1,
    });
    return page.items?.[0];
  };

  /**
   * Huỷ lịch hẹn - dùng endpoint RIÊNG `POST /api/staff/bookings/{id}/cancel`.
   *
   * KHÔNG dùng `updateStatus("CANCELLED")`: backend cố tình chặn ("Dùng endpoint
   * hủy lịch hẹn để chuyển sang CANCELLED") nên luôn trả 409.
   */
  const handleCancel = async (booking: StaffBookingResponse) => {
    setBusyId(booking.id);
    try {
      // Lịch hẹn đã tiếp nhận xe: đóng phiếu sửa chữa trước cho đúng thứ tự
      // nghiệp vụ. Nhưng nếu phiếu ĐÃ hủy rồi thì bỏ qua - trước đây vẫn gọi
      // hủy lần nữa, backend trả 409 và lịch hẹn không bao giờ được đóng.
      if (booking.status === "CHECKED_IN") {
        const workOrder = await findWorkOrderOf(booking);
        if (workOrder && workOrder.status !== "CANCELED") {
          await workOrderApi.cancelWorkOrder(workOrder.id);
        }
      }

      const updated = await staffBookingApi.cancelBooking(booking.id);
      setBookings((prev) =>
        prev.map((b) => (b.id === booking.id ? { ...b, ...updated } : b)),
      );
      setCancelTarget(null);
      t.success(
        booking.status === "CHECKED_IN"
          ? "Đã huỷ nhận xe và lịch hẹn"
          : "Đã huỷ lịch hẹn",
      );
    } catch (err) {
      t.error(
        err instanceof Error ? err.message : "Không huỷ được lịch hẹn",
      );
    } finally {
      setBusyId(null);
    }
  };

  /**
   * Tiếp nhận xe - dùng endpoint RIÊNG `POST /api/staff/bookings/{id}/check-in`.
   *
   * KHÔNG dùng `updateStatus("CHECKED_IN")`: backend trả lỗi 5003
   * ("Trạng thái CHECKED_IN không được đặt trực tiếp"). Endpoint check-in bắt
   * buộc có `vehicleId` + `odometerIn` và chỉ chạy được trong ngày hẹn.
   */
  const handleCheckIn = async (
    booking: StaffBookingResponse,
    vehicleId: string,
    odometerIn: number,
    vehicleCondition: string,
  ) => {
    setBusyId(booking.id);
    try {
      const updated = await staffBookingApi.checkIn(booking.id, {
        vehicleId,
        odometerIn,
        vehicleCondition: vehicleCondition.trim() || null,
        customerNote: booking.customerNote ?? null,
      });
      setBookings((prev) =>
        prev.map((b) => (b.id === booking.id ? { ...b, ...updated } : b)),
      );
      t.success("Đã tiếp nhận xe thành công");
    } catch (err) {
      t.error(
        err instanceof Error ? err.message : "Không tiếp nhận được xe",
      );
    } finally {
      setBusyId(null);
    }
  };

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    map.set("all", bookings.length);
    for (const b of bookings) map.set(b.status, (map.get(b.status) ?? 0) + 1);
    return map;
  }, [bookings]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <IconCalendar size={20} />
            </span>
            Lịch hẹn xưởng
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            {bookings.length} lịch hẹn · {workOrders.length} work order
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
          >
            <IconRefresh size={14} className={loading ? "animate-spin" : ""} />
            Làm mới
          </Button>
          {/* Chỉ hiện khi có `BOOKING_CREATE` - backend chặn 403 nếu không. */}
          {canCreateBooking && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <IconPlus size={14} />
              Thêm lịch hẹn
            </Button>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          icon={<IconCalendar size={16} className="text-white" />}
          label="Tổng lịch hẹn"
          value={bookings.length}
          color="bg-primary"
        />
        <StatCard
          icon={<IconCheckCircle size={16} className="text-white" />}
          label="Đã nhận xe"
          value={counts.get("CHECKED_IN") ?? 0}
          color="bg-emerald-500"
        />
        <StatCard
          icon={<IconWrench size={16} className="text-white" />}
          label="Đang xử lý"
          value={counts.get("CONFIRMED") ?? 0}
          color="bg-amber-500"
        />
        <StatCard
          icon={<IconClose size={16} className="text-white" />}
          label="Đã huỷ / không đến"
          value={(counts.get("CANCELLED") ?? 0) + (counts.get("NO_SHOW") ?? 0)}
          color="bg-red-500"
        />
      </div>

      {/* Filters + search */}
      <div className="flex flex-col md:flex-row gap-2">
        <div className="flex-1 max-w-md flex items-center gap-2 h-11 px-3 rounded-xl border border-ink/15 bg-white focus-within:border-primary">
          <IconSearch size={16} className="text-ink-muted" />
          <input
            type="text"
            placeholder="Tìm biển số, dịch vụ, ghi chú..."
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
                "text-sm font-medium px-3 py-2 rounded-xl transition-colors inline-flex items-center gap-1.5",
                activeStatus === s.id
                  ? "bg-primary text-white"
                  : "bg-white border border-ink/10 text-ink-muted hover:border-primary/40",
              ].join(" ")}
            >
              {s.label}
              <span
                className={[
                  "text-[10px] font-bold px-1.5 py-0.5 rounded-full",
                  activeStatus === s.id
                    ? "bg-white/20 text-white"
                    : "bg-bgsoft text-ink-muted",
                ].join(" ")}
              >
                {counts.get(s.id) ?? 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Lọc theo nguồn - chỉ hiện khi có booking ngoài online, tránh rối. */}
      {sourceCounts.nonOnline > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-ink-muted">Nguồn:</span>
          <div className="flex gap-1.5 flex-wrap">
            {SOURCE_FILTERS.map((s) => (
              <button
                key={s.id}
                onClick={() => setActiveSource(s.id)}
                className={[
                  "text-xs font-medium px-3 py-1.5 rounded-xl transition-colors inline-flex items-center gap-1.5",
                  activeSource === s.id
                    ? "bg-primary text-white"
                    : "bg-white border border-ink/10 text-ink-muted hover:border-primary/40",
                ].join(" ")}
              >
                {s.label}
                <span
                  className={[
                    "text-[10px] font-bold px-1.5 py-0.5 rounded-full",
                    activeSource === s.id
                      ? "bg-white/20 text-white"
                      : "bg-bgsoft text-ink-muted",
                  ].join(" ")}
                >
                  {s.id === "all"
                    ? sourceCounts.total
                    : (sourceCounts.bySource.get(s.id) ?? 0)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-ink/8 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-ink-muted">
            Đang tải lịch hẹn...
          </div>
        ) : error ? (
          <div className="p-10 text-center">
            <p className="font-semibold mb-2">Không tải được lịch hẹn</p>
            <p className="text-sm text-ink-light mb-5">{error}</p>
            <Button variant="outline" onClick={() => void load()}>
              <IconRefresh size={14} /> Thử lại
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-muted">
            Không có lịch hẹn nào phù hợp.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted uppercase border-b border-ink/8 bg-bgsoft/30">
                  <th className="font-medium px-4 py-3">Biển số</th>
                  <th className="font-medium px-4 py-3">Dịch vụ</th>
                  <th className="font-medium px-4 py-3 hidden md:table-cell">
                    Thời gian
                  </th>
                  <th className="font-medium px-4 py-3 hidden lg:table-cell">
                    Nguồn
                  </th>
                  <th className="font-medium px-4 py-3 text-center">
                    Trạng thái
                  </th>
                  <th className="font-medium px-4 py-3 text-right">Hành động</th>
                </tr>
              </thead>
              <tbody>
                {paged.map((b) => {
                  const wo = b.workOrderId
                    ? workOrders.find((w) => w.id === b.workOrderId)
                    : undefined;
                  const damageImages = parseDamageImageUrls(b.damageImageUrl);
                  return (
                    <tr
                      key={b.id}
                      className="border-b border-ink/5 hover:bg-bgsoft/40"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-start gap-2.5">
                          {damageImages.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setGalleryPreview({
                                  urls: damageImages,
                                  index: 0,
                                  title: `${b.licensePlateSnapshot}${
                                    b.vehicleBrandSnapshot ||
                                    b.vehicleModelSnapshot
                                      ? ` · ${[
                                          b.vehicleBrandSnapshot,
                                          b.vehicleModelSnapshot,
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}`
                                      : ""
                                  }`,
                                })
                              }
                              title={`Bấm xem ${damageImages.length} ảnh hư hỏng khách gửi`}
                              className="relative shrink-0 block rounded-lg overflow-hidden border border-ink/15 hover:opacity-90 transition-opacity"
                            >
                              <img
                                src={damageImages[0]}
                                alt="Ảnh hư hỏng AI"
                                className="w-12 h-12 object-cover"
                              />
                              {damageImages.length > 1 && (
                                <span className="absolute bottom-0 right-0 bg-black/75 text-white text-[10px] font-bold px-1 py-0.2 rounded-tl">
                                  {damageImages.length} ảnh
                                </span>
                              )}
                            </button>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-bold text-primary bg-primary/10 px-2.5 py-1 rounded-lg text-xs">
                                {b.licensePlateSnapshot}
                              </span>
                              {(b.vehicleBrandSnapshot ||
                                b.vehicleModelSnapshot) && (
                                <span className="text-xs font-semibold text-ink">
                                  {[
                                    b.vehicleBrandSnapshot,
                                    b.vehicleModelSnapshot,
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                </span>
                              )}
                            </div>
                            {b.symptomSummary && (
                              <div
                                className="text-[11px] text-primary bg-primary/5 border border-primary/15 rounded-md px-2 py-1 mt-1 max-w-[260px] whitespace-pre-line line-clamp-3"
                                title={b.symptomSummary}
                              >
                                {b.symptomSummary}
                              </div>
                            )}
                            {b.customerNote && (
                              <div
                                className="text-[11px] text-ink-muted mt-1 max-w-[240px] truncate"
                                title={b.customerNote}
                              >
                                {b.customerNote}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {b.services.length === 0 ? (
                          <span className="text-ink-muted text-xs">-</span>
                        ) : (
                          <ul className="space-y-0.5">
                            {b.services.map((s) => (
                              <li key={s.serviceId} className="text-xs text-ink">
                                {s.serviceNameSnapshot}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell text-xs text-ink-light">
                        <div className="flex items-center gap-1">
                          <IconClock size={11} />
                          {fmtTime(b.startAt)}
                        </div>
                        {b.checkedInAt && (
                          <div className="text-[11px] text-emerald-600 mt-0.5">
                            Nhận xe: {fmtTime(b.checkedInAt)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <Badge tone="default">
                          {SOURCE_LABEL[b.source] ?? b.source}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge tone={STATUS_TONE[b.status] ?? "default"}>
                          {STATUS_LABEL[b.status] ?? b.status}
                        </Badge>
                        {wo && (
                          <div className="text-[10px] text-ink-muted mt-1 font-mono">
                            {wo.code}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          {b.status === "CONFIRMED" && (
                            <Button
                              size="sm"
                              disabled={busyId === b.id}
                              onClick={() => setCheckInFor(b)}
                            >
                              <IconCheckCircle size={12} />
                              Nhận xe
                            </Button>
                          )}
                          {b.status === "CONFIRMED" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-500 border-red-200 hover:bg-red-50"
                              disabled={busyId === b.id}
                              title="Huỷ lịch hẹn"
                              onClick={() => setCancelTarget(b)}
                            >
                              <IconClose size={12} />
                            </Button>
                          )}
                          {b.status === "CHECKED_IN" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-500 border-red-200 hover:bg-red-50"
                              disabled={busyId === b.id}
                              title="Huỷ nhận xe"
                              onClick={() => setCancelTarget(b)}
                            >
                              <IconClose size={12} />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={total}
          onPageChange={setPage}
          itemLabel="lịch hẹn"
        />
      </div>

      {/* Work Order gần đây */}
      {workOrders.length > 0 && (
        <Card hover={false}>
          <div className="p-5">
            <h2 className="font-semibold text-sm mb-3 flex items-center gap-2">
              <IconWrench size={16} className="text-primary" />
              Work Order gần đây
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-ink-muted uppercase border-b border-ink/8">
                    <th className="font-medium py-2">Mã</th>
                    <th className="font-medium py-2">Trạng thái</th>
                    <th className="font-medium py-2 hidden md:table-cell">
                      ODO vào
                    </th>
                    <th className="font-medium py-2 hidden md:table-cell">
                      Tạo lúc
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {workOrders.slice(0, 10).map((w) => (
                    <tr key={w.id} className="border-b border-ink/5 last:border-0">
                      <td className="py-2 font-mono text-xs font-semibold">
                        {w.code}
                      </td>
                      <td className="py-2">
                        <Badge tone="default">{w.status}</Badge>
                      </td>
                      <td className="py-2 hidden md:table-cell text-xs text-ink-muted">
                        {w.odometerIn != null
                          ? `${w.odometerIn.toLocaleString("vi-VN")} km`
                          : "-"}
                      </td>
                      <td className="py-2 hidden md:table-cell text-xs text-ink-muted">
                        {fmtTime(w.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      )}

      {checkInFor && (
        <BookingCheckInModal
          booking={checkInFor}
          onClose={() => setCheckInFor(null)}
          onSubmit={handleCheckIn}
          onOpenGallery={(urls, index, title) =>
            setGalleryPreview({ urls, index, title })
          }
        />
      )}

      {galleryPreview && (
        <DamageImageLightbox
          urls={galleryPreview.urls}
          initialIndex={galleryPreview.index}
          title={galleryPreview.title}
          onClose={() => setGalleryPreview(null)}
        />
      )}

      {/* Modal tạo lịch hẹn hộ khách - nguồn "Điện thoại" / "Tại xưởng". */}
      {creating && (
        <CreateBookingModal
          onClose={() => setCreating(false)}
          onCreated={() => void load()}
        />
      )}

      {cancelTarget && (
        <ConfirmModal
          title={
            cancelTarget.status === "CHECKED_IN"
              ? "Huỷ nhận xe?"
              : "Huỷ lịch hẹn?"
          }
          description={
            <>
              Bạn có chắc muốn huỷ lịch hẹn của xe{" "}
              <strong>{cancelTarget.licensePlateSnapshot}</strong> (
              {fmtTime(cancelTarget.startAt)})?
              {cancelTarget.status === "CHECKED_IN" && (
                <>
                  {" "}
                  Phiếu sửa chữa đang mở (nếu có) sẽ được huỷ và lịch hẹn
                  chuyển sang trạng thái đã huỷ, nhả chỗ cho khách khác.
                </>
              )}
            </>
          }
          confirmLabel="Huỷ"
          confirmTone="danger"
          loading={busyId === cancelTarget.id}
          onClose={() => setCancelTarget(null)}
          onConfirm={() => void handleCancel(cancelTarget)}
        />
      )}

      {error && (
        <p className="text-xs text-ink-muted flex items-center gap-1">
          <IconWarning size={12} />
          Nếu bạn thấy lỗi quyền truy cập, hãy đăng nhập bằng tài khoản ADMIN /
          MANAGER (cần authority BOOKING_READ).
        </p>
      )}
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="bg-white border border-ink/8 rounded-2xl p-4">
      <div className="flex items-center gap-2">
        <div
          className={`w-8 h-8 rounded-lg ${color} flex items-center justify-center`}
        >
          {icon}
        </div>
        <div className="text-xs text-ink-muted">{label}</div>
      </div>
      <div className="text-2xl font-bold mt-2">{value}</div>
    </div>
  );
}

// =========================
// Modal tiếp nhận xe
// =========================

/**
 * `POST /api/staff/bookings/{id}/check-in` yêu cầu:
 *  - `vehicleId` (bắt buộc) - xe thực tế đưa vào xưởng. Booking chưa gắn xe
 *    thì không tạo được Work Order (lỗi 6203).
 *  - `odometerIn` (bắt buộc, >= 0).
 *
 * Backend cũng chỉ cho tiếp nhận trong **ngày hẹn** (lỗi 5305) và bắt buộc biển
 * số của xe phải khớp `licensePlateSnapshot` của booking (lỗi 5303).
 */
function buildInitialCheckInCondition(booking: StaffBookingResponse): string {
  const parts: string[] = [];
  const summary = booking.symptomSummary?.trim() || "";
  const note = booking.customerNote?.trim() || "";
  if (summary) parts.push(summary);
  if (note && !summary.includes(note)) {
    parts.push(`[Ghi chú khách đặt lịch]: ${note}`);
  }
  const svcNames = (booking.services ?? [])
    .map((s) => s.serviceNameSnapshot?.trim())
    .filter(Boolean);
  if (svcNames.length > 0 && !summary.includes("[Dịch vụ khách đăng ký]")) {
    parts.push(`[Dịch vụ khách đăng ký]: ${svcNames.join("; ")}`);
  }
  return parts.join("\n\n");
}

function BookingCheckInModal({
  booking,
  onClose,
  onSubmit,
  onOpenGallery,
}: {
  booking: StaffBookingResponse;
  onClose: () => void;
  onSubmit: (
    booking: StaffBookingResponse,
    vehicleId: string,
    odometerIn: number,
    vehicleCondition: string,
  ) => Promise<void>;
  onOpenGallery: (urls: string[], index: number, title: string) => void;
}) {
  const t = useToast();
  const [vehicles, setVehicles] = useState<VehicleResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [vehicleId, setVehicleId] = useState("");
  const [odometer, setOdometer] = useState("");
  const [condition, setCondition] = useState(() =>
    buildInitialCheckInCondition(booking),
  );
  const [busy, setBusy] = useState(false);
  /** Đang mở modal thêm phương tiện mới. */
  const [addingVehicle, setAddingVehicle] = useState(false);
  const damageImages = useMemo(
    () => parseDamageImageUrls(booking.damageImageUrl),
    [booking.damageImageUrl],
  );
  const vehicleTitle = [
    booking.licensePlateSnapshot,
    [booking.vehicleBrandSnapshot, booking.vehicleModelSnapshot]
      .filter(Boolean)
      .join(" "),
  ]
    .filter(Boolean)
    .join(" · ");

  /**
   * Nạp lại danh sách xe khớp biển số của lịch hẹn.
   *
   * @param keep Xe vừa tạo - backend tìm xe theo biển số **chính xác**, nên
   *   nếu admin nhập biển số khác định dạng (VD "30A12346" vs "30A-123.46")
   *   thì xe mới không xuất hiện trong kết quả → ta giữ lại để không mất.
   */
  const loadVehicles = useCallback(
    async (keep?: VehicleResponse) => {
      setLoading(true);
      try {
        const page = await customerVehicleApi.listVehicles({
          licensePlate: booking.licensePlateSnapshot,
          size: 20,
        });
        const items = page.items ?? [];
        setVehicles(
          keep && !items.some((x) => x.id === keep.id)
            ? [...items, keep]
            : items,
        );
      } catch {
        setVehicles(keep ? [keep] : []);
      } finally {
        setLoading(false);
      }
    },
    [booking.licensePlateSnapshot],
  );

  useEffect(() => {
    void loadVehicles();
  }, [loadVehicles]);

  const submit = async () => {
    if (!vehicleId) {
      t.error("Chọn xe thực tế đưa vào xưởng");
      return;
    }
    const odo = Number(odometer);
    if (!Number.isFinite(odo) || odo < 0) {
      t.error("Số km vào xưởng phải là số không âm");
      return;
    }
    setBusy(true);
    await onSubmit(booking, vehicleId, Math.floor(odo), condition);
    setBusy(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-ink/8 px-6 py-5 shrink-0">
          <div>
            <h3 className="font-bold text-xl">Tiếp nhận xe</h3>
            <p className="text-sm text-ink-muted mt-1">
              Biển số{" "}
              <span className="font-mono font-semibold text-ink">
                {booking.licensePlateSnapshot}
              </span>
              {(booking.vehicleBrandSnapshot ||
                booking.vehicleModelSnapshot) && (
                <>
                  {" "}
                  ·{" "}
                  <span className="font-semibold text-ink">
                    {[
                      booking.vehicleBrandSnapshot,
                      booking.vehicleModelSnapshot,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  </span>
                </>
              )}{" "}
              · {booking.startAt ? fmtTime(booking.startAt) : ""}
            </p>
            {damageImages.length > 0 && (
              <div className="mt-3 space-y-2">
                <div className="text-xs font-semibold text-primary">
                  Ảnh hư hỏng khách gửi ({damageImages.length} ảnh — bấm để xem phóng to):
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  {damageImages.map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => onOpenGallery(damageImages, idx, vehicleTitle)}
                      className="relative group rounded-xl overflow-hidden border border-ink/15 hover:border-primary transition-colors"
                      title={`Xem ảnh #${idx + 1} kích thước đầy đủ`}
                    >
                      <img
                        src={url}
                        alt={`Ảnh hư hỏng #${idx + 1}`}
                        className="w-20 h-20 object-cover"
                      />
                      <span className="absolute bottom-0 left-0 bg-black/75 text-white text-[10px] font-mono px-1.5 py-0.5 rounded-tr">
                        #{idx + 1}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-bgsoft"
            aria-label="Đóng"
          >
            <IconClose size={20} />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-7">
              <label className="text-sm font-medium text-ink mb-1.5 block">
                Xe đưa vào xưởng <span className="text-red-500">*</span>
              </label>
              {loading ? (
                <p className="text-sm text-ink-muted">Đang tải danh sách xe...</p>
              ) : vehicles.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3">
                  <p className="text-xs text-amber-800">
                    Không tìm thấy xe nào khớp biển số{" "}
                    <span className="font-mono font-semibold">
                      {booking.licensePlateSnapshot}
                    </span>
                    .
                  </p>
                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setAddingVehicle(true)}
                    >
                      <IconPlus size={13} />
                      Thêm xe
                    </Button>
                    <span className="text-xs text-amber-700">
                      Thêm nhanh hồ sơ xe ngay tại đây, không cần rời trang.
                    </span>
                  </div>
                </div>
              ) : (
                <select
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-ink/15 bg-white text-sm outline-none focus:border-primary"
                >
                  <option value="">-- chọn xe --</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.licensePlate}
                      {v.make ? ` · ${v.make}` : ""}
                      {v.model ? ` ${v.model}` : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="md:col-span-5">
              <label className="text-sm font-medium text-ink mb-1.5 block">
                Số km vào xưởng <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min={0}
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                placeholder="VD: 45000"
                className="w-full h-11 px-3 rounded-xl border border-ink/15 bg-white text-sm outline-none focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-ink mb-1.5 block">
              Tình trạng xe &amp; triệu chứng khách báo
            </label>
            <textarea
              rows={10}
              placeholder="VD: Khách báo xe khó nổ nghi ắc quy yếu, xước cản trước, lốp xẹp…"
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              className="w-full min-h-[220px] p-3.5 rounded-xl border border-ink/15 bg-white text-sm leading-relaxed outline-none focus:border-primary resize-y font-normal"
            />
          </div>
        </div>

        <div className="flex gap-2.5 justify-end px-6 py-4 border-t border-ink/8 bg-bgsoft/30 shrink-0">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Huỷ
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={busy || vehicles.length === 0}
          >
            <IconCheckCircle size={14} />
            {busy ? "Đang tiếp nhận..." : "Tiếp nhận xe"}
          </Button>
        </div>
      </div>

      {/* Modal thêm phương tiện - mở ngay tại đây khi biển số chưa có trong
          hồ sơ, để nhân viên không phải quay lại trang "Khách hàng & Xe". */}
      {addingVehicle && (
        <AddVehicleModal
          defaultLicensePlate={booking.licensePlateSnapshot}
          defaultMake={booking.vehicleBrandSnapshot ?? ""}
          defaultModel={booking.vehicleModelSnapshot ?? ""}
          onClose={() => setAddingVehicle(false)}
          onCreated={(v) => {
            // Nạp lại danh sách từ server và chọn luôn xe vừa tạo → nhân viên
            // bấm "Tiếp nhận xe" là xong.
            void loadVehicles(v);
            setVehicleId(v.id);
          }}
        />
      )}
    </div>
  );
}

function DamageImageLightbox({
  urls,
  initialIndex = 0,
  title,
  onClose,
}: {
  urls: string[];
  initialIndex?: number;
  title: string;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(
    Math.min(Math.max(0, initialIndex), Math.max(0, urls.length - 1)),
  );
  const currentUrl = urls[idx] ?? urls[0];

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-ink/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h4 className="font-bold text-sm truncate">
              Ảnh hư hỏng khách gửi ({idx + 1}/{urls.length})
            </h4>
            <p className="text-xs text-ink-muted truncate">{title}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {currentUrl && (
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-primary hover:underline px-2 py-1 rounded-lg bg-primary/10"
              >
                Mở tab mới ↗
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-bgsoft"
              aria-label="Đóng"
            >
              <IconClose size={18} />
            </button>
          </div>
        </div>

        <div className="bg-black/95 flex items-center justify-center max-h-[65vh] min-h-[280px] relative">
          {currentUrl && (
            <img
              src={currentUrl}
              alt={`Ảnh hư hỏng #${idx + 1}`}
              className="max-h-[65vh] w-auto object-contain"
            />
          )}
          {urls.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setIdx((i) => (i - 1 + urls.length) % urls.length)}
                className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/65 text-white hover:bg-black/90 flex items-center justify-center text-lg font-bold"
                aria-label="Ảnh trước"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={() => setIdx((i) => (i + 1) % urls.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/65 text-white hover:bg-black/90 flex items-center justify-center text-lg font-bold"
                aria-label="Ảnh tiếp theo"
              >
                ›
              </button>
            </>
          )}
        </div>

        {urls.length > 1 && (
          <div className="p-3 bg-bgsoft/60 border-t border-ink/10 flex items-center gap-2 overflow-x-auto">
            {urls.map((u, i) => (
              <button
                key={`${u}-${i}`}
                type="button"
                onClick={() => setIdx(i)}
                className={`relative rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                  i === idx
                    ? "border-primary ring-2 ring-primary/30"
                    : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <img
                  src={u}
                  alt={`Thumbnail #${i + 1}`}
                  className="w-16 h-12 object-cover"
                />
                <span className="absolute bottom-0 left-0 bg-black/75 text-white text-[9px] font-mono px-1">
                  #{i + 1}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
