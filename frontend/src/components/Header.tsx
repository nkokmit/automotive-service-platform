import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  IconUser,
  IconMenu,
  IconClose,
  IconCar,
  IconArrowRight,
  IconCart,
} from "./icons";
import Button from "./Button";
import Avatar from "./Avatar";
import SearchBox from "./SearchBox";
import NotificationBell from "./NotificationBell";
import CartButton from "./CartButton";
import { useToast } from "./Toast";
import { useAuth } from "../data/authStore";
import { useBookingCart } from "../data/bookingCart";
import { useAdminAccess } from "../hooks/useAdminAccess";
import { GARAGE } from "../config/garage";

const navItems = [
  { to: "/services", label: "Đặt lịch sửa chữa" },
  { to: "/news", label: "Tin tức" },
];

export default function Header() {
  const [open, setOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const { user, logout } = useAuth();
  const { canEnterAdmin } = useAdminAccess();
  const navigate = useNavigate();
  const t = useToast();

  /**
   * Đăng xuất thật: revoke token phía server + xoá phiên cục bộ.
   * Trước đây nút này chỉ `navigate("/login")` nên token vẫn nằm trong
   * localStorage → header vẫn hiện tài khoản sau khi "đăng xuất".
   */
  const handleLogout = async () => {
    setUserMenu(false);
    setOpen(false);
    try {
      await logout();
      t.info("Đã đăng xuất");
    } catch {
      // authApi.logout luôn clear token cục bộ dù server lỗi.
      t.info("Đã đăng xuất");
    }
    navigate("/");
  };

  return (
    <header className="sticky top-0 z-40 bg-white/85 backdrop-blur border-b border-ink/8">
      <div className="container-page h-16 flex items-center gap-4">
        {/* Logo */}
        <Link to="/" className="flex items-center gap-2 font-bold text-lg">
          <span className="w-9 h-9 rounded-xl bg-primary text-white flex items-center justify-center">
            <IconCar size={20} />
          </span>
          <span className="hidden sm:inline text-primary">{GARAGE.brand}</span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden md:flex items-center gap-1 ml-4">
          {navItems.map((it) => (
            <NavLink
              key={it.to}
              to={it.to}
              className={({ isActive }) =>
                [
                  "px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                  isActive
                    ? "bg-bgsoft text-primary"
                    : "text-ink hover:bg-bgsoft",
                ].join(" ")
              }
            >
              {it.label}
            </NavLink>
          ))}
        </nav>

        {/* Search (desktop) */}
        <div className="hidden lg:flex flex-1 max-w-md ml-auto">
          <SearchBox
            className="w-full"
            placeholder="Tìm dịch vụ sửa chữa..."
          />
        </div>

        {/* Actions */}
        <div className="hidden md:flex items-center gap-2 ml-auto lg:ml-2">
          {/* Auth: đã login → avatar + dropdown, chưa → login/register buttons */}
          {user ? (
            <>
              {/* Chuông thông báo — nguồn dữ liệu thật từ notification-service. */}
              <NotificationBell />
              {/* Giỏ dịch vụ — khách chọn nhiều dịch vụ rồi đặt lịch 1 lần. */}
              <CartButton />
              <div className="relative">
              <button
                onClick={() => setUserMenu((v) => !v)}
                className="flex items-center gap-2 p-1 pr-2 rounded-lg hover:bg-bgsoft transition-colors"
                aria-label="Tài khoản"
              >
                <Avatar name={user.name} src={user.avatar} size={32} />
                <span className="text-sm text-ink hidden lg:inline max-w-[120px] truncate">
                  {user.name}
                </span>
              </button>

              {userMenu && (
                <>
                  {/* Click-outside catcher */}
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setUserMenu(false)}
                  />
                  <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl shadow-cardHover border border-ink/10 py-2 z-40">
                    <div className="px-4 py-3 border-b border-ink/8">
                      <div className="font-semibold text-ink line-clamp-1">
                        {user.name}
                      </div>
                      <div className="text-xs text-ink-muted line-clamp-1">
                        {user.email}
                      </div>
                    </div>
                    <Link
                      to="/profile"
                      onClick={() => setUserMenu(false)}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-ink hover:bg-bgsoft"
                    >
                      <IconUser size={16} />
                      Tài khoản của tôi
                    </Link>
                    {/* Chi hien "Admin Panel" neu user co quyen vao khu vuc admin.
                        Customer don le khong co quyen nao → an link de tranh
                        vo vong vao trang 403. */}
                    {canEnterAdmin && (
                    <Link
                      to="/admin"
                      onClick={() => setUserMenu(false)}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-primary hover:bg-primary/5 font-medium"
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="3" y="3" width="7" height="9" />
                        <rect x="14" y="3" width="7" height="5" />
                        <rect x="14" y="12" width="7" height="9" />
                        <rect x="3" y="16" width="7" height="5" />
                      </svg>
                      Admin Panel
                      <span className="ml-auto text-[9px] font-bold px-1.5 py-0.5 rounded bg-primary text-white">
                        DEMO
                      </span>
                    </Link>
                    )}
                    <Link
                      to="/profile?tab=bookings"
                      onClick={() => setUserMenu(false)}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-ink hover:bg-bgsoft"
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect x="3" y="4" width="18" height="18" rx="2" />
                        <line x1="16" y1="2" x2="16" y2="6" />
                        <line x1="8" y1="2" x2="8" y2="6" />
                        <line x1="3" y1="10" x2="21" y2="10" />
                      </svg>
                      Lịch hẹn của tôi
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="w-full text-left flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                    >
                      <IconClose size={14} />
                      Đăng xuất
                    </button>
                  </div>
                </>
              )}
              </div>
            </>
          ) : (
            <Link to="/login">
              <Button variant="ghost" size="sm">
                Đăng nhập
              </Button>
            </Link>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          onClick={() => setOpen((v) => !v)}
          className="md:hidden ml-auto p-2 rounded-lg hover:bg-bgsoft relative"
          aria-label="Mở menu"
        >
          {open ? <IconClose /> : <IconMenu />}
        </button>
      </div>

      {/* Mobile menu */}
      {open && (
        <div className="md:hidden border-t border-ink/8 bg-white">
          <div className="container-page py-3 flex flex-col gap-1">
            <div className="mb-2">
              <SearchBox
                className="w-full"
                placeholder="Tìm dịch vụ sửa chữa..."
                inputClassName="h-full"
              />
            </div>
            {navItems.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  [
                    "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium",
                    isActive ? "bg-bgsoft text-primary" : "text-ink hover:bg-bgsoft",
                  ].join(" ")
                }
              >
                {it.label}
              </NavLink>
            ))}

            {/* Giỏ dịch vụ — hiện trong mobile menu vì header mobile không
                có khoảng cho các icon bên phải. */}
            <MobileCartLink onNavigate={() => setOpen(false)} />

            {/* Auth trong mobile menu */}
            {user ? (
              <>
                <Link
                  to="/profile"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-ink hover:bg-bgsoft"
                >
                  <Avatar name={user.name} src={user.avatar} size={28} />
                  <span className="line-clamp-1">{user.name}</span>
                  <IconArrowRight size={14} className="ml-auto" />
                </Link>
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50"
                >
                  Đăng xuất
                </button>
              </>
            ) : (
              <div className="pt-2 border-t border-ink/8 mt-2">
                <Link to="/login" onClick={() => setOpen(false)}>
                  <Button variant="outline" fullWidth size="sm">
                    Đăng nhập
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

/**
 * Dòng "giỏ dịch vụ" trong menu mobile.
 *
 * <p>Ở mobile, header không có khoảng cho icon giỏ bên phải (chỉ còn nút
 * hamburger) → giỏ hiện thành một dòng menu, có badge số lượng.
 */
function MobileCartLink({ onNavigate }: { onNavigate: () => void }) {
  const { count } = useBookingCart();
  return (
    <Link
      to="/booking"
      onClick={onNavigate}
      className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-ink hover:bg-bgsoft"
    >
      <IconCart size={16} />
      <span>Giỏ dịch vụ</span>
      {count > 0 && (
        <span className="ml-auto min-w-[20px] h-5 px-1.5 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center">
          {count}
        </span>
      )}
    </Link>
  );
}
