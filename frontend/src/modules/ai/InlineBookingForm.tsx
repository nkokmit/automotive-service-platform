import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  IconCar,
  IconCheck,
  IconClock,
  IconClose,
  IconSearch,
  IconWarning,
  IconWrench,
} from "../../components/icons";
import Button from "../../components/Button";
import { inventoryApi } from "../../api/endpoints/inventory";
import { bookingApi } from "../../api/endpoints/booking";
import { useAuth } from "../../data/authStore";
import { normalizeLicensePlate } from "../../utils/vehicleData";
import {
  isUuid,
  parseBrandModel,
  serializeDamageImageUrls,
} from "../../utils/damagePricing";
import type {
  AvailabilitySlotResponse,
  BookingResponse,
  ServiceResponse,
  SymptomResponse,
  SymptomSuggestedServiceResponse,
} from "../../api/types";

function toLocalDateStr(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatSlotTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Ho_Chi_Minh",
    });
  } catch {
    return iso;
  }
}

function formatSlotDateTime(iso: string): string {
  try {
    const dt = new Date(iso);
    const time = dt.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Ho_Chi_Minh",
    });
    const date = dt.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "Asia/Ho_Chi_Minh",
    });
    return `${time} ngày ${date}`;
  } catch {
    return iso;
  }
}

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString("vi-VN")} VNĐ`;
}

function normalizeViText(value?: string | null): string {
  if (!value) return "";
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const SYMPTOM_CATEGORY_TABS: Array<{
  key: string;
  label: string;
  codes: string[];
}> = [
  { key: "ALL", label: "Tất cả", codes: [] },
  {
    key: "EXTERIOR",
    label: "Thân vỏ & Ngoại thất",
    codes: [
      "MOP_THAN_VO",
      "TRAY_XUOC_SON",
      "NUT_VO_CAN",
      "NUT_VO_KINH",
      "VO_HONG_DEN",
      "CUA_KINH_DIEN_KET",
    ],
  },
  {
    key: "CHASSIS",
    label: "Lốp, Phanh & Gầm",
    codes: ["XEP_NO_LOP", "PHANH_KEU_RUNG", "KEU_GAM_LECH_LAI"],
  },
  {
    key: "ENGINE",
    label: "Động cơ & Hộp số",
    codes: [
      "XE_RUNG_GIAT",
      "RO_RI_DAU_NUOC",
      "HOP_SO_GIAT_TRUOT",
      "DEN_BAO_LOI",
    ],
  },
  {
    key: "ELECTRIC",
    label: "Điện, Điều hòa & Kiểm tra",
    codes: ["DIEU_HOA_KHONG_MAT", "KHO_NO_AC_QUY", "KIEM_TRA_AN_TOAN"],
  },
];

const STRICT_SYMPTOM_CUES: Record<
  string,
  { toned: string[]; ascii: string[] }
> = {
  PHANH_KEU_RUNG: {
    toned: ["phanh", "thắng", "má phanh", "đĩa phanh"],
    ascii: ["phanh", "ma phanh", "dia phanh", "keu phanh", "dap phanh"],
  },
  DIEU_HOA_KHONG_MAT: {
    toned: ["điều hòa", "điều hoà", "máy lạnh", "gas lạnh", "lọc gió điều hòa"],
    ascii: ["dieu hoa", "may lanh", "khong mat", "gas dieu hoa"],
  },
  XE_RUNG_GIAT: {
    toned: ["rung giật", "hụt ga", "garanti", "bỏ máy", "chết máy", "kim phun", "bướm ga"],
    ascii: ["rung giat", "hut ga", "garanti", "chet may", "kim phun", "buom ga"],
  },
  DEN_BAO_LOI: {
    toned: ["đèn báo lỗi", "cá vàng", "táp lô", "báo lỗi"],
    ascii: ["den bao loi", "check engine", "tap lo", "obd"],
  },
  KHO_NO_AC_QUY: {
    toned: ["khó nổ", "không nổ", "đề yếu", "không đề", "ắc quy", "hết bình", "máy đề", "máy phát"],
    ascii: ["kho no", "khong no", "de yeu", "ac quy", "acquy", "het binh", "may de", "may phat"],
  },
  RO_RI_DAU_NUOC: {
    toned: ["rò dầu", "chảy dầu", "chảy nhớt", "nước làm mát", "quá nhiệt", "nóng máy", "sôi nước", "két nước"],
    ascii: ["ro dau", "chay dau", "nuoc lam mat", "qua nhiet", "nong may", "soi nuoc", "ket nuoc"],
  },
  KEU_GAM_LECH_LAI: {
    toned: ["kêu gầm", "lọc cọc", "phuộc", "giảm xóc", "thước lái", "lệch lái", "rô tuyn", "rung vô lăng", "gầm xe", "gầm kêu"],
    ascii: ["keu gam", "loc coc", "giam xoc", "thuoc lai", "lech lai", "ro tuyn", "rung vo lang"],
  },
  HOP_SO_GIAT_TRUOT: {
    toned: ["hộp số", "sang số", "trượt số", "ly hợp", "trượt côn", "vào số"],
    ascii: ["hop so", "sang so", "truot so", "ly hop", "kho vao so"],
  },
  MOP_THAN_VO: {
    toned: ["móp", "móp méo", "vết lõm", "bị lõm", "bị cấn", "thân vỏ"],
    ascii: ["mop meo", "than vo", "pdr", "dent"],
  },
  TRAY_XUOC_SON: {
    toned: ["xước", "trầy", "trầy xước", "tróc sơn", "bạc màu", "quẹt xe", "vết quẹt"],
    ascii: ["tray xuoc", "tray son", "son dam", "scratch"],
  },
  NUT_VO_CAN: {
    toned: ["nứt cản", "vỡ cản", "hở cản", "ba đờ sốc", "cản trước", "cản sau"],
    ascii: ["nut can", "vo can", "ba do soc", "bumper"],
  },
  NUT_VO_KINH: {
    toned: ["vỡ kính", "nứt kính", "rạn kính", "kính chắn gió", "kính cửa"],
    ascii: ["vo kinh", "nut kinh", "kinh chan gio", "glass shatter"],
  },
  VO_HONG_DEN: {
    toned: ["vỡ đèn", "nứt đèn", "đèn pha", "đèn hậu", "xi nhan", "đèn không sáng", "hấp hơi đèn"],
    ascii: ["vo den", "den pha", "den hau", "xi nhan", "lamp broken"],
  },
  XEP_NO_LOP: {
    toned: ["lốp", "vỏ xe", "xẹp lốp", "thủng lốp", "dính đinh", "nổ lốp", "rách lốp", "van lốp", "bánh xe"],
    ascii: ["xep lop", "thung lop", "dinh dinh", "no lop", "rach lop", "lop xe", "tire flat"],
  },
  CUA_KINH_DIEN_KET: {
    toned: ["kính điện", "lên kính", "kẹt kính", "khóa cửa", "tay nắm cửa", "gương chiếu hậu", "gập gương"],
    ascii: ["kinh dien", "khoa cua", "tay nam cua", "guong chieu hau", "gap guong"],
  },
  KIEM_TRA_AN_TOAN: {
    toned: ["đi xa", "đường dài", "kiểm tra tổng quát", "bảo dưỡng định kỳ", "kiểm tra xe cũ"],
    ascii: ["di xa", "duong dai", "kiem tra tong quat", "bao duong dinh ky", "kiem tra xe cu"],
  },
};

const HEAVY_OVERHAUL_SERVICE_CODES = new Set([
  "SON_PHUC_HOI_SAU",
  "SUA_VET_XUOC",
  "GO_MOP_NANG_SON_CHI_TIET",
  "SUA_MAY_NEN_DIEU_HOA",
  "SUA_HOP_SO",
  "THAY_PHUOC",
  "SUA_CHUA_TAY_LAI",
  "THAY_CAN_TRUOC_SAU",
  "THAY_CUM_DEN_PHA",
  "THAY_CUM_DEN_HAU",
  "THAY_KINH_CHAN_GIO",
  "THAY_KINH_CUA_SO",
  "THAY_LOP_MOI",
  "SUA_CHUA_KHONG_TAI",
]);

const SEVERE_TEXT_CUES = [
  "nặng",
  "sâu",
  "chạm tôn",
  "biến dạng",
  "vỡ nát",
  "nứt dài",
  "rách",
  "nổ lốp",
  "nổ",
  "phồng",
  "gãy",
  "chết lốc",
  "hỏng lốc",
  "trượt số mạnh",
  "chảy dầu phuộc",
  "chết máy",
];

function tokenizeTonedPadded(value?: string | null): string {
  if (!value) return "";
  const cleaned = value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? ` ${cleaned} ` : "";
}

function tokenizeAsciiPadded(value?: string | null): string {
  const norm = normalizeViText(value);
  if (!norm) return "";
  const cleaned = norm
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? ` ${cleaned} ` : "";
}

function matchSymptomWithText(sym: SymptomResponse, rawText: string): boolean {
  const toned = tokenizeTonedPadded(rawText);
  const ascii = tokenizeAsciiPadded(rawText);
  if (!toned && !ascii) return false;

  const code = (sym.code || "").trim().toUpperCase();
  const cues = STRICT_SYMPTOM_CUES[code];
  if (cues) {
    for (const w of cues.toned) {
      const tw = tokenizeTonedPadded(w).trim();
      if (tw && toned.includes(` ${tw} `)) return true;
    }
    for (const w of cues.ascii) {
      const aw = tokenizeAsciiPadded(w).trim();
      if (aw && ascii.includes(` ${aw} `)) return true;
    }
    return false;
  }

  const tonedName = tokenizeTonedPadded(sym.name).trim();
  return Boolean(tonedName && toned.includes(` ${tonedName} `));
}

export interface ServiceQuoteOverride {
  price: number;
  durationMin?: number;
  pricingSource?: string;
}

export interface InlineBookingFormProps {
  initialNote?: string;
  initialServiceIds?: string[];
  initialVehicleBrand?: string;
  initialPriceOverrides?: Record<string, ServiceQuoteOverride>;
  initialSymptomSummary?: string;
  initialSymptomQuery?: string;
  initialDamageImageBase64?: string;
  initialDamageImagesBase64?: string[];
  initialBooked?: BookingResponse | null;
  onBooked?: (booking: BookingResponse) => void;
}

export default function InlineBookingForm({
  initialNote = "",
  initialServiceIds = [],
  initialVehicleBrand = "",
  initialPriceOverrides,
  initialSymptomSummary,
  initialSymptomQuery,
  initialDamageImageBase64,
  initialDamageImagesBase64,
  initialBooked = null,
  onBooked,
}: InlineBookingFormProps) {
  const { user } = useAuth();
  const today = useMemo(() => toLocalDateStr(0), []);
  const tomorrow = useMemo(() => toLocalDateStr(1), []);
  const dayAfter = useMemo(() => toLocalDateStr(2), []);

  const [services, setServices] = useState<ServiceResponse[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(() =>
    Array.from(new Set(initialServiceIds.filter((id) => isUuid(id)))),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [showCatalogPicker, setShowCatalogPicker] = useState(
    initialServiceIds.length === 0,
  );

  // Triệu chứng xe & dịch vụ gợi ý tham khảo (tùy chọn, không bắt buộc)
  const [symptoms, setSymptoms] = useState<SymptomResponse[]>([]);
  const [selectedSymptomIds, setSelectedSymptomIds] = useState<string[]>([]);
  const [autoMatchedFromPrompt, setAutoMatchedFromPrompt] = useState(false);
  const [symptomCategory, setSymptomCategory] = useState<string>("ALL");
  const [symptomSearch, setSymptomSearch] = useState("");
  const [showSymptomPicker, setShowSymptomPicker] = useState(false);
  const [symptomSuggestions, setSymptomSuggestions] = useState<
    SymptomSuggestedServiceResponse[]
  >([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  const [vehicleBrand, setVehicleBrand] = useState<string>(() => {
    const clean = (initialVehicleBrand || "").split("/")[0]?.trim() ?? "";
    if (
      clean.toLowerCase().includes("phổ thông") ||
      clean.toLowerCase().includes("mặc định")
    ) {
      return "";
    }
    return clean;
  });
  const [quoteMap, setQuoteMap] = useState<Record<string, ServiceQuoteOverride>>(
    () => initialPriceOverrides ?? {},
  );
  const [loadingQuotes, setLoadingQuotes] = useState(false);

  const [date, setDate] = useState<string>(tomorrow);
  const [slots, setSlots] = useState<AvailabilitySlotResponse[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [selectedSlotStartAt, setSelectedSlotStartAt] = useState<string>("");

  const [licensePlate, setLicensePlate] = useState("");
  const [customerNote, setCustomerNote] = useState(initialNote);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [booked, setBooked] = useState<BookingResponse | null>(initialBooked);

  // Đồng bộ khi initialServiceIds thay đổi (VD: nhấn nút Đặt lịch trên báo cáo hư hỏng)
  const initialIdsKey = useMemo(
    () => initialServiceIds.filter((id) => isUuid(id)).join(","),
    [initialServiceIds],
  );
  useEffect(() => {
    if (!initialIdsKey) return;
    const ids = Array.from(new Set(initialIdsKey.split(",").filter(Boolean)));
    setSelectedServiceIds((prev) => (prev.length === 0 ? ids : prev));
  }, [initialIdsKey]);

  // 1. Tải danh sách dịch vụ đang hoạt động từ inventory-service (public)
  useEffect(() => {
    if (booked) {
      setLoadingServices(false);
      return;
    }
    let cancelled = false;
    setLoadingServices(true);
    inventoryApi
      .listServices({ isActive: true, size: 100 })
      .then((page) => {
        if (cancelled) return;
        const items = page.items ?? [];
        setServices(items);
        // Lọc lại selectedServiceIds chỉ giữ các id thực sự có trong catalog đang hoạt động
        const validSet = new Set(items.map((s) => s.id));
        setSelectedServiceIds((prev) => prev.filter((id) => validSet.has(id)));
      })
      .catch(() => {
        if (!cancelled) setServices([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingServices(false);
      });
    return () => {
      cancelled = true;
    };
  }, [booked]);

  // 1b. Tải danh mục triệu chứng phổ biến & CHỈ tự động khớp từ lời mô tả thực tế của khách (`initialSymptomQuery`)
  // Tuyệt đối không quét văn bản giải thuật của AI (`initialSymptomSummary`/`repair_recommendation`) để tránh suy diễn lan sang bộ phận khác.
  useEffect(() => {
    if (booked) return;
    let cancelled = false;
    inventoryApi
      .listSymptoms()
      .then((list) => {
        if (cancelled) return;
        const safeList = list ?? [];
        setSymptoms(safeList);
        const customerSpokenText = (initialSymptomQuery || "").trim();
        if (customerSpokenText) {
          const matchedIds = safeList
            .filter((sym) => matchSymptomWithText(sym, customerSpokenText))
            .map((sym) => sym.id);
          if (matchedIds.length > 0) {
            setSelectedSymptomIds((prev) =>
              prev.length === 0 ? matchedIds : prev,
            );
            setAutoMatchedFromPrompt(true);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setSymptoms([]);
      });
    return () => {
      cancelled = true;
    };
  }, [booked, initialSymptomQuery]);

  // 1c. Tra dịch vụ gợi ý tham khảo theo triệu chứng & dòng xe đang nhập
  const selectedSymptomIdsKey = useMemo(
    () => selectedSymptomIds.join(","),
    [selectedSymptomIds],
  );
  useEffect(() => {
    if (booked || selectedSymptomIds.length === 0) {
      setSymptomSuggestions([]);
      return;
    }
    let cancelled = false;
    const { brand, model } = parseBrandModel(vehicleBrand);
    setLoadingSuggestions(true);
    inventoryApi
      .suggestServicesBySymptoms({
        symptomIds: selectedSymptomIds,
        brand,
        model,
      })
      .then((res) => {
        if (!cancelled) setSymptomSuggestions(res ?? []);
      })
      .catch(() => {
        if (!cancelled) setSymptomSuggestions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSuggestions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [booked, selectedSymptomIdsKey, vehicleBrand]);

  // 2. Tra giá tham khảo thực tế từ DB theo hãng/dòng xe mỗi khi đổi dòng xe hoặc thêm dịch vụ
  const selectedIdsKey = useMemo(
    () => selectedServiceIds.join(","),
    [selectedServiceIds],
  );
  useEffect(() => {
    if (booked || selectedServiceIds.length === 0) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const { brand, model } = parseBrandModel(vehicleBrand);
      setLoadingQuotes(true);
      Promise.all(
        selectedServiceIds.map((svcId) =>
          inventoryApi
            .getServiceQuote(svcId, { brand, model })
            .then((q) => ({ svcId, q }))
            .catch(() => null),
        ),
      )
        .then((results) => {
          if (cancelled) return;
          setQuoteMap((prev) => {
            const next = { ...prev };
            for (const entry of results) {
              if (!entry) continue;
              next[entry.svcId] = {
                price: Math.round(entry.q.unitPrice),
                durationMin: entry.q.durationMinutes,
                pricingSource: entry.q.pricingSource,
              };
            }
            return next;
          });
        })
        .finally(() => {
          if (!cancelled) setLoadingQuotes(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [booked, selectedIdsKey, vehicleBrand]);

  // 3. Tự động tải khung giờ còn trống mỗi khi đổi dịch vụ hoặc ngày hẹn
  useEffect(() => {
    if (booked || !user || selectedServiceIds.length === 0 || !date) {
      setSlots([]);
      setSelectedSlotStartAt("");
      setSlotError(null);
      return;
    }
    let cancelled = false;
    setLoadingSlots(true);
    setSlotError(null);
    setSelectedSlotStartAt("");

    bookingApi
      .getAvailability({
        from: date,
        to: date,
        serviceIds: selectedServiceIds,
      })
      .then((res) => {
        if (cancelled) return;
        setSlots(res ?? []);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSlots([]);
        setSlotError(
          err instanceof Error
            ? err.message
            : "Không thể tải khung giờ trống cho ngày này.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [booked, user, selectedServiceIds, date]);

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
    setSubmitError(null);
  };

  const filteredSymptoms = useMemo(() => {
    const activeTab = SYMPTOM_CATEGORY_TABS.find(
      (t) => t.key === symptomCategory,
    );
    const normSearch = normalizeViText(symptomSearch);
    return symptoms.filter((sym) => {
      if (
        activeTab &&
        activeTab.key !== "ALL" &&
        !activeTab.codes.includes(sym.code)
      ) {
        return false;
      }
      if (!normSearch) return true;
      return (
        normalizeViText(sym.name).includes(normSearch) ||
        normalizeViText(sym.keywords).includes(normSearch)
      );
    });
  }, [symptoms, symptomCategory, symptomSearch]);

  const initialDirectServiceSet = useMemo(
    () => new Set(initialServiceIds.filter((id) => isUuid(id))),
    [initialServiceIds],
  );

  // Lọc gợi ý dịch vụ theo triệu chứng để không liệt kê dàn trải các gói mâu thuẫn nặng/nhẹ
  // hoặc trùng nhóm hư hỏng đã được nhận diện trực tiếp từ ảnh AI.
  const displayedSymptomSuggestions = useMemo(() => {
    if (symptomSuggestions.length === 0) return [];
    if (!autoMatchedFromPrompt) {
      // Khi khách chủ động bấm chọn triệu chứng trong bộ lọc: vẫn giữ gọn (RECOMMENDED + tối đa 2 OPTIONAL sát nhất mỗi triệu chứng)
      const optBySym = new Map<string, number>();
      return symptomSuggestions.filter((sg) => {
        if (sg.suggestionType === "RECOMMENDED") return true;
        const key = sg.matchedSymptomCode || "_ALL_";
        const c = optBySym.get(key) ?? 0;
        if (c >= 2) return false;
        optBySym.set(key, c + 1);
        return true;
      });
    }

    // Tìm các nhóm triệu chứng đã có dịch vụ khớp trực tiếp từ ảnh AI để không gợi ý đè các mức nhẹ/nặng mâu thuẫn
    const symptomsCoveredByImage = new Set<string>();
    for (const sg of symptomSuggestions) {
      if (sg.matchedSymptomCode && initialDirectServiceSet.has(sg.serviceId)) {
        symptomsCoveredByImage.add(sg.matchedSymptomCode);
      }
    }

    const tonedQuery = tokenizeTonedPadded(initialSymptomQuery);
    const hasSevereCue = SEVERE_TEXT_CUES.some((cue) => {
      const tc = tokenizeTonedPadded(cue).trim();
      return Boolean(tc && tonedQuery.includes(` ${tc} `));
    });

    const optBySym = new Map<string, number>();
    return symptomSuggestions.filter((sg) => {
      const symCode = sg.matchedSymptomCode || "_ALL_";
      if (symptomsCoveredByImage.has(symCode)) {
        return false;
      }
      if (sg.suggestionType === "RECOMMENDED") {
        return true;
      }
      const svcCode = (sg.serviceCode || "").trim().toUpperCase();
      if (!hasSevereCue && HEAVY_OVERHAUL_SERVICE_CODES.has(svcCode)) {
        return false;
      }
      const c = optBySym.get(symCode) ?? 0;
      const maxOpt = hasSevereCue ? 2 : 1;
      if (c >= maxOpt) return false;
      optBySym.set(symCode, c + 1);
      return true;
    });
  }, [
    symptomSuggestions,
    autoMatchedFromPrompt,
    initialDirectServiceSet,
    initialSymptomQuery,
  ]);
  const selectedServices = useMemo(() => {
    const byId = new Map(services.map((s) => [s.id, s]));
    return selectedServiceIds
      .map((id) => byId.get(id))
      .filter((s): s is ServiceResponse => Boolean(s));
  }, [services, selectedServiceIds]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.code && s.code.toLowerCase().includes(q)) ||
        (s.categoryName && s.categoryName.toLowerCase().includes(q)),
    );
  }, [services, searchQuery]);

  const getServicePrice = (svc: ServiceResponse): number =>
    quoteMap[svc.id]?.price ?? svc.baseLaborPrice ?? 0;

  const getServiceDuration = (svc: ServiceResponse): number =>
    quoteMap[svc.id]?.durationMin ?? svc.duration_minutes ?? 0;

  const totalDuration = useMemo(
    () => selectedServices.reduce((sum, s) => sum + getServiceDuration(s), 0),
    [selectedServices, quoteMap],
  );
  const totalLabor = useMemo(
    () => selectedServices.reduce((sum, s) => sum + getServicePrice(s), 0),
    [selectedServices, quoteMap],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!user) {
      setSubmitError("Vui lòng đăng nhập tài khoản khách hàng trước khi đặt lịch.");
      return;
    }
    if (selectedServiceIds.length === 0) {
      setSubmitError("Vui lòng chọn ít nhất một dịch vụ.");
      return;
    }
    if (!selectedSlotStartAt) {
      setSubmitError("Vui lòng chọn một khung giờ còn trống.");
      return;
    }
    const cleanPlate = normalizeLicensePlate(licensePlate);
    if (!cleanPlate) {
      setSubmitError("Vui lòng nhập biển số xe (VD: 51H-123.45).");
      return;
    }

    const parsedVehicle = parseBrandModel(vehicleBrand);
    const trimmedVehicle = vehicleBrand.trim();
    const fallbackParts = trimmedVehicle ? trimmedVehicle.split(/\s+/) : [];
    const reqBrand =
      parsedVehicle.brand ||
      (fallbackParts.length > 0 ? fallbackParts[0] : undefined);
    const reqModel =
      parsedVehicle.model ||
      (fallbackParts.length > 1 ? fallbackParts.slice(1).join(" ") : undefined);

    setSubmitting(true);
    try {
      let uploadedDamageUrl: string | undefined;
      const imagesToUpload = (
        initialDamageImagesBase64 && initialDamageImagesBase64.length > 0
          ? initialDamageImagesBase64
          : initialDamageImageBase64
            ? [initialDamageImageBase64]
            : []
      )
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 5);

      if (imagesToUpload.length > 0) {
        const uploadedUrls = await Promise.all(
          imagesToUpload.map((b64) =>
            bookingApi
              .uploadDamageImage(b64)
              .then((res) => res?.url?.trim() || "")
              .catch(() => ""),
          ),
        );
        uploadedDamageUrl = serializeDamageImageUrls(uploadedUrls);
      }

      const selectedSymptomNames = symptoms
        .filter((s) => selectedSymptomIds.includes(s.id))
        .map((s) => s.name);
      const selectedServiceNames = selectedServices
        .map((s) => s.name)
        .filter(Boolean);
      const mergedSymptomSummary = [
        initialSymptomSummary?.trim(),
        selectedSymptomNames.length > 0
          ? `[Triệu chứng khách chọn]: ${selectedSymptomNames.join(", ")}`
          : "",
        selectedServiceNames.length > 0
          ? `[Dịch vụ khách đăng ký]: ${selectedServiceNames.join("; ")}`
          : "",
        customerNote.trim()
          ? `[Ghi chú thêm của khách]: ${customerNote.trim()}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const created = await bookingApi.createBooking({
        startAt: selectedSlotStartAt,
        serviceIds: selectedServiceIds,
        licensePlate: cleanPlate,
        customerNote: customerNote.trim() || undefined,
        vehicleBrand: reqBrand,
        vehicleModel: reqModel,
        symptomSummary: mergedSymptomSummary || undefined,
        damageImageUrl: uploadedDamageUrl,
      });
      setBooked(created);
      onBooked?.(created);
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Đặt lịch không thành công. Vui lòng thử lại.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (booked) {
    const svcNames = (booked.services ?? [])
      .map((s) => s.serviceNameSnapshot)
      .filter(Boolean)
      .join(", ");
    return (
      <div className="mt-3 p-3.5 rounded-xl bg-green-50 border border-green-200 text-xs text-green-900 space-y-1.5">
        <div className="font-bold text-sm text-green-800 flex items-center gap-1.5">
          <IconCheck size={16} />
          <span>Đặt lịch hẹn thành công!</span>
        </div>
        <div>
          • Mã lịch hẹn: <strong className="font-mono">{booked.id}</strong>
        </div>
        <div>
          • Thời gian: <strong>{formatSlotDateTime(booked.startAt)}</strong>
        </div>
        <div>
          • Biển số xe: <strong>{booked.licensePlateSnapshot}</strong>
        </div>
        {svcNames && (
          <div>
            • Dịch vụ: <strong>{svcNames}</strong>
          </div>
        )}
        <div className="pt-1">
          <Link
            to="/profile"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary font-semibold underline hover:opacity-80"
          >
            Xem lịch hẹn của tôi →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-3 bg-white rounded-xl border border-primary/25 shadow-sm overflow-hidden text-ink"
    >
      <div className="px-3.5 py-2.5 bg-primary/5 border-b border-primary/15 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 font-bold text-xs text-primary">
          <IconWrench size={14} />
          <span>Đặt lịch sửa chữa tại AutoCare</span>
        </div>
        {totalDuration > 0 && (
          <span className="text-[11px] font-semibold text-ink">
            {selectedServices.length} dịch vụ · ~{totalDuration} phút ·{" "}
            <span className="text-primary">{formatVnd(totalLabor)}</span>
          </span>
        )}
      </div>

      <div className="p-3.5 space-y-3">
        {(initialDamageImageBase64 || initialSymptomSummary) && (
          <div className="p-2 rounded-lg bg-primary/5 border border-primary/15 flex items-center gap-2.5 text-[11px] text-ink">
            {initialDamageImageBase64 && (
              <img
                src={
                  initialDamageImageBase64.startsWith("data:")
                    ? initialDamageImageBase64
                    : `data:image/jpeg;base64,${initialDamageImageBase64}`
                }
                alt="Ảnh hư hỏng đính kèm"
                className="w-11 h-11 rounded-md object-cover border border-ink/10 shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="font-semibold text-primary">
                Hồ sơ giám định AI sẽ được lưu kèm lịch hẹn
              </div>
              <div className="text-ink-muted truncate">
                Ảnh hư hỏng, hãng/dòng xe và triệu chứng AI sẽ hiển thị trực tiếp cho Tư vấn viên &amp; Thợ.
              </div>
            </div>
          </div>
        )}

        {/* 0. Dòng xe áp dụng báo giá DB */}
        <div>
          <label className="block text-xs font-semibold text-ink mb-1 flex items-center gap-1">
            <IconCar size={13} className="text-primary" />
            <span>Hãng &amp; dòng xe (để tính giá tham khảo theo DB)</span>
          </label>
          <input
            type="text"
            value={vehicleBrand}
            onChange={(e) => setVehicleBrand(e.target.value)}
            placeholder="VD: Toyota Vios, Mazda CX-5, Mercedes C200, Kia Morning..."
            maxLength={80}
            className="w-full h-8 px-2.5 rounded-lg border border-ink/15 bg-white text-xs text-ink outline-none focus:border-primary"
          />
          {loadingQuotes && (
            <div className="text-[10px] text-primary mt-0.5">
              Đang cập nhật giá tham khảo theo dòng xe từ DB...
            </div>
          )}
        </div>

        {/* 0b. Gợi ý dịch vụ theo triệu chứng (tự khớp prompt + phân loại nhóm dễ chọn) */}
        {symptoms.length > 0 && (
          <div className="rounded-lg border border-ink/10 bg-bgsoft/40 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-ink">
                🩺 Gợi ý dịch vụ theo triệu chứng{" "}
                <span className="font-normal text-[11px] text-ink-muted">
                  (tuỳ chọn, có thể bỏ qua)
                </span>
              </span>
              <div className="flex items-center gap-2">
                {selectedSymptomIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSymptomIds([]);
                      setAutoMatchedFromPrompt(false);
                    }}
                    className="text-[11px] text-ink-muted hover:text-red-600"
                  >
                    Bỏ chọn
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowSymptomPicker((v) => !v)}
                  className="text-[11px] font-semibold text-primary hover:underline shrink-0"
                >
                  {showSymptomPicker
                    ? "Thu gọn bộ chọn"
                    : selectedSymptomIds.length > 0
                      ? `Đổi / thêm triệu chứng (${selectedSymptomIds.length})`
                      : "Chọn theo nhóm triệu chứng"}
                </button>
              </div>
            </div>

            {autoMatchedFromPrompt && selectedSymptomIds.length > 0 && (
              <div className="text-[11px] text-primary bg-primary/5 border border-primary/15 rounded-md px-2 py-1">
                Đã tự động nhận diện triệu chứng từ nội dung bạn vừa trao đổi:
                {" "}
                <strong>
                  {symptoms
                    .filter((s) => selectedSymptomIds.includes(s.id))
                    .map((s) => s.name)
                    .join(", ")}
                </strong>
              </div>
            )}

            {showSymptomPicker && (
              <div className="space-y-2 pt-1">
                {/* Phân loại nhóm triệu chứng */}
                <div className="flex items-center gap-1 flex-wrap">
                  {SYMPTOM_CATEGORY_TABS.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setSymptomCategory(tab.key)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                        symptomCategory === tab.key
                          ? "bg-primary/10 text-primary border-primary/40"
                          : "bg-white text-ink-muted border-ink/10 hover:border-primary/30"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Ô tìm nhanh triệu chứng */}
                <div className="relative">
                  <IconSearch
                    size={12}
                    className="text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={symptomSearch}
                    onChange={(e) => setSymptomSearch(e.target.value)}
                    placeholder="Lọc triệu chứng (VD: phanh kêu, điều hòa, móp, xẹp lốp...)"
                    className="w-full h-7 pl-7 pr-2.5 rounded-md border border-ink/15 bg-white text-[11px] text-ink outline-none focus:border-primary"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {filteredSymptoms.length === 0 ? (
                    <span className="text-[11px] text-ink-muted italic">
                      Không có triệu chứng khớp từ khóa trong nhóm này.
                    </span>
                  ) : (
                    filteredSymptoms.map((sym) => {
                      const active = selectedSymptomIds.includes(sym.id);
                      return (
                        <button
                          key={sym.id}
                          type="button"
                          onClick={() => {
                            setAutoMatchedFromPrompt(false);
                            setSelectedSymptomIds((prev) =>
                              prev.includes(sym.id)
                                ? prev.filter((x) => x !== sym.id)
                                : [...prev, sym.id],
                            );
                          }}
                          className={`px-2 py-1 rounded-full text-[11px] border transition-colors ${
                            active
                              ? "bg-primary text-white border-primary font-medium"
                              : "bg-white text-ink border-ink/15 hover:border-primary/40"
                          }`}
                        >
                          {sym.name}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {loadingSuggestions && (
              <div className="text-[11px] text-ink-muted">
                Đang gợi ý dịch vụ phù hợp...
              </div>
            )}

            {!loadingSuggestions && displayedSymptomSuggestions.length > 0 && (
              <div className="space-y-1.5 pt-1 border-t border-ink/10">
                <div className="text-[11px] text-ink-muted">
                  Phân loại dịch vụ theo triệu chứng (bấm <strong>+ Thêm</strong> để đưa vào lịch hẹn, không bắt buộc):
                </div>
                {displayedSymptomSuggestions.map((sg) => {
                  const picked = selectedServiceIds.includes(sg.serviceId);
                  const isRec = sg.suggestionType === "RECOMMENDED";
                  return (
                    <div
                      key={sg.serviceId}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-ink/10 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.2 rounded text-[10px] font-semibold shrink-0 ${
                              isRec
                                ? "bg-amber-100 text-amber-800"
                                : "bg-ink/5 text-ink-muted"
                            }`}
                          >
                            {isRec
                              ? "Khớp mô tả · Khuyên kiểm tra"
                              : "Gợi ý tham khảo thêm"}
                          </span>
                          <span className="font-medium text-ink truncate">
                            {sg.serviceName}
                          </span>
                        </div>
                        <div className="text-[11px] text-ink-muted truncate">
                          ~{sg.durationMinutes}p · Giá ước tính:{" "}
                          <strong className="text-primary">
                            {formatVnd(sg.unitPrice)}
                          </strong>
                          {sg.reason ? ` · ${sg.reason}` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleService(sg.serviceId)}
                        className={`px-2 py-1 rounded-md text-[11px] font-semibold shrink-0 transition-colors ${
                          picked
                            ? "bg-green-100 text-green-800 hover:bg-red-50 hover:text-red-700"
                            : "bg-primary/10 text-primary hover:bg-primary hover:text-white"
                        }`}
                      >
                        {picked ? "Đã chọn ✓" : "+ Thêm"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 1. Dịch vụ đã gắn sẵn & tìm kiếm thêm/xóa */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-ink">
              1. Dịch vụ sửa chữa <span className="text-red-500">*</span>
            </label>
            <button
              type="button"
              onClick={() => setShowCatalogPicker((v) => !v)}
              className="text-[11px] font-semibold text-primary hover:underline"
            >
              {showCatalogPicker
                ? "Thu gọn danh sách"
                : "+ Tìm & thêm dịch vụ khác"}
            </button>
          </div>

          {/* Danh sách dịch vụ đang được chọn (tích sẵn từ AI hoặc khách chọn) */}
          {selectedServices.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] text-ink-muted">
                Đã chọn ({selectedServices.length}) — bấm × để bỏ chọn:
              </div>
              {selectedServices.map((svc) => {
                const q = quoteMap[svc.id];
                const price = getServicePrice(svc);
                const dur = getServiceDuration(svc);
                const isVehiclePriced =
                  q?.pricingSource === "EXACT" || q?.pricingSource === "BRAND";
                return (
                  <div
                    key={svc.id}
                    className="px-2.5 py-2 rounded-lg border border-primary/40 bg-primary/5 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-ink truncate">
                          {svc.name}
                        </span>
                        {initialDirectServiceSet.has(svc.id) && (
                          <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold shrink-0">
                            Khớp trực tiếp (Ảnh / AI)
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-ink-muted flex items-center gap-1.5 flex-wrap">
                        <span>~{dur} phút</span>
                        <span>·</span>
                        <span className="font-semibold text-primary">
                          Ước tính: {formatVnd(price)}
                        </span>
                        {isVehiclePriced && (
                          <span className="px-1.5 py-0.2 rounded bg-green-100 text-green-800 text-[10px] font-medium">
                            Giá DB theo xe
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleService(svc.id)}
                      title="Bỏ dịch vụ này"
                      className="w-6 h-6 rounded-full bg-white hover:bg-red-50 text-ink-muted hover:text-red-600 border border-ink/10 flex items-center justify-center shrink-0 transition-colors"
                    >
                      <IconClose size={12} />
                    </button>
                  </div>
                );
              })}
              <div className="text-[10.5px] text-ink-muted italic pt-0.5">
                * Lưu ý: Thời gian và mức giá trên là ước tính ban đầu để tham khảo đặt lịch; chi phí chính thức sẽ được xác nhận sau khi kiểm tra xe trực tiếp tại xưởng.
              </div>
            </div>
          )}
          {(showCatalogPicker || selectedServices.length === 0) && (
            <div className="space-y-1.5 pt-1">
              <div className="relative">
                <IconSearch
                  size={13}
                  className="text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm dịch vụ theo tên, nhóm hoặc mã (VD: gò móp, sơn, đèn, kính, lốp...)"
                  className="w-full h-8 pl-8 pr-7 rounded-lg border border-ink/15 bg-bgsoft/40 text-xs text-ink outline-none focus:border-primary focus:bg-white"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                  >
                    <IconClose size={12} />
                  </button>
                )}
              </div>

              {loadingServices ? (
                <div className="text-xs text-ink-muted py-2">
                  Đang tải danh sách dịch vụ...
                </div>
              ) : filteredServices.length === 0 ? (
                <div className="text-xs text-ink-muted py-1.5">
                  Không tìm thấy dịch vụ phù hợp với "{searchQuery}".
                </div>
              ) : (
                <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                  {filteredServices.map((svc) => {
                    const checked = selectedServiceIds.includes(svc.id);
                    const price = getServicePrice(svc);
                    const dur = getServiceDuration(svc);
                    return (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => toggleService(svc.id)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${
                          checked
                            ? "border-primary bg-primary/10 text-ink"
                            : "border-ink/10 bg-bgsoft/50 hover:border-primary/40 text-ink"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? "bg-primary border-primary text-white"
                                : "border-ink/25 bg-white"
                            }`}
                          >
                            {checked && <IconCheck size={11} />}
                          </span>
                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              {svc.name}
                            </div>
                            {svc.categoryName && (
                              <div className="text-[10px] text-ink-muted truncate">
                                {svc.categoryName}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="text-[11px] text-ink-muted shrink-0">
                          {dur}p · {formatVnd(price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. Chọn ngày hẹn */}
        <div>
          <label className="block text-xs font-semibold text-ink mb-1.5">
            2. Chọn ngày hẹn <span className="text-red-500">*</span>
          </label>
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              type="date"
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-ink/15 bg-white text-xs text-ink outline-none focus:border-primary"
            />
            {[
              { label: "Hôm nay", val: today },
              { label: "Ngày mai", val: tomorrow },
              { label: "Ngày kia", val: dayAfter },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setDate(opt.val)}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-medium border transition-colors ${
                  date === opt.val
                    ? "bg-primary text-white border-primary"
                    : "bg-bgsoft border-ink/10 text-ink hover:border-primary/40"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 3. Chọn khung giờ trống */}
        <div>
          <label className="block text-xs font-semibold text-ink mb-1.5 flex items-center gap-1">
            <IconClock size={13} className="text-primary" />
            <span>
              3. Chọn khoảng giờ trống <span className="text-red-500">*</span>
            </span>
          </label>

          {!user ? (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center justify-between gap-2 flex-wrap">
              <span>Đăng nhập để xem giờ trống và đặt lịch trực tiếp.</span>
              <Link
                to="/login"
                className="px-2.5 py-1 rounded-md bg-primary text-white font-semibold hover:opacity-90"
              >
                Đăng nhập
              </Link>
            </div>
          ) : selectedServiceIds.length === 0 ? (
            <div className="text-[11px] text-ink-muted italic">
              Hãy chọn ít nhất 1 dịch vụ ở bước 1 để hệ thống hiển thị các khung giờ còn trống.
            </div>
          ) : loadingSlots ? (
            <div className="text-xs text-ink-muted py-1.5">
              Đang kiểm tra khung giờ trống từ xưởng...
            </div>
          ) : slotError ? (
            <div className="text-xs text-red-600 flex items-center gap-1">
              <IconWarning size={13} />
              <span>{slotError}</span>
            </div>
          ) : slots.length === 0 ? (
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
              Không còn khung giờ trống trong ngày này. Vui lòng chọn ngày khác.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto pr-1">
              {slots.map((slot) => {
                const isSelected = selectedSlotStartAt === slot.startAt;
                return (
                  <button
                    key={slot.startAt}
                    type="button"
                    onClick={() => {
                      setSelectedSlotStartAt(slot.startAt);
                      setSubmitError(null);
                    }}
                    className={`px-2 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                      isSelected
                        ? "bg-primary text-white border-primary shadow-sm"
                        : "bg-white border-ink/15 text-ink hover:border-primary/50 hover:bg-primary/5"
                    }`}
                  >
                    {formatSlotTime(slot.startAt)} – {formatSlotTime(slot.endAt)}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Thông tin xe & ghi chú */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              4. Biển số xe <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={licensePlate}
              onChange={(e) => setLicensePlate(e.target.value)}
              placeholder="VD: 51H-123.45"
              maxLength={20}
              className="w-full h-9 px-2.5 rounded-lg border border-ink/15 bg-white text-xs text-ink uppercase outline-none focus:border-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">
              Ghi chú (tuỳ chọn)
            </label>
            <input
              type="text"
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
              placeholder="VD: Kiểm tra thêm phanh trước..."
              maxLength={1000}
              className="w-full h-9 px-2.5 rounded-lg border border-ink/15 bg-white text-xs text-ink outline-none focus:border-primary"
            />
          </div>
        </div>

        {submitError && (
          <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-1.5">
            <IconWarning size={14} className="shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="pt-1 flex items-center justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={
              submitting ||
              !user ||
              selectedServiceIds.length === 0 ||
              !selectedSlotStartAt ||
              !licensePlate.trim()
            }
          >
            <IconCheck size={14} />
            <span>{submitting ? "Đang đặt lịch..." : "Xác nhận đặt lịch"}</span>
          </Button>
        </div>
      </div>
    </form>
  );
}
