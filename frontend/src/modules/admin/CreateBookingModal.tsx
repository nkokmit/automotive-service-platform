/**
 * `CreateBookingModal` - modal tạo lịch hẹn hộ khách (kênh ngoài online).
 *
 * <p>Backend `POST /api/staff/bookings` đã có sẵn và chỉ nhận `source` =
 * `PHONE` hoặc `WALK_IN` (xem `StaffBookingServiceImpl.validateSourceAndStart`).
 * Trước đây frontend chưa có màn hình nào gọi endpoint này nên cột "Nguồn"
 * trong bảng "Lịch hẹn xưởng" luôn hiển thị "Online" - vì mọi booking đều do
 * khách tự đặt. Modal này là nơi duy nhất trong giao diện tạo ra booking
 * `PHONE` / `WALK_IN`.
 *
 * <p>Các quy tắc backend đã áp dụng và giao diện phải bám sát:
 *  - `customerId` bắt buộc và phải tồn tại + đang hoạt động trong
 *    customer-vehicle-service (sai thì trả 404).
 *  - `licensePlate` bắt buộc (tối đa 20 ký tự).
 *  - `serviceIds` bắt buộc, không được trùng lặp.
 *  - `PHONE`: `startAt` phải nằm trong tương lai.
 *  - `WALK_IN`: cho phép lùi tối đa 15 phút so với hiện tại (khách đang
 *    đứng ở quầy).
 *  - Khung giờ phải còn sức chứa kỹ thuật viên, nếu không backend trả 409
 *    "Khung giờ không còn đủ sức chứa".
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { IconClose, IconPlus, IconSearch, IconWarning } from "../../components/icons";
import Button from "../../components/Button";
import Input from "../../components/Input";
import { useToast } from "../../components/Toast";
import { bookingApi, staffBookingApi } from "../../api/endpoints/booking";
import { customerVehicleApi } from "../../api/endpoints/customerVehicle";
import { inventoryApi } from "../../api/endpoints/inventory";
import AddCustomerModal from "./AddCustomerModal";
import { normalizeLicensePlate } from "../../utils/vehicleData";
import type {
  BookingSource,
  CustomerResponse,
  ServiceResponse,
  VehicleResponse,
} from "../../api/types";

/** Chỉ hai kênh này được phép - `ONLINE` bị backend từ chối (chỉ khách tự đặt). */
const STAFF_SOURCES: { id: Exclude<BookingSource, "ONLINE">; label: string; hint: string }[] = [
  {
    id: "PHONE",
    label: "Điện thoại",
    hint: "Khách gọi điện đặt lịch - giờ bắt đầu phải nằm trong tương lai.",
  },
  {
    id: "WALK_IN",
    label: "Tại xưởng",
    hint: "Khách đang ở quầy - cho phép lùi tối đa 15 phút so với hiện tại.",
  },
];

/** `yyyy-MM-dd` của hôm nay theo giờ địa phương (khớp múi giờ VN của server). */
function todayIso(): string {
  const d = new Date();
  const offset = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 10);
}

/** Cộng số ngày vào chuỗi `yyyy-MM-dd`. */
function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  const offset = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 10);
}

/**
 * Chuỗi `datetime-local` (`yyyy-MM-ddTHH:mm`) → ISO-8601 instant.
 *
 * `datetime-local` không mang múi giờ → JS hiểu là giờ địa phương của
 * trình duyệt, trùng giờ Việt Nam trong môi trường dùng thực tế. Backend
 * nhận `Instant` nên bắt buộc phải quy đổi sang UTC (giống `AdminScheduleBoard`).
 */
function toInstant(localValue: string): string {
  return new Date(localValue).toISOString();
}

/** ISO instant → `yyyy-MM-ddTHH:mm` theo giờ địa phương (để hiển thị slot). */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const offset = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export default function CreateBookingModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  /** Trả về booking vừa tạo để parent nạp lại danh sách. */
  onCreated?: (booking: unknown) => void;
}) {
  const t = useToast();

  const [source, setSource] = useState<Exclude<BookingSource, "ONLINE">>("PHONE");

  // ── Khách hàng ────────────────────────────────────────────────────────────
  const [customerQuery, setCustomerQuery] = useState("");
  const [customers, setCustomers] = useState<CustomerResponse[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [customerLoading, setCustomerLoading] = useState(false);
  const [addingCustomer, setAddingCustomer] = useState(false);

  // ── Xe ────────────────────────────────────────────────────────────────────
  const [licensePlate, setLicensePlate] = useState("");
  const [vehicles, setVehicles] = useState<VehicleResponse[]>([]);

  // ── Dịch vụ ───────────────────────────────────────────────────────────────
  const [services, setServices] = useState<ServiceResponse[]>([]);
  const [serviceIds, setServiceIds] = useState<string[]>([]);

  // ── Thời gian ─────────────────────────────────────────────────────────────
  const [date, setDate] = useState(todayIso());
  const [startAt, setStartAt] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  const [slotsError, setSlotsError] = useState<string | null>(null);

  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  // ══════════════════════════════════════════════════════════════════════════
  // Nạp danh mục dịch vụ
  // ══════════════════════════════════════════════════════════════════════════
  useEffect(() => {
    let cancelled = false;
    inventoryApi
      .listServices({ isActive: true, size: 100, sortBy: "name", sortDirection: "ASC" })
      .then((page) => {
        if (!cancelled) setServices(page.items ?? []);
      })
      .catch(() => {
        /* Không đọc được danh mục → nhân viên vẫn không tạo được booking. */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // ══════════════════════════════════════════════════════════════════════════
  // Tìm khách hàng (debounce nhẹ bằng cách chỉ tải khi query đổi)
  // ══════════════════════════════════════════════════════════════════════════
  useEffect(() => {
    let cancelled = false;
    setCustomerLoading(true);
    customerVehicleApi
      .listCustomers({ keyword: customerQuery.trim() || undefined, size: 20 })
      .then((page) => {
        if (!cancelled) setCustomers(page.items ?? []);
      })
      .catch(() => {
        if (!cancelled) setCustomers([]);
      })
      .finally(() => {
        if (!cancelled) setCustomerLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [customerQuery]);

  // ══════════════════════════════════════════════════════════════════════════
  // Gợi ý xe theo biển số đang nhập
  // ══════════════════════════════════════════════════════════════════════════
  useEffect(() => {
    const plate = licensePlate.trim();
    if (plate.length < 2) {
      setVehicles([]);
      return;
    }
    let cancelled = false;
    customerVehicleApi
      .listVehicles({ licensePlate: plate, size: 10 })
      .then((page) => {
        if (!cancelled) setVehicles(page.items ?? []);
      })
      .catch(() => {
        if (!cancelled) setVehicles([]);
      });
    return () => {
      cancelled = true;
    };
  }, [licensePlate]);

  // ══════════════════════════════════════════════════════════════════════════
  // Khung giờ trống - chỉ là GỢI Ý, không chặn nhân viên (backend mới là
  // nguồn sự thật và trả 409 nếu hết sức chứa).
  //
  // Endpoint `GET /api/bookings/availability` cần authority
  // `BOOKING_AVAILABILITY_READ` mà role SERVICE_ADVISOR chưa được cấp → lỗi
  // 403 ở đây KHÔNG được chặn việc tạo lịch hẹn.
  // ══════════════════════════════════════════════════════════════════════════
  const loadSlots = useCallback(async () => {
    if (serviceIds.length === 0) {
      setSlots([]);
      setSlotsError(null);
      return;
    }
    setSlotsError(null);
    try {
      const data = await bookingApi.getAvailability({
        from: date,
        to: date,
        serviceIds,
      });
      setSlots(data.map((s) => s.startAt));
    } catch {
      setSlots([]);
      setSlotsError(
        "Không tải được khung giờ trống - nhân viên vẫn có thể chọn giờ thủ công, backend sẽ kiểm tra sức chứa khi lưu.",
      );
    }
  }, [date, serviceIds]);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  const selectedServices = useMemo(
    () => services.filter((s) => serviceIds.includes(s.id)),
    [services, serviceIds],
  );

  const totalMinutes = useMemo(
    () => selectedServices.reduce((sum, s) => sum + (s.duration_minutes ?? 0), 0),
    [selectedServices],
  );

  const toggleService = (id: string) => {
    setServiceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const submit = async () => {
    if (!customerId) {
      t.error("Vui lòng chọn khách hàng");
      return;
    }
    if (!licensePlate.trim()) {
      t.error("Vui lòng nhập biển số xe");
      return;
    }
    if (serviceIds.length === 0) {
      t.error("Vui lòng chọn ít nhất một dịch vụ");
      return;
    }
    if (!startAt) {
      t.error("Vui lòng chọn thời gian bắt đầu");
      return;
    }

    setBusy(true);
    try {
      const created = await staffBookingApi.createBooking({
        source,
        startAt: toInstant(startAt),
        serviceIds,
        licensePlate: normalizeLicensePlate(licensePlate),
        customerId,
        customerNote: note.trim() || undefined,
      });
      t.success(
        `Đã tạo lịch hẹn kênh ${source === "PHONE" ? "Điện thoại" : "Tại xưởng"}`,
      );
      onCreated?.(created);
      onClose();
    } catch (err) {
      t.error(
        err instanceof Error
          ? err.message
          : "Không tạo được lịch hẹn - vui lòng thử lại",
      );
    } finally {
      setBusy(false);
    }
  };

  const sourceHint = STAFF_SOURCES.find((s) => s.id === source)?.hint;

  return (
    <div
      className="fixed inset-0 z-[70] bg-ink/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-ink/10 pb-3 mb-4">
          <div>
            <h3 className="text-lg font-bold">Thêm lịch hẹn xưởng</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Lịch hẹn tạo tại quầy - khách chưa đặt qua web.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-bgsoft"
            aria-label="Đóng"
          >
            <IconClose size={18} />
          </button>
        </div>

        <div className="space-y-4">
          {/* ── Nguồn ─────────────────────────────────────────────────────── */}
          <div>
            <label className="text-sm font-medium text-ink mb-1.5 block">
              Nguồn <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {STAFF_SOURCES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSource(s.id)}
                  className={[
                    "text-sm font-medium px-3 py-2.5 rounded-xl border transition-colors text-left",
                    source === s.id
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-ink/12 text-ink hover:border-primary/40",
                  ].join(" ")}
                >
                  {s.label}
                </button>
              ))}
            </div>
            {sourceHint && (
              <p className="text-[11px] text-ink-muted mt-1.5">{sourceHint}</p>
            )}
          </div>

          {/* ── Khách hàng ────────────────────────────────────────────────── */}
          <div>
            <label className="text-sm font-medium text-ink mb-1.5 block">
              Khách hàng <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-2">
              <div className="flex-1 flex items-center gap-2 h-11 px-3 rounded-xl border border-ink/15 bg-white focus-within:border-primary">
                <IconSearch size={16} className="text-ink-muted" />
                <input
                  type="text"
                  placeholder="Tìm theo tên, SĐT hoặc email..."
                  value={customerQuery}
                  onChange={(e) => setCustomerQuery(e.target.value)}
                  className="flex-1 bg-transparent outline-none text-sm"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddingCustomer(true)}
              >
                <IconPlus size={14} />
                Khách mới
              </Button>
            </div>

            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="mt-2 w-full h-11 px-3 rounded-xl border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none"
            >
              <option value="">
                {customerLoading
                  ? "-- đang tải khách hàng --"
                  : "-- chọn khách hàng --"}
              </option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName ?? "(chưa có tên)"}
                  {c.phone ? ` · ${c.phone}` : ""}
                  {c.isActive === false ? " (đã ẩn)" : ""}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-ink-muted mt-1.5">
              Khách hàng phải đã có hồ sơ trong hệ thống. Nếu chưa, bấm “Khách
              mới” để tạo hồ sơ - lịch hẹn sẽ gắn vào hồ sơ đó.
            </p>
          </div>

          {/* ── Biển số ──────────────────────────────────────────────────── */}
          <div>
            <Input
              label="Biển số xe *"
              placeholder="VD: 51K-888.99 hoặc 51k88899"
              value={licensePlate}
              onChange={(e) => setLicensePlate(e.target.value)}
              onBlur={() => setLicensePlate((p) => normalizeLicensePlate(p))}
              hint="Tự chuẩn hoá về dạng 51K-88899"
            />
            {vehicles.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {vehicles.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setLicensePlate(v.licensePlate)}
                    className="text-[11px] px-2 py-1 rounded-lg bg-bgsoft text-ink-muted hover:bg-primary/10 hover:text-primary"
                  >
                    {v.licensePlate}
                    {v.make ? ` · ${v.make}` : ""}
                    {v.model ? ` ${v.model}` : ""}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ── Dịch vụ ──────────────────────────────────────────────────── */}
          <div>
            <label className="text-sm font-medium text-ink mb-1.5 block">
              Dịch vụ <span className="text-red-500">*</span>
            </label>
            {services.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Đang tải danh mục dịch vụ...
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto border border-ink/10 rounded-xl divide-y divide-ink/5">
                {services.map((s) => {
                  const checked = serviceIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-bgsoft/50"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleService(s.id)}
                        className="accent-primary"
                      />
                      <span className="flex-1 text-sm text-ink">{s.name}</span>
                      <span className="text-[11px] text-ink-muted">
                        {s.duration_minutes} phút
                        {s.required_techs ? ` · ${s.required_techs} kỹ thuật viên` : ""}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            {selectedServices.length > 0 && (
              <p className="text-[11px] text-ink-muted mt-1.5">
                {selectedServices.length} dịch vụ · tổng{" "}
                <strong className="text-ink">{totalMinutes}</strong> phút
              </p>
            )}
          </div>

          {/* ── Thời gian ────────────────────────────────────────────────── */}
          <div className="grid sm:grid-cols-2 gap-3">
            <Input
              label="Ngày hẹn *"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <Input
              label="Giờ bắt đầu *"
              type="datetime-local"
              value={startAt}
              onChange={(e) => setStartAt(e.target.value)}
            />
          </div>

          {slots.length > 0 && (
            <div>
              <label className="text-xs text-ink-muted mb-1.5 block">
                Khung giờ còn trống
              </label>
              <div className="flex flex-wrap gap-1.5">
                {slots.map((slot) => {
                  const local = toLocalInput(slot);
                  const active = startAt && toLocalInput(toInstant(startAt)) === local;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setStartAt(local)}
                      className={[
                        "text-[11px] px-2.5 py-1.5 rounded-lg border transition-colors",
                        active
                          ? "border-primary bg-primary text-white"
                          : "border-ink/12 text-ink hover:border-primary/40",
                      ].join(" ")}
                    >
                      {new Date(slot).toLocaleString("vi-VN", {
                        day: "2-digit",
                        month: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {slotsError && (
            <p className="text-[11px] text-amber-700 flex items-start gap-1">
              <IconWarning size={12} className="mt-0.5 shrink-0" />
              {slotsError}
            </p>
          )}

          <Input
            label="Ghi chú"
            placeholder="VD: khách yêu cầu dọn xe trước khi giao"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="flex gap-2 justify-end mt-5 pt-4 border-t border-ink/8">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Huỷ
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            <IconPlus size={14} />
            {busy ? "Đang tạo..." : "Tạo lịch hẹn"}
          </Button>
        </div>
      </div>

      {/* Modal thêm khách hàng - mở ngay tại đây khi quầy gặp khách mới. */}
      {addingCustomer && (
        <AddCustomerModal
          onClose={() => setAddingCustomer(false)}
          onSaved={(c) => {
            // Chọn luôn khách vừa tạo → nhân viên điền nốt biển số và dịch vụ.
            setCustomerId(c.id);
            setCustomerQuery(c.fullName ?? "");
          }}
        />
      )}
    </div>
  );
}
