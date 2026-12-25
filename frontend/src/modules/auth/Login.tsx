import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Button from "../../components/Button";
import Input from "../../components/Input";
import { useToast } from "../../components/Toast";
import { IconCar, IconCheck, IconEye, IconEyeOff } from "../../components/icons";
import { useAuth } from "../../data/authStore";
import { useCatalog } from "../../data/catalog";
import { resolveServiceSlug } from "../../data/catalogTypes";
import { GARAGE } from "../../config/garage";

export default function Login() {
  const [params] = useSearchParams();
  const initialMode = params.get("mode") === "register" ? "register" : "login";
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [loading, setLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Backend xác thực bằng `username` HOẶC `email`
  // (xem CustomUserDetailsService.java) - nên ô "Tài khoản" nhận được cả hai.
  const [form, setForm] = useState({
    fullName: "",
    username: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const navigate = useNavigate();
  const location = useLocation();
  const t = useToast();
  const { login, register } = useAuth();
  const { services } = useCatalog();

  // Trang user định quay lại sau khi đăng nhập (do RequireAuth / các màn hình
  // "mua" / "đặt lịch" truyền vào). Mặc định là /profile.
  const from = (location.state as { from?: string } | null)?.from ?? "/profile";

  /**
   * URL quay lại sau khi đăng nhập.
   *
   * <p>Trang chi tiết dịch vụ dùng slug, mà slug khác nhau giữa dữ liệu mẫu và
   * dữ liệu thật: dữ liệu mẫu có slug trần (`thay-dau-dong-co`), dữ liệu thật
   * có hậu tố id (`thay-dau-dong-c4dfea`). Khách xem trang dịch vụ lúc
   * CHƯA đăng nhập sẽ có URL chứa slug mẫu → sau khi đăng nhập, catalog đổi
   * sang dữ liệu thật và URL đó 404.
   *
   * <p>Vì vậy: nếu `from` là URL dịch vụ, tra catalog để lấy slug THẬT của
   * dịch vụ tương ứng rồi dùng slug đó.
   */
  const resolveFrom = (): string => {
    const m = /^\/services\/([^/?#]+)/.exec(from);
    if (!m) return from;
    const real = resolveServiceSlug(services, m[1]);
    return real ? `/services/${real}` : from;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (mode === "register") {
      if (form.password !== form.confirmPassword) {
        t.error("Mật khẩu xác nhận không khớp");
        return;
      }
      if (!agreed) {
        t.error("Vui lòng đồng ý với điều khoản sử dụng và chính sách bảo mật");
        return;
      }
    }

    setLoading(true);
    try {
      const session =
        mode === "login"
          ? await login(form.username, form.password)
          : await register({
              username: form.username,
              password: form.password,
              email: form.email,
              phone: form.phone || undefined,
              fullName: form.fullName || undefined,
            });
      t.success(`Chào mừng ${session.user.name} quay lại!`);
      navigate(resolveFrom(), { replace: true });
    } catch (err) {
      // message đã là tiếng Việt từ GlobalExceptionHandler phía backend
      const message = err instanceof Error ? err.message : (mode === "login" ? "Đăng nhập thất bại" : "Đăng ký thất bại");
      t.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] grid lg:grid-cols-2">
      {/* Left: form */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-2 mb-8 lg:hidden">
            <span className="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center">
              <IconCar size={22} />
            </span>
            <span className="font-bold text-lg text-primary">{GARAGE.brand}</span>
          </div>

          <h1 className="text-2xl md:text-3xl font-bold mb-2">
            {mode === "login" ? "Chào mừng trở lại" : "Tạo tài khoản"}
          </h1>
          <p className="text-ink-light mb-8 text-sm">
            {mode === "login"
              ? "Đăng nhập để tiếp tục quản lý lịch đặt và sử dụng AI."
              : "Miễn phí. Chỉ mất 30 giây."}
          </p>

          {/* Tabs */}
          <div className="flex p-1 bg-bgsoft rounded-xl mb-6">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={[
                  "flex-1 py-2 text-sm font-medium rounded-lg transition-colors",
                  mode === m ? "bg-white shadow-sm text-ink" : "text-ink-muted",
                ].join(" ")}
              >
                {m === "login" ? "Đăng nhập" : "Đăng ký"}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {mode === "register" && (
              <Input
                label="Họ và tên"
                placeholder="Nguyễn Văn A"
                value={form.fullName}
                onChange={(e) =>
                  setForm({ ...form, fullName: e.target.value })
                }
                autoComplete="name"
              />
            )}
            <Input
              label={mode === "login" ? "Tài khoản" : "Tên đăng nhập"}
              placeholder={
                mode === "login" ? "nguyenvana hoặc email" : "nguyenvana"
              }
              value={form.username}
              onChange={(e) =>
                setForm({ ...form, username: e.target.value })
              }
              autoComplete="username"
              required
            />
            {mode === "register" && (
              <Input
                type="email"
                label="Email"
                placeholder="you@example.com"
                value={form.email}
                onChange={(e) =>
                  setForm({ ...form, email: e.target.value })
                }
                autoComplete="email"
                required
              />
            )}
            {mode === "register" && (
              <Input
                label="Số điện thoại"
                placeholder="0901 234 567"
                value={form.phone}
                onChange={(e) =>
                  setForm({ ...form, phone: e.target.value })
                }
                autoComplete="tel"
              />
            )}
            <Input
              type={showPassword ? "text" : "password"}
              label="Mật khẩu"
              placeholder="••••••••"
              value={form.password}
              onChange={(e) =>
                setForm({ ...form, password: e.target.value })
              }
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              hint={mode === "register" ? "Ít nhất 6 ký tự" : undefined}
              rightAdornment={
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="p-1 rounded-md text-ink-muted hover:text-primary hover:bg-bgsoft transition-colors"
                  title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                >
                  {showPassword ? <IconEyeOff size={17} /> : <IconEye size={17} />}
                </button>
              }
              required
            />
            {mode === "register" && (
              <Input
                type={showPassword ? "text" : "password"}
                label="Xác nhận mật khẩu"
                placeholder="••••••••"
                value={form.confirmPassword}
                onChange={(e) =>
                  setForm({ ...form, confirmPassword: e.target.value })
                }
                autoComplete="new-password"
                rightAdornment={
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="p-1 rounded-md text-ink-muted hover:text-primary hover:bg-bgsoft transition-colors"
                    title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showPassword ? <IconEyeOff size={17} /> : <IconEye size={17} />}
                  </button>
                }
                required
              />
            )}

            {mode === "login" && (
              <div className="flex items-center justify-between text-sm">
                <label className="flex items-center gap-2 text-ink-light">
                  <input type="checkbox" className="rounded" /> Ghi nhớ đăng nhập
                </label>
                <a className="text-primary hover:underline" href="#">
                  Quên mật khẩu?
                </a>
              </div>
            )}

            {mode === "register" && (
              <label className="text-xs text-ink-light flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded mt-0.5"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                />
                <span>
                  Tôi đồng ý với{" "}
                  <Link
                    to="/terms"
                    target="_blank"
                    className="text-primary hover:underline"
                  >
                    điều khoản sử dụng
                  </Link>{" "}
                  và{" "}
                  <Link
                    to="/privacy"
                    target="_blank"
                    className="text-primary hover:underline"
                  >
                    chính sách bảo mật
                  </Link>
                </span>
              </label>
            )}

            <Button type="submit" size="lg" fullWidth disabled={loading}>
              {loading
                ? mode === "login"
                  ? "Đang đăng nhập..."
                  : "Đang thiết lập tài khoản..."
                : mode === "login"
                  ? "Đăng nhập"
                  : "Tạo tài khoản"}
            </Button>

          </form>

          <p className="mt-6 text-sm text-ink-light text-center">
            {mode === "login" ? "Chưa có tài khoản?" : "Đã có tài khoản?"}{" "}
            <button
              onClick={() => {
              setAgreed(false);
              setMode(mode === "login" ? "register" : "login");
            }}
              className="text-primary font-medium hover:underline"
            >
              {mode === "login" ? "Đăng ký" : "Đăng nhập"}
            </button>
          </p>
        </div>
      </div>

      {/* Right: visual */}
      <div className="hidden lg:flex bg-primary items-center justify-center p-12 relative overflow-hidden">
        <div className="relative z-10 text-white max-w-md">
          <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center mb-6">
            <IconCar size={26} />
          </div>
          <h2 className="text-3xl font-bold leading-tight mb-4">
            {GARAGE.name} - người bạn đồng hành tin cậy của chủ xe
          </h2>
          <p className="text-white/85 mb-8">
            Xưởng sửa chữa chuyên nghiệp tại {GARAGE.city}, đặt lịch trong 30
            giây, trợ lý AI phân tích hư hỏng tức thì.
          </p>
          <ul className="space-y-3 text-sm">
            {[
              "Dịch vụ & phụ tùng chính hãng tại xưởng",
              "Đặt lịch trực tuyến, xác nhận tức thì",
              "AI phân tích hư hỏng từ ảnh",
              "Lịch sử bảo dưỡng đầy đủ",
            ].map((f) => (
              <li key={f} className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-accent text-ink flex items-center justify-center">
                  <IconCheck size={12} />
                </span>
                {f}
              </li>
            ))}
          </ul>
        </div>
        <div className="absolute -right-32 -bottom-32 w-96 h-96 rounded-full bg-white/5" />
        <div className="absolute -left-16 -top-16 w-64 h-64 rounded-full bg-white/5" />
      </div>
    </div>
  );
}