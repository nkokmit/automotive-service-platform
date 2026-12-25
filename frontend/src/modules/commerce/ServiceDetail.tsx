import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  IconMapPin,
  IconStar,
  IconPhone,
  IconClock,
  IconCalendar,
  IconArrowRight,
  IconCheck,
  IconWrench,
  IconShield,
  IconRefresh,
  IconWarning,
  IconPackage,
  IconPlus,
  IconCartPlus,
} from "../../components/icons";
import Card from "../../components/Card";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import { useToast } from "../../components/Toast";
import { GARAGE } from "../../config/garage";
import { useCatalog, displayDescription } from "../../data/catalog";
import { findServiceBySlug } from "../../data/catalogTypes";
import { bookingApi } from "../../api/endpoints/booking";
import { customerVehicleApi } from "../../api/endpoints/customerVehicle";
import { inventoryApi } from "../../api/endpoints/inventory";
import type {
  AvailabilitySlotResponse,
  ServiceQuoteResponse,
} from "../../api/types";
import { useAuth } from "../../data/authStore";
import { useBookingCart } from "../../data/bookingCart";
import { isUuid } from "../../utils/uuid";
import {
  VEHICLE_BRAND_LIST,
  VEHICLE_BRAND_MODELS,
} from "../../utils/damagePricing";
import { normalizeLicensePlate } from "../../utils/vehicleData";
import { workOrderFeedbackApi } from "../../api/endpoints/workOrder";
import type { HomepageReviewSummaryResponse } from "../../api/types";

const formatVND = (n: number) =>
  new Intl.NumberFormat("vi-VN").format(n) + "đ";

type TabId = "description" | "includes" | "policy" | "reviews";

/** Khoảng ngày mà backend booking-service cho phép tra cứu (≤ 14 ngày). */
const AVAILABILITY_WINDOW_DAYS = 7;

/**
 * Kiểm tra chuỗi có phải UUID hợp lệ hay không.
 *
 * Backend `booking-service` nhận `@RequestParam("serviceIds") List<UUID>` -
 * nếu gửi chuỗi không phải UUID (như `id` của dữ liệu mẫu: `"sv1"`), Spring
 * không bind được và trả 400 "Tham số 'serviceIds' phải là List".
 *
 * Kiểm tra ở frontend để không gửi request chắc chắn thất bại, thay vì để
 * người dùng thấy thông báo lỗi kỹ thuật.
 */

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

export default function ServiceDetail() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const t = useToast();
  const { user } = useAuth();
  const { services, loading: catalogLoading, usingFallback } = useCatalog();

  /**
   * Tìm dịch vụ theo slug trong URL.
   *
   * <p>Dùng `findServiceBySlug` để chịu được việc slug mẫu (khi chưa đăng
   * nhập) khác slug thật (sau khi đăng nhập) - xem giải thích trong
   * `data/catalogTypes.ts`.
   */
  const service = useMemo(
    () => (slug ? findServiceBySlug(services, slug) : null),
    [services, slug],
  );

  const [reviews, setReviews] = useState<HomepageReviewSummaryResponse | null>(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState(false);
  const [reviewsReload, setReviewsReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setReviews(null);
    setReviewsError(false);
    if (!service || !isUuid(service.id)) {
      setReviewsLoading(false);
      return;
    }
    setReviewsLoading(true);
    workOrderFeedbackApi.getServiceSummary(service.id, 10)
      .then((data) => { if (!cancelled) setReviews(data); })
      .catch(() => { if (!cancelled) setReviewsError(true); })
      .finally(() => { if (!cancelled) setReviewsLoading(false); });
    return () => { cancelled = true; };
  }, [service?.id, reviewsReload]);

  const [tab, setTab] = useState<TabId>("description");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [licensePlate, setLicensePlate] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  /**
   * Dịch vụ khách đang xem. Trang này giữ form đặt lịch gốc (1 dịch vụ) -
   * khách muốn nhiều dịch vụ thì bấm "Thêm vào giỏ" rồi đặt từ `/booking`.
   */
  const selectedServiceIds = useMemo(
    () => (service ? [service.id] : []),
    [service],
  );

  /**
   * Giỏ dịch vụ - dùng chung với icon giỏ ở header.
   *
   * <p>Backend `POST /api/bookings` nhận `serviceIds: List<UUID>` và lưu mỗi
   * dịch vụ thành một dòng `booking_services` (kèm `sequence_number`) - tức là
   * đặt nhiều dịch vụ trong một lịch hẹn là hoàn toàn được hỗ trợ. Phía khách
   * trước đây chỉ gửi `[service.id]` nên giao diện bị giới hạn còn 1 dịch
   * vụ; đây là phần bù lại cho phía UI.
   */
  const { items: cartItems, count: cartCount, add: addToCart } =
    useBookingCart();

  /** Dịch vụ này đã nằm trong giỏ chưa. */
  const inCart = cartItems.some((i) => i.id === service?.id);

  /**
   * Dịch vụ khác (không tính dịch vụ của trang này) - chỉ dùng để biết có
   * nên hiện nút "Thêm vào giỏ" hay không.
   */
  const hasOtherServices = useMemo(
    () =>
      services.some(
        (s) => s.id !== service?.id && s.isActive !== false && isUuid(s.id),
      ),
    [services, service],
  );

  const days = useMemo(() => getNextDays(AVAILABILITY_WINDOW_DAYS), []);
  const [slots, setSlots] = useState<AvailabilitySlotResponse[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);

  // Quote - giá/duration/BOM theo xe (GET /api/services/{id}/quote). Mặc định
  // không chọn xe → brand/model rỗng → quote base.
  const [brandInput, setBrandInput] = useState("");
  const [modelInput, setModelInput] = useState("");
  const [quoteBrand, setQuoteBrand] = useState("");
  const [quoteModel, setQuoteModel] = useState("");
  const [quote, setQuote] = useState<ServiceQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteReload, setQuoteReload] = useState(0);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  useEffect(() => {
    if (!service || !isUuid(service.id)) {
      setQuote(null);
      setQuoteLoading(false);
      return;
    }
    if (!user) {
      setQuote(null);
      setQuoteLoading(false);
      setQuoteError(null);
      return;
    }
    let cancelled = false;
    setQuote(null);
    setQuoteLoading(true);
    setQuoteError(null);
    inventoryApi
      .getServiceQuote(service.id, { brand: quoteBrand || null, model: quoteModel || null })
      .then((data) => {
        if (cancelled) return;
        setQuote(data);
      })
      .catch((err) => {
        if (cancelled) return;
        setQuote(null);
        setQuoteError(
          err instanceof Error ? err.message : "Không tải được báo giá dịch vụ",
        );
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [service, quoteBrand, quoteModel, user, quoteReload]);

  // Chọn ngày đầu tiên khi có dịch vụ
  useEffect(() => {
    if (!selectedDate && days.length > 0) setSelectedDate(days[0].iso);
  }, [days, selectedDate]);

  // Nạp lịch trống thật từ booking-service
  const loadSlots = useCallback(
    async (date: string) => {
      if (!service || !date) return;
      // Chưa đăng nhập → endpoint `GET /api/bookings/availability` cần token
      // (gateway chặn 401) → trả về lỗi kỹ thuật "Chưa đăng nhập hoặc token
      // không hợp lệ" cho khách. Bỏ qua request và hiển thị lời nhắc đăng
      // nhập kèm nút bấm thay vì để lỗi kỹ thuật lộ ra.
      if (!user) {
        setSlots([]);
        setSlotsError(null);
        setSlotsLoading(false);
        return;
      }
      // Mọi id dịch vụ được chọn phải là UUID mới gọi được API: backend nhận
      // `@RequestParam("serviceIds") List<UUID>`, và khi catalog rơi về dữ liệu
      // mẫu thì `service.id` là chuỗi kiểu "sv1" - Spring không bind được và
      // trả 400 "Tham số 'serviceIds' phải là List" (lỗi kỹ thuật lộ ra
      // nguyên văn cho người dùng). Kiểm tra `isUuid` chính xác hơn cờ
      // `usingFallback` - cờ đó còn bật khi chỉ phụ tùng rơi về dữ liệu mẫu,
      // trong khi dịch vụ vẫn thật và đặt lịch vẫn hợp lệ.
      if (!selectedServiceIds.every((id) => isUuid(id))) {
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
          // Truyền TOÀN BỘ dịch vụ đang chọn - backend tính sức chứa cho cả
          // chuỗi dịch vụ (thời lượng cộng dồn), nên khung giờ trống phản ánh
          // đúng việc làm nhiều dịch vụ trong một lịch hẹn.
          serviceIds: selectedServiceIds,
        });
        setSlots(data);
      } catch (err) {
        setSlots([]);
        setSlotsError(
          err instanceof Error
            ? err.message
            : "Không tải được lịch trống từ máy chủ",
        );
      } finally {
        setSlotsLoading(false);
      }
    },
    [service, selectedServiceIds, user],
  );

  useEffect(() => {
    if (!selectedDate) return;
    setSelectedSlot("");
    void loadSlots(selectedDate);
  }, [selectedDate, loadSlots]);

  // Gợi ý biển số từ hồ sơ xe của khách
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

  const tabs: { id: TabId; label: string }[] = [
    { id: "description", label: "Mô tả" },
    { id: "includes", label: "Bao gồm" },
    { id: "policy", label: "Chính sách" },
    { id: "reviews", label: reviews ? `Đánh giá (${reviews.reviewCount})` : "Đánh giá" },
  ];

  // =========================
  // RENDER: không tìm thấy
  // =========================
  if (!catalogLoading && !service) {
    return (
      <div className="container-page py-12">
        <div className="bg-white border border-ink/10 rounded-2xl p-10 text-center max-w-md mx-auto">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-bgsoft flex items-center justify-center mb-4">
            <IconWrench size={32} className="text-ink-muted" />
          </div>
          <p className="text-xs uppercase tracking-wider text-primary font-semibold mb-2">
            404 - Không tìm thấy dịch vụ
          </p>
          <h1 className="text-xl font-bold mb-2">
            Dịch vụ không tồn tại hoặc đã ngừng cung cấp
          </h1>
          <p className="text-sm text-ink-light mb-6">
            Slug <code className="bg-bgsoft px-1.5 py-0.5 rounded">{slug}</code>{" "}
            không có trong danh mục.
          </p>
          <div className="flex flex-wrap gap-2 justify-center">
            <Link to="/services">
              <Button>Xem dịch vụ khác</Button>
            </Link>
            <Link to="/">
              <Button variant="outline">Về trang chủ</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!service) {
    return (
      <div className="container-page py-12">
        <div className="h-64 bg-bgsoft rounded-2xl animate-pulse" />
      </div>
    );
  }

  // =========================
  // Đặt lịch
  // =========================
  const handleConfirmBooking = async () => {
    if (!user) {
      t.info("Vui lòng đăng nhập để đặt lịch");
      navigate("/login", { state: { from: `/services/${slug}` } });
      return;
    }
    // Mọi id dịch vụ phải là UUID mới đặt lịch được (backend nhận
    // `List<UUID>`). Khi catalog rơi về dữ liệu mẫu thì id là "sv1" - chặn
    // ở đây để không gửi request chắc chắn thất bại.
    if (!selectedServiceIds.every((id) => isUuid(id))) {
      t.error(
        "Chưa tải được thông tin dịch vụ từ máy chủ, không thể đặt lịch. Vui lòng tải lại trang.",
      );
      return;
    }
    if (!selectedSlot) {
      t.info("Vui lòng chọn khung giờ");
      return;
    }
    if (!licensePlate.trim()) {
      t.info("Vui lòng nhập biển số xe");
      return;
    }

    setSubmitting(true);
    try {
      await bookingApi.createBooking({
        startAt: selectedSlot,
        // Trang này đặt 1 dịch vụ - giỏ nhiều dịch vụ dùng trang `/booking`.
        serviceIds: selectedServiceIds,
        licensePlate: normalizeLicensePlate(licensePlate),
        customerNote: customerNote.trim() || undefined,
      });
      setShowConfirm(false);
      t.success("Đặt lịch thành công! Chúng tôi sẽ xác nhận trong 30 phút.");
      navigate("/profile?tab=bookings");
    } catch (err) {
      t.error(
        err instanceof Error
          ? err.message
          : "Không đặt được lịch. Vui lòng thử lại.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container-page py-6 md:py-8">
      {/* Breadcrumb */}
      <nav className="text-xs text-ink-muted mb-4 flex items-center gap-2">
        <Link to="/" className="hover:text-primary">
          Trang chủ
        </Link>
        <span>/</span>
        <Link to="/services" className="hover:text-primary">
          Dịch vụ
        </Link>
        <span>/</span>
        <span className="text-ink line-clamp-1">{service.name}</span>
      </nav>

      {usingFallback && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {isUuid(service.id)
            ? "Máy chủ chưa có dữ liệu phụ tùng - đang hiển thị dữ liệu mẫu."
            : "Đang hiển thị dịch vụ mẫu. Đặt lịch sẽ được ghi nhận khi hệ thống kết nối được máy chủ."}
        </div>
      )}

      {/* Thanh giá cố định khi cuộn (mobile/tablet <lg). Đặt ở cấp page,
          không nằm trong cột trái, nên dính suốt trang kể cả khi đang chọn
          khung giờ ở cột phải. Từ lg trở lên dùng card giá trong widget. */}
      <div className="lg:hidden sticky top-16 z-30 -mx-4 px-4 py-2 mb-3 bg-white/95 backdrop-blur border-b border-ink/8">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
            <IconWrench size={16} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] text-ink-muted">Giá tham khảo</div>
            <div className="text-base font-bold text-primary leading-tight truncate">
              {quote ? formatVND(quote.unitPrice) : formatVND(service.priceFrom)}
            </div>
          </div>
          <div className="text-right shrink-0 max-w-[45%]">
            <div className="text-[11px] text-ink-muted truncate">
              {quote
                ? `${quote.durationMinutes} phút · ${quoteBrand || quoteModel ? (quote.pricingSource === "EXACT" ? "Đúng dòng xe" : quote.pricingSource === "BRAND" ? "Theo hãng xe" : "Giá niêm yết") : "Giá niêm yết"}`
                : "Chưa chọn xe"}
            </div>
            <button
              type="button"
              onClick={() =>
                document.getElementById("booking-widget")?.scrollIntoView({
                  behavior: "smooth",
                  block: "start",
                })
              }
              className="text-[11px] text-primary font-medium"
            >
              Đặt lịch ↓
            </button>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-[1fr_380px] gap-6">
        {/* LEFT: thông tin dịch vụ */}
        <div>
          {/* Hero */}
          <Card hover={false}>
            <div className="grid sm:grid-cols-[280px_1fr] gap-0">
              <div className="aspect-square sm:aspect-auto overflow-hidden rounded-t-2xl sm:rounded-l-2xl sm:rounded-tr-none bg-bgsoft">
                <img
                  src={service.image}
                  alt={service.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5">
                <div className="flex items-center gap-1.5 text-xs text-ink-muted mb-2">
                  <IconWrench size={12} />
                  <span>{service.category}</span>
                  {service.isPopular && (
                    <Badge tone="primary" className="ml-1">
                      Phổ biến
                    </Badge>
                  )}
                </div>
                <h1 className="text-xl md:text-2xl font-bold leading-tight mb-3">
                  {service.name}
                </h1>

                <div className="flex items-center gap-1 mb-3" aria-label="Đánh giá dịch vụ">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <IconStar key={s} size={16} className={s <= Math.round(reviews?.averageRating ?? 0) ? "text-accent-hover" : "text-ink/15"} />
                  ))}
                  <span className="font-semibold ml-1">{reviewsLoading ? "Đang tải đánh giá..." : reviewsError ? "Chưa tải được đánh giá" : reviews?.reviewCount ? reviews.averageRating.toFixed(1) : "Chưa có đánh giá"}</span>
                  {Boolean(reviews?.reviewCount) && <span className="text-ink-muted text-sm">({reviews?.reviewCount} đánh giá)</span>}
                </div>

                {/* Thông tin xưởng - dùng chung hồ sơ GARAGE */}
                <div className="bg-bgsoft rounded-xl p-3 space-y-1.5 text-sm">
                  <div className="font-medium text-ink">
                    Thực hiện tại{" "}
                    <span className="text-primary">{GARAGE.name}</span>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-ink-muted">
                    <IconMapPin size={12} />
                    {GARAGE.address}, {GARAGE.district}, {GARAGE.city}
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <div className="flex items-center gap-1 text-ink-muted">
                      <IconClock size={12} />~{service.durationMin} phút
                    </div>
                    {service.warrantyMonths > 0 && (
                      <div className="flex items-center gap-1 text-primary">
                        <IconShield size={12} />
                        BH {service.warrantyMonths} tháng
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {/* Tabs */}
          <div className="border-b border-ink/10 mt-6 mb-5 sticky top-16 bg-white z-10">
            <div className="flex gap-1 overflow-x-auto">
              {tabs.map((t2) => (
                <button
                  key={t2.id}
                  onClick={() => setTab(t2.id)}
                  className={[
                    "px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap",
                    tab === t2.id
                      ? "border-primary text-primary"
                      : "border-transparent text-ink-muted hover:text-ink",
                  ].join(" ")}
                >
                  {t2.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tab content */}
          {tab === "description" && (
            <div className="prose prose-sm max-w-none">
              <p className="text-ink-light leading-relaxed whitespace-pre-line">
                {displayDescription(service)}
              </p>
            </div>
          )}

          {tab === "includes" && (
            <div>
              <h3 className="font-semibold mb-3">Dịch vụ bao gồm</h3>
              {service.includes.length > 0 ? (
                <ul className="space-y-2">
                  {service.includes.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-sm text-ink-light"
                    >
                      <span className="w-5 h-5 mt-0.5 rounded-full bg-accent text-ink flex items-center justify-center shrink-0">
                        <IconCheck size={12} />
                      </span>
                      {item}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-light">
                  Danh mục chưa có mô tả chi tiết. Vui lòng liên hệ{" "}
                  {GARAGE.name} qua hotline {GARAGE.hotline} để được tư vấn.
                </p>
              )}

              {/* Định mức phụ tùng thật - GET /api/services/{id}/bom */}
              <div className="mt-6">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-semibold text-sm flex items-center gap-1.5">
                    <IconPackage size={15} className="text-primary" />
                    Định mức phụ tùng đi kèm
                  </h4>
                </div>

                {quoteLoading ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-11 bg-bgsoft rounded-xl animate-pulse" />
                    ))}
                  </div>
                ) : quoteError ? (
                  <div className="text-sm text-ink-muted p-3 bg-bgsoft rounded-lg flex items-start gap-2">
                    <IconWarning size={14} className="shrink-0 mt-0.5" />
                    <span>
                      Không tải được định mức phụ tùng từ máy chủ.
                      <button
                        onClick={() => setQuoteReload((x) => x + 1)}
                        className="ml-2 text-primary hover:underline inline-flex items-center gap-1"
                      >
                        <IconRefresh size={12} /> Thử lại
                      </button>
                    </span>
                  </div>
                ) : !user ? (
                  <p className="text-sm text-ink-muted p-3 bg-bgsoft rounded-lg">
                    Đăng nhập để xem định mức phụ tùng theo xe.
                  </p>
                ) : !quote || quote.bomParts.length === 0 ? (
                  <p className="text-sm text-ink-muted p-3 bg-bgsoft rounded-lg">
                    Dịch vụ này không có định mức phụ tùng cố định - xưởng sẽ
                    tư vấn linh kiện phù hợp khi tiếp nhận xe.
                  </p>
                ) : (
                  <div className="border border-ink/8 rounded-xl divide-y divide-ink/5 overflow-hidden">
                    {quote.bomParts.map((b) => (
                      <div
                        key={b.partId}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-ink line-clamp-1">
                            {b.partName}
                          </div>
                          <div className="text-[11px] text-ink-muted font-mono">
                            {b.partSku}
                          </div>
                        </div>
                        <div className="text-xs text-ink-muted shrink-0">
                          {b.quantity} {b.partUnit} · {formatVND(b.unitPrice)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {service.requirements.length > 0 && (
                <div className="mt-6 p-4 bg-bgsoft rounded-xl">
                  <h4 className="font-semibold text-sm mb-2">
                    Yêu cầu / Lưu ý
                  </h4>
                  <ul className="space-y-1 text-sm text-ink-light">
                    {service.requirements.map((r) => (
                      <li key={r}>• {r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {tab === "policy" && (
            <div className="space-y-4 text-sm text-ink-light">
              <div>
                <h4 className="font-semibold text-ink mb-1">
                  Chính sách hủy lịch
                </h4>
                <p>
                  Miễn phí hủy lịch trước <strong>24 giờ</strong> so với giờ
                  hẹn. Sau thời gian này, có thể áp dụng phí 30% giá trị dịch
                  vụ.
                </p>
              </div>
              <div>
                <h4 className="font-semibold text-ink mb-1">Bảo hành</h4>
                <p>
                  Bảo hành <strong>{service.warrantyMonths} tháng</strong> cho
                  dịch vụ và phụ tùng chính hãng. Áp dụng tại {GARAGE.name}.
                </p>
              </div>
              <div>
                <h4 className="font-semibold text-ink mb-1">
                  Phương thức thanh toán
                </h4>
                <p>Tiền mặt, chuyển khoản ngân hàng, ví MoMo, ZaloPay.</p>
              </div>
            </div>
          )}

          {tab === "reviews" && (
            <div className="space-y-4">
              <p className="text-sm text-ink-muted">Đánh giá trải nghiệm từ các phiếu sửa chữa có dịch vụ này đã hoàn thành. Một phiếu có thể bao gồm nhiều dịch vụ.</p>
              {reviewsLoading ? (
                <p className="text-sm text-ink-muted py-6 text-center">Đang tải đánh giá...</p>
              ) : reviewsError ? (
                <div className="text-sm text-ink-muted py-6 text-center">
                  <p>Không tải được đánh giá từ máy chủ.</p>
                  <button onClick={() => setReviewsReload((n) => n + 1)} className="text-primary hover:underline mt-2">Thử lại</button>
                </div>
              ) : !isUuid(service.id) ? (
                <p className="text-sm text-ink-muted py-6 text-center">Đánh giá thật sẽ hiển thị khi dịch vụ được tải từ máy chủ.</p>
              ) : !reviews || reviews.reviewCount === 0 ? (
                <p className="text-sm text-ink-muted py-6 text-center">Chưa có khách hàng đánh giá dịch vụ này.</p>
              ) : (
                reviews.recentReviews.map((review, index) => (
                  <Card key={`${review.createdAt}-${index}`} hover={false}>
                    <div className="p-4">
                      <p className="font-semibold text-ink mb-2">{review.customerName?.trim() || "Khách hàng"}</p>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => <IconStar key={star} size={14} className={star <= review.rating ? "text-accent-hover" : "text-ink/15"} />)}
                          <span className="font-medium ml-1">{review.rating}/5</span>
                        </div>
                        <span className="text-xs text-ink-muted">{new Date(review.createdAt).toLocaleDateString("vi-VN")}</span>
                      </div>
                      <p className="text-sm text-ink-light">{review.comment || "Khách hàng không để lại nhận xét"}</p>
                    </div>
                  </Card>
                ))
              )}
            </div>
          )}
        </div>

        {/* RIGHT: card giá luôn dính + widget đặt lịch bên dưới */}
        <div id="booking-widget" className="self-start">
          {/* Card giá sticky: luôn nhìn thấy khi kéo chọn khung giờ/báo giá.
              Trên mobile thì đây cũng là nơi duy nhất hiển thị giá. */}
          <div className="hidden lg:block lg:sticky lg:top-20 z-20 mb-4">
            <Card hover={false}>
              <div className="p-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-ink-muted flex items-center gap-1.5">
                    <IconWrench size={14} /> Giá tham khảo
                  </span>
                  {service.priceTo > service.priceFrom && (
                    <span className="text-xs text-ink-muted">
                      đến {formatVND(service.priceTo)}
                    </span>
                  )}
                </div>
                <div className="text-2xl font-bold text-primary">
                  {quote ? formatVND(quote.unitPrice) : formatVND(service.priceFrom)}
                </div>
                <p className="text-xs text-ink-muted mt-1 mb-0">
                  {quote
                    ? `${quoteBrand || quoteModel ? `Xe ${quote.brand} ${quote.model} · ${quote.durationMinutes} phút · ${quote.pricingSource === "EXACT" ? "Đúng dòng xe" : quote.pricingSource === "BRAND" ? "Theo hãng xe" : "Giá niêm yết"} · ${quote.bomSource === "DEFAULT" ? "Định mức có sẵn" : quote.bomSource === "BRAND" ? "Theo hãng xe" : "Đúng dòng xe"}` : `Cấu hình mặc định · ${quote.durationMinutes} phút · Giá niêm yết`}`
                    : "Giá dịch vụ mặc định (chưa chọn xe)"}
                </p>
              </div>
            </Card>
          </div>

          {/* Widget đặt lịch - cuộn bình thường, giá đã có card sticky ở trên */}
          <Card>
            <div className="p-5">
              {/* Thêm vào giỏ - khách muốn nhiều dịch vụ thì thêm vào giỏ rồi
                  đặt lịch 1 lần từ trang `/booking`. */}
              <div className="mb-4">
                {inCart ? (
                  <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-bgsoft text-sm">
                    <IconCheck size={15} className="text-primary shrink-0" />
                    <span className="flex-1 text-ink-light">
                      Đã có trong giỏ ({cartCount} dịch vụ)
                      {cartItems.find((i) => i.id === service?.id)?.brand && (
                        <span className="block text-xs text-ink-muted">
                          Xe: {cartItems.find((i) => i.id === service?.id)?.brand}{" "}
                          {cartItems.find((i) => i.id === service?.id)?.model}
                        </span>
                      )}
                    </span>
                    {(brandInput.trim() || modelInput.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!service) return;
                          addToCart(service, {
                            brand: brandInput.trim(),
                            model: modelInput.trim(),
                          });
                          t.success("Đã cập nhật thông tin xe trong giỏ");
                        }}
                        className="text-primary font-medium hover:underline shrink-0 text-xs"
                      >
                        Cập nhật xe
                      </button>
                    )}
                    <Link
                      to="/booking"
                      className="text-primary font-medium hover:underline shrink-0"
                    >
                      Xem giỏ
                    </Link>
                  </div>
                ) : (
                  <Button
                    fullWidth
                    variant="outline"
                    onClick={() => {
                      if (!service) return;
                      addToCart(service, {
                        brand: brandInput.trim(),
                        model: modelInput.trim(),
                      });
                      t.success(`Đã thêm "${service.name}" vào giỏ`);
                    }}
                  >
                    <IconCartPlus size={16} />
                    Thêm vào giỏ
                  </Button>
                )}

                {hasOtherServices && (
                  <Link
                    to="/services"
                    className="mt-2 w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-dashed border-ink/20 text-sm text-ink-light hover:border-primary/50 hover:text-primary transition-colors"
                  >
                    <span className="flex items-center gap-1.5">
                      <IconPlus size={14} />
                      Xem thêm dịch vụ khác
                    </span>
                  </Link>
                )}
              </div>

              {/* Date picker */}
              <div className="mb-3">
                <label className="text-sm font-medium mb-2 block flex items-center gap-1">
                  <IconCalendar size={14} />
                  Chọn ngày
                </label>
                <div className="grid grid-cols-4 gap-2">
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

              {/* Slot picker - dữ liệu thật từ booking-service */}
              <div className="mb-4">
                <label className="text-sm font-medium mb-2 block flex items-center gap-1">
                  <IconClock size={14} />
                  Chọn khung giờ
                  {slots.length > 0 && (
                    <span className="ml-auto text-xs font-normal text-ink-muted">
                      {slots.length} khung trống
                    </span>
                  )}
                </label>
                {slotsLoading ? (
                  <div className="grid grid-cols-3 gap-2">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                      <div
                        key={i}
                        className="py-2 rounded-lg bg-bgsoft animate-pulse h-9"
                      />
                    ))}
                  </div>
                ) : !user ? (
                  /* Chưa đăng nhập → không gọi được API lịch trống.
                     Hiện lời nhắc + nút đăng nhập thay vì lỗi kỹ thuật. */
                  <div className="p-3 bg-bgsoft rounded-lg flex items-center justify-between gap-3">
                    <span className="text-sm text-ink-muted">
                      Hãy đăng nhập để xem khung giờ trống và đặt lịch.
                    </span>
                    <Button
                      size="sm"
                      onClick={() =>
                        navigate("/login", {
                          state: { from: `/services/${slug}` },
                        })
                      }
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
                ) : !isUuid(service.id) ? (
                  <p className="text-sm text-ink-muted p-3 bg-bgsoft rounded-lg">
                    Chưa tải được danh mục dịch vụ từ máy chủ nên chưa hiển thị
                    lịch trống. Vui lòng tải lại trang.
                  </p>
                ) : slots.length === 0 ? (
                  <p className="text-sm text-ink-muted p-3 bg-bgsoft rounded-lg">
                    Ngày này đã kín lịch. Vui lòng chọn ngày khác.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto pr-1 grid grid-cols-3 gap-2 content-start rounded-lg">
                    {slots.map((slot) => {
                      const isSelected = selectedSlot === slot.startAt;
                      const time = new Date(slot.startAt).toLocaleTimeString(
                        "vi-VN",
                        { hour: "2-digit", minute: "2-digit" },
                      );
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

              <div className="space-y-2 mb-4">
                <input
                  type="text"
                  list="detail-vehicle-brands"
                  value={brandInput}
                  onChange={(e) => setBrandInput(e.target.value)}
                  placeholder="Hãng xe (VD: Toyota)"
                  className="w-full h-10 px-3 rounded-lg border border-ink/15 bg-white text-sm outline-none focus:border-primary"
                />
                <datalist id="detail-vehicle-brands">
                  {VEHICLE_BRAND_LIST.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
                <input
                  type="text"
                  list="detail-vehicle-models"
                  value={modelInput}
                  onChange={(e) => setModelInput(e.target.value)}
                  placeholder="Dòng xe (VD: Vios)"
                  className="w-full h-10 px-3 rounded-lg border border-ink/15 bg-white text-sm outline-none focus:border-primary"
                />
                <datalist id="detail-vehicle-models">
                  {(VEHICLE_BRAND_MODELS[brandInput.trim()] ?? []).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
                <Button
                  fullWidth
                  variant="outline"
                  onClick={() => {
                    if (!user) {
                      t.info("Vui lòng đăng nhập để xem báo giá theo xe");
                      navigate("/login", { state: { from: `/services/${slug}` } });
                      return;
                    }
                    if (modelInput.trim() && modelInput.trim().toUpperCase() !== "ALL" && (!brandInput.trim() || brandInput.trim().toUpperCase() === "ALL")) {
                      t.info("Vui lòng nhập hãng xe khi chọn dòng xe");
                      return;
                    }
                    setQuote(null);
                    setQuoteBrand(brandInput.trim());
                    setQuoteModel(modelInput.trim());
                    setQuoteReload((x) => x + 1);
                  }}
                >
                  Xem báo giá
                </Button>
              </div>
              <div className="space-y-2 mb-4">
                <input
                  type="text"
                  value={licensePlate}
                  onChange={(e) => setLicensePlate(e.target.value)}
                  onBlur={() =>
                    setLicensePlate((v) => normalizeLicensePlate(v))
                  }
                  placeholder="Biển số xe (VD: 30A-12345 hoặc 30a12345)"
                  className="w-full h-10 px-3 rounded-lg border border-ink/15 bg-white text-sm outline-none focus:border-primary"
                />
                <input
                  type="text"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Ghi chú cho kỹ thuật viên (tuỳ chọn)"
                  className="w-full h-10 px-3 rounded-lg border border-ink/15 bg-white text-sm outline-none focus:border-primary"
                />
              </div>

              <Button
                size="lg"
                fullWidth
                disabled={!selectedSlot || submitting}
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

          {/* Contact card */}
          <Card className="mt-4" hover={false}>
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

      {/* Confirmation modal */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
          onClick={() => setShowConfirm(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-full bg-accent flex items-center justify-center mb-4 mx-auto">
              <IconCheck size={24} className="text-ink" />
            </div>
            <h3 className="font-bold text-lg text-center mb-2">
              Xác nhận đặt lịch?
            </h3>
            <div className="bg-bgsoft rounded-xl p-3 mb-4 text-sm space-y-1.5">
              <div className="font-semibold">{service.name}</div>
              <div className="text-ink-light">📍 {GARAGE.name}</div>
              <div className="text-ink-light">
                📅 {selectedDate} ·{" "}
                {selectedSlot
                  ? new Date(selectedSlot).toLocaleString("vi-VN", {
                      hour: "2-digit",
                      minute: "2-digit",
                      day: "2-digit",
                      month: "2-digit",
                    })
                  : ""}
              </div>
              <div className="text-ink-light">
                🚗 Biển số: {licensePlate || "(chưa nhập)"}
              </div>
              <div className="text-primary font-bold">
                {quote ? formatVND(quote.unitPrice) : formatVND(service.priceFrom)} (giá dịch vụ, chưa gồm phụ tùng)
              </div>
            </div>
            <p className="text-sm text-ink-light text-center mb-6">
              Giá dịch vụ tham khảo, chưa gồm phụ tùng, không ràng buộc khi đặt lịch.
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
