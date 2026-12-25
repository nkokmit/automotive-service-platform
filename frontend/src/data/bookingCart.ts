/**
 * Giỏ dịch vụ của khách - dùng chung cho header (icon giỏ), trang chi tiết
 * dịch vụ và trang đặt lịch (`/booking`).
 *
 * <p>Vì sao cần store riêng:
 *  - Khách xem `/services/:slug` → bấm "Thêm vào giỏ" → đi tới dịch vụ khác
 *    → thêm tiếp. Lựa chọn phải sống qua việc điều hướng (React state cục bộ
 *    sẽ mất khi unmount).
 *  - Icon giỏ ở header cần đọc được số dịch vụ + tổng tiền ở MỌI trang.
 *  - Backend không có endpoint "cart" - đây chỉ là trạng thái tạm của giao
 *    diện, không phải dữ liệu nghiệp vụ.
 *
 * <p>Giỏ là giỏ THẬT - khách chọn dịch vụ ở trang này rồi đi xem trang khác,
 * giỏ vẫn còn nguyên (giống giỏ hàng của mọi trang thương mại điện tử). Giỏ
 * chỉ trống khi khách bấm "Xoá hết" hoặc đặt lịch thành công.
 *
 * <p>Cài bằng `useSyncExternalStore` thay vì `useState` + side-effect trong
 * updater: nhiều lần bấm "Thêm vào giỏ" liên tiếp trong cùng một lần render
 * sẽ được React gộp (batch) - ghi `localStorage` bên trong updater khiến giá
 * trị ghi ra bị stale và mất các lựa chọn bấm trước đó. Ở đây mọi thao tác đều
 * là tính toán trên state hiện tại rồi ghi một lần, không có race.
 */
import { useCallback, useSyncExternalStore } from "react";
import type { CatalogService } from "./catalogTypes";

const STORAGE_KEY = "autocare:booking-cart";
const EVENT_NAME = "autocare:booking-cart:changed";
const AUTH_EVENT_NAME = "autocare:auth:changed";

/** Giỏ riêng cho từng tài khoản - không dẫn giỏ của user A sang user B. */
function storageKey(): string {
  try {
    const raw = localStorage.getItem("autocare:auth");
    if (!raw) return STORAGE_KEY;
    const session = JSON.parse(raw);
    const id = session?.user?.id;
    return typeof id === "string" && id ? `${STORAGE_KEY}:${id}` : STORAGE_KEY;
  } catch {
    return STORAGE_KEY;
  }
}

/** Số dịch vụ tối đa được giữ trong giỏ. */
const MAX_ITEMS = 20;

export interface CartState {
  /** Các dịch vụ khách đã chọn, theo đúng THỨ TỰ khách chọn. */
  items: CartItem[];
}

/**
 * Một dịch vụ trong giỏ.
 *
 * <p>Chỉ giữ các trường cần hiển thị giỏ + tính tổng - không nhét cả object
 * `CatalogService` vì nó chứa mảng `includes`/`requirements` dài, làm
 * `localStorage` phình to mà không mang thêm giá trị cho giỏ.
 */
export interface CartItem {
  id: string;
  slug: string;
  name: string;
  category: string;
  durationMin: number;
  requiredTechs: number;
  priceFrom: number;
  image: string;
  /** Hãng/dòng xe khách nhập khi xem báo giá chi tiết dịch vụ (tuỳ chọn). */
  brand?: string;
  model?: string;
}

/** Thông tin xe gắn với dịch vụ khi thêm vào giỏ. */
export interface CartVehicle {
  brand?: string;
  model?: string;
}

function emptyState(): CartState {
  return { items: [] };
}

function toCartItem(service: CatalogService, vehicle?: CartVehicle): CartItem {
  return {
    id: service.id,
    slug: service.slug,
    name: service.name,
    category: service.category,
    durationMin: service.durationMin,
    requiredTechs: service.requiredTechs,
    priceFrom: service.priceFrom,
    image: service.image,
    brand: vehicle?.brand || undefined,
    model: vehicle?.model || undefined,
  };
}

function readState(): CartState {
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyState();
    const rawItems = (parsed as CartState).items;
    const items = Array.isArray(rawItems)
      ? rawItems.filter(
          (i): i is CartItem =>
            Boolean(i) && typeof (i as CartItem).id === "string",
        )
      : [];
    return { items };
  } catch {
    return emptyState();
  }
}

/**
 * State hiện tại trong RAM. `localStorage` là nguồn bền vững (để sống qua
 * việc điều hướng), nhưng mọi thao tác đọc/ghi đều đi qua đây để không phải
 * parse JSON mỗi lần render.
 */
let current: CartState = readState();

const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

function setState(next: CartState): void {
  current = next;
  try {
    localStorage.setItem(
      storageKey(),
      JSON.stringify(next),
    );
  } catch {
    /* storage bị chặn (private mode) - bỏ qua, giỏ chỉ sống trong RAM */
  }
  emit();
}

/** Đồng bộ lại từ `localStorage` (dùng khi storage bị đổi từ tab khác). */
function syncFromStorage(): void {
  current = readState();
  emit();
}

if (typeof window !== "undefined") {
  window.addEventListener(EVENT_NAME, syncFromStorage);
  window.addEventListener("storage", syncFromStorage);
  // Đổi tài khoản → nạp giỏ của tài khoản mới (không giữ giỏ của tài khoản cũ).
  window.addEventListener(AUTH_EVENT_NAME, syncFromStorage);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): CartState {
  return current;
}

/**
 * Hook dùng chung cho giỏ dịch vụ.
 *
 * <p>Không cần tham số `originSlug` nữa: giỏ là giỏ THẬT - khách chọn dịch vụ
 * ở trang này rồi đi xem trang khác, giỏ vẫn phải còn nguyên (giống giỏ
 * hàng của mọi trang thương mại điện tử). Chỉ khi khách bấm "Xoá hết" hoặc
 * đặt lịch thành công thì giỏ mới trống.
 */
export function useBookingCart() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const items = state.items;

  /** Dịch vụ này đã nằm trong giỏ chưa. */
  const has = useCallback(
    (id: string) => current.items.some((i) => i.id === id),
    [],
  );

  /**
   * Thêm dịch vụ vào giỏ. Không thêm trùng - mỗi dịch vụ xuất hiện đúng
   * một lần trong giỏ (backend cũng từ chối `serviceIds` có id lặp, xem
   * `ServiceSelectionValidator.validateUnique`).
   */
  const add = useCallback(
    (service: CatalogService, vehicle?: CartVehicle) => {
      const existing = current.items.find((i) => i.id === service.id);
      if (existing) {
        // Đã có trong giỏ: cập nhật thông tin xe nếu khách vừa nhập/đổi báo giá.
        if (
          vehicle &&
          (vehicle.brand !== existing.brand || vehicle.model !== existing.model)
        ) {
          setState({
            ...current,
            items: current.items.map((i) =>
              i.id === service.id ? { ...i, ...vehicle } : i,
            ),
          });
        }
        return;
      }
      if (current.items.length >= MAX_ITEMS) return;
      // Chỉ lưu các trường cần cho giỏ - không nhét cả object `CatalogService`.
      setState({ ...current, items: [...current.items, toCartItem(service, vehicle)] });
    },
    [],
  );

  /** Cập nhật hãng/dòng xe cho mọi dịch vụ trong giỏ (dùng ở trang đặt lịch). */
  const updateVehicle = useCallback((vehicle: CartVehicle) => {
    setState({
      ...current,
      items: current.items.map((i) => ({ ...i, ...vehicle })),
    });
  }, []);

  const remove = useCallback((id: string) => {
    setState({ ...current, items: current.items.filter((x) => x.id !== id) });
  }, []);

  const clear = useCallback(() => {
    setState({ ...current, items: [] });
  }, []);

  /** Tổng thời lượng (phút) của các dịch vụ trong giỏ. */
  const totalDurationMin = items.reduce(
    (sum, i) => sum + (i.durationMin || 0),
    0,
  );

  /** Tổng tiền công của các dịch vụ trong giỏ. */
  const totalPrice = items.reduce((sum, i) => sum + (i.priceFrom || 0), 0);

  return {
    items,
    count: items.length,
    totalDurationMin,
    totalPrice,
    has,
    add,
    updateVehicle,
    remove,
    clear,
  };
}

/** Xoá toàn bộ giỏ - gọi sau khi đặt lịch thành công. */
export function clearBookingCart(): void {
  setState(emptyState());
}
