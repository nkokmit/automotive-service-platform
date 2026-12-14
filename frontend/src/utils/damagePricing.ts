import { inventoryApi } from "../api/endpoints/inventory";
import type {
  DamageRegion,
  DetectionResponse,
  RecommendedItem,
} from "../api/endpoints/ai";
import type { ServiceResponse } from "../api/types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value?: string | null): boolean {
  return Boolean(value && UUID_RE.test(value.trim()));
}

/** Danh sách hãng xe & dòng xe phổ biến khớp trực tiếp bảng giá DB `service_vehicle_pricings`. */
export const VEHICLE_BRAND_MODELS: Record<string, string[]> = {
  Toyota: ["Vios", "Camry", "Corolla Cross", "Fortuner", "Innova", "Wigo"],
  Honda: ["City", "Civic", "CR-V", "HR-V", "Brio"],
  Hyundai: ["Accent", "Elantra", "Grand i10", "SantaFe", "Tucson", "Creta"],
  Kia: ["Morning", "Seltos", "Sorento", "Carnival", "K3"],
  Mazda: ["3", "CX-5", "CX-8", "2"],
  VinFast: ["VF3", "VF5", "VF6", "VF7", "VF8", "VF9", "Fadil"],
  Ford: ["Ranger", "Everest", "Territory"],
  Mitsubishi: ["Xpander", "Xforce", "Attrage"],
  "Mercedes-Benz": ["C200", "C300", "E200", "E300", "GLC"],
  BMW: ["320i", "X3", "X5"],
  Audi: ["A4", "A6", "Q5"],
  Lexus: ["RX350", "ES250", "NX350"],
  Volvo: ["XC60", "XC90"],
  Porsche: ["Macan", "Cayenne"],
  "Land Rover": ["Range Rover", "Defender"],
};

export const VEHICLE_BRAND_LIST = Object.keys(VEHICLE_BRAND_MODELS);

/**
 * Trích xuất "Hãng xe Dòng xe" (hoặc Hãng xe) nếu người dùng nhắc đến trong câu chat.
 * Trả về `undefined` nếu không tìm thấy (chỉ gán khi có sẵn).
 */
export function extractVehicleFromPrompt(text?: string | null): string | undefined {
  if (!text) return undefined;
  const lower = ` ${text.toLowerCase()} `;

  // Ưu tiên khớp cả hãng + dòng xe cụ thể trước
  for (const [brand, models] of Object.entries(VEHICLE_BRAND_MODELS)) {
    for (const model of models) {
      const mLower = model.toLowerCase();
      const bLower = brand.toLowerCase();
      const shortBrand = bLower === "mercedes-benz" ? "mercedes" : bLower;
      if (
        lower.includes(` ${bLower} ${mLower}`) ||
        lower.includes(` ${shortBrand} ${mLower}`) ||
        (mLower.length >= 3 && lower.includes(` ${mLower} `))
      ) {
        return `${brand} ${model}`;
      }
    }
  }

  // Fallback: chỉ khớp tên hãng xe
  for (const [alias, canonical] of BRAND_ALIASES) {
    if (lower.includes(` ${alias} `) || lower.includes(` ${alias},`) || lower.includes(` ${alias}.`)) {
      const displayBrand =
        VEHICLE_BRAND_LIST.find((b) => b.toUpperCase() === canonical) ?? canonical;
      return displayBrand;
    }
  }
  return undefined;
}

const BRAND_ALIASES: Array<[string, string]> = [
  ["mercedes-maybach", "MERCEDES-BENZ"],
  ["mercedes-benz", "MERCEDES-BENZ"],
  ["mercedes", "MERCEDES-BENZ"],
  ["range rover", "LAND ROVER"],
  ["land rover", "LAND ROVER"],
  ["mitsubishi", "MITSUBISHI"],
  ["vinfast", "VINFAST"],
  ["hyundai", "HYUNDAI"],
  ["porsche", "PORSCHE"],
  ["toyota", "TOYOTA"],
  ["honda", "HONDA"],
  ["mazda", "MAZDA"],
  ["lexus", "LEXUS"],
  ["volvo", "VOLVO"],
  ["ford", "FORD"],
  ["audi", "AUDI"],
  ["bmw", "BMW"],
  ["kia", "KIA"],
];

const MODEL_NORMALIZE: Record<string, string> = {
  CX5: "CX-5",
  CX8: "CX-8",
  CRV: "CR-V",
  HRV: "HR-V",
  "SANTA FE": "SANTAFE",
  I10: "GRAND I10",
  "VF 3": "VF3",
  "VF 5": "VF5",
  "VF 6": "VF6",
  "VF 7": "VF7",
  "VF 8": "VF8",
  "VF 9": "VF9",
  MAZDA3: "3",
};

/**
 * Tách chuỗi dòng xe (VD: "Toyota Vios / Sedan Hạng B-C" hoặc "Mercedes C200")
 * thành `{ brand, model }` chuẩn UPPERCASE khớp bảng `service_vehicle_pricings`.
 */
export function parseBrandModel(vehicleText?: string | null): {
  brand?: string;
  model?: string;
} {
  if (!vehicleText) return {};
  // Nếu chuỗi có dấu "/" từ preset (VD: "Toyota Vios / Sedan Hạng B-C"), lấy phần trước "/"
  const beforeSlash = vehicleText.split("/")[0]?.trim() ?? "";
  const raw = beforeSlash.replace(/\s+/g, " ").trim();
  if (
    !raw ||
    raw.toLowerCase().includes("phổ thông") ||
    raw.toLowerCase().includes("mặc định")
  ) {
    return {};
  }

  const lower = raw.toLowerCase();
  for (const [alias, canonical] of BRAND_ALIASES) {
    if (lower === alias) {
      return { brand: canonical };
    }
    if (lower.startsWith(`${alias} `)) {
      const restRaw = raw.slice(alias.length).trim().toUpperCase();
      const model = MODEL_NORMALIZE[restRaw] ?? restRaw;
      return { brand: canonical, model: model || undefined };
    }
  }

  const parts = raw.split(" ");
  const brand = parts[0]?.toUpperCase();
  const restRaw = parts.slice(1).join(" ").trim().toUpperCase();
  const model = restRaw ? (MODEL_NORMALIZE[restRaw] ?? restRaw) : undefined;
  return { brand: brand || undefined, model };
}

const DAMAGE_CLASS_TO_SERVICE_CODES: Record<
  string,
  { low?: string[]; medium?: string[]; high?: string[]; default: string[] }
> = {
  dent: {
    low: ["GO_MOP_KHONG_SON", "SON_CAN_VA", "GO_MOP_THAN_VO"],
    medium: ["GO_MOP_THAN_VO", "SON_CAN_VA"],
    high: ["GO_MOP_NANG_SON_CHI_TIET", "GO_MOP_THAN_VO"],
    default: ["GO_MOP_THAN_VO", "GO_MOP_KHONG_SON"],
  },
  scratch: {
    low: ["PHUC_HOI_NHE_NGOAI_THAT", "SVC-POLISH", "SON_DAM_CUC_BO"],
    medium: ["SON_DAM_CUC_BO", "SUA_VET_XUOC"],
    high: ["SON_PHUC_HOI_SAU", "SUA_VET_XUOC"],
    default: ["SON_DAM_CUC_BO", "SUA_VET_XUOC", "PHUC_HOI_NHE_NGOAI_THAT"],
  },
  crack: {
    high: ["THAY_CAN_TRUOC_SAU", "SUA_CAN_BUMPER"],
    default: ["SUA_CAN_BUMPER", "THAY_CAN_TRUOC_SAU"],
  },
  "glass shatter": {
    low: ["SUA_KINH_CHAN_GIO", "THAY_KINH_CHAN_GIO"],
    default: ["THAY_KINH_CHAN_GIO", "SUA_KINH_CHAN_GIO"],
  },
  "lamp broken": {
    low: ["SUA_CUM_DEN_NGOAI_THAT", "THAY_CUM_DEN_PHA"],
    default: ["THAY_CUM_DEN_PHA", "SUA_CUM_DEN_NGOAI_THAT", "THAY_CUM_DEN_HAU"],
  },
  "tire flat": {
    low: ["VA_DAP_LOP", "CAN_BANG_DONG_BANH"],
    medium: ["THAY_LOP_DU_PHONG", "VA_DAP_LOP"],
    high: ["THAY_LOP_MOI", "THAY_LOP_DU_PHONG"],
    default: ["VA_DAP_LOP", "THAY_LOP_MOI"],
  },
};

const SEVERITY_RANK: Record<string, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

const CLASS_LABELS_VI: Record<string, string> = {
  dent: "Móp méo thân vỏ (Dent)",
  scratch: "Trầy xước sơn (Scratch)",
  crack: "Nứt vỡ thân vỏ / cản (Crack)",
  "glass shatter": "Nứt / Vỡ kính xe (Glass Shatter)",
  "lamp broken": "Vỡ / Hư hỏng cụm đèn (Lamp Broken)",
  "tire flat": "Xẹp lốp / Hư hỏng lốp (Tire Flat)",
};

/** Tạo chuỗi tóm tắt triệu chứng & vùng hư hỏng từ kết quả AI để lưu vào `bookings.symptom_summary`. */
export function buildSymptomSummaryFromReport(
  report?: DetectionResponse | null,
): string | undefined {
  if (!report || !report.damages || report.damages.length === 0) {
    return report?.summary?.trim() || undefined;
  }
  const parts = report.damages.map((d, idx) => {
    const label =
      d.class_label_vi || CLASS_LABELS_VI[d.class_name] || d.class_name;
    const area =
      d.estimated_area_cm2 != null
        ? ` (~${d.estimated_area_cm2.toFixed(1)} cm²)`
        : "";
    const sev = d.severity ? ` [${d.severity.toUpperCase()}]` : "";
    return `${idx + 1}. ${label}${area}${sev}`;
  });
  const header = `[AI giám định: ${report.damages.length} vùng hư hỏng, tổng mức độ ${String(report.overall_severity || "").toUpperCase()}]`;
  return `${header}\n${parts.join("\n")}`;
}

/**
 * Ánh xạ các lớp hư hỏng đã nhận diện sang dịch vụ thực tế trong DB `inventory-service`
 * và gọi `/api/services/{id}/quote?brand=...&model=...` để lấy giá tham khảo theo hãng/dòng xe.
 */
export async function resolveDbRecommendedServices(
  damages: DamageRegion[],
  vehicleBrand?: string | null,
): Promise<RecommendedItem[]> {
  if (!damages || damages.length === 0) return [];

  let allServices: ServiceResponse[] = [];
  try {
    const page = await inventoryApi.listServices({ isActive: true, size: 100 });
    allServices = page.items ?? [];
  } catch {
    return [];
  }
  if (allServices.length === 0) return [];

  const byCode = new Map<string, ServiceResponse>();
  for (const s of allServices) {
    if (s.code) byCode.set(s.code.trim().toUpperCase(), s);
  }

  const classMaxSev = new Map<string, string>();
  for (const d of damages) {
    const cname = (d.class_name || "").trim().toLowerCase();
    const sev = (d.severity || "medium").trim().toLowerCase();
    if (!cname) continue;
    const prev = classMaxSev.get(cname);
    if (!prev || (SEVERITY_RANK[sev] ?? 2) > (SEVERITY_RANK[prev] ?? 0)) {
      classMaxSev.set(cname, sev);
    }
  }

  const matched: Array<{ cname: string; svc: ServiceResponse }> = [];
  const seen = new Set<string>();
  for (const [cname, sev] of classMaxSev.entries()) {
    const map = DAMAGE_CLASS_TO_SERVICE_CODES[cname];
    if (!map) continue;
    const candidates =
      (sev === "low"
        ? map.low
        : sev === "medium"
          ? map.medium
          : sev === "high"
            ? map.high
            : undefined) ?? map.default;
    const found = candidates.map((c) => byCode.get(c)).find(Boolean);
    if (found && !seen.has(found.id)) {
      seen.add(found.id);
      matched.push({ cname, svc: found });
    }
  }

  if (matched.length === 0) return [];

  const { brand, model } = parseBrandModel(vehicleBrand);
  const quotes = await Promise.all(
    matched.map(({ svc }) =>
      inventoryApi
        .getServiceQuote(svc.id, { brand, model })
        .catch(() => null),
    ),
  );

  return matched.map(({ cname, svc }, idx) => {
    const quote = quotes[idx];
    const price = Math.round(quote?.unitPrice ?? svc.baseLaborPrice ?? 0);
    const durationMin = quote?.durationMinutes ?? svc.duration_minutes ?? 60;
    const pricingSource = quote?.pricingSource ?? "BASE";
    const vehicleDisplay =
      brand && model ? `${brand} ${model}` : brand || "xe phổ thông";
    const sourceNote =
      pricingSource === "EXACT"
        ? `Giá niêm yết DB cho ${vehicleDisplay}`
        : pricingSource === "BRAND"
          ? `Giá niêm yết DB theo hãng ${brand}`
          : "Giá công cơ sở niêm yết tại xưởng";

    return {
      id: svc.id,
      service_id: svc.id,
      code: svc.code,
      name: svc.name,
      item_type: "service",
      category: svc.categoryName || "Sửa chữa",
      estimated_price_vnd: price,
      duration_minutes: durationMin,
      pricing_source: pricingSource,
      damage_class: cname,
      link: `/services?keyword=${encodeURIComponent(svc.code || svc.name)}`,
      reason: `Khắc phục ${CLASS_LABELS_VI[cname] ?? cname} · ${sourceNote}`,
    };
  });
}
