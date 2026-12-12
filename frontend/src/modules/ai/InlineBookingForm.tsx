import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  IconCheck,
  IconClock,
  IconWarning,
  IconWrench,
} from "../../components/icons";
import Button from "../../components/Button";
import { inventoryApi } from "../../api/endpoints/inventory";
import { bookingApi } from "../../api/endpoints/booking";
import { useAuth } from "../../data/authStore";
import { normalizeLicensePlate } from "../../utils/vehicleData";
import type {
  AvailabilitySlotResponse,
  BookingResponse,
  ServiceResponse,
} from "../../api/types";

function toLocalDateStr(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatSlotTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Ho_Chi_Minh",
    });
  } catch {
    return iso;
  }
}

function formatSlotDateTime(iso: string): string {
  try {
    const dt = new Date(iso);
    const time = dt.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Ho_Chi_Minh",
    });
    const date = dt.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "Asia/Ho_Chi_Minh",
    });
    return `${time} ngày ${date}`;
  } catch {
    return iso;
  }
}

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")} VNĐ`;
}

export interface InlineBookingFormProps {
  initialNote?: string;
  initialBooked?: BookingResponse | null;
  onBooked?: (booking: BookingResponse) => void;
}

export default function InlineBookingForm({
  initialNote = "",
  initialBooked = null,
  onBooked,
}: InlineBookingFormProps) {
  const { user } = useAuth();
  const today = useMemo(() => toLocalDateStr(0), []);
  const tomorrow = useMemo(() => toLocalDateStr(1), []);
  const dayAfter = useMemo(() => toLocalDateStr(2), []);

  const [services, setServices] = useState<ServiceResponse[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);

  const [date, setDate] = useState<string>(tomorrow);
  const [slots, setSlots] = useState<AvailabilitySlotResponse[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [selectedSlotStartAt, setSelectedSlotStartAt] = useState<string>("");

  const [licensePlate, setLicensePlate] = useState("");
  const [customerNote, setCustomerNote] = useState(initialNote);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [booked, setBooked] = useState<BookingResponse | null>(initialBooked);

  // 1. Tải danh sách dịch vụ đang hoạt động từ inventory-service (public)
  useEffect(() => {
    if (booked) {
      setLoadingServices(false);
      return;
    }
    let cancelled = false;
    setLoadingServices(true);
    inventoryApi
      .listServices({ isActive: true, size: 50 })
      .then((page) => {
        if (cancelled) return;
        const items = page.items ?? [];
        setServices(items);
      })
      .catch(() => {
        if (!cancelled) setServices([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingServices(false);
      });
    return () => {
      cancelled = true;
    };
  }, [booked]);

  // 2. Tự động tải khung giờ còn trống mỗi khi đổi dịch vụ hoặc ngày hẹn
  useEffect(() => {
    if (booked || !user || selectedServiceIds.length === 0 || !date) {
      setSlots([]);
      setSelectedSlotStartAt("");
      setSlotError(null);
      return;
    }
    let cancelled = false;
    setLoadingSlots(true);
    setSlotError(null);
    setSelectedSlotStartAt("");

    bookingApi
      .getAvailability({
        from: date,
        to: date,
        serviceIds: selectedServiceIds,
      })
      .then((res) => {
        if (cancelled) return;
        setSlots(res ?? []);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSlots([]);
        setSlotError(
          err instanceof Error
            ? err.message
            : "Không thể tải khung giờ trống cho ngày này.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [booked, user, selectedServiceIds, date]);

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
    setSubmitError(null);
  };

  const selectedServices = useMemo(
    () => services.filter((s) => selectedServiceIds.includes(s.id)),
    [services, selectedServiceIds],
  );
  const totalDuration = useMemo(
    () => selectedServices.reduce((sum, s) => sum + (s.duration_minutes || 0), 0),
    [selectedServices],
  );
  const totalLabor = useMemo(
    () => selectedServices.reduce((sum, s) => sum + (s.baseLaborPrice || 0), 0),
    [selectedServices],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!user) {
      setSubmitError("Vui lòng đăng nhập tài khoản khách hàng trước khi đặt lịch.");
      return;
    }
    if (selectedServiceIds.length === 0) {
      setSubmitError("Vui lòng chọn ít nhất một dịch vụ.");
      return;
    }
    if (!selectedSlotStartAt) {
      setSubmitError("Vui lòng chọn một khung giờ còn trống.");
      return;
    }
    const cleanPlate = normalizeLicensePlate(licensePlate);
    if (!cleanPlate) {
      setSubmitError("Vui lòng nhập biển số xe (VD: 51H-123.45).");
      return;
    }

    setSubmitting(true);
    try {
      const created = await bookingApi.createBooking({
        startAt: selectedSlotStartAt,
        serviceIds: selectedServiceIds,
        licensePlate: cleanPlate,
        customerNote: customerNote.trim() || undefined,
      });
      setBooked(created);
      onBooked?.(created);
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : "Đặt lịch không thành công. Vui lòng thử lại.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (booked) {
    const svcNames = (booked.services ?? [])
      .map((s) => s.serviceNameSnapshot)
      .filter(Boolean)
      .join(", ");
    return (
      <div className="mt-3 p-3.5 rounded-xl bg-green-50 border border-green-200 text-xs text-green-900 space-y-1.5">
        <div className="font-bold text-sm text-green-800 flex items-center gap-1.5">
          <IconCheck size={16} />
          <span>Đặt lịch hẹn thành công!</span>
        </div>
        <div>
          • Mã lịch hẹn: <strong className="font-mono">{booked.id}</strong>
        </div>
        <div>
          • Thời gian: <strong>{formatSlotDateTime(booked.startAt)}</strong>
        </div>
        <div>
          • Biển số xe: <strong>{booked.licensePlateSnapshot}</strong>
        </div>
        {svcNames && (
          <div>
            • Dịch vụ: <strong>{svcNames}</strong>
          </div>
        )}
        <div className="pt-1">
          <Link
            to="/profile"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary font-semibold underline hover:opacity-80"
          >
            Xem lịch hẹn của tôi →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-3 bg-white rounded-xl border border-primary/20 shadow-sm overflow-hidden text-ink"
    >
      <div className="px-3.5 py-2.5 bg-primary/5 border-b border-primary/15 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-xs text-primary">
          <IconWrench size={14} />
          <span>Form Đặt lịch nhanh tại AutoCare</span>
        </div>
        {totalDuration > 0 && (
          <span className="text-[11px] font-medium text-ink-muted">
            ~{totalDuration} phút · {formatVnd(totalLabor)}
          </span>
        )}
      </div>

      <div className="p-3.5 space-y-3">
        {/* 1. Chọn dịch vụ */}
        <div>
          <label className="block text-xs font-semibold text-ink mb-1.5">
            1. Chọn dịch vụ <span className="text-red-500">*</span>
          </label>
          {loadingServices ? (
            <div className="text-xs text-ink-muted py-2">
              Đang tải danh sách dịch vụ...
            </div>
          ) : services.length === 0 ? (
            <div className="text-xs text-ink-muted py-1">
              Chưa tải được danh sách dịch vụ.
            </div>
          ) : (
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {services.map((svc) => {
                const checked = selectedServiceIds.includes(svc.id);
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => toggleService(svc.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${
                      checked
                        ? "border-primary bg-primary/10 text-ink"
                        : "border-ink/10 bg-bgsoft/50 hover:border-primary/40 text-ink"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          checked
                            ? "bg-primary border-primary text-white"
                            : "border-ink/25 bg-white"
                        }`}
                      >
                        {checked && <IconCheck size={11} />}
                      </span>
                      <span className="font-medium truncate">{svc.name}</span>
                    </div>
                    <span className="text-[11px] text-ink-muted shrink-0">
                      {svc.duration_minutes}p · {formatVnd(svc.baseLaborPrice)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Chọn ngày hẹn */}
        <div>
          <label className="block text-xs font-semibold text-ink mb-1.5">
            2. Chọn ngày hẹn <span className="text-red-500">*</span>
          </label>
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              type="date"
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-ink/15 bg-white text-xs text-ink outline-none focus:border-primary"
            />
            {[
              { label: "Hôm nay", val: today },
              { label: "Ngày mai", val: tomorrow },
              { label: "Ngày kia", val: dayAfter },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setDate(opt.val)}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border transition-colors ${
                  date === opt.val
                    ? "bg-primary text-white border-primary"
                    : "bg-bgsoft border-ink/10 text-ink hover:border-primary/40"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 3. Chọn khung giờ trống */}
        <div>
          <label className="block text-xs font-semibold text-ink mb-1.5 flex items-center gap-1">
            <IconClock size={13} className="text-primary" />
            <span>
              3. Chọn khoảng giờ trống <span className="text-red-500">*</span>
            </span>
          </label>

          {!user ? (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center justify-between gap-2 flex-wrap">
              <span>Đăng nhập để xem giờ trống và đặt lịch trực tiếp.</span>
              <Link
                to="/login"
                className="px-2.5 py-1 rounded-md bg-primary text-white font-semibold hover:opacity-90"
              >
                Đăng nhập
              </Link>
            </div>
          ) : selectedServiceIds.length === 0 ? (
            <div className="text-[11px] text-ink-muted italic">
              Hãy chọn ít nhất 1 dịch vụ ở bước 1 để hệ thống hiển thị các khung giờ còn trống.
            </div>
          ) : loadingSlots ? (
            <div className="text-xs text-ink-muted py-1.5">
              Đang kiểm tra khung giờ trống từ xưởng...
            </div>
          ) : slotError ? (
            <div className="text-xs text-red-600 flex items-center gap-1">
              <IconWarning size={13} />
              <span>{slotError}</span>
            </div>
          ) : slots.length === 0 ? (
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
              Không còn khung giờ trống trong ngày này. Vui lòng chọn ngày khác.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto pr-1">
              {slots.map((slot) => {
                const isSelected = selectedSlotStartAt === slot.startAt;
                return (
                  <button
                    key={slot.startAt}
                    type="button"
                    onClick={() => {
                      setSelectedSlotStartAt(slot.startAt);
                      setSubmitError(null);
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      isSelected
                        ? "bg-primary text-white border-primary shadow-sm"
                        : "bg-white border-ink/15 text-ink hover:border-primary/50 hover:bg-primary/5"
                    }`}
                  >
                    {formatSlotTime(slot.startAt)} – {formatSlotTime(slot.endAt)}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Thông tin xe & ghi chú */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              4. Biển số xe <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={licensePlate}
              onChange={(e) => setLicensePlate(e.target.value)}
              placeholder="VD: 51H-123.45"
              maxLength={20}
              className="w-full h-9 px-2.5 rounded-lg border border-ink/15 bg-white text-xs text-ink uppercase outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              Ghi chú (tuỳ chọn)
            </label>
            <input
              type="text"
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
              placeholder="VD: Kiểm tra thêm phanh trước..."
              maxLength={1000}
              className="w-full h-9 px-2.5 rounded-lg border border-ink/15 bg-white text-xs text-ink outline-none focus:border-primary"
            />
          </div>
        </div>

        {submitError && (
          <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-1.5">
            <IconWarning size={14} className="shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="pt-1 flex items-center justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={
              submitting ||
              !user ||
              selectedServiceIds.length === 0 ||
              !selectedSlotStartAt ||
              !licensePlate.trim()
            }
          >
            <IconCheck size={14} />
            <span>{submitting ? "Đang đặt lịch..." : "Xác nhận đặt lịch"}</span>
          </Button>
        </div>
      </div>
    </form>
  );
}
