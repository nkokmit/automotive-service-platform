import { useState } from "react";
import { useLocation } from "react-router-dom";
import { IconChat, IconClose } from "../../components/icons";
import ChatAssistant from "./ChatAssistant";

/**
 * Icon chat AI nhỏ gắn cố định góc dưới phải của toàn bộ trang web.
 * - Giữ nguyên vị trí cố định (`fixed bottom-5 right-5 z-50`) khi cuộn hoặc chuyển trang.
 * - Tự ẩn khi người dùng đang mở trang toàn màn hình `/ai/assistant`.
 */
export default function FloatingChatWidget() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  if (pathname === "/ai/assistant") {
    return null;
  }

  return (
    <>
      {open && (
        <div
          role="dialog"
          aria-label="Trợ lý AI AutoCare"
          className="fixed bottom-[5.5rem] right-5 z-50 w-[400px] max-w-[calc(100vw-2rem)] h-[580px] max-h-[calc(100vh-7.5rem)] rounded-2xl shadow-2xl border border-ink/12 bg-white overflow-hidden"
        >
          <ChatAssistant variant="widget" onClose={() => setOpen(false)} />
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? "Đóng trợ lý AI" : "Mở trợ lý AI AutoCare"}
        title="Trợ lý AI AutoCare"
        className="fixed bottom-5 right-5 z-50 w-14 h-14 rounded-full bg-primary text-white shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 transition-all flex items-center justify-center ring-4 ring-primary/15"
      >
        {open ? <IconClose size={22} /> : <IconChat size={24} />}
      </button>
    </>
  );
}
