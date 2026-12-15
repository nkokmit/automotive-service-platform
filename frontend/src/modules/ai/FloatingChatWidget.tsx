import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { IconClose } from "../../components/icons";
import { GARAGE } from "../../config/garage";
import { useAuthUser } from "../../data/authStore";
import ChatAssistant from "./ChatAssistant";

/** Icon chatbox AI (bot + bong bóng chat + tia sáng AI) để phân biệt rõ với Zalo/Phone. */
function IconAiChatbox({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Ăng-ten AI */}
      <path d="M12 2v3" />
      <circle cx="12" cy="2" r="1" fill="currentColor" stroke="none" />
      {/* Khung chatbox bo tròn */}
      <rect x="3" y="6" width="18" height="13" rx="4" />
      {/* Mắt bot */}
      <circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none" />
      {/* Nụ cười / thanh trạng thái */}
      <path d="M9.5 15.5c1.5 1 3.5 1 5 0" />
      {/* Tia sáng AI nhỏ ở góc */}
      <path
        d="M19 3l.6 1.4L21 5l-1.4.6L19 7l-.6-1.4L17 5l1.4-.6z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

/** Icon bong bóng chat trắng có chữ Zalo bên trong giống logo Zalo. */
function IconZaloBubble({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M20 5C11.163 5 4 11.283 4 19.033c0 4.222 2.13 8.01 5.497 10.583-.24 1.855-.91 3.743-1.85 5.104-.27.39.066.915.533.813 2.52-.55 5.14-1.56 7.065-2.616A18.3 18.3 0 0 0 20 33.066c8.837 0 16-6.283 16-14.033C36 11.283 28.837 5 20 5Z"
        fill="#FFFFFF"
      />
      <text
        x="20"
        y="22.5"
        textAnchor="middle"
        fill="#0068FF"
        fontSize="11.5"
        fontWeight="800"
        fontFamily="Inter, system-ui, sans-serif"
        letterSpacing="-0.3"
      >
        Zalo
      </text>
    </svg>
  );
}

/** Icon điện thoại trắng đặc dùng cho nút hotline nổi. */
function IconSolidPhone({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M21.384 17.752a2.108 2.108 0 0 1-.522 3.359 7.543 7.543 0 0 1-5.476.642C10.5 20.523 3.477 13.5 2.247 8.614a7.543 7.543 0 0 1 .642-5.476 2.108 2.108 0 0 1 3.359-.522l2.244 2.244a2.108 2.108 0 0 1 .374 2.478l-.932 1.864a1.054 1.054 0 0 0 .203 1.216l3.434 3.434a1.054 1.054 0 0 0 1.216.203l1.864-.932a2.108 2.108 0 0 1 2.478.374l2.257 2.257Z" />
    </svg>
  );
}

/**
 * Cụm nút nổi góc dưới phải:
 * - Zalo & Gọi điện thoại: hiển thị kể cả khi chưa đăng nhập (ẩn ở trang đăng nhập).
 * - Chatbox AI AutoCare: chỉ hiển thị khi đã đăng nhập (ẩn ở /login và /ai/assistant).
 */
export default function FloatingChatWidget() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const user = useAuthUser();

  useEffect(() => {
    if (!user) {
      setOpen(false);
    }
  }, [user]);

  const isLoginPage = pathname === "/login" || pathname.startsWith("/login/");
  if (isLoginPage) {
    return null;
  }

  const showAiChat = Boolean(user) && pathname !== "/ai/assistant";

  return (
    <>
      {showAiChat && open && (
        <div
          role="dialog"
          aria-label="Trợ lý AI AutoCare"
          className="fixed bottom-24 right-4 sm:bottom-5 sm:right-24 z-50 w-[400px] max-w-[calc(100vw-2rem)] h-[580px] max-h-[calc(100vh-7.5rem)] rounded-2xl shadow-2xl border border-ink/12 bg-white overflow-hidden"
        >
          <ChatAssistant variant="widget" onClose={() => setOpen(false)} />
        </div>
      )}

      <div className="fixed bottom-5 right-5 z-50 flex flex-col items-center gap-4">
        {/* Nút Zalo to + hiệu ứng rung & vòng sóng */}
        <a
          href={GARAGE.zaloUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Nhắn tin qua Zalo"
          title="Chat qua Zalo"
          className="relative w-14 h-14 flex items-center justify-center group"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-[#0068FF]/25 contact-halo"
          />
          <span
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-full bg-[#0068FF]/15 border border-[#0068FF]/20"
          />
          <span className="relative w-14 h-14 rounded-full bg-gradient-to-br from-[#2AA4FF] to-[#0068FF] text-white shadow-lg group-hover:scale-105 active:scale-95 transition-transform flex items-center justify-center">
            <span className="contact-shake flex items-center justify-center">
              <IconZaloBubble size={34} />
            </span>
          </span>
        </a>

        {/* Nút gọi điện thoại đỏ to + hiệu ứng rung & vòng sóng */}
        <a
          href={GARAGE.telHref}
          aria-label={`Gọi điện ${GARAGE.phone}`}
          title={`Gọi ngay: ${GARAGE.phone}`}
          className="relative w-14 h-14 flex items-center justify-center group"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-[#EE1D23]/25 contact-halo"
          />
          <span
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-full bg-[#EE1D23]/15 border border-[#EE1D23]/20"
          />
          <span className="relative w-14 h-14 rounded-full bg-[#EE1D23] text-white shadow-lg group-hover:scale-105 active:scale-95 transition-transform flex items-center justify-center">
            <span className="contact-shake flex items-center justify-center">
              <IconSolidPhone size={26} />
            </span>
          </span>
        </a>

        {/* Nút Chatbox AI (chỉ hiển thị khi đã đăng nhập) */}
        {showAiChat && (
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            aria-label={open ? "Đóng trợ lý AI" : "Mở trợ lý AI AutoCare"}
            title="Chatbox Trợ lý AI AutoCare"
            className="relative w-14 h-14 rounded-full bg-primary text-white shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 transition-all flex items-center justify-center ring-4 ring-primary/15"
          >
            {open ? <IconClose size={22} /> : <IconAiChatbox size={26} />}
            {!open && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-accent text-primary text-[10px] font-extrabold leading-none shadow-sm border border-white">
                AI
              </span>
            )}
          </button>
        )}
      </div>
    </>
  );
}
