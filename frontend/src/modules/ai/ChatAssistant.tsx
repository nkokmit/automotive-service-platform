import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  IconChat,
  IconSend,
  IconSparkles,
  IconUser,
  IconArrowRight,
  IconWarning,
  IconCamera,
  IconClose,
  IconCheck,
  IconWrench,
  IconCar,
  IconRefresh,
} from "../../components/icons";
import Button from "../../components/Button";
import Card from "../../components/Card";
import Badge from "../../components/Badge";
import { chatSuggestions } from "../../data/mock";
import { agentApi } from "../../api/endpoints/ai";
import { normalizeAiLink } from "../../utils/links";
import InlineBookingForm, {
  type ServiceQuoteOverride,
} from "./InlineBookingForm";
import {
  buildShortRepairNoteFromReport,
  buildSymptomSummaryFromReport,
  extractReportImagesBase64,
  extractVehicleFromPrompt,
  isUuid,
  resolveDbRecommendedServices,
  VEHICLE_BRAND_LIST,
  VEHICLE_BRAND_MODELS,
} from "../../utils/damagePricing";
import type {
  ChatRequest,
  ChatSource,
  DetectionResponse,
  Severity,
} from "../../api/endpoints/ai";
import type { BookingResponse } from "../../api/types";

type Tone = "primary" | "warning" | "accent" | "default";

const severityTone: Record<Severity, Tone> = {
  low: "primary",
  medium: "warning",
  high: "accent",
};

const CLASS_LABEL_VI: Record<string, string> = {
  dent: "Móp méo thân vỏ (Dent)",
  scratch: "Trầy xước sơn (Scratch)",
  crack: "Nứt vỡ thân vỏ / cản (Crack)",
  "glass shatter": "Nứt / Vỡ kính xe (Glass Shatter)",
  "lamp broken": "Vỡ / Hư hỏng cụm đèn (Lamp Broken)",
  "tire flat": "Xẹp lốp / Hư hỏng lốp (Tire Flat)",
  glass_damage: "Vỡ kính (Glass)",
  lamp_damage: "Hư đèn (Lamp)",
  tire_damage: "Hư lốp (Tire)",
  rust: "Rỉ sét (Rust)",
  deformation: "Biến dạng khung (Deformation)",
};

const CLASS_COLOR_HEX: Record<string, string> = {
  dent: "#f59e0b",
  scratch: "#eab308",
  crack: "#ec4899",
  "glass shatter": "#06b6d4",
  "lamp broken": "#3b82f6",
  "tire flat": "#ef4444",
  glass_damage: "#06b6d4",
  lamp_damage: "#8b5cf6",
  tire_damage: "#22c55e",
};

function labelVi(className: string, apiLabelVi?: string): string {
  if (apiLabelVi && apiLabelVi.trim()) return apiLabelVi;
  return CLASS_LABEL_VI[className] ?? className;
}

function classColor(className: string): string {
  return CLASS_COLOR_HEX[className] ?? "#0284c7";
}

function formatVND(amount?: number): string {
  if (amount === undefined || amount === null) return "Đang cập nhật";
  return `${amount.toLocaleString("vi-VN")} VNĐ`;
}

function overallTone(severity: DetectionResponse["overall_severity"]): Tone {
  switch (severity) {
    case "critical":
    case "high":
      return "accent";
    case "medium":
      return "warning";
    case "low":
      return "primary";
    case "none":
    default:
      return "default";
  }
}

interface RetryPayload {
  rawText: string;
  effectiveMessage: string;
  effectiveBrand?: string;
  effectiveSegment?: string;
  imagesBase64: string[];
  previews: string[];
}

interface Msg {
  role: "user" | "assistant";
  content: string;
  isError?: boolean;
  retryPayload?: RetryPayload;
  imagePreviewUrl?: string;
  imagePreviewUrls?: string[];
  damageReport?: DetectionResponse | null;
  sources?: ChatSource[];
  showBookingForm?: boolean;
  bookingFormNote?: string;
  bookingFormServiceIds?: string[];
  bookingFormVehicleBrand?: string;
  bookingFormPriceOverrides?: Record<string, ServiceQuoteOverride>;
  bookingFormSymptomSummary?: string;
  bookingFormSymptomQuery?: string;
  bookingFormDamageImageBase64?: string;
  bookingFormDamageImagesBase64?: string[];
  bookedResult?: BookingResponse | null;
}

const BOOKING_INTENT_RE =
  /(đặt\s*lịch|dat\s*lich|lịch\s*hẹn|lich\s*hen|lịch\s*trống|lich\s*trong|hẹn\s*lịch|hen\s*lich|đặt\s*hẹn|book\s*lịch|booking)/i;

function shouldShowBookingForm(userMessage: string, toolCalls: string[] = []): boolean {
  if (toolCalls.includes("create_booking")) {
    return false;
  }
  if (
    toolCalls.includes("check_slots") ||
    toolCalls.includes("list_garage_services")
  ) {
    return true;
  }
  return BOOKING_INTENT_RE.test(userMessage);
}

/**
 * Thu thập toàn bộ mô tả triệu chứng của khách từ các lượt trao đổi trước đó
 * (tính từ sau lần đặt lịch gần nhất trong phiên chat) để không bỏ sót triệu chứng
 * đã nêu ban đầu (VD: khách hỏi về ắc quy trước rồi mới gửi ảnh và bấm đặt lịch).
 */
function collectConversationSymptomContext(
  msgs: Msg[],
  extraText?: string,
): { symptomQuery?: string; customerSymptomLines?: string } {
  // Tìm mốc đặt lịch gần nhất để chỉ lấy ngữ cảnh của yêu cầu hiện tại
  let startIdx = 0;
  for (let idx = msgs.length - 1; idx >= 0; idx--) {
    if (msgs[idx]?.bookedResult) {
      startIdx = idx + 1;
      break;
    }
  }

  const rawUserTexts = msgs
    .slice(startIdx)
    .filter((m) => m.role === "user")
    .map((m) => m.content);
  if (extraText && extraText.trim()) {
    rawUserTexts.push(extraText.trim());
  }

  const cleanedNotes: string[] = [];
  const allForMatching: string[] = [];

  for (const t of rawUserTexts) {
    const cleaned = t
      .replace(/\[Dòng xe:[^\]]*\]/gi, "")
      .replace(/^📷\s*/u, "")
      .trim();
    if (!cleaned) continue;
    allForMatching.push(cleaned);

    const lower = cleaned.toLowerCase();
    const isGenericImage =
      lower.includes("kiểm tra tình trạng xe trong ảnh này giúp tôi") ||
      lower === DEFAULT_IMAGE_QUESTION.toLowerCase();
    const isPureBookingCmd =
      cleaned.length < 36 &&
      BOOKING_INTENT_RE.test(cleaned) &&
      !/(lỗi|kêu|rung|giật|móp|xước|lốp|ắc\s*quy|ac\s*quy|phanh|điều\s*hòa|đèn|kính|chảy\s*dầu|khó\s*nổ|hộp\s*số|gầm)/i.test(
        cleaned,
      );

    if (!isGenericImage && !isPureBookingCmd && !cleanedNotes.includes(cleaned)) {
      cleanedNotes.push(cleaned);
    }
  }

  const symptomQuery = allForMatching.join(" ").trim() || undefined;
  const customerSymptomLines =
    cleanedNotes.length > 0
      ? `[Khách mô tả trong chat]:\n${cleanedNotes.map((line) => `- ${line}`).join("\n")}`
      : undefined;

  return { symptomQuery, customerSymptomLines };
}

function randomUUID(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1400;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = maxDim / Math.max(width, height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height);
            const compressed = canvas.toDataURL("image/jpeg", 0.88);
            const commaIdx = compressed.indexOf(",");
            resolve(commaIdx >= 0 ? compressed.slice(commaIdx + 1) : compressed);
            return;
          }
        } catch {
          // Fallback to original dataUrl if canvas fails
        }
        const commaIdx = dataUrl.indexOf(",");
        resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl);
      };
      img.onerror = () => {
        const commaIdx = dataUrl.indexOf(",");
        resolve(commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl);
      };
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error("Không thể đọc file ảnh."));
    reader.readAsDataURL(file);
  });
}

const CHAT_STORAGE_KEY = "autocare_ai_chat_state_v1";

function loadInitialSessionId(): string {
  try {
    const raw = sessionStorage.getItem(CHAT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { sessionId?: string };
      if (parsed?.sessionId) return parsed.sessionId;
    }
  } catch {
    /* ignore storage errors */
  }
  return randomUUID();
}

let sessionId: string = loadInitialSessionId();
let cachedMessages: Msg[] | null = null;

const DEFAULT_IMAGE_QUESTION =
  "Kiểm tra tình trạng xe trong ảnh này giúp tôi: có hư hỏng gì không, mức độ ra sao và chi phí sửa chữa dự kiến.";

/** Các nhóm năng lực chính của trợ lý - hiển thị ở màn hình chào. */
const CAPABILITIES: Array<{ icon: React.ReactNode; title: string; desc: string; ask: string }> = [
  {
    icon: <IconWrench size={16} />,
    title: "Bảo dưỡng & chăm sóc xe",
    desc: "Lịch bảo dưỡng, dầu nhớt, lốp, ắc quy, điều hoà…",
    ask: "Xe chạy 40.000 km thì cần bảo dưỡng những hạng mục gì?",
  },
  {
    icon: <IconCar size={16} />,
    title: "Tra cứu xe & lịch sử dịch vụ",
    desc: "Theo biển số hoặc số điện thoại khách hàng",
    ask: "Tra cứu lịch sử bảo dưỡng của xe biển số 51H-123.45",
  },
  {
    icon: <IconSparkles size={16} />,
    title: "Tư vấn linh kiện thay thế",
    desc: "Gợi ý phụ tùng phù hợp với tình trạng xe",
    ask: "Xe của tôi nên thay bộ lọc dầu loại nào?",
  },
  {
    icon: <IconCamera size={16} />,
    title: "Kiểm tra hư hỏng qua ảnh",
    desc: "Gửi ảnh xe để nhận đánh giá và chi phí sửa chữa",
    ask: "",
  },
];

const WELCOME_MESSAGE =
  "Xin chào! Tôi là **trợ lý AI của AutoCare Workshop**. Tôi có thể giúp bạn giải đáp kiến thức về xe, hướng dẫn bảo dưỡng – chăm sóc xe, tra cứu thông tin và lịch sử dịch vụ của xe, tư vấn linh kiện thay thế, đặt lịch tại xưởng, hoặc kiểm tra hư hỏng khi bạn gửi ảnh xe. Bạn cần hỗ trợ gì hôm nay?";

function createDefaultMessages(): Msg[] {
  return [{ role: "assistant", content: WELCOME_MESSAGE }];
}

function loadInitialMessages(): Msg[] {
  if (cachedMessages && cachedMessages.length > 0) {
    return cachedMessages;
  }
  try {
    const raw = sessionStorage.getItem(CHAT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { messages?: Msg[] };
      if (Array.isArray(parsed?.messages) && parsed.messages.length > 0) {
        cachedMessages = parsed.messages;
        return parsed.messages;
      }
    }
  } catch {
    /* ignore storage errors */
  }
  return createDefaultMessages();
}

function persistChatState(sid: string, msgs: Msg[]) {
  cachedMessages = msgs;
  try {
    sessionStorage.setItem(
      CHAT_STORAGE_KEY,
      JSON.stringify({ sessionId: sid, messages: msgs }),
    );
  } catch {
    // Nếu ảnh base64 trong damageReport vượt quota sessionStorage, lưu bản lược bỏ ảnh lớn
    try {
      const compact = msgs.map((m) => ({
        ...m,
        imagePreviewUrl: m.imagePreviewUrl?.startsWith("blob:")
          ? undefined
          : m.imagePreviewUrl,
        imagePreviewUrls: m.imagePreviewUrls?.filter(
          (u) => !u.startsWith("blob:"),
        ),
        damageReport: m.damageReport
          ? {
              ...m.damageReport,
              annotated_image_base64: undefined,
              image_results: m.damageReport.image_results?.map((ir) => ({
                ...ir,
                annotated_image_base64: undefined,
              })),
            }
          : m.damageReport,
        retryPayload: m.retryPayload
          ? {
              ...m.retryPayload,
              imagesBase64: [],
              previews: m.retryPayload.previews.filter(
                (u) => !u.startsWith("blob:"),
              ),
            }
          : undefined,
      }));
      sessionStorage.setItem(
        CHAT_STORAGE_KEY,
        JSON.stringify({ sessionId: sid, messages: compact }),
      );
    } catch {
      /* ignore quota error; cachedMessages vẫn giữ trong SPA */
    }
  }
}

export interface ChatAssistantProps {
  variant?: "page" | "widget";
  onClose?: () => void;
}

export default function ChatAssistant({
  variant = "page",
  onClose,
}: ChatAssistantProps = {}) {
  const isWidget = variant === "widget";
  const [messages, setMessages] = useState<Msg[]>(() => loadInitialMessages());
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [typingWithImage, setTypingWithImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<
    Array<{ file: File; previewUrl: string }>
  >([]);
  const attachedFiles = attachments.map((a) => a.file);
  const attachedPreviews = attachments.map((a) => a.previewUrl);
  const [vehicleBrandInput, setVehicleBrandInput] = useState<string>("");
  const [vehicleModelInput, setVehicleModelInput] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasMountedRef = useRef(false);

  useEffect(() => {
    persistChatState(sessionId, messages);
  }, [messages]);

  const resetChat = () => {
    sessionId = randomUUID();
    const fresh = createDefaultMessages();
    cachedMessages = fresh;
    try {
      sessionStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setMessages(fresh);
    setError(null);
    attachments.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    setAttachments([]);
  };

  // Khi mở trang toàn màn hình `/ai/assistant`, luôn đặt cửa sổ trình duyệt ở đầu trang
  // để tránh giữ lại vị trí cuộn cũ từ trang trước khiến giao diện bị kéo xuống footer.
  useEffect(() => {
    if (!isWidget) {
      window.scrollTo({ top: 0, left: 0 });
    }
  }, [isWidget]);

  // Chỉ cuộn BÊN TRONG khung tin nhắn - tuyệt đối không dùng scrollIntoView()
  // để tránh kéo cả trang web xuống dưới mỗi lần mở tab chat.
  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      container.scrollTop = container.scrollHeight;
      return;
    }
    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  const MAX_ATTACHED_IMAGES = 5;

  const addImageFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;

    const validFiles: File[] = [];
    for (const file of incoming) {
      if (!file.type.startsWith("image/")) {
        setError("Vui lòng chỉ chọn file ảnh (JPG, PNG, WEBP).");
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        setError("Mỗi ảnh có kích thước tối đa là 10MB.");
        continue;
      }
      validFiles.push(file);
    }
    if (validFiles.length === 0) return;

    const remaining = MAX_ATTACHED_IMAGES - attachments.length;
    if (remaining <= 0) {
      setError(`Tối đa gửi ${MAX_ATTACHED_IMAGES} ảnh trong một lần phân tích.`);
      return;
    }

    const accepted = validFiles.slice(0, remaining);
    if (validFiles.length > remaining) {
      setError(`Đã chọn tối đa ${MAX_ATTACHED_IMAGES} ảnh trong một lần gửi.`);
    } else {
      setError(null);
    }

    const newItems = accepted.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setAttachments((prev) => [...prev, ...newItems].slice(0, MAX_ATTACHED_IMAGES));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addImageFiles(e.target.files);
    }
    e.target.value = "";
  };

  const removeAttachmentAt = (idx: number) => {
    const target = attachments[idx];
    if (target) URL.revokeObjectURL(target.previewUrl);
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  };

  const clearAttachment = () => {
    attachments.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    setAttachments([]);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pasted: File[] = [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) pasted.push(file);
      }
    }
    if (pasted.length > 0) {
      e.preventDefault();
      addImageFiles(pasted);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addImageFiles(e.dataTransfer.files);
    }
  };

  const executeAgentRequest = async (
    retryData: RetryPayload,
    replaceErrorIndex?: number,
  ) => {
    if (replaceErrorIndex !== undefined) {
      setMessages((m) => m.filter((_, idx) => idx !== replaceErrorIndex));
    }
    setError(null);
    setTypingWithImage(retryData.imagesBase64.length > 0);
    setTyping(true);

    try {
      const {
        rawText,
        effectiveMessage,
        effectiveBrand,
        effectiveSegment,
        imagesBase64,
        previews: currentPreviews,
      } = retryData;

      const payload: ChatRequest = {
        message: effectiveMessage,
        session_id: sessionId,
        ...(imagesBase64.length === 1
          ? { image_base64: imagesBase64[0] }
          : imagesBase64.length > 1
            ? { images_base64: imagesBase64, image_base64: imagesBase64[0] }
            : {}),
        ...(effectiveBrand ? { vehicle_brand: effectiveBrand } : {}),
        ...(effectiveSegment ? { vehicle_segment: effectiveSegment } : {}),
      };

      const res = await agentApi.send(payload);
      sessionId = res.session_id;
      const showForm = shouldShowBookingForm(effectiveMessage, res.tool_calls);

      // Chỉ gán sẵn thông tin khi có sẵn (dòng xe từ prompt / báo cáo AI gần nhất, dịch vụ từ phân tích AI)
      let prefillServiceIds: string[] | undefined;
      let prefillVehicleBrand: string | undefined;
      let prefillPriceOverrides: Record<string, ServiceQuoteOverride> | undefined;
      let prefillSymptomSummary: string | undefined;
      let prefillSymptomQuery: string | undefined;
      let prefillDamageImageBase64: string | undefined;
      let prefillDamageImagesBase64: string[] | undefined;
      let prefillNote: string | undefined =
        buildShortRepairNoteFromReport(res.damage_report) || undefined;

      if (showForm) {
        // Gom toàn bộ triệu chứng khách đã trao đổi trong phiên chat (VD: ắc quy ở lượt đầu + ảnh ở lượt sau)
        const { symptomQuery, customerSymptomLines } =
          collectConversationSymptomContext(messages, rawText);
        prefillSymptomQuery = symptomQuery;
        const promptVehicle = extractVehicleFromPrompt(rawText);
        // Tìm báo cáo hư hỏng gần nhất chưa đặt lịch (ưu tiên báo cáo ở lượt hiện tại)
        const latestReport =
          (res.damage_report && res.damage_report.damages?.length > 0
            ? res.damage_report
            : null) ??
          [...messages]
            .reverse()
            .find(
              (item) =>
                item.damageReport &&
                item.damageReport.damages?.length > 0 &&
                !item.bookedResult,
            )?.damageReport ??
          null;

        if (latestReport) {
          let items = latestReport.recommended_items ?? [];
          const hasDbIds = items.some((it) => isUuid(it.service_id ?? it.id));
          if (!hasDbIds && latestReport.damages?.length > 0) {
            const resolved = await resolveDbRecommendedServices(
              latestReport.damages,
              promptVehicle || latestReport.vehicle_info,
            );
            if (resolved.length > 0) items = resolved;
          }
          const ids = Array.from(
            new Set(
              items
                .map((it) => it.service_id ?? it.id)
                .filter((id): id is string => isUuid(id)),
            ),
          );
          if (ids.length > 0) {
            prefillServiceIds = ids;
            const overrides: Record<string, ServiceQuoteOverride> = {};
            for (const it of items) {
              const sid = it.service_id ?? it.id;
              if (isUuid(sid)) {
                overrides[sid] = {
                  price: it.estimated_price_vnd,
                  durationMin: it.duration_minutes,
                  pricingSource: it.pricing_source,
                };
              }
            }
            prefillPriceOverrides = overrides;
          }
          if (!prefillNote && latestReport.damages?.length > 0) {
            prefillNote = buildShortRepairNoteFromReport(latestReport);
          }
          const aiSummary = buildSymptomSummaryFromReport(latestReport);
          prefillSymptomSummary = [customerSymptomLines, aiSummary]
            .filter(Boolean)
            .join("\n\n");
          const reportImgs = extractReportImagesBase64(latestReport);
          prefillDamageImageBase64 = reportImgs[0] || undefined;
          prefillDamageImagesBase64 =
            reportImgs.length > 0 ? reportImgs : undefined;
        } else if (customerSymptomLines) {
          prefillSymptomSummary = customerSymptomLines;
        }

        const reportVehicle = latestReport?.vehicle_info || "";
        const cleanReportVehicle =
          reportVehicle.toLowerCase().includes("phổ thông") ||
          reportVehicle.toLowerCase().includes("mặc định")
            ? ""
            : reportVehicle;

        prefillVehicleBrand =
          promptVehicle || effectiveBrand || cleanReportVehicle || undefined;
      }

      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: res.response,
          imagePreviewUrl: currentPreviews[0] ?? undefined,
          imagePreviewUrls:
            currentPreviews.length > 0 ? currentPreviews : undefined,
          damageReport: res.damage_report ?? null,
          sources: res.sources && res.sources.length > 0 ? res.sources : undefined,
          showBookingForm: showForm,
          bookingFormNote: prefillNote,
          bookingFormServiceIds: prefillServiceIds,
          bookingFormVehicleBrand: prefillVehicleBrand,
          bookingFormPriceOverrides: prefillPriceOverrides,
          bookingFormSymptomSummary: prefillSymptomSummary,
          bookingFormSymptomQuery: prefillSymptomQuery,
          bookingFormDamageImageBase64: prefillDamageImageBase64,
          bookingFormDamageImagesBase64: prefillDamageImagesBase64,
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Agent không phản hồi.";
      setError(msg);
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          isError: true,
          retryPayload: retryData,
          content:
            "Xin lỗi, kết nối tới AI Service bị gián đoạn hoặc chưa xử lý được yêu cầu này. Bạn có thể bấm **Thử gửi lại** bên dưới mà không cần nhập lại nội dung.",
        },
      ]);
    } finally {
      setTyping(false);
    }
  };

  const send = async (text?: string) => {
    const rawText = (text ?? input).trim();
    const currentFiles = attachedFiles;
    const currentPreviews = attachedPreviews;
    const hasImages = currentFiles.length > 0;

    if (!rawText && !hasImages) return;

    const cleanBrand = vehicleBrandInput.trim();
    const cleanModel = vehicleModelInput.trim();
    if (hasImages && (!cleanBrand || !cleanModel)) {
      setError(
        "Vui lòng nhập đầy đủ Hãng xe và Dòng xe (bắt buộc) trước khi gửi ảnh phân tích hư hỏng.",
      );
      return;
    }

    const effectiveBrand =
      hasImages && cleanBrand && cleanModel
        ? `${cleanBrand} ${cleanModel}`
        : undefined;
    const effectiveSegment = undefined;

    const vehicleTag = effectiveBrand ? ` [Dòng xe: ${effectiveBrand}]` : "";
    const defaultImgText =
      currentFiles.length > 1
        ? `📷 Kiểm tra tình trạng xe trong ${currentFiles.length} ảnh này giúp tôi.`
        : "📷 Kiểm tra tình trạng xe trong ảnh này giúp tôi.";
    const displayContent =
      (rawText || defaultImgText) + (hasImages && vehicleTag ? vehicleTag : "");
    const effectiveMessage = rawText || DEFAULT_IMAGE_QUESTION;

    const userMsg: Msg = {
      role: "user",
      content: displayContent,
      imagePreviewUrl: currentPreviews[0] ?? undefined,
      imagePreviewUrls: currentPreviews.length > 0 ? currentPreviews : undefined,
    };

    setMessages((m) => [...m, userMsg]);
    setInput("");
    setAttachments([]);
    setError(null);
    setTypingWithImage(hasImages);
    setTyping(true);

    let imagesBase64: string[] = [];
    if (hasImages) {
      try {
        imagesBase64 = await Promise.all(
          currentFiles.map((file) => fileToBase64(file)),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Không thể đọc file ảnh.";
        setError(msg);
        setTyping(false);
        return;
      }
    }

    await executeAgentRequest({
      rawText,
      effectiveMessage,
      effectiveBrand,
      effectiveSegment,
      imagesBase64,
      previews: currentPreviews,
    });
  };

  const chatBox = (
    <div
      className={`${
        isWidget ? "h-full" : "h-[580px] md:h-[700px]"
      } flex flex-col relative transition-colors bg-white ${
        isWidget ? "rounded-2xl overflow-hidden" : ""
      } ${isDragging ? "bg-primary/5 ring-2 ring-primary rounded-2xl" : ""}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isWidget && (
        <div className="px-4 py-3 bg-primary text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <IconChat size={18} />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-sm leading-tight truncate">
                Trợ lý AI AutoCare
              </div>
              <div className="text-[11px] text-white/80 truncate">
                Tin tức, tư vấn xe, đặt lịch & giám định ảnh
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 1 && (
              <button
                type="button"
                onClick={resetChat}
                disabled={typing}
                title="Cuộc trò chuyện mới"
                className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-medium transition-colors"
              >
                Mới
              </button>
            )}
            <Link
              to="/ai/assistant"
              onClick={onClose}
              title="Mở toàn màn hình"
              className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-medium transition-colors"
            >
              Mở rộng
            </Link>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng khung chat"
                className="w-7 h-7 rounded-lg hover:bg-white/20 flex items-center justify-center transition-colors"
              >
                <IconClose size={16} />
              </button>
            )}
          </div>
        </div>
      )}

      {isDragging && (
        <div className="absolute inset-3 z-20 rounded-2xl border-2 border-dashed border-primary bg-white/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center pointer-events-none">
          <IconCamera size={42} className="text-primary mb-2" />
          <p className="font-bold text-base text-primary">
            Thả ảnh xe vào đây để AI kiểm tra tình trạng xe
          </p>
          <p className="text-xs text-ink-muted mt-1">
            Hỗ trợ JPG, PNG, WEBP (tối đa 10MB)
          </p>
        </div>
      )}

      {/* Messages */}
      <div
        ref={messagesContainerRef}
        className={`flex-1 min-h-0 overflow-y-auto ${
          isWidget ? "p-3.5 space-y-3" : "p-5 space-y-4"
        }`}
      >
              {messages.length === 1 && (
                <div className="mb-3 space-y-3">
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {CAPABILITIES.map((c) => (
                      <button
                        key={c.title}
                        type="button"
                        onClick={() =>
                          c.ask ? send(c.ask) : fileInputRef.current?.click()
                        }
                        className="text-left p-3 rounded-xl border border-ink/10 bg-white hover:border-primary/40 hover:bg-primary/5 transition-colors flex items-start gap-2.5"
                      >
                        <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          {c.icon}
                        </div>
                        <div className="text-xs">
                          <div className="font-semibold text-ink">{c.title}</div>
                          <div className="text-ink-muted">{c.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>

                  <div>
                    <p className="text-xs text-ink-muted mb-2">
                      Hoặc chọn câu hỏi gợi ý:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {chatSuggestions.map((s) => (
                        <button
                          key={s}
                          onClick={() => send(s)}
                          className="px-3 py-1.5 text-xs rounded-full bg-bgsoft hover:bg-accent text-ink transition-colors"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {messages.map((m, i) => (
                <MessageBubble
                  key={i}
                  msg={m}
                  onOpenBookingForm={async (report) => {
                    let items = report.recommended_items ?? [];
                    const hasDbIds = items.some((it) =>
                      isUuid(it.service_id ?? it.id),
                    );
                    if (!hasDbIds && report.damages?.length > 0) {
                      const resolved = await resolveDbRecommendedServices(
                        report.damages,
                        report.vehicle_info,
                      );
                      if (resolved.length > 0) {
                        items = resolved;
                      }
                    }
                    const serviceIds = Array.from(
                      new Set(
                        items
                          .map((it) => it.service_id ?? it.id)
                          .filter((id): id is string => isUuid(id)),
                      ),
                    );
                    const priceOverrides: Record<string, ServiceQuoteOverride> =
                      {};
                    for (const it of items) {
                      const sid = it.service_id ?? it.id;
                      if (isUuid(sid)) {
                        priceOverrides[sid] = {
                          price: it.estimated_price_vnd,
                          durationMin: it.duration_minutes,
                          pricingSource: it.pricing_source,
                        };
                      }
                    }
                    const noteSummary = buildShortRepairNoteFromReport(report);
                    const { symptomQuery, customerSymptomLines } =
                      collectConversationSymptomContext(messages);
                    const aiSummary = buildSymptomSummaryFromReport(report);
                    const combinedSymptomSummary = [
                      customerSymptomLines,
                      aiSummary,
                    ]
                      .filter(Boolean)
                      .join("\n\n");
                    const reportImgs = extractReportImagesBase64(report);
                    setMessages((prev) =>
                      prev.map((item, idx) =>
                        idx === i
                          ? {
                              ...item,
                              showBookingForm: true,
                              bookingFormServiceIds: serviceIds,
                              bookingFormVehicleBrand:
                                report.vehicle_info || "",
                              bookingFormPriceOverrides: priceOverrides,
                              bookingFormSymptomSummary:
                                combinedSymptomSummary || undefined,
                              bookingFormSymptomQuery: symptomQuery,
                              bookingFormDamageImageBase64:
                                reportImgs[0] || undefined,
                              bookingFormDamageImagesBase64:
                                reportImgs.length > 0 ? reportImgs : undefined,
                              bookingFormNote:
                                item.bookingFormNote || noteSummary,
                              damageReport:
                                items.length > 0 && !hasDbIds
                                  ? {
                                      ...report,
                                      recommended_items: items,
                                      db_pricing_applied: true,
                                    }
                                  : item.damageReport,
                            }
                          : item,
                      ),
                    );
                  }}
                  onBooked={(booking) => {
                    setMessages((prev) =>
                      prev.map((item, idx) =>
                        idx === i ? { ...item, bookedResult: booking } : item,
                      ),
                    );
                  }}
                  retryDisabled={typing}
                  onRetry={(retryData) => {
                    if (!typing) {
                      void executeAgentRequest(retryData, i);
                    }
                  }}
                  onRestoreToInput={(retryData) => {
                    if (retryData.rawText) {
                      setInput(retryData.rawText);
                    }
                  }}
                />
              ))}

              {typing && (
                <div className="flex gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary text-white flex items-center justify-center shrink-0">
                    <IconSparkles size={16} />
                  </div>
                  <div className="bg-bgsoft rounded-2xl rounded-tl-md px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="flex gap-1">
                        {[0, 1, 2].map((i) => (
                          <div
                            key={i}
                            className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce"
                            style={{ animationDelay: `${i * 150}ms` }}
                          />
                        ))}
                      </div>
                      <span className="text-xs text-ink-muted">
                        {typingWithImage
                          ? "AI đang phân tích ảnh xe..."
                          : "AI đang suy nghĩ..."}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="mx-5 mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-start gap-2">
                <IconWarning size={16} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Preview danh sách ảnh đính kèm (tối đa 5 ảnh) + Bắt buộc nhập Hãng/Dòng xe */}
            {attachedFiles.length > 0 && (
              <div className="mx-4 mb-2 p-3 rounded-xl bg-bgsoft border border-primary/25 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-xs text-primary font-semibold">
                        Đã chọn {attachedFiles.length}/{MAX_ATTACHED_IMAGES} ảnh — bắt buộc nhập Hãng xe &amp; Dòng xe
                      </p>
                      <div className="flex items-center gap-2">
                        {attachedFiles.length < MAX_ATTACHED_IMAGES && (
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="text-[11px] font-semibold text-primary hover:underline"
                          >
                            + Thêm ảnh
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={clearAttachment}
                          className="text-[11px] text-ink-muted hover:text-red-600"
                        >
                          Xoá tất cả
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {attachedPreviews.map((url, idx) => (
                        <div
                          key={`${url}-${idx}`}
                          className="relative w-14 h-14 rounded-lg overflow-hidden border border-ink/15 bg-white shrink-0 group"
                        >
                          <img
                            src={url}
                            alt={`Ảnh xe ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-0 left-0 bg-black/70 text-white text-[9px] px-1 rounded-tr font-mono">
                            #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeAttachmentAt(idx)}
                            title="Xoá ảnh này"
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 hover:bg-red-600 text-white flex items-center justify-center"
                          >
                            <IconClose size={10} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Bắt buộc nhập Hãng xe & Dòng xe khi gửi ảnh phân tích hư hỏng */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t border-ink/10 items-center">
                  <div className="sm:col-span-6 flex items-center gap-1.5">
                    <IconCar size={16} className="text-primary shrink-0" />
                    <input
                      type="text"
                      list="chat-vehicle-brands"
                      value={vehicleBrandInput}
                      onChange={(e) => {
                        setVehicleBrandInput(e.target.value);
                        setError(null);
                      }}
                      placeholder="Hãng xe * (VD: Toyota, Mercedes-Benz...)"
                      className={`w-full h-9 px-2.5 rounded-lg border bg-white text-xs text-ink outline-none focus:border-primary ${
                        !vehicleBrandInput.trim()
                          ? "border-amber-400"
                          : "border-ink/15"
                      }`}
                    />
                    <datalist id="chat-vehicle-brands">
                      {VEHICLE_BRAND_LIST.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  </div>
                  <div className="sm:col-span-6">
                    <input
                      type="text"
                      list="chat-vehicle-models"
                      value={vehicleModelInput}
                      onChange={(e) => {
                        setVehicleModelInput(e.target.value);
                        setError(null);
                      }}
                      placeholder="Dòng xe * (VD: Vios, CX-5, C200, VF8...)"
                      className={`w-full h-9 px-3 rounded-lg border bg-white text-xs text-ink outline-none focus:border-primary ${
                        !vehicleModelInput.trim()
                          ? "border-amber-400"
                          : "border-ink/15"
                      }`}
                    />
                    <datalist id="chat-vehicle-models">
                      {(VEHICLE_BRAND_MODELS[vehicleBrandInput.trim()] ?? []).map(
                        (m) => (
                          <option key={m} value={m} />
                        ),
                      )}
                    </datalist>
                  </div>
                </div>
                {(!vehicleBrandInput.trim() || !vehicleModelInput.trim()) && (
                  <p className="text-[11px] text-amber-700 font-medium">
                    * Bắt buộc điền cả <strong>Hãng xe</strong> và <strong>Dòng xe</strong> trước khi gửi ảnh giám định AI.
                  </p>
                )}
              </div>
            )}

            {/* Input bar */}
            <div className="border-t border-ink/8 p-4 flex gap-2 items-center">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={typing}
                title="Đính kèm 1 hoặc nhiều ảnh xe (tối đa 5 ảnh)"
                className={`h-11 px-3 rounded-xl border flex items-center gap-1.5 text-xs font-medium transition-colors shrink-0 ${
                  attachedFiles.length > 0
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-ink/15 bg-bgsoft hover:bg-accent/50 text-ink"
                }`}
              >
                <IconCamera size={18} />
                <span className="hidden sm:inline">
                  {attachedFiles.length > 0
                    ? `Ảnh (${attachedFiles.length})`
                    : "Gửi ảnh"}
                </span>
              </button>

              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => e.key === "Enter" && !typing && send()}
                placeholder={
                  attachedFiles.length > 0
                    ? "Mô tả thêm tình trạng xe (tuỳ chọn) hoặc bấm Gửi..."
                    : "Hỏi bất cứ điều gì về xe: bảo dưỡng, chăm sóc, tra cứu biển số, xe cũ…"
                }
                className="flex-1 h-11 px-4 rounded-xl border border-ink/15 bg-white outline-none text-sm focus:border-primary"
              />
              <Button
                onClick={() => send()}
                disabled={
                  typing ||
                  (!input.trim() && attachedFiles.length === 0) ||
                  (attachedFiles.length > 0 &&
                    (!vehicleBrandInput.trim() || !vehicleModelInput.trim()))
                }
              >
                <IconSend size={16} />
                {!isWidget && <span className="hidden sm:inline">Gửi</span>}
              </Button>
            </div>
          </div>
  );

  if (isWidget) {
    return chatBox;
  }

  return (
    <div className="container-page py-6 md:py-8">
      <div className="max-w-4xl mx-auto">
        {/* Title */}
        <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-primary text-white flex items-center justify-center shadow-sm">
              <IconChat size={22} />
            </div>
            <div>
              <h1 className="font-bold text-xl">
                Trợ lý AI AutoCare
              </h1>
              <p className="text-xs text-ink-muted">
                Hỏi đáp kiến thức xe, bảo dưỡng – chăm sóc xe, tin tức ô tô, đặt lịch tại xưởng và kiểm tra hư hỏng qua ảnh
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {messages.length > 1 && (
              <Button
                variant="outline"
                size="sm"
                onClick={resetChat}
                disabled={typing}
              >
                <span>Cuộc trò chuyện mới</span>
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={typing}
            >
              <IconCamera size={16} />
              <span>Gửi ảnh xe</span>
            </Button>
          </div>
        </div>

        {/* Chat container */}
        <Card>{chatBox}</Card>

        <p className="text-xs text-ink-muted text-center mt-4">
          Thông tin do AI cung cấp mang tính tham khảo. Chi phí sửa chữa thực tế cần được kỹ thuật viên kiểm tra trực tiếp tại xưởng.
        </p>
      </div>
    </div>
  );
}

const INLINE_TOKEN_RE =
  /(\[[^\]]+\]\((?:\/[^\s)]+|https?:\/\/[^\s)]+)\)|`\/news\/[a-zA-Z0-9_-]+`|\*\*.*?\*\*|(?<![\w/])\/news\/[a-zA-Z0-9_-]+|https?:\/\/[^\s)]+)/g;

function renderFormattedText(text: string) {
  const parts = text.split(INLINE_TOKEN_RE);
  return parts.map((part, idx) => {
    if (!part) return null;

    // Markdown link: [label](url)
    const mdMatch = part.match(/^\[([^\]]+)\]\(((?:\/[^\s)]+|https?:\/\/[^\s)]+))\)$/);
    if (mdMatch) {
      const [, rawLabel, url] = mdMatch;
      const displayLabel =
        rawLabel.startsWith("/news/") ? "Xem bài viết chi tiết" : rawLabel;
      return (
        <a
          key={idx}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline font-medium hover:opacity-80 break-all"
        >
          {displayLabel}
        </a>
      );
    }

    // Inline code containing /news/<slug>
    if (part.startsWith("`/news/") && part.endsWith("`")) {
      const url = part.slice(1, -1);
      return (
        <a
          key={idx}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline font-medium hover:opacity-80 break-all"
        >
          {url}
        </a>
      );
    }

    // Bare /news/<slug> or http(s)://... URL
    if (part.startsWith("/news/") || part.startsWith("http://") || part.startsWith("https://")) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline font-medium hover:opacity-80 break-all"
        >
          {part}
        </a>
      );
    }

    // Bold **...**
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }

    return <span key={idx}>{part}</span>;
  });
}

function MessageBubble({
  msg,
  onOpenBookingForm,
  onBooked,
  retryDisabled,
  onRetry,
  onRestoreToInput,
}: {
  msg: Msg;
  onOpenBookingForm?: (report: DetectionResponse) => void;
  onBooked?: (booking: BookingResponse) => void;
  retryDisabled?: boolean;
  onRetry?: (retryData: RetryPayload) => void;
  onRestoreToInput?: (retryData: RetryPayload) => void;
}) {
  const isUser = msg.role === "user";
  const [viewMode, setViewMode] = useState<"annotated" | "original">(
    "annotated",
  );
  const [activeImageIdx, setActiveImageIdx] = useState<number>(0);

  const report = msg.damageReport;
  const userPreviews =
    msg.imagePreviewUrls && msg.imagePreviewUrls.length > 0
      ? msg.imagePreviewUrls
      : msg.imagePreviewUrl
        ? [msg.imagePreviewUrl]
        : [];
  const imageResults = report?.image_results ?? [];
  const activePerImage =
    imageResults.length > 0
      ? (imageResults[activeImageIdx] ?? imageResults[0])
      : null;
  const activeAnnotatedB64 =
    activePerImage?.annotated_image_base64 ?? report?.annotated_image_base64;
  const activeOriginalUrl =
    userPreviews[activeImageIdx] ?? userPreviews[0] ?? msg.imagePreviewUrl;

  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
      <div
        className={[
          "w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5",
          isUser ? "bg-accent text-ink" : "bg-primary text-white",
        ].join(" ")}
      >
        {isUser ? <IconUser size={16} /> : <IconSparkles size={16} />}
      </div>

      <div
        className={[
          "max-w-[90%] md:max-w-[84%] px-4 py-3 rounded-2xl text-sm",
          isUser
            ? "bg-primary text-white rounded-tr-md"
            : "bg-bgsoft text-ink rounded-tl-md border border-ink/5",
        ].join(" ")}
      >
        {/* Nếu là tin nhắn của User có đính kèm 1 hoặc nhiều ảnh */}
        {isUser && userPreviews.length > 0 && (
          <div
            className={`mb-2.5 grid gap-1.5 ${
              userPreviews.length === 1
                ? "grid-cols-1 max-w-xs"
                : "grid-cols-2 sm:grid-cols-3 max-w-md"
            }`}
          >
            {userPreviews.map((url, idx) => (
              <div
                key={`${url}-${idx}`}
                className="relative rounded-xl overflow-hidden border border-white/20"
              >
                <img
                  src={url}
                  alt={`Ảnh xe người dùng gửi #${idx + 1}`}
                  className={`w-full block object-cover ${
                    userPreviews.length === 1 ? "h-auto max-h-56" : "h-24"
                  }`}
                />
                {userPreviews.length > 1 && (
                  <span className="absolute bottom-1 left-1 bg-black/70 text-white text-[10px] px-1.5 py-0.2 rounded font-mono">
                    Ảnh #{idx + 1}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Nếu là phản hồi của Assistant có kèm Báo cáo phân tích diện tích hư hỏng & Giá tiền */}
        {!isUser && report && (
          <div className="mb-4 bg-white rounded-xl border border-ink/10 overflow-hidden shadow-sm text-ink">
            {/* Header báo cáo */}
            <div className="px-4 py-3 bg-primary/5 border-b border-ink/10 flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm text-primary">
                  🔍 Báo cáo Diện tích Hư hỏng & Định giá AI
                </span>
                <Badge tone={overallTone(report.overall_severity)}>
                  Mức độ: {report.overall_severity.toUpperCase()}
                </Badge>
                {report.vehicle_info && (
                  <span className="text-xs font-semibold bg-white border border-primary/20 text-primary px-2 py-0.5 rounded-md flex items-center gap-1">
                    <IconCar size={12} />
                    {report.vehicle_info} ({report.price_multiplier ?? 1}x)
                  </span>
                )}
              </div>
              <span className="text-[11px] text-ink-muted font-mono">
                {report.image_width}×{report.image_height}px ·{" "}
                {report.processing_time_ms.toFixed(0)}ms
              </span>
            </div>

            <div className="p-3.5 space-y-3.5">
              {/* Ảnh phân đoạn AI vs Ảnh gốc (hỗ trợ chuyển qua lại khi có nhiều ảnh) */}
              {(activeAnnotatedB64 || activeOriginalUrl) && (
                <div className="space-y-2">
                  {imageResults.length > 1 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {imageResults.map((ir, idx) => (
                        <button
                          key={ir.image_index}
                          type="button"
                          onClick={() => setActiveImageIdx(idx)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                            activeImageIdx === idx
                              ? "bg-primary text-white border-primary"
                              : "bg-bgsoft text-ink border-ink/10 hover:border-primary/40"
                          }`}
                        >
                          Ảnh #{ir.image_index} ({ir.num_detections} lỗi)
                        </button>
                      ))}
                    </div>
                  )}

                  {activeAnnotatedB64 && activeOriginalUrl && (
                    <div className="flex gap-1 bg-bgsoft p-1 rounded-lg w-fit">
                      <button
                        type="button"
                        onClick={() => setViewMode("annotated")}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                          viewMode === "annotated"
                            ? "bg-primary text-white shadow-sm"
                            : "text-ink-light hover:text-ink"
                        }`}
                      >
                        🎨 Ảnh tô màu diện tích (cm² & VNĐ)
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("original")}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                          viewMode === "original"
                            ? "bg-primary text-white shadow-sm"
                            : "text-ink-light hover:text-ink"
                        }`}
                      >
                        📷 Ảnh gốc
                      </button>
                    </div>
                  )}

                  <div className="relative rounded-xl overflow-hidden border border-ink/10 bg-black/5">
                    {viewMode === "annotated" && activeAnnotatedB64 ? (
                      <img
                        src={`data:image/jpeg;base64,${activeAnnotatedB64}`}
                        alt="Ảnh phân đoạn hư hỏng AI"
                        className="w-full max-h-80 object-contain mx-auto block"
                      />
                    ) : activeOriginalUrl ? (
                      <img
                        src={activeOriginalUrl}
                        alt="Ảnh gốc"
                        className="w-full max-h-80 object-contain mx-auto block"
                      />
                    ) : null}
                    <div className="absolute bottom-2 right-2 bg-black/75 text-white text-[11px] px-2 py-0.5 rounded font-mono">
                      {activePerImage
                        ? `Ảnh #${activePerImage.image_index}: ${activePerImage.num_detections} vùng hư hỏng`
                        : `${report.num_detections} vùng hư hỏng`}
                    </div>
                  </div>
                </div>
              )}

              {/* Thống kê tổng diện tích (cm², %, px) & Tổng chi phí sửa chữa */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-bgsoft border border-ink/5">
                  <div className="text-[11px] text-ink-muted uppercase font-semibold">
                    Tổng diện tích bị hư hỏng
                  </div>
                  <div className="text-lg font-bold text-ink mt-0.5">
                    ~
                    {(
                      report.total_estimated_area_cm2 ??
                      report.damages.reduce(
                        (acc, d) => acc + (d.estimated_area_cm2 ?? 0),
                        0,
                      )
                    ).toFixed(1)}{" "}
                    cm²{" "}
                    <span className="text-xs font-semibold text-primary">
                      (
                      {(
                        (report.total_area_ratio ??
                          report.damages.reduce(
                            (acc, d) => acc + d.area_ratio,
                            0,
                          )) * 100
                      ).toFixed(2)}
                      %)
                    </span>
                  </div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    Tổng điểm ảnh mask:{" "}
                    <strong>
                      {(
                        report.total_mask_area_px ??
                        report.damages.reduce(
                          (acc, d) => acc + (d.mask_area_px ?? 0),
                          0,
                        )
                      ).toLocaleString("vi-VN")}{" "}
                      px
                    </strong>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-primary/5 border border-primary/20">
                  <div className="text-[11px] text-primary uppercase font-semibold flex items-center justify-between">
                    <span>Tổng chi phí dự kiến</span>
                    {report.price_multiplier && report.price_multiplier !== 1 && (
                      <span className="text-[10px] bg-primary text-white px-1.5 py-0.5 rounded">
                        Hệ số xe {report.price_multiplier}x
                      </span>
                    )}
                  </div>
                  <div className="text-lg font-bold text-primary mt-0.5">
                    {formatVND(report.total_estimated_cost_vnd ?? 0)}
                  </div>
                  {report.combo_discount_vnd && report.combo_discount_vnd > 0 ? (
                    <div className="text-[11px] text-green-700 font-medium mt-0.5">
                      🎁 Đã giảm combo: -{formatVND(report.combo_discount_vnd)}
                    </div>
                  ) : (
                    report.total_min_cost_vnd !== undefined &&
                    report.total_max_cost_vnd !== undefined &&
                    report.total_max_cost_vnd > 0 && (
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        Dao động: {formatVND(report.total_min_cost_vnd)} –{" "}
                        {formatVND(report.total_max_cost_vnd)}
                      </div>
                    )
                  )}
                </div>
              </div>

              {/* Thông tin phân khúc xe & chiết khấu combo nếu có */}
              {(report.segment_label_vi ||
                (report.combo_discount_vnd &&
                  report.combo_discount_vnd > 0)) && (
                <div className="px-3 py-2 rounded-lg bg-accent/40 border border-ink/5 text-xs space-y-1">
                  {report.segment_label_vi && (
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-ink-light">
                        🚘 Phân khúc định giá:{" "}
                        <strong className="text-ink">
                          {report.vehicle_info}
                        </strong>{" "}
                        - {report.segment_label_vi}
                      </span>
                    </div>
                  )}
                  {report.combo_discount_vnd !== undefined &&
                    report.combo_discount_vnd > 0 && (
                      <div className="text-green-700 font-medium">
                        ✨ {report.combo_discount_note}
                      </div>
                    )}
                </div>
              )}

              {/* Danh sách từng vùng hư hỏng kèm diện tích (cm², %, px) & giá tiền */}
              {report.damages.length === 0 ? (
                <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-xs text-green-700 flex items-center gap-2">
                  <IconCheck size={16} />
                  <span>
                    Không phát hiện vết hư hỏng nào trên xe. Chi phí dự kiến: 0 VNĐ.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-ink flex items-center justify-between">
                    <span>
                      Bảng chi tiết diện tích (cm², %, px) & báo giá từng vùng:
                    </span>
                    <span className="text-[11px] text-ink-muted font-normal">
                      {report.damages.length} vùng hư hỏng
                    </span>
                  </div>
                  {report.damages.map((d, idx) => {
                    const colorHex = classColor(d.class_name);
                    return (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-bgsoft/70 border border-ink/8 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-5 h-5 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0"
                              style={{ backgroundColor: colorHex }}
                            >
                              {idx + 1}
                            </span>
                            <span className="font-semibold text-xs text-ink">
                              {labelVi(d.class_name, d.class_label_vi)}
                            </span>
                            <Badge tone={severityTone[d.severity]}>
                              {d.severity.toUpperCase()}
                            </Badge>
                          </div>
                          <div className="text-right">
                            <span className="font-bold text-xs text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                              {formatVND(d.estimated_cost_vnd)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 flex-wrap text-[11px] text-ink-muted pl-7">
                          <span>
                            Diện tích:{" "}
                            <strong className="text-ink">
                              ~{(d.estimated_area_cm2 ?? 0).toFixed(1)} cm²
                            </strong>{" "}
                            {d.dimensions_cm_str ? `(${d.dimensions_cm_str})` : ""}
                          </span>
                          <span>
                            Tỷ lệ mask:{" "}
                            <strong className="text-ink">
                              {(d.area_ratio * 100).toFixed(2)}%
                            </strong>{" "}
                            ({(d.mask_area_px ?? 0).toLocaleString("vi-VN")} px)
                          </span>
                          <span>
                            Độ tin cậy: {(d.confidence * 100).toFixed(0)}%
                          </span>
                        </div>

                        {d.unit_price_note && (
                          <div className="text-[11px] text-primary/90 pl-7 font-medium">
                            📐 {d.unit_price_note}
                          </div>
                        )}

                        {d.repair_recommendation && (
                          <div className="text-xs text-ink-light pl-7 pt-0.5 flex items-start gap-1.5">
                            <IconWrench
                              size={13}
                              className="text-primary shrink-0 mt-0.5"
                            />
                            <span>{d.repair_recommendation}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Gợi ý Dịch vụ & Phụ tùng tương ứng trên sàn */}
              {report.recommended_items &&
                report.recommended_items.length > 0 && (
                  <div className="pt-1 space-y-1.5">
                    <div className="text-xs font-semibold text-ink">
                      🛠️ Gói Dịch vụ & Phụ tùng đề xuất tương ứng:
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {report.recommended_items.map((item) => (
                        <Link
                          key={item.id}
                          to={normalizeAiLink(item.link)}
                          className="p-2.5 rounded-xl bg-primary/5 hover:bg-primary/10 border border-primary/15 flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-semibold text-primary truncate">
                                {item.name}
                              </span>
                              {(item.pricing_source === "EXACT" ||
                                item.pricing_source === "BRAND") && (
                                <span className="px-1.5 py-0.2 rounded bg-green-100 text-green-800 text-[10px] font-medium shrink-0">
                                  Giá DB theo xe
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {item.reason}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-bold text-ink">
                              {formatVND(item.estimated_price_vnd)}
                            </div>
                            <div className="text-[10px] text-primary flex items-center justify-end gap-0.5">
                              <span>Xem ngay</span>
                              <IconArrowRight size={10} />
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}

              {/* Nút hành động nhanh */}
              {report.damages.length > 0 && (
                <div className="pt-1 flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onOpenBookingForm?.(report)}
                    className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:opacity-90 transition-opacity flex items-center gap-1.5"
                  >
                    <IconWrench size={13} />
                    <span>
                      {msg.showBookingForm
                        ? "Đang mở bảng đặt lịch bên dưới"
                        : "Đặt lịch sửa chữa (gắn sẵn dịch vụ)"}
                    </span>
                  </button>
                  <Link
                    to="/services?category=S%E1%BB%ADa%20ch%E1%BB%AFa"
                    className="px-3 py-1.5 rounded-lg bg-bgsoft hover:bg-accent text-ink text-xs font-medium transition-colors flex items-center gap-1"
                  >
                    <span>Xem danh sách dịch vụ</span>
                    <IconArrowRight size={12} />
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Nội dung văn bản */}
        <div className="whitespace-pre-wrap leading-relaxed">
          {renderFormattedText(msg.content)}
        </div>

        {/* Nút thử gửi lại khi mất kết nối / AI Service lỗi */}
        {!isUser && msg.isError && msg.retryPayload && (
          <div className="mt-3 pt-2.5 border-t border-red-200/80 flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={retryDisabled}
              onClick={() => onRetry?.(msg.retryPayload!)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              <IconRefresh size={13} />
              <span>Thử gửi lại</span>
            </button>
            {msg.retryPayload.rawText && (
              <button
                type="button"
                disabled={retryDisabled}
                onClick={() => onRestoreToInput?.(msg.retryPayload!)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-ink/15 text-ink text-xs font-medium hover:border-primary hover:text-primary disabled:opacity-50 transition-colors"
              >
                Đưa lại vào ô nhập
              </button>
            )}
          </div>
        )}

        {/* Form đặt lịch trực tiếp ngay trong khung chat */}
        {!isUser && msg.showBookingForm && (
          <InlineBookingForm
            initialNote={msg.bookingFormNote}
            initialServiceIds={msg.bookingFormServiceIds}
            initialVehicleBrand={msg.bookingFormVehicleBrand}
            initialPriceOverrides={msg.bookingFormPriceOverrides}
            initialSymptomSummary={
              msg.bookingFormSymptomSummary ??
              buildSymptomSummaryFromReport(msg.damageReport)
            }
            initialSymptomQuery={msg.bookingFormSymptomQuery}
            initialDamageImageBase64={
              msg.bookingFormDamageImageBase64 ??
              msg.damageReport?.annotated_image_base64
            }
            initialDamageImagesBase64={
              msg.bookingFormDamageImagesBase64 ??
              extractReportImagesBase64(msg.damageReport)
            }
            initialBooked={msg.bookedResult ?? null}
            onBooked={onBooked}
          />
        )}

        {msg.sources && msg.sources.length > 0 && (
          <div
            className={[
              "mt-3 pt-2.5 border-t space-y-1.5",
              isUser ? "border-white/20" : "border-ink/10",
            ].join(" ")}
          >
            <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              Nguồn bài viết tham khảo:
            </div>
            <div className="space-y-1">
              {msg.sources.map((s, i) => (
                <a
                  key={i}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-1.5 text-xs text-ink hover:text-primary hover:underline transition-colors"
                >
                  <IconArrowRight size={12} className="shrink-0 mt-0.5 text-primary" />
                  <span className="min-w-0">
                    <span className="font-medium text-primary">Bài viết:</span>{" "}
                    <span>{s.title}</span>
                    {s.category && (
                      <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                        {s.category}
                      </span>
                    )}
                  </span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
