import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  IconSearch,
  IconStar,
  IconClock,
  IconWrench,
  IconMapPin,
  IconCheck,
  IconCalendar,
  IconCartPlus,
} from "../../components/icons";
import Card from "../../components/Card";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Input from "../../components/Input";
import Pagination, { useClientPagination } from "../../components/Pagination";
import { SkeletonGrid } from "../../components/Loading";
import { GARAGE } from "../../config/garage";
import {
  useCatalog,
  useServiceCategoryOptions,
  displayDescription,
  type CatalogService,
} from "../../data/catalog";
import { useBookingCart } from "../../data/bookingCart";

const formatVND = (n: number) =>
  new Intl.NumberFormat("vi-VN").format(n) + "đ";

const sortOptions = [
  { id: "popular", label: "Phổ biến nhất" },
  { id: "price-asc", label: "Giá tăng dần" },
  { id: "price-desc", label: "Giá giảm dần" },
  { id: "duration-asc", label: "Thời gian ngắn nhất" },
  { id: "rating", label: "Đánh giá cao nhất" },
] as const;

type SortId = (typeof sortOptions)[number]["id"];

export default function ServicesList() {
  const [params] = useSearchParams();
  const { services, loading, usingFallback, error } = useCatalog();
  const categories = useServiceCategoryOptions();

  const [filters, setFilters] = useState({
    category: "Tất cả" as string,
  });
  const [sort, setSort] = useState<SortId>("popular");
  const [query, setQuery] = useState("");

  // Đọc ?category=... từ URL (khi click từ Home hoặc service card)
  useEffect(() => {
    const cat = params.get("category");
    if (cat && categories.includes(cat)) {
      setFilters((f) => ({ ...f, category: cat }));
    }
  }, [params, categories]);

  const filtered = useMemo(() => {
    let result = services.filter((s) => {
      if (filters.category !== "Tất cả" && s.category !== filters.category)
        return false;
      if (
        query &&
        !`${s.name} ${displayDescription(s)} ${s.category}`
          .toLowerCase()
          .includes(query.toLowerCase())
      )
        return false;
      return true;
    });

    switch (sort) {
      case "price-asc":
        result = [...result].sort((a, b) => a.priceFrom - b.priceFrom);
        break;
      case "price-desc":
        result = [...result].sort((a, b) => b.priceFrom - a.priceFrom);
        break;
      case "duration-asc":
        result = [...result].sort((a, b) => a.durationMin - b.durationMin);
        break;
      case "rating":
        result = [...result].sort((a, b) => b.rating - a.rating);
        break;
      default:
        result = [...result].sort((a, b) => b.bookingsCount - a.bookingsCount);
    }
    return result;
  }, [services, filters, sort, query]);

  const { page, setPage, pageSize, paged, total } = useClientPagination(
    filtered,
    {
      pageSize: 8,
      resetKey: `${filters.category}|${sort}|${query}`,
    },
  );

  const handlePageChange = (next: number) => {
    setPage(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="container-page py-6 md:py-8">
      {/* Breadcrumb */}
      <nav className="text-xs text-ink-muted mb-4 flex items-center gap-2">
        <Link to="/" className="hover:text-primary">
          Trang chủ
        </Link>
        <span>/</span>
        <span className="text-ink">Dịch vụ sửa chữa</span>
      </nav>

      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-bold mb-2">
          Dịch vụ sửa chữa &amp; bảo dưỡng
        </h1>
        <p className="text-ink-light">
          {filtered.length} dịch vụ tại <strong>{GARAGE.name}</strong> - đặt lịch
          trực tuyến, xác nhận trong 30 phút
        </p>
      </div>

      {/* Cảnh báo fallback - API chưa sẵn sàng */}
      {usingFallback && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {error?.includes("chưa có dữ liệu")
            ? "Máy chủ đã kết nối được nhưng chưa có dữ liệu dịch vụ. Đang hiển thị danh mục mẫu."
            : "Đang hiển thị danh mục dịch vụ mẫu. Hệ thống sẽ tự đồng bộ dữ liệu thật khi máy chủ sẵn sàng."}
        </div>
      )}

      {/* Top bar */}
      <div className="flex flex-col md:flex-row gap-3 mb-6">
        <div className="flex-1">
          <Input
            placeholder="Tìm dịch vụ (thay dầu, sơn xe, phanh...)"
            leftIcon={<IconSearch size={18} />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortId)}
            className="h-11 px-3 rounded-xl border border-ink/15 bg-white text-sm"
            aria-label="Sắp xếp"
          >
            {sortOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Mobile/tablet: thanh loại dịch vụ dính khi cuộn (sidebar chỉ sticky
          từ lg). Dùng chung state `filters` với sidebar. */}
      <div className="lg:hidden sticky top-16 z-30 -mx-4 px-4 py-2 mb-4 bg-white/95 backdrop-blur border-b border-ink/8">
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setFilters({ ...filters, category: c })}
              className={[
                "shrink-0 px-3 py-1.5 rounded-full border text-xs transition-colors",
                filters.category === c
                  ? "bg-primary text-white border-primary"
                  : "border-ink/15 text-ink-light",
              ].join(" ")}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-[280px_1fr] gap-6">
        {/* Filter sidebar - dính khi cuộn danh sách dịch vụ (desktop) */}
        <aside className="lg:sticky lg:top-20 lg:self-start space-y-6">
          <FilterSection title="Loại dịch vụ">
            {categories.map((c) => (
              <button
                key={c}
                onClick={() => setFilters({ ...filters, category: c })}
                className={[
                  "flex items-center justify-between w-full text-left text-sm py-1.5 px-2 rounded-lg transition-colors",
                  filters.category === c
                    ? "bg-bgsoft text-primary font-medium"
                    : "text-ink hover:bg-bgsoft",
                ].join(" ")}
              >
                {c}
                <span className="text-xs text-ink-muted">
                  {c === "Tất cả"
                    ? services.length
                    : services.filter((s) => s.category === c).length}
                </span>
              </button>
            ))}
          </FilterSection>

          <Button
            variant="outline"
            fullWidth
            onClick={() =>
              setFilters({ category: "Tất cả" })
            }
          >
            Xoá bộ lọc
          </Button>
        </aside>

        {/* Results */}
        <div>
          {loading ? (
            <SkeletonGrid count={4} lines={3} />
          ) : filtered.length === 0 ? (
            <Card>
              <div className="p-10 text-center text-ink-muted">
                <IconWrench size={40} className="mx-auto mb-3 text-ink-muted" />
                <p className="font-medium">Chưa có dịch vụ phù hợp</p>
                <p className="text-sm mt-1">
                  Thử điều chỉnh bộ lọc hoặc xoá bộ lọc để xem tất cả.
                </p>
              </div>
            </Card>
          ) : (
            <>
              <div className="space-y-4">
                {paged.map((s) => (
                  <ServiceCard key={s.id} service={s} />
                ))}
              </div>
              <div className="mt-6 rounded-2xl border border-ink/8 bg-white overflow-hidden">
                <Pagination
                  page={page}
                  pageSize={pageSize}
                  totalItems={total}
                  onPageChange={handlePageChange}
                  itemLabel="dịch vụ"
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ServiceCard({ service }: { service: CatalogService }) {
  const { items, add, remove } = useBookingCart();
  const inCart = items.some((i) => i.id === service.id);

  /**
   * Nút "Thêm vào giỏ" nằm NGOÀI thẻ `<Link>` - không thể lồng button trong
   * anchor (HTML không hợp lệ, và bấm nút sẽ kích hoạt điều hướng).
   * Vì vậy thẻ bỏ wrapper `<Link>` và dùng `Link` riêng cho ảnh + tiêu đề.
   */
  return (
    <Card>
      <div className="grid sm:grid-cols-[220px_1fr] gap-0">
        <Link
          to={`/services/${service.slug}`}
          className="aspect-[4/3] sm:aspect-auto overflow-hidden rounded-t-2xl sm:rounded-l-2xl sm:rounded-tr-none bg-bgsoft relative"
        >
          <img
            src={service.image}
            alt={service.name}
            className="w-full h-full object-cover"
          />
          {service.isPopular && (
            <Badge tone="primary" className="absolute top-2 left-2">
              Phổ biến
            </Badge>
          )}
        </Link>
        <div className="p-5 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-ink-muted mb-1">
                <IconWrench size={12} />
                <span>{service.category}</span>
                <span>•</span>
                <IconMapPin size={12} />
                <span>{GARAGE.city}</span>
              </div>
              <Link to={`/services/${service.slug}`}>
                <h3 className="font-semibold text-lg leading-tight mb-1.5 hover:text-primary transition-colors">
                  {service.name}
                </h3>
              </Link>
              <div className="flex items-center gap-1 text-xs text-ink-muted">
                <span>Tại</span>
                <span className="font-medium text-ink">{GARAGE.name}</span>
              </div>
            </div>
            <div className="text-right shrink-0">
              {service.rating > 0 && (
                <div className="flex items-center gap-1 justify-end">
                  <IconStar size={14} className="text-accent-hover" />
                  <span className="font-semibold">{service.rating}</span>
                </div>
              )}
              {service.reviewsCount > 0 && (
                <div className="text-xs text-ink-muted">
                  {service.reviewsCount} đánh giá
                </div>
              )}
            </div>
          </div>

          <p className="text-sm text-ink-light line-clamp-2 mb-3">
            {displayDescription(service)}
          </p>

          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-light mb-3">
            <div className="flex items-center gap-1">
              <IconClock size={14} />~{service.durationMin} phút
            </div>
            <div className="flex items-center gap-1">
              <IconCalendar size={14} />
              {service.requiredTechs} kỹ thuật viên
            </div>
            {service.warrantyMonths > 0 && (
              <div className="flex items-center gap-1 text-primary">
                <IconCheck size={14} />
                Bảo hành {service.warrantyMonths} tháng
              </div>
            )}
          </div>

          <div className="mt-auto flex items-end justify-between gap-3 pt-3 border-t border-ink/8">
            <div>
              <div className="text-xs text-ink-muted">Giá dịch vụ mặc định</div>
              <div className="text-lg font-bold text-primary">
                {formatVND(service.priceFrom)}
              </div>
              {service.priceTo > service.priceFrom && (
                <div className="text-xs text-ink-muted">
                  - {formatVND(service.priceTo)}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              {inCart ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => remove(service.id)}
                >
                  <IconCheck size={13} />
                  Đã có trong giỏ
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => add(service)}
                >
                  <IconCartPlus size={13} />
                  Thêm vào giỏ
                </Button>
              )}
              <Link to={`/services/${service.slug}`}>
                <Button size="sm">Đặt lịch</Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

function FilterSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h4 className="font-semibold mb-3 text-sm">{title}</h4>
      <div className="space-y-1">{children}</div>
    </div>
  );
}
