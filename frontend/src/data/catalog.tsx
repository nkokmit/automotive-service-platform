/**
 * Catalog dÃ¹ng chung cho toÃ n bá»™ web: dá»‹ch vá»¥ + phá»¥ tÃ¹ng.
 *
 * Nguá»“n dá»¯ liá»‡u chÃ­nh lÃ  API tháº­t:
 *   - `GET /api/services` + `GET /api/service-categories` (inventory-service)
 *   - `GET /api/parts`    + `GET /api/part-categories`    (inventory-service)
 *
 * Náº¿u API lá»—i (chÆ°a báº­t backend, chÆ°a cáº¥p quyá»n, máº¡ng há»ngâ€¦) thÃ¬ module tá»±
 * Ä‘á»™ng rÆ¡i vá» dá»¯ liá»‡u máº«u trong `mock.ts` Ä‘á»ƒ web váº«n dÃ¹ng Ä‘Æ°á»£c, kÃ¨m cá»
 * `usingFallback` Ä‘á»ƒ UI cÃ³ thá»ƒ hiá»ƒn thá»‹ cáº£nh bÃ¡o.
 *
 * Web phá»¥c vá»¥ Má»˜T xÆ°á»Ÿng duy nháº¥t (AutoCare Workshop) nÃªn cÃ¡c trÆ°á»ng kiá»ƒu
 * `provider.city` / `provider.rating` Ä‘Ã£ bá»‹ gá»¡ khá»i mÃ´ hÃ¬nh dá»‹ch vá»¥ -
 * thÃ´ng tin xÆ°á»Ÿng láº¥y tá»« `config/garage.ts`.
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
  error: string | null;
  /** true khi rÆ¡i vá» dá»¯ liá»‡u máº«u vÃ¬ API lá»—i. */
  usingFallback: boolean;
  reload: () => void;
}

// =========================
// Mapping: DTO â†’ UI model
// =========================

export function mapService(dto: ServiceResponse): CatalogService {
  const price = Number(dto.baseLaborPrice ?? 0);
  return {
    id: dto.id,
    slug: makeSlug(dto.name, dto.id),
    code: dto.code,
    name: dto.name,
    // MÃ´ táº£ THÃ” (cÃ³ thá»ƒ rá»—ng) - UI hiá»ƒn thá»‹ dÃ¹ng `displayDescription()` Ä‘á»ƒ
    // fallback vá» mÃ´ táº£ theo nhÃ³m. Giá»¯ thÃ´ á»Ÿ Ä‘Ã¢y Ä‘á»ƒ form admin edit khÃ´ng
    // lÆ°u Ä‘Ã¨ mÃ´ táº£ tháº­t báº±ng chuá»—i fallback.
    description: dto.description?.trim() ?? "",
    category: dto.categoryName,
    categoryId: dto.categoryId,
    durationMin: dto.duration_minutes ?? 30,
    requiredTechs: dto.required_techs ?? 1,
    priceFrom: price,
    priceTo: price,
    image: serviceImageFor(dto.categoryName, dto.name),
    // Háº¡n báº£o hÃ nh láº¥y tá»« backend (`services.warranty_months`). TrÆ°á»›c Ä‘Ã¢y
    // giÃ¡ trá»‹ nÃ y bá»‹ hard-code 3 thÃ¡ng cho Má»ŒI dá»‹ch vá»¥ vÃ¬ backend chÆ°a cÃ³
    // cá»™t - giá» 0 nghÄ©a lÃ  dá»‹ch vá»¥ khÃ´ng báº£o hÃ nh.
    warrantyMonths: dto.warranty_months ?? 0,
    includes: [],
    requirements: [],
    // Backend `services` KHÃ”NG cÃ³ cá»™t cá» ná»•i báº­t / phá»• biáº¿n (xem entity
    // `Service.java` - chá»‰ cÃ³ id, category, code, name, durationMinutes,
    // requiredTechs, baseLaborPrice, isActive, createdAt, updatedAt).
    //
    // TrÆ°á»›c Ä‘Ã¢y hai cá» nÃ y Ä‘Æ°á»£c hard-code `true` khiáº¿n Má»ŒI dá»‹ch vá»¥ Ä‘á»u hiá»‡n
    // badge "Phá»• biáº¿n" / "Ná»•i báº­t" vÃ  2 filter chip trong admin lá»c Ä‘Æ°á»£c má»i
    // dÃ²ng â†’ hiá»ƒn thá»‹ sai dá»¯ liá»‡u. Giá» Ä‘á»ƒ `false` cho tá»›i khi backend cÃ³ cá»™t
    // tháº­t; UI chá»‰ hiá»‡n badge khi cá» tháº­t sá»± báº­t.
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
  // GiÃ¡ vá»‘n chá»‰ dÃ¹ng lÃ m "giÃ¡ gá»‘c" khi cao hÆ¡n giÃ¡ bÃ¡n (tá»©c Ä‘ang giáº£m giÃ¡).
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
      ? `MÃ£ OEM ${dto.oemCode}. ÄÆ¡n vá»‹: ${dto.unit}.`
      : `Phá»¥ tÃ¹ng chÃ­nh hÃ£ng. ÄÆ¡n vá»‹: ${dto.unit}.`,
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
 * Sá»± kiá»‡n toÃ n cá»¥c bÃ¡o "catalog phÃ­a server Ä‘Ã£ Ä‘á»•i".
 *
 * <p>Trang quáº£n trá»‹ báº¯n sá»± kiá»‡n nÃ y sau khi thÃªm/sá»­a/xoÃ¡ phá»¥ tÃ¹ng hoáº·c dá»‹ch
 * vá»¥; `CatalogProvider` nghe vÃ  táº£i láº¡i catalog Ä‘á»ƒ giao diá»‡n khÃ¡ch hÃ ng khÃ´ng
 * cÃ²n hiá»ƒn thá»‹ sáº£n pháº©m Ä‘Ã£ bá»‹ áº©n.
 */
export const CATALOG_CHANGED_EVENT = "catalog:changed";

/** BÃ¡o cho provider biáº¿t catalog trÃªn server vá»«a thay Ä‘á»•i. */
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

  // Admin vá»«a thÃªm/sá»­a/xoÃ¡ â†’ táº£i láº¡i catalog cho giao diá»‡n khÃ¡ch hÃ ng.
  useEffect(() => {
    window.addEventListener(CATALOG_CHANGED_EVENT, reload);
    return () => window.removeEventListener(CATALOG_CHANGED_EVENT, reload);
  }, [reload]);

  // Vá»«a Ä‘Äƒng nháº­p / Ä‘Äƒng xuáº¥t â†’ token Ä‘á»•i nÃªn quyá»n Ä‘á»c catalog cÅ©ng Ä‘á»•i.
  // KhÃ´ng reload thÃ¬ khÃ¡ch vá»«a Ä‘Äƒng nháº­p váº«n tháº¥y dá»¯ liá»‡u máº«u (fallback)
  // cho tá»›i láº§n F5 sau - Ä‘áº·t lá»‹ch lÃºc Ä‘Ã³ sáº½ há»ng vÃ¬ id khÃ´ng pháº£i UUID.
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

        // PhÃ¢n biá»‡t 2 trÆ°á»ng há»£p ráº¥t khÃ¡c nhau:
        //  1. API lá»—i / khÃ´ng káº¿t ná»‘i Ä‘Æ°á»£c  â†’ dÃ¹ng mock, usingFallback = true.
        //  2. API OK nhÆ°ng catalog rá»—ng       â†’ dÃ¹ng mock, usingFallback = true,
        //     vÃ  bÃ¡o rÃµ "mÃ¡y chá»§ chÆ°a cÃ³ dá»¯ liá»‡u" thay vÃ¬ im láº·ng.
        // TrÆ°á»ng há»£p 2 trÆ°á»›c Ä‘Ã¢y set usingFallback = false nÃªn UI hiá»ƒn thá»‹ mock
        // mÃ  khÃ´ng cÃ³ cáº£nh bÃ¡o nÃ o - ngÆ°á»i dÃ¹ng tÆ°á»Ÿng Ä‘ang xem dá»¯ liá»‡u tháº­t.
        const isEmpty = mappedServices.length === 0 && mappedParts.length === 0;

        // `usingFallback` pháº£i pháº£n Ã¡nh Ä‘Ãºng viá»‡c "dá»‹ch vá»¥ Ä‘ang hiá»ƒn thá»‹ lÃ  dá»¯
        // liá»‡u máº«u hay dá»¯ liá»‡u tháº­t" - vÃ¬ `service.id` cá»§a dá»¯ liá»‡u máº«u
        // ("sv1") khÃ´ng pháº£i UUID nÃªn booking-service khÃ´ng nháº­n Ä‘Æ°á»£c.
        // TrÆ°á»›c Ä‘Ã¢y cá» nÃ y chá»‰ báº­t khi Cáº¢ service láº«n part Ä‘á»u rá»—ng, nÃªn
        // trÆ°á»ng há»£p "service rá»—ng nhÆ°ng part cÃ³" váº«n hiá»ƒn thá»‹ dá»‹ch vá»¥ máº«u mÃ 
        // khÃ´ng cÃ³ cáº£nh bÃ¡o â†’ ngÆ°á»i dÃ¹ng báº¥m Ä‘áº·t lá»‹ch rá»“i gáº·p lá»—i ká»¹ thuáº­t.
        const servicesFallback = mappedServices.length === 0;
        const partsFallback = mappedParts.length === 0;

        setServices(servicesFallback ? mockServices : mappedServices);
        setParts(partsFallback ? mockParts : mappedParts);
        setServiceCategories(svcCatRes.items ?? []);
        setPartCategories(partCatRes.items ?? []);
        setError(
          isEmpty
            ? "MÃ¡y chá»§ chÆ°a cÃ³ dá»¯ liá»‡u catalog (dá»‹ch vá»¥ / phá»¥ tÃ¹ng)."
            : servicesFallback
              ? "MÃ¡y chá»§ chÆ°a cÃ³ dá»¯ liá»‡u dá»‹ch vá»¥ - Ä‘ang hiá»ƒn thá»‹ dá»¯ liá»‡u máº«u."
              : partsFallback
                ? "MÃ¡y chá»§ chÆ°a cÃ³ dá»¯ liá»‡u phá»¥ tÃ¹ng - Ä‘ang hiá»ƒn thá»‹ dá»¯ liá»‡u máº«u."
                : null,
        );
        setUsingFallback(isEmpty || servicesFallback || partsFallback);
      } catch (err) {
        if (cancelled) return;
        // RÆ¡i vá» dá»¯ liá»‡u máº«u - web váº«n hiá»ƒn thá»‹ Ä‘Æ°á»£c, chá»‰ máº¥t dá»¯ liá»‡u tháº­t.
        setError(
          err instanceof Error ? err.message : "KhÃ´ng táº£i Ä‘Æ°á»£c catalog tá»« mÃ¡y chá»§",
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

/** Hook Ä‘á»c catalog. Bá»c trong `CatalogProvider` (xem `App.tsx`). */
export function useCatalog(): CatalogState {
  const ctx = useContext(CatalogContext);
  if (!ctx) {
    throw new Error("useCatalog pháº£i náº±m trong <CatalogProvider>");
  }
  return ctx;
}

/** Danh má»¥c dá»‹ch vá»¥ Ä‘á»ƒ hiá»ƒn thá»‹ bá»™ lá»c - "Táº¥t cáº£" + danh sÃ¡ch nhÃ³m tháº­t. */
export function useServiceCategoryOptions(): string[] {
  const { services, serviceCategories } = useCatalog();
  return useMemo(() => {
    const names = new Set<string>();
    for (const c of serviceCategories) names.add(c.name);
    for (const s of services) names.add(s.category);
    return ["Táº¥t cáº£", ...Array.from(names).filter(Boolean).sort()];
  }, [services, serviceCategories]);
}

/** Danh má»¥c phá»¥ tÃ¹ng Ä‘á»ƒ hiá»ƒn thá»‹ bá»™ lá»c. */
export function usePartCategoryOptions(): string[] {
  const { parts, partCategories } = useCatalog();
  return useMemo(() => {
    const names = new Set<string>();
    for (const c of partCategories) names.add(c.name);
    for (const p of parts) names.add(p.category);
    return ["Táº¥t cáº£", ...Array.from(names).filter(Boolean).sort()];
  }, [parts, partCategories]);
}

/** ThÆ°Æ¡ng hiá»‡u phá»¥ tÃ¹ng Ä‘ang cÃ³ trong catalog. */
export function usePartBrands(): string[] {
  const { parts } = useCatalog();
  return useMemo(
    () => Array.from(new Set(parts.map((p) => p.brand).filter(Boolean))).sort(),
    [parts],
  );
}

export { GARAGE };

