/**
 * Trang đặt lịch `/booking` - bước sau khi khách đã chọn dịch vụ trong giỏ.
 *
 * <p>Luồng: giỏ ở header → bấm "Đặt lịch" → trang này → chọn ngày → chọn
 * khung giờ → nhập biển số → xác nhận.
 *
 * <p>Backend `POST /api/bookings` nhận `serviceIds: List<UUID>` và lưu mỗi
 * dịch vụ thành một dòng `booking_services` kèm `sequence_number` - đặt nhiều
 * dịch vụ trong một lịch hẹn là hoàn toàn được hỗ trợ. Khung giờ trống được
 * tính cho CẢ chuỗi dịch vụ (`CapacityCheckService` cộng dồn thời lượng), nên
 * trang này gọi `getAvailability` với toàn bộ id trong giỏ.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  IconArrowRight,
  IconCalendar,
  IconClock,
  IconMapPin,
  IconPhone,
  IconRefresh,
  IconWarning,
  IconWrench,
  IconTrash,
  IconCart,
} from "../../components/icons";
import Card from "../../components/Card";
import Button from "../../components/Button";
import Badge from "../../components/Badge";
import { useToast } from "../../components/Toast";
import { GARAGE } from "../../config/garage";
import { useAuth } from "../../data/authStore";
import { useBookingCart, clearBookingCart } from "../../data/bookingCart";
import { customerVehicleApi } from "../../api/endpoints/customerVehicle";
import { bookingApi } from "../../api/endpoints/booking";
import { inventoryApi } from "../../api/endpoints/inventory";
import type {
  AvailabilitySlotResponse,
  ServiceQuoteResponse,
} from "../../api/types";
import { isUuid } from "../../utils/uuid";
import { normalizeLicensePlate } from "../../utils/vehicleData";
import { VEHICLE_BRAND_LIST, VEHICLE_BRAND_MODELS } from "../../utils/damagePricing";

const formatVND = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ";

/** Khoảng ngày mà backend booking-service cho phép tra cứu (≤ 14 ngày). */
const AVAILABILITY_WINDOW_DAYS = 7;

/** Sinh danh sách N ngày tới (bắt đầu từ hôm nay). */
function getNextDays(count: number) {
  const days: { iso: string; label: string; weekday: string }[] = [];
  const today = new Date();
  for (let i = 0; i < count; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const weekday = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][d.getDay()];
    days.push({ iso, label: `${d.getDate()}/${d.getMonth() + 1}`, weekday });
  }
  return days;
}

export default function BookingPage() {
  const navigate = useNavigate();
  const t = useToast();
  const { user } = useAuth();
  const { items, count, totalDurationMin, remove, updateVehicle } =
    useBookingCart();

  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [licensePlate, setLicensePlate] = useState("");
  const [brand, setBrand] = useState(() => items.find((i) => i.brand)?.brand ?? "");
  const [model, setModel] = useState(() => items.find((i) => i.model)?.model ?? "");
  const [customerNote, setCustomerNote] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [slots, setSlots] = useState<AvailabilitySlotResponse[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);

  const days = useMemo(() => getNextDays(AVAILABILITY_WINDOW_DAYS), []);
  const serviceIds = useMemo(() => items.map((i) => i.id), [items]);

  // Báo giá theo xe cho từng dịch vụ trong giỏ - cùng API dùng ở chi tiết dịch vụ.
  // Khi khách đổi hãng/dòng xe ở trang này, quote tự cập nhật.
  const [quotes, setQuotes] = useState<Record<string, ServiceQuoteResponse>>({});
  const [quotesLoading, setQuotesLoading] = useState(false);
  useEffect(() => {
    if (items.length === 0) {
      setQuotes({});
      return;
    }
    let cancelled = false;
    setQuotesLoading(true);
    const vehicle = { brand: brand.trim() || null, model: model.trim() || null };
    void Promise.all(
      items.map((item) =>
        inventoryApi
          .getServiceQuote(item.id, vehicle)
          .then((q) => [item.id, q] as const)
          .catch(() => null),
      ),
    ).then((results) => {
      if (cancelled) return;
      const next: Record<string, ServiceQuoteResponse> = {};
      results.forEach((r) => {
        if (r) next[r[0]] = r[1];
      });
      setQuotes(next);
      setQuotesLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [items, brand, model]);

  // Tổng tiền: dùng giá báo giá theo xe khi có, otherwise giá niêm yết.
  const totalQuote = items.reduce(
    (sum, i) => sum + (quotes[i.id]?.unitPrice ?? i.priceFrom),
    0,
  );

  // Chọn ngày đầu tiên khi có dịch vụ.
  useEffect(() => {
    if (!selectedDate && days.length > 0) setSelectedDate(days[0].iso);
  }, [days, selectedDate]);

  // Nạp lịch trống cho toàn bộ dịch vụ trong giỏ.
  const loadSlots = useCallback(
    async (date: string) => {
      if (!date) return;
      // Catalog rơi về dữ liệu mẫu → id không phải UUID thật, gọi API vô nghĩa.
      if (!serviceIds.every((id) => isUuid(id))) {
        setSlots([]);
        setSlotsError(null);
        setSlotsLoading(false);
        return;
      }
      setSlotsLoading(true);
      setSlotsError(null);
      try {
        const data = await bookingApi.getAvailability({
          from: date,
          to: date,
          // Truyền TOÀN BỘ dịch vụ trong giỏ - backend tính sức chứa cho cả
          // chuỗi dịch vụ (thời lượng cộng dồn), nên khung giờ trống phản ánh
          // đúng việc làm nhiều dịch vụ trong một lịch hẹn.
          serviceIds,
        });
        setSlots(data);
      } catch (err) {
        setSlots([]);
        setSlotsError(
          err instanceof Error ? err.message : "Không tải được lịch trống từ máy chủ",
        );
      } finally {
        setSlotsLoading(false);
      }
    },
    [serviceIds],
  );

  useEffect(() => {
    if (!selectedDate) return;
    setSelectedSlot("");
    void loadSlots(selectedDate);
  }, [selectedDate, loadSlots]);

  // Gợi ý biển số từ hồ sơ xe của khách.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    customerVehicleApi
      .listVehicles({ isActive: true, size: 20 })
      .then((page) => {
        if (cancelled) return;
        const first = page.items?.[0];
        if (first?.licensePlate) setLicensePlate(first.licensePlate);
      })
      .catch(() => {
        /* không có xe - để user nhập tay */
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleConfirmBooking = async () => {
    if (!selectedSlot) return;
    setSubmitting(true);
    try {
      await bookingApi.createBooking({
        // Khách được lấy từ access token - không gửi customerId.
        serviceIds,
        startAt: selectedSlot,
        licensePlate: normalizeLicensePlate(licensePlate),
        vehicleBrand: brand.trim() || undefined,
        vehicleModel: model.trim() || undefined,
        customerNote: customerNote.trim() || undefined,
      });
      setShowConfirm(false);
      clearBookingCart();
      t.success("Đặt lịch thành công! Chúng tôi sẽ xác nhận trong 30 phút.");
      navigate("/profile?tab=bookings");
    } catch (err) {
      t.error(
        err instanceof Error ? err.message : "Không đặt được lịch, vui lòng thử lại",
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Giỏ trống → mời khách chọn dịch vụ.
  if (count === 0) {
    return (
      <div className="container-page py-10 md:py-16">
        <Card>
          <div className="p-12 text-center">
            <IconCart size={44} className="mx-auto mb-4 text-ink-muted/40" />
            <h1 className="text-xl font-bold mb-2">Giỏ dịch vụ đang trống</h1>
            <p className="text-ink-muted text-sm mb-6">
              Chọn dịch vụ khách cần rồi bấm "Thêm vào giỏ" để đặt lịch.
            </p>
            <Link to="/services">
              <Button>
                Xem danh sách dịch vụ
                <IconArrowRight size={16} />
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="container-page py-6 md:py-8">
      <nav className="text-xs text-ink-muted mb-4 flex items-center gap-2">
        <Link to="/" className="hover:text-primary">
          Trang chủ
        </Link>
        <span>/</span>
        <span className="text-ink">Đặt lịch</span>
      </nav>

      <h1 className="text-2xl md:text-3xl font-bold mb-1">Đặt lịch sửa chữa</h1>
      <p className="text-ink-light text-sm mb-6">
        Kiểm tra lại dịch vụ, chọn thời gian và xác nhận lịch hẹn.
      </p>

      <div className="grid lg:grid-cols-[1fr_360px] gap-6 items-start">
        {/* LEFT: form đặt lịch */}
        <div className="space-y-4">
          {/* Dịch vụ đã chọn */}
          <Card>
            <div className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold flex items-center gap-2">
                  <IconWrench size={16} />
                  Dịch vụ đã chọn
                </h2>
                <Badge tone="primary">
                  {count} dịch vụ · ~{totalDurationMin} phút
                </Badge>
              </div>

              <ul className="divide-y divide-ink/5">
                {items.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-3 py-3">
                    <span className="w-6 h-6 rounded-full bg-bgsoft text-ink-muted text-xs font-bold flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <img
                      src={s.image}
                      alt={s.name}
                      className="w-12 h-12 rounded-lg object-cover bg-bgsoft shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-ink line-clamp-1">
                        {s.name}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {s.category} · ~{quotes[s.id]?.durationMinutes ?? s.durationMin} phút ·{" "}
                        {quotes[s.id]?.requiredTechs ?? s.requiredTechs} kỹ thuật viên
                      </div>
                      {(brand.trim() || model.trim()) && quotes[s.id] && (
                        <div className="text-[11px] text-primary mt-0.5">
                          {quotes[s.id].pricingSource === "EXACT"
                            ? "Đúng dòng xe"
                            : quotes[s.id].pricingSource === "BRAND"
                              ? "Theo hãng xe"
                              : "Giá niêm yết"}
                          {quotesLoading ? " · đang cập nhật…" : ""}
                        </div>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-primary shrink-0">
                      {formatVND(quotes[s.id]?.unitPrice ?? s.priceFrom)}
                    </div>
                    <button
                      onClick={() => remove(s.id)}
                      aria-label={`Bỏ ${s.name}`}
                      title="Bỏ khỏi giỏ"
                      className="text-ink-muted hover:text-red-600 shrink-0 p-1"
                    >
                      <IconTrash size={14} />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="flex items-center justify-between pt-3 mt-1 border-t border-ink/8">
                <span className="text-sm text-ink-muted">Ước tính khoảng</span>
                <span className="text-xl font-bold text-primary">
                  {formatVND(totalQuote)}
                </span>
              </div>

              <Link
                to="/services"
                className="inline-block mt-3 text-sm text-primary hover:underline"
              >
                + Thêm dịch vụ khác
              </Link>
            </div>
          </Card>

          {/* Chọn ngày */}
          <Card>
            <div className="p-5">
              <h2 className="font-semibold mb-3 flex items-center gap-2">
                <IconCalendar size={16} />
                Chọn ngày
              </h2>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                {days.map((d) => {
                  const isSelected = selectedDate === d.iso;
                  return (
                    <button
                      key={d.iso}
                      onClick={() => setSelectedDate(d.iso)}
                      className={[
                        "py-2 px-1 rounded-lg border text-center transition-colors",
                        isSelected
                          ? "bg-primary text-white border-primary"
                          : "border-ink/15 hover:border-primary/40",
                      ].join(" ")}
                    >
                      <div className="text-[10px] uppercase opacity-80">
                        {d.weekday}
                      </div>
                      <div className="text-sm font-bold">{d.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* Chọn khung giờ */}
          <Card>
            <div className="p-5">
              <h2 className="font-semibold mb-3 flex items-center gap-2">
                <IconClock size={16} />
                Chọn khung giờ
              </h2>
              {slotsLoading ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div
                      key={i}
                      className="py-2 rounded-lg bg-bgsoft animate-pulse h-9"
                    />
                  ))}
                </div>
              ) : !user ? (
                <div className="p-3 bg-bgsoft rounded-lg flex items-center justify-between gap-3">
                  <span className="text-sm text-ink-muted">
                    Hãy đăng nhập để xem khung giờ trống và đặt lịch.
                  </span>
                  <Button
                    size="sm"
                    onClick={() => navigate("/login", { state: { from: "/booking" } })}
                  >
                    Đăng nhập
                  </Button>
                </div>
              ) : slotsError ? (
                <div className="text-sm text-ink-muted p-3 bg-bgsoft rounded-lg flex items-start gap-2">
                  <IconWarning size={14} className="shrink-0 mt-0.5" />
                  <span>
                    {slotsError}
                    <button
                      onClick={() => void loadSlots(selectedDate)}
                      className="ml-2 text-primary hover:underline inline-flex items-center gap-1"
                    >
                      <IconRefresh size={12} /> Thử lại
                    </button>
                  </span>
                </div>
              ) : !serviceIds.every((id) => isUuid(id)) ? (
                <p className="text-sm text-ink-muted p-3 bg-bgsoft rounded-lg">
                  Chưa tải được danh mục dịch vụ từ máy chủ nên chưa hiển thị lịch
                  trống. Vui lòng tải lại trang.
                </p>
              ) : slots.length === 0 ? (
                <div className="text-sm text-ink-muted p-3 bg-bgsoft rounded-lg">
                  <p className="font-medium text-ink">
                    Ngày này đã kín lịch.
                  </p>
                  {totalDurationMin > 90 && (
                    <p className="mt-1">
                      Bộ {count} dịch vụ này cần khoảng {totalDurationMin} phút
                      làm liên tiếp - vượt sức chứa kỹ thuật viên trong một ngày.
                      Vui lòng chọn ngày khác hoặc bỏ bớt dịch vụ.
                    </p>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {slots.map((slot) => {
                    const isSelected = selectedSlot === slot.startAt;
                    const time = new Date(slot.startAt).toLocaleTimeString("vi-VN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    });
                    return (
                      <button
                        key={slot.startAt}
                        onClick={() => setSelectedSlot(slot.startAt)}
                        className={[
                          "py-2 text-sm rounded-lg border transition-colors",
                          isSelected
                            ? "bg-primary text-white border-primary"
                            : "border-ink/15 hover:border-primary/40",
                        ].join(" ")}
                      >
                        {time}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>

          {/* Thông tin xe */}
          <Card>
            <div className="p-5">
              <h2 className="font-semibold mb-3">Thông tin xe</h2>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-sm font-medium mb-1.5 block">
                      Hãng xe (tuỳ chọn)
                    </label>
                    <input
                      type="text"
                      list="booking-vehicle-brands"
                      value={brand}
                      onChange={(e) => {
                        setBrand(e.target.value);
                        updateVehicle({ brand: e.target.value.trim() });
                      }}
                      placeholder="VD: Toyota"
                      className="w-full h-11 px-3 rounded-xl border border-ink/15 bg-white text-sm outline-none focus:border-primary"
                    />
                    <datalist id="booking-vehicle-brands">
                      {VEHICLE_BRAND_LIST.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1.5 block">
                      Dòng xe (tuỳ chọn)
                    </label>
                    <input
                      type="text"
                      list="booking-vehicle-models"
                      value={model}
                      onChange={(e) => {
                        setModel(e.target.value);
                        updateVehicle({ model: e.target.value.trim() });
                      }}
                      placeholder="VD: Vios"
                      className="w-full h-11 px-3 rounded-xl border border-ink/15 bg-white text-sm outline-none focus:border-primary"
                    />
                    <datalist id="booking-vehicle-models">
                      {(VEHICLE_BRAND_MODELS[brand.trim()] ?? []).map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1.5 block">
                    Biển số xe <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={licensePlate}
                    onChange={(e) => setLicensePlate(e.target.value)}
                    onBlur={() => setLicensePlate((v) => normalizeLicensePlate(v))}
                    placeholder="VD: 30A-12345 hoặc 30a12345"
                    className="w-full h-11 px-3 rounded-xl border border-ink/15 bg-white text-sm outline-none focus:border-primary"
                  />
                  <p className="text-xs text-ink-muted mt-1">
                    Hệ thống tự chuẩn hoá về dạng 30A-12345
                  </p>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1.5 block">
                    Ghi chú cho kỹ thuật viên (tuỳ chọn)
                  </label>
                  <textarea
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    rows={3}
                    placeholder="VD: Xe bị rung khi lấy đường cao tốc"
                    className="w-full px-3 py-2.5 rounded-xl border border-ink/15 bg-white text-sm outline-none focus:border-primary resize-none"
                  />
                </div>
              </div>
            </div>
          </Card>
        </div>

        {/* RIGHT: tóm tắt + nút xác nhận */}
        <div className="lg:sticky lg:top-20 lg:self-start space-y-4">
          <Card>
            <div className="p-5">
              <h2 className="font-semibold mb-3">Tóm tắt lịch hẹn</h2>

              <div className="space-y-2 text-sm">
                <div className="flex items-start gap-2">
                  <IconWrench size={14} className="mt-0.5 text-ink-muted shrink-0" />
                  <span className="text-ink-light">
                    {count} dịch vụ · ~{totalDurationMin} phút
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <IconCalendar size={14} className="mt-0.5 text-ink-muted shrink-0" />
                  <span className="text-ink-light">
                    {selectedDate
                      ? new Date(selectedDate).toLocaleDateString("vi-VN", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                        })
                      : "Chưa chọn ngày"}
                    {selectedSlot &&
                      ` · ${new Date(selectedSlot).toLocaleTimeString("vi-VN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}`}
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <IconMapPin size={14} className="mt-0.5 text-ink-muted shrink-0" />
                  <span className="text-ink-light">{GARAGE.name}</span>
                </div>
                <div className="flex items-start gap-2">
                  <span className="w-3.5 text-center text-ink-muted shrink-0">🚗</span>
                  <span className="text-ink-light">
                    {[brand.trim(), model.trim()].filter(Boolean).join(" ") || "(chưa nhập hãng/dòng xe)"}
                    {licensePlate ? ` · ${licensePlate}` : ""}
                  </span>
                </div>
                {(brand.trim() || model.trim()) && (
                  <div className="flex items-start gap-2">
                    <span className="w-3.5 text-center text-ink-muted shrink-0">💰</span>
                    <span className="text-ink-light">
                      Báo giá theo xe{quotesLoading ? " (đang cập nhật…)" : ""}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 mt-3 border-t border-ink/8">
                <span className="text-sm text-ink-muted">Ước tính khoảng</span>
                <span className="text-xl font-bold text-primary">
                  {formatVND(totalQuote)}
                </span>
              </div>

              <Button
                size="lg"
                fullWidth
                className="mt-4"
                disabled={!selectedSlot || !licensePlate.trim() || submitting}
                onClick={() => setShowConfirm(true)}
              >
                {selectedSlot ? "Xác nhận đặt lịch" : "Chọn ngày & giờ"}
                <IconArrowRight size={16} />
              </Button>

              <p className="text-xs text-ink-muted text-center mt-3">
                {GARAGE.name} sẽ xác nhận trong vòng 30 phút qua SMS/email
              </p>
            </div>
          </Card>

          <Card hover={false}>
            <div className="p-4">
              <h4 className="font-semibold text-sm mb-2">Liên hệ xưởng</h4>
              <a
                href={GARAGE.telHref}
                className="flex items-center gap-2 text-sm text-primary hover:underline"
              >
                <IconPhone size={16} />
                {GARAGE.phone}
              </a>
              <p className="text-xs text-ink-muted mt-2">
                Giờ mở cửa: {GARAGE.workingHours}
              </p>
            </div>
          </Card>
        </div>
      </div>

      {/* Modal xác nhận */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
          onClick={() => setShowConfirm(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-full bg-accent flex items-center justify-center mb-4 mx-auto">
              <IconArrowRight size={24} className="text-ink" />
            </div>
            <h3 className="font-bold text-lg text-center mb-2">
              Xác nhận đặt lịch?
            </h3>
            <div className="bg-bgsoft rounded-xl p-3 mb-4 text-sm space-y-1.5">
              <div className="font-semibold">
                {count} dịch vụ · ~{totalDurationMin} phút
              </div>
              {/* Liệt kê từng dịch vụ - backend lưu mỗi dịch vụ thành một dòng
                  riêng trong `booking_services` theo đúng thứ tự này. */}
              <ul className="space-y-0.5">
                {items.map((s, i) => (
                  <li key={s.id} className="text-ink-light flex gap-1.5">
                    <span className="text-primary">•</span>
                    <span>
                      {i + 1}. {s.name} - ~{quotes[s.id]?.durationMinutes ?? s.durationMin} phút ·{" "}
                      {formatVND(quotes[s.id]?.unitPrice ?? s.priceFrom)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="text-ink-light">📍 {GARAGE.name}</div>
              <div className="text-ink-light">
                📅 {selectedDate} ·{" "}
                {selectedSlot &&
                  new Date(selectedSlot).toLocaleString("vi-VN", {
                    hour: "2-digit",
                    minute: "2-digit",
                    day: "2-digit",
                    month: "2-digit",
                  })}
              </div>
              <div className="text-ink-light">🚗 Biển số: {licensePlate}</div>
              <div className="text-primary font-bold">
                Ước tính khoảng: {formatVND(totalQuote)}
              </div>
            </div>
            <p className="text-sm text-ink-light text-center mb-6">
              Bạn có thể hủy miễn phí trong vòng 24h trước giờ hẹn.
            </p>
            <div className="space-y-2">
              <Button
                fullWidth
                size="lg"
                disabled={submitting}
                onClick={handleConfirmBooking}
              >
                {submitting ? "Đang đặt lịch..." : "Xác nhận đặt lịch"}
              </Button>
              <Button
                fullWidth
                size="lg"
                variant="outline"
                disabled={submitting}
                onClick={() => setShowConfirm(false)}
              >
                Huỷ
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
