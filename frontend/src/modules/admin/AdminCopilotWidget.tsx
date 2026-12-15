import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  IconArrowRight,
  IconBolt,
  IconChart,
  IconCheck,
  IconClose,
  IconPackage,
  IconRefresh,
  IconSend,
  IconShield,
  IconSparkles,
  IconWarning,
} from "../../components/icons";
import {
  adminAgentApi,
  type AdminPendingAction,
} from "../../api/endpoints/ai";
import { getTokenAuthorities, TOKEN_EVENT } from "../../api/session";
import { useAuth } from "../../data/authStore";
import { useToast } from "../../components/Toast";

interface CopilotMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  isError?: boolean;
  retryPrompt?: string;
  toolCalls?: string[];
  pendingActions?: AdminPendingAction[];
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const WELCOME_TEXT =
  "Xin chào! Tôi là **Trợ lý Điều hành AI** dành riêng cho **Admin & Quản lý**. Tôi hỗ trợ tổng hợp nhanh số liệu xưởng, cảnh báo lịch trễ/phiếu nghẽn/tồn kho thấp và đề xuất thao tác có xác nhận.";

function renderInlineSegments(text: string): React.ReactNode[] {
  // Parse markdown links [label](/admin/...), **bold**, and `code`
  const tokenRegex = /(\[[^\]]+\]\(\/[^)]+\)|\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    const linkMatch = /^\[([^\]]+)\]\((\/[^)]+)\)$/.exec(part);
    if (linkMatch) {
      return (
        <Link
          key={idx}
          to={linkMatch[2]}
          className="text-primary font-semibold underline hover:text-primary/80"
        >
          {linkMatch[1]}
        </Link>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-ink/8 text-[11px] font-mono text-ink"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedCopilotContent({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }
        if (line.startsWith("### ")) {
          return (
            <div key={idx} className="font-bold text-ink text-sm pt-1">
              {renderInlineSegments(line.slice(4))}
            </div>
          );
        }
        if (line.startsWith("- ") || line.startsWith("• ")) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="text-primary mt-0.5">•</span>
              <span className="flex-1">{renderInlineSegments(line.slice(2))}</span>
            </div>
          );
        }
        if (/^\s+[•◦]\s+/.test(line)) {
          const cleaned = line.replace(/^\s+[•◦]\s+/, "");
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-4 text-xs text-ink-light">
              <span className="text-ink-muted">◦</span>
              <span className="flex-1">{renderInlineSegments(cleaned)}</span>
            </div>
          );
        }
        return <div key={idx}>{renderInlineSegments(line)}</div>;
      })}
    </div>
  );
}

const TOOL_LABELS: Record<string, string> = {
  get_workshop_briefing: "Tổng hợp toàn xưởng",
  query_revenue_and_receivables: "Thống kê doanh thu & công nợ",
  lookup_workshop_progress: "Tra cứu tiến độ xe/phiếu",
  detect_operational_bottlenecks: "Quét cảnh báo tắc nghẽn",
  check_low_stock_alerts: "Kiểm tra tồn kho tối thiểu",
  propose_technician_assignment: "Đề xuất phân công thợ",
  propose_draft_purchase_order: "Đề xuất đơn nhập nháp",
  propose_draft_news_article: "Soạn bài tin tức nháp",
};

export default function AdminCopilotWidget() {
  const { user } = useAuth();
  const toast = useToast();

  // Subscribe to token changes so RBAC gate updates immediately on login/refresh/logout
  const [authorities, setAuthorities] = useState<string[]>(() => getTokenAuthorities());
  useEffect(() => {
    const sync = () => setAuthorities(getTokenAuthorities());
    window.addEventListener(TOKEN_EVENT, sync);
    return () => window.removeEventListener(TOKEN_EVENT, sync);
  }, []);

  const authSet = useMemo(() => new Set(authorities), [authorities]);
  const canUseAdminCopilot =
    authSet.has("ROLE_ADMIN") || authSet.has("ROLE_MANAGER");

  const storageKey = useMemo(
    () => `autocare_admin_copilot_v1:${user?.id ?? "guest"}`,
    [user?.id],
  );

  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => makeUuid());
  const [messages, setMessages] = useState<CopilotMsg[]>([
    { id: "welcome", role: "assistant", content: WELCOME_TEXT },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);

  // Hydrate per-user session history when user switches or mounts
  useEffect(() => {
    if (!canUseAdminCopilot) return;
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          sessionId?: string;
          messages?: CopilotMsg[];
        };
        if (parsed.sessionId) setSessionId(parsed.sessionId);
        if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
          setMessages(parsed.messages);
          return;
        }
      }
    } catch {
      /* ignore sessionStorage errors */
    }
    setSessionId(makeUuid());
    setMessages([{ id: "welcome", role: "assistant", content: WELCOME_TEXT }]);
  }, [storageKey, canUseAdminCopilot]);

  // Persist per-user session history
  useEffect(() => {
    if (!canUseAdminCopilot) return;
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ sessionId, messages }),
      );
    } catch {
      /* ignore quota error */
    }
  }, [storageKey, sessionId, messages, canUseAdminCopilot]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, open]);

  const quickPrompts = useMemo(() => {
    const items: Array<{ label: string; prompt: string; icon: React.ReactNode }> = [
      {
        label: "Tổng hợp hôm nay",
        prompt: "Tổng hợp nhanh tình hình xưởng hôm nay có gì cần xử lý?",
        icon: <IconBolt size={13} />,
      },
      {
        label: "Cảnh báo tắc nghẽn",
        prompt: "Kiểm tra các lịch hẹn sắp trễ chưa check-in và phiếu sửa chữa đang bị nghẽn.",
        icon: <IconWarning size={13} />,
      },
    ];
    if (authSet.has("INVOICE_READ")) {
      items.push({
        label: "Doanh thu & công nợ",
        prompt: "Thống kê doanh thu 30 ngày qua và liệt kê các hóa đơn chưa thanh toán đủ.",
        icon: <IconChart size={13} />,
      });
    }
    if (authSet.has("PART_READ")) {
      items.push({
        label: "Cảnh báo tồn kho",
        prompt: "Kiểm tra phụ tùng nào dưới mức tồn kho tối thiểu cần nhập thêm.",
        icon: <IconPackage size={13} />,
      });
    }
    return items;
  }, [authSet]);

  const sendMessage = useCallback(
    async (
      overrideText?: string,
      opts?: { isRetry?: boolean; replaceErrorId?: string },
    ) => {
      const text = (overrideText ?? input).trim();
      if (!text || loading) return;

      if (opts?.isRetry && opts.replaceErrorId) {
        setMessages((prev) =>
          prev.filter((m) => m.id !== opts.replaceErrorId),
        );
      } else {
        const userMsg: CopilotMsg = {
          id: makeUuid(),
          role: "user",
          content: text,
        };
        setMessages((prev) => [...prev, userMsg]);
        if (!overrideText) setInput("");
      }
      setLoading(true);

      try {
        const res = await adminAgentApi.send({
          message: text,
          session_id: sessionId,
        });
        setSessionId(res.session_id);
        setMessages((prev) => [
          ...prev,
          {
            id: makeUuid(),
            role: "assistant",
            content: res.response,
            toolCalls: res.tool_calls,
            pendingActions: res.pending_actions,
          },
        ]);
      } catch (err) {
        const errMsg =
          err instanceof Error
            ? err.message
            : "Không kết nối được Trợ lý Điều hành AI.";
        setMessages((prev) => [
          ...prev,
          {
            id: makeUuid(),
            role: "assistant",
            isError: true,
            retryPrompt: text,
            content: `⚠️ Không thể xử lý yêu cầu: **${errMsg}**`,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [input, loading, sessionId],
  );

  const updateActionInMessages = (
    actionId: string,
    nextStatus: "EXECUTED" | "CANCELLED",
    execMsg?: string,
    nextLink?: string | null,
  ) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (!m.pendingActions?.length) return m;
        return {
          ...m,
          pendingActions: m.pendingActions.map((a) =>
            a.action_id === actionId
              ? {
                  ...a,
                  status: nextStatus,
                  execution_message: execMsg,
                  target_link: nextLink || a.target_link,
                }
              : a,
          ),
        };
      }),
    );
  };

  const handleConfirmAction = async (action: AdminPendingAction) => {
    if (busyActionId) return;
    setBusyActionId(action.action_id);
    try {
      const res = await adminAgentApi.executeAction(action.action_id);
      updateActionInMessages(
        action.action_id,
        "EXECUTED",
        res.message,
        res.target_link,
      );
      toast.success("Đã thực thi thao tác điều hành thành công");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Thực thi thất bại";
      toast.error(msg);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCancelAction = async (action: AdminPendingAction) => {
    if (busyActionId) return;
    setBusyActionId(action.action_id);
    try {
      const res = await adminAgentApi.cancelAction(action.action_id);
      updateActionInMessages(action.action_id, "CANCELLED", res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Không thể huỷ thao tác";
      toast.error(msg);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleReset = async () => {
    if (loading) return;
    const oldSession = sessionId;
    const nextSession = makeUuid();
    setSessionId(nextSession);
    setMessages([{ id: "welcome", role: "assistant", content: WELCOME_TEXT }]);
    try {
      sessionStorage.removeItem(storageKey);
      await adminAgentApi.resetSession(oldSession);
    } catch {
      /* ignore reset network error */
    }
  };

  // Defence-in-depth trên UI: ẩn hoàn toàn nếu không phải ADMIN hoặc MANAGER
  if (!canUseAdminCopilot) {
    return null;
  }

  const roleBadge = authSet.has("ROLE_ADMIN") ? "ADMIN" : "MANAGER";

  return (
    <>
      {open && (
        <div
          role="dialog"
          aria-label="Trợ lý Điều hành AI"
          className="fixed bottom-[5.25rem] right-5 z-40 w-[420px] max-w-[calc(100vw-2rem)] h-[600px] max-h-[calc(100vh-6.5rem)] rounded-2xl shadow-2xl border border-ink/12 bg-white flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-gradient-to-r from-ink to-slate-800 text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-primary/90 text-white flex items-center justify-center shrink-0">
                <IconSparkles size={17} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-sm truncate">
                    Trợ lý Điều hành AI
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white/15 text-emerald-300">
                    {roleBadge}
                  </span>
                </div>
                <div className="text-[11px] text-white/70 truncate">
                  Số liệu thực · Cảnh báo nghẽn · Duyệt lệnh 2 bước
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 1 && (
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={loading}
                  title="Làm mới phiên chat"
                  className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <IconRefresh size={15} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng khung chat"
                className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors"
              >
                <IconClose size={17} />
              </button>
            </div>
          </div>

          {/* Quick prompts bar */}
          <div className="px-3 py-2 bg-bgsoft/70 border-b border-ink/8 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {quickPrompts.map((qp) => (
              <button
                key={qp.label}
                type="button"
                disabled={loading}
                onClick={() => void sendMessage(qp.prompt)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-ink/12 text-xs font-medium text-ink hover:border-primary hover:text-primary transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <span className="text-primary">{qp.icon}</span>
                <span>{qp.label}</span>
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50/50">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={
                    m.role === "user"
                      ? "max-w-[85%] rounded-2xl rounded-br-sm px-3.5 py-2.5 bg-primary text-white text-[13px] leading-relaxed shadow-sm"
                      : "max-w-[94%] rounded-2xl rounded-bl-sm px-3.5 py-2.5 bg-white border border-ink/10 text-ink shadow-sm"
                  }
                >
                  {m.role === "user" ? (
                    <span>{m.content}</span>
                  ) : (
                    <>
                      {m.toolCalls && m.toolCalls.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-2 pb-1.5 border-b border-ink/8">
                          {m.toolCalls.map((tc) => (
                            <span
                              key={tc}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-semibold"
                            >
                              <IconShield size={10} />
                              {TOOL_LABELS[tc] ?? tc}
                            </span>
                          ))}
                        </div>
                      )}
                      <FormattedCopilotContent content={m.content} />
                      {m.isError && m.retryPrompt && (
                        <div className="mt-2.5 pt-2 border-t border-red-200/70 flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() =>
                              void sendMessage(m.retryPrompt, {
                                isRetry: true,
                                replaceErrorId: m.id,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary text-white text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
                          >
                            <IconRefresh size={12} />
                            <span>Thử gửi lại</span>
                          </button>
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => setInput(m.retryPrompt ?? "")}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-bgsoft border border-ink/15 text-ink text-[11px] font-medium hover:border-primary hover:text-primary disabled:opacity-50 transition-colors"
                          >
                            Sửa prompt
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Human-in-the-loop Confirmation Cards */}
                {m.pendingActions && m.pendingActions.length > 0 && (
                  <div className="w-[94%] mt-2 space-y-2">
                    {m.pendingActions.map((act) => {
                      const isBusy = busyActionId === act.action_id;
                      return (
                        <div
                          key={act.action_id}
                          className="rounded-xl border border-amber-300 bg-amber-50/70 p-3 shadow-sm text-xs"
                        >
                          <div className="flex items-start justify-between gap-2 mb-1">
                            <span className="font-bold text-ink text-[13px]">
                              {act.title}
                            </span>
                            <span
                              className={[
                                "px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0",
                                act.status === "EXECUTED"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : act.status === "CANCELLED"
                                    ? "bg-ink/10 text-ink-muted"
                                    : "bg-amber-200/80 text-amber-900",
                              ].join(" ")}
                            >
                              {act.status === "EXECUTED"
                                ? "ĐÃ THỰC HIỆN"
                                : act.status === "CANCELLED"
                                  ? "ĐÃ HUỶ"
                                  : "CHỜ XÁC NHẬN"}
                            </span>
                          </div>

                          <p className="text-ink-light mb-2">{act.summary}</p>

                          {act.details.length > 0 && (
                            <ul className="space-y-1 bg-white/80 rounded-lg p-2 border border-amber-200/80 mb-2.5 text-[11px] text-ink">
                              {act.details.map((d, i) => (
                                <li key={i} className="truncate" title={d}>
                                  • {d}
                                </li>
                              ))}
                            </ul>
                          )}

                          {act.status === "PENDING" && (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleConfirmAction(act)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white font-semibold hover:bg-primary-hover transition-colors disabled:opacity-50"
                              >
                                <IconCheck size={14} />
                                <span>
                                  {isBusy ? "Đang xử lý..." : "Xác nhận thực hiện"}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleCancelAction(act)}
                                className="px-3 py-1.5 rounded-lg border border-ink/15 bg-white text-ink-light font-medium hover:bg-bgsoft transition-colors disabled:opacity-50"
                              >
                                Huỷ
                              </button>
                            </div>
                          )}

                          {act.status === "EXECUTED" && (
                            <div className="space-y-1.5 pt-1 border-t border-emerald-200">
                              {act.execution_message && (
                                <div className="text-emerald-800">
                                  <FormattedCopilotContent
                                    content={act.execution_message}
                                  />
                                </div>
                              )}
                              <Link
                                to={act.target_link}
                                className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
                              >
                                <span>Mở trang quản lý</span>
                                <IconArrowRight size={12} />
                              </Link>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-ink-muted px-2 py-1">
                <span className="w-2 h-2 rounded-full bg-primary animate-ping" />
                <span>Đang truy vấn dữ liệu vận hành...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="p-2.5 bg-white border-t border-ink/10 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
              placeholder="Hỏi số liệu xưởng, biển số xe, đề xuất phân công..."
              className="flex-1 h-9 px-3 rounded-xl border border-ink/15 bg-bgsoft/50 text-xs outline-none focus:border-primary focus:bg-white transition-colors"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              aria-label="Gửi"
              className="w-9 h-9 rounded-xl bg-primary text-white flex items-center justify-center hover:bg-primary-hover transition-colors disabled:opacity-40 shrink-0"
            >
              <IconSend size={15} />
            </button>
          </form>
        </div>
      )}

      {/* Compact Floating Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? "Đóng Trợ lý Điều hành AI" : "Mở Trợ lý Điều hành AI"}
        title="Trợ lý Điều hành AI (Admin & Manager)"
        className="fixed bottom-5 right-5 z-40 h-12 px-4 rounded-full bg-ink text-white shadow-lg hover:shadow-xl hover:bg-slate-800 active:scale-95 transition-all flex items-center gap-2 ring-4 ring-ink/10"
      >
        {open ? (
          <IconClose size={18} />
        ) : (
          <>
            <IconSparkles size={17} className="text-amber-300" />
            <span className="text-xs font-bold tracking-wide">AI Điều hành</span>
          </>
        )}
      </button>
    </>
  );
}
