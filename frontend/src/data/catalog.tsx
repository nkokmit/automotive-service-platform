/**
 * Catalog dùng chung cho toàn bộ web: dịch vụ + phụ tùng.
 *
 * Nguồn dữ liệu chính là API thật:
 *   - `GET /api/services` + `GET /api/service-categories` (inventory-service)
 *   - `GET /api/parts`    + `GET /api/part-categories`    (inventory-service)
 *
 * Nếu API lỗi (chưa bật backend, chưa cấp quyền, mạng hỏng…) thì module tự
 * động rơi về dữ liệu mẫu trong `mock.ts` để web vẫn dùng được, kèm cờ
 * `usingFallback` để UI có thể hiển thị cảnh báo.
 *
 * Web phục vụ MỘT xưởng duy nhất (AutoCare Workshop) nên các trường kiểu
 * `provider.city` / `provider.rating` đã bị gỡ khỏi mô hình dịch vụ -
 * thông tin xưởng lấy từ `config/garage.ts`.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { inventoryApi } from "../api/endpoints/inventory";
import { AUTH_EVENT } from "./authStore";
import type {
  CategoryResponse,
  PartResponse,
  ServiceResponse,
} from "../api/types";
import { GARAGE, serviceImageFor, partImageFor } from "../config/garage";
import { fetchAllPages } from "../utils/pagination";
import { mockParts, mockServices } from "./mock";
import {
  makeSlug,
  displayDescription,
  type CatalogPart,
  type CatalogService,
} from "./catalogTypes";

export type { CatalogPart, CatalogService };
export { displayDescription };
export interface CatalogState {
  services: CatalogService[];
  parts: CatalogPart[];
  serviceCategories: CategoryResponse[];
  partCategories: CategoryResponse[];
  loading: boolean;
  /** true khi rơi về dữ liệu mẫu vì API lỗi. */
  usingFallback: boolean;
  error: string | null;
  reload: () => void;
}

// =========================
// Mapping: DTO → UI model
// =========================

export function mapService(dto: ServiceResponse): CatalogService {
  const price = Number(dto.baseLaborPrice ?? 0);
  return {
    id: dto.id,
    slug: makeSlug(dto.name, dto.id),
    code: dto.code,
    name: dto.name,
    // Mô tả THÔ (có thể rỗng) - UI hiển thị dùng `displayDescription()` để
    // fallback về mô tả theo nhóm. Giữ thô ở đây để form admin edit không
    // lưu đè mô tả thật bằng chuỗi fallback.
    description: dto.description?.trim() ?? "",
    category: dto.categoryName,
    categoryId: dto.categoryId,
    durationMin: dto.duration_minutes ?? 30,
    requiredTechs: dto.required_techs ?? 1,
    priceFrom: price,
    priceTo: price,
    image: serviceImageFor(dto.categoryName, dto.name),
    // Hạn bảo hành lấy từ backend (`services.warranty_months`). Trước đây
    // giá trị này bị hard-code 3 tháng cho MỌI dịch vụ vì backend chưa có
    // cột - giờ 0 nghĩa là dịch vụ không bảo hành.
    warrantyMonths: dto.warranty_months ?? 0,
    includes: [],
    requirements: [],
    // Backend `services` KHÔNG có cột cờ nổi bật / phổ biến (xem entity
    // `Service.java` - chỉ có id, category, code, name, durationMinutes,
    // requiredTechs, baseLaborPrice, isActive, createdAt, updatedAt).
    //
    // Trước đây hai cờ này được hard-code `true` khiến MỌI dịch vụ đều hiện
    // badge "Phổ biến" / "Nổi bật" và 2 filter chip trong admin lọc được mọi
    // dòng → hiển thị sai dữ liệu. Giờ để `false` cho tới khi backend có cột
    // thật; UI chỉ hiện badge khi cờ thật sự bật.
    isPopular: false,
    isFeatured: false,
    rating: 0,
    reviewsCount: 0,
    bookingsCount: 0,
    isActive: dto.isActive,
  };
}

export function mapPart(dto: PartResponse): CatalogPart {
  const selling = Number(dto.sellingPrice ?? 0);
  const cost = Number(dto.costPrice ?? 0);
  // Giá vốn chỉ dùng làm "giá gốc" khi cao hơn giá bán (tức đang giảm giá).
  const hasDiscount = cost > selling && selling > 0;
  return {
    id: dto.id,
    slug: makeSlug(dto.name, dto.id),
    sku: dto.sku,
    name: dto.name,
    brand: dto.brand ?? "OEM",
    category: dto.categoryName,
    categoryId: dto.categoryId,
    unit: dto.unit,
    priceVND: selling,
    originalPriceVND: hasDiscount ? cost : undefined,
    stockQty: dto.availableStock ?? dto.onHandStock ?? 0,
    minStockLevel: dto.minStockLevel ?? 0,
    image: partImageFor(dto.categoryName),
    shortDescription: dto.oemCode
      ? `Mã OEM ${dto.oemCode}. Đơn vị: ${dto.unit}.`
      : `Phụ tùng chính hãng. Đơn vị: ${dto.unit}.`,
    compatibleCars: [],
    rating: 0,
    reviewsCount: 0,
    isFeatured: false,
    isBestSeller: false,
    isActive: dto.isActive,
  };
}

// =========================
// Provider
// =========================

const CatalogContext = createContext<CatalogState | null>(null);

/**
 * Sự kiện toàn cục báo "catalog phía server đã đổi".
 *
 * <p>Trang quản trị bắn sự kiện này sau khi thêm/sửa/xoá phụ tùng hoặc dịch
 * vụ; `CatalogProvider` nghe và tải lại catalog để giao diện khách hàng không
 * còn hiển thị sản phẩm đã bị ẩn.
 */
export const CATALOG_CHANGED_EVENT = "catalog:changed";

/** Báo cho provider biết catalog trên server vừa thay đổi. */
export function notifyCatalogChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CATALOG_CHANGED_EVENT));
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [services, setServices] = useState<CatalogService[]>(mockServices);
  const [parts, setParts] = useState<CatalogPart[]>(mockParts);
  const [serviceCategories, setServiceCategories] = useState<CategoryResponse[]>(
    [],
  );
  const [partCategories, setPartCategories] = useState<CategoryResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingFallback, setUsingFallback] = useState(false);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  // Admin vừa thêm/sửa/xoá → tải lại catalog cho giao diện khách hàng.
  useEffect(() => {
    window.addEventListener(CATALOG_CHANGED_EVENT, reload);
    return () => window.removeEventListener(CATALOG_CHANGED_EVENT, reload);
  }, [reload]);

  // Vừa đăng nhập / đăng xuất → token đổi nên quyền đọc catalog cũng đổi.
  // Không reload thì khách vừa đăng nhập vẫn thấy dữ liệu mẫu (fallback)
  // cho tới lần F5 sau - đặt lịch lúc đó sẽ hỏng vì id không phải UUID.
  useEffect(() => {
    window.addEventListener(AUTH_EVENT, reload);
    return () => window.removeEventListener(AUTH_EVENT, reload);
  }, [reload]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const [svcRes, partRes, svcCatRes, partCatRes] = await Promise.all([
          fetchAllPages((page) =>
            inventoryApi.listServices({
              isActive: true,
              size: 100,
              page,
            }),
          ),
          fetchAllPages((page) =>
            inventoryApi.listParts({
              isActive: true,
              size: 100,
              page,
            }),
          ),
          fetchAllPages((page) =>
            inventoryApi.listServiceCategories({
              size: 100,
              page,
            }),
          ),
          fetchAllPages((page) =>
            inventoryApi.listPartCategories({
              size: 100,
              page,
            }),
          ),
        ]);
        if (cancelled) return;

        const mappedServices = svcRes.items.map(mapService);
        const mappedParts = partRes.items.map(mapPart);

        // Phân biệt 2 trường hợp rất khác nhau:
        //  1. API lỗi / không kết nối được  → dùng mock, usingFallback = true.
        //  2. API OK nhưng catalog rỗng       → dùng mock, usingFallback = true,
        //     và báo rõ "máy chủ chưa có dữ liệu" thay vì im lặng.
        // Trường hợp 2 trước đây set usingFallback = false nên UI hiển thị mock
        // mà không có cảnh báo nào - người dùng tưởng đang xem dữ liệu thật.
        const isEmpty = mappedServices.length === 0 && mappedParts.length === 0;

        // `usingFallback` phải phản ánh đúng việc "dịch vụ đang hiển thị là dữ
        // liệu mẫu hay dữ liệu thật" - vì `service.id` của dữ liệu mẫu
        // ("sv1") không phải UUID nên booking-service không nhận được.
        // Trước đây cờ này chỉ bật khi CẢ service lẫn part đều rỗng, nên
        // trường hợp "service rỗng nhưng part có" vẫn hiển thị dịch vụ mẫu mà
        // không có cảnh báo → người dùng bấm đặt lịch rồi gặp lỗi kỹ thuật.
        const servicesFallback = mappedServices.length === 0;
        const partsFallback = mappedParts.length === 0;

        setServices(servicesFallback ? mockServices : mappedServices);
        setParts(partsFallback ? mockParts : mappedParts);
        setServiceCategories(svcCatRes.items ?? []);
        setPartCategories(partCatRes.items ?? []);
        setError(
          isEmpty
            ? "Máy chủ chưa có dữ liệu catalog (dịch vụ / phụ tùng)."
            : servicesFallback
              ? "Máy chủ chưa có dữ liệu dịch vụ - đang hiển thị dữ liệu mẫu."
              : partsFallback
                ? "Máy chủ chưa có dữ liệu phụ tùng - đang hiển thị dữ liệu mẫu."
                : null,
        );
        setUsingFallback(isEmpty || servicesFallback || partsFallback);
      } catch (err) {
        if (cancelled) return;
        // Rơi về dữ liệu mẫu - web vẫn hiển thị được, chỉ mất dữ liệu thật.
        setError(
          err instanceof Error ? err.message : "Không tải được catalog từ máy chủ",
        );
        setUsingFallback(true);
        setServices(mockServices);
        setParts(mockParts);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [nonce]);

  const value = useMemo<CatalogState>(
    () => ({
      services,
      parts,
      serviceCategories,
      partCategories,
      loading,
      error,
      usingFallback,
      reload,
    }),
    [
      services,
      parts,
      serviceCategories,
      partCategories,
      loading,
      error,
      usingFallback,
      reload,
    ],
  );

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  );
}

/** Hook đọc catalog. Bọc trong `CatalogProvider` (xem `App.tsx`). */
export function useCatalog(): CatalogState {
  const ctx = useContext(CatalogContext);
  if (!ctx) {
    throw new Error("useCatalog phải nằm trong <CatalogProvider>");
  }
  return ctx;
}

/** Danh mục dịch vụ để hiển thị bộ lọc - "Tất cả" + danh sách nhóm thật. */
export function useServiceCategoryOptions(): string[] {
  const { services, serviceCategories } = useCatalog();
  return useMemo(() => {
    const names = new Set<string>();
    for (const c of serviceCategories) names.add(c.name);
    for (const s of services) names.add(s.category);
    return ["Tất cả", ...Array.from(names).filter(Boolean).sort()];
  }, [services, serviceCategories]);
}

/** Danh mục phụ tùng để hiển thị bộ lọc. */
export function usePartCategoryOptions(): string[] {
  const { parts, partCategories } = useCatalog();
  return useMemo(() => {
    const names = new Set<string>();
    for (const c of partCategories) names.add(c.name);
    for (const p of parts) names.add(p.category);
    return ["Tất cả", ...Array.from(names).filter(Boolean).sort()];
  }, [parts, partCategories]);
}

/** Thương hiệu phụ tùng đang có trong catalog. */
export function usePartBrands(): string[] {
  const { parts } = useCatalog();
  return useMemo(
    () => Array.from(new Set(parts.map((p) => p.brand).filter(Boolean))).sort(),
    [parts],
  );
}

export { GARAGE };
