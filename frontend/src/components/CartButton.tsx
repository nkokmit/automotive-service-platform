/**
 * CartButton - icon giỏ hàng ở header, cạnh chuông thông báo.
 *
 * <p>Khách bấm vào → mở dropdown liệt kê các dịch vụ đã chọn (tên, thời
 * lượng, giá) kèm nút bỏ từng dịch vụ và nút "Đặt lịch" dẫn tới bước chọn
 * ngày/giờ/biển số.
 *
 * <p>Nguồn dữ liệu: `data/bookingCart.ts` - trạng thái giỏ tạm của giao diện,
 * không phải dữ liệu nghiệp vụ (backend không có endpoint "cart").
 */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { IconCart, IconClose, IconTrash, IconArrowRight } from "./icons";
import Button from "./Button";
import { useBookingCart } from "../data/bookingCart";
import { isUuid } from "../utils/uuid";

const formatVND = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ";

export default function CartButton() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { items, count, totalPrice, totalDurationMin, remove, clear } =
    useBookingCart();

  // Đóng dropdown khi click ra ngoài.
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  // Đóng dropdown khi bấm Escape.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open]);

  /** Dịch vụ mẫu (id không phải UUID) không đặt lịch được → không cho đặt. */
  const bookable = items.filter((i) => isUuid(i.id));

  const handleCheckout = () => {
    setOpen(false);
    navigate("/booking");
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative p-2 rounded-lg hover:bg-bgsoft text-ink-muted hover:text-ink"
        aria-label={`Giỏ dịch vụ${count > 0 ? ` (${count})` : ""}`}
        aria-expanded={open}
        aria-haspopup="menu"
        title="Giỏ dịch vụ"
      >
        <IconCart size={18} />
        {count > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-primary text-white text-[9px] font-bold flex items-center justify-center">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-2 w-96 bg-white rounded-2xl shadow-cardHover border border-ink/10 z-40 overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-ink/8">
            <span className="font-semibold text-sm">
              Giỏ dịch vụ
              {count > 0 && (
                <span className="text-ink-muted font-normal">
                  {" "}
                  ({count} dịch vụ)
                </span>
              )}
            </span>
            {count > 0 && (
              <button
                onClick={clear}
                className="text-xs text-ink-muted hover:text-red-600 flex items-center gap-1"
              >
                <IconTrash size={12} />
                Xoá hết
              </button>
            )}
          </div>

          {count === 0 ? (
            <div className="px-4 py-8 text-center">
              <IconCart size={32} className="mx-auto mb-2 text-ink-muted/40" />
              <p className="text-sm text-ink-muted">
                Giỏ đang trống. Chọn dịch vụ để bắt đầu.
              </p>
              <Link
                to="/services"
                onClick={() => setOpen(false)}
                className="text-sm text-primary hover:underline inline-block mt-2"
              >
                Xem tất cả dịch vụ
              </Link>
            </div>
          ) : (
            <>
              <ul className="max-h-72 overflow-y-auto divide-y divide-ink/5">
                {items.map((s) => (
                  <li
                    key={s.id}
                    className="px-4 py-3 flex items-center gap-3 hover:bg-bgsoft/60 transition-colors"
                  >
                    <img
                      src={s.image}
                      alt={s.name}
                      className="w-12 h-12 rounded-lg object-cover bg-bgsoft shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-ink line-clamp-1">
                        {s.name}
                      </div>
                      {s.brand && (
                        <div className="text-[11px] text-primary mt-0.5">
                          🚗 {s.brand}{s.model ? ` ${s.model}` : ""}
                        </div>
                      )}
                      <div className="text-xs text-ink-muted">
                        ~{s.durationMin} phút · {s.requiredTechs} kỹ thuật viên
                      </div>
                      <div className="text-sm font-semibold text-primary mt-0.5">
                        {formatVND(s.priceFrom)}
                      </div>
                    </div>
                    <button
                      onClick={() => remove(s.id)}
                      aria-label={`Bỏ ${s.name}`}
                      className="text-ink-muted hover:text-red-600 shrink-0 p-1"
                      title="Bỏ khỏi giỏ"
                    >
                      <IconClose size={14} />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="px-4 py-3 border-t border-ink/8 bg-bgsoft/50">
                <div className="flex items-center justify-between text-sm mb-1">
                  <span className="text-ink-muted">Tổng thời gian</span>
                  <span className="font-medium text-ink">
                    ~{totalDurationMin} phút
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-ink-muted">Tổng cộng</span>
                  <span className="text-lg font-bold text-primary">
                    {formatVND(totalPrice)}
                  </span>
                </div>

                {bookable.length !== items.length && (
                  <p className="text-[11px] text-amber-700 mt-2">
                    Một số dịch vụ trong giỏ chưa tải được từ máy chủ nên chưa
                    thể đặt lịch.
                  </p>
                )}

                <Button
                  fullWidth
                  className="mt-3"
                  disabled={bookable.length === 0}
                  onClick={handleCheckout}
                >
                  Đặt lịch
                  <IconArrowRight size={16} />
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
