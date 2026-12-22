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
  dent: "Móp méo thân vỏ",
  scratch: "Trầy xước sơn",
  crack: "Nứt vỡ thân vỏ / cản",
  "glass shatter": "Nứt / Vỡ kính xe",
  "lamp broken": "Vỡ / Hư hỏng cụm đèn",
  "tire flat": "Xẹp / Hư hỏng lốp",
};

/**
 * Tách chuỗi `damageImageUrl` từ backend (hỗ trợ cả 1 URL cũ lẫn nhiều URL
 * phân cách bằng dấu `,` hoặc JSON array) thành mảng URL hợp lệ.
 */
export function parseDamageImageUrls(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed);
      if (Array.isArray(arr)) {
        return arr
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean);
      }
    } catch {
      /* fallback to comma split */
    }
  }
  return trimmed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Ghép danh sách URL ảnh hư hỏng thành chuỗi lưu trong cột `damage_image_url`
 * (`VARCHAR(500)`), đảm bảo tương thích ngược với 1 URL và không vượt giới hạn.
 */
export function serializeDamageImageUrls(
  urls: string[],
  maxLength = 500,
): string | undefined {
  const clean = Array.from(
    new Set(urls.map((u) => u.trim()).filter(Boolean)),
  );
  if (clean.length === 0) return undefined;
  const kept: string[] = [];
  let totalLen = 0;
  for (const url of clean) {
    const addedLen = kept.length === 0 ? url.length : url.length + 1;
    if (totalLen + addedLen > maxLength) break;
    kept.push(url);
    totalLen += addedLen;
  }
  return kept.length > 0 ? kept.join(",") : undefined;
}

/** Trích danh sách ảnh base64 từ báo cáo AI (hỗ trợ cả 1 ảnh và nhiều ảnh). */
export function extractReportImagesBase64(
  report?: DetectionResponse | null,
): string[] {
  if (!report) return [];
  const fromResults = (report.image_results ?? [])
    .map((ir) => ir.annotated_image_base64?.trim() ?? "")
    .filter(Boolean);
  if (fromResults.length > 0) return fromResults;
  if (report.annotated_image_base64?.trim()) {
    return [report.annotated_image_base64.trim()];
  }
  return [];
}

/**
 * Tạo chuỗi tóm tắt triệu chứng & hướng dẫn kỹ thuật chi tiết từ kết quả AI
 * để lưu vào `bookings.symptom_summary` và chuyển sang phiếu sửa chữa cho thợ.
 */
export function buildSymptomSummaryFromReport(
  report?: DetectionResponse | null,
): string | undefined {
  if (!report || !report.damages || report.damages.length === 0) {
    return report?.summary?.trim() || undefined;
  }
  const imgCount = report.image_count ?? report.image_results?.length ?? 1;
  const parts = report.damages.map((d, idx) => {
    const imgPrefix = imgCount > 1 && d.image_index ? `[Ảnh #${d.image_index}] ` : "";
    const label =
      d.class_label_vi || CLASS_LABELS_VI[d.class_name] || d.class_name;
    const areaBits: string[] = [];
    if (d.estimated_area_cm2 != null) {
      areaBits.push(`~${d.estimated_area_cm2.toFixed(1)} cm²`);
    }
    if (d.dimensions_cm_str) {
      areaBits.push(`KT: ${d.dimensions_cm_str}`);
    }
    const areaStr = areaBits.length > 0 ? ` (${areaBits.join(", ")})` : "";
    const sev = d.severity ? ` [${d.severity.toUpperCase()}]` : "";
    const rec = d.repair_recommendation?.trim()
      ? `\n   → Đề xuất kỹ thuật: ${d.repair_recommendation.trim()}`
      : "";
    return `${idx + 1}. ${imgPrefix}${label}${areaStr}${sev}${rec}`;
  });

  const totalArea =
    report.total_estimated_area_cm2 != null
      ? ` · tổng ~${report.total_estimated_area_cm2.toFixed(1)} cm²`
      : "";
  const imgLabel = imgCount > 1 ? `${imgCount} ảnh · ` : "";
  const header = `[AI giám định: ${imgLabel}${report.damages.length} vùng hư hỏng${totalArea} · mức độ ${String(report.overall_severity || "").toUpperCase()}]`;

  const recItems = (report.recommended_items ?? [])
    .map((it) => it.name?.trim())
    .filter(Boolean);
  const recSection =
    recItems.length > 0
      ? `\n[Hạng mục AI đề xuất kiểm tra/sửa]: ${Array.from(new Set(recItems)).join("; ")}`
      : "";

  return `${header}\n${parts.join("\n")}${recSection}`;
}

/** Tạo ghi chú ngắn gọn, hữu ích cho lễ tân & thợ (dùng cho `customerNote` mặc định). */
export function buildShortRepairNoteFromReport(
  report?: DetectionResponse | null,
): string {
  if (!report || !report.damages || report.damages.length === 0) {
    return report?.summary?.trim() || "";
  }
  const labels = Array.from(
    new Set(
      report.damages.map(
        (d) => d.class_label_vi || CLASS_LABELS_VI[d.class_name] || d.class_name,
      ),
    ),
  );
  const imgCount = report.image_count ?? report.image_results?.length ?? 1;
  const vehicle = report.vehicle_info ? `${report.vehicle_info} - ` : "";
  const photoNote = imgCount > 1 ? ` (${imgCount} ảnh AI)` : "";
  return `${vehicle}Kiểm tra & xử lý ${report.damages.length} vị trí${photoNote}: ${labels.join(", ")}`;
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
        ? `Giá niêm yết tại xưởng cho ${vehicleDisplay}`
        : pricingSource === "BRAND"
          ? `Giá niêm yết theo hãng ${brand}`
          : "Giá dịch vụ niêm yết tại xưởng";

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

function roundVnd(amount: number, step = 50_000): number {
  return Math.round(amount / step) * step;
}

export interface ComputedDamageTotals {
  total_estimated_area_cm2: number;
  total_area_ratio: number;
  subtotal_cost_vnd: number;
  combo_discount_vnd: number;
  combo_discount_note: string;
  total_estimated_cost_vnd: number;
  total_min_cost_vnd: number;
  total_max_cost_vnd: number;
  tire_count: number;
  body_count: number;
}

/**
 * Tính tổng diện tích thân vỏ (loại trừ `tire flat`) và tổng chi phí có chiết khấu combo
 * đồng nhất cho cả `min`, `est`, `max`. Dùng chung khi đồng bộ giá DB hoặc khi người dùng
 * bỏ chọn vùng nghi ngờ chụp trùng từ 2 góc.
 */
export function recomputeDamageTotals(
  damages: DamageRegion[],
): ComputedDamageTotals {
  const bodyDamages = damages.filter((d) => d.class_name !== "tire flat");
  const tireDamages = damages.filter((d) => d.class_name === "tire flat");
  const areaSource = bodyDamages.length > 0 ? bodyDamages : damages;

  const totalAreaCm2 = Number(
    bodyDamages
      .reduce((sum, d) => sum + (d.estimated_area_cm2 ?? 0), 0)
      .toFixed(1),
  );
  const totalAreaRatio = Number(
    areaSource.reduce((sum, d) => sum + (d.area_ratio ?? 0), 0).toFixed(4),
  );

  const subtotalEst = damages.reduce(
    (sum, d) => sum + (d.estimated_cost_vnd ?? 0),
    0,
  );
  const totalMin = damages.reduce((sum, d) => sum + (d.min_cost_vnd ?? 0), 0);
  const totalMax = damages.reduce((sum, d) => sum + (d.max_cost_vnd ?? 0), 0);

  const comboDiscount = 0;
  const comboNote = "";
  const finalEst = subtotalEst;
  const finalMin = totalMin;
  const finalMax = totalMax;

  return {
    total_estimated_area_cm2: totalAreaCm2,
    total_area_ratio: totalAreaRatio,
    subtotal_cost_vnd: subtotalEst,
    combo_discount_vnd: comboDiscount,
    combo_discount_note: comboNote,
    total_estimated_cost_vnd: finalEst,
    total_min_cost_vnd: finalMin,
    total_max_cost_vnd: finalMax,
    tire_count: tireDamages.length,
    body_count: bodyDamages.length,
  };
}

/**
 * Đồng bộ đơn giá từng vùng hư hỏng với bảng giá DB từ `inventory-service` khi backend AI
 * chưa kết nối trực tiếp được tới `inventory-service` (fallback chạy local).
 */
export function alignDamageReportWithDbQuotes(
  report: DetectionResponse,
  dbItems: RecommendedItem[],
): DetectionResponse {
  if (!dbItems || dbItems.length === 0) return report;

  const dbRefTotal = dbItems.reduce(
    (sum, it) => sum + (it.estimated_price_vnd || 0),
    0,
  );

  // Nếu backend đã đồng bộ trực tiếp với inventory-service rồi, chỉ cập nhật recommended_items
  if (report.db_pricing_applied) {
    return {
      ...report,
      recommended_items: dbItems,
      db_reference_total_vnd: dbRefTotal,
    };
  }

  const byClass = new Map<string, RecommendedItem>();
  for (const item of dbItems) {
    if (item.damage_class) {
      byClass.set(item.damage_class.trim().toLowerCase(), item);
    }
  }

  const syncedDamages = (report.damages ?? []).map((d) => {
    const matched = byClass.get((d.class_name || "").trim().toLowerCase());
    if (!matched || !matched.estimated_price_vnd) return d;

    const unitPrice = matched.estimated_price_vnd;
    const sevFactor =
      d.severity === "low" ? 0.95 : d.severity === "high" ? 1.1 : 1.0;
    const estCost = Math.max(50_000, roundVnd(unitPrice * sevFactor));
    const minCost = Math.min(estCost, Math.max(50_000, roundVnd(unitPrice * 0.85)));
    const maxCost = Math.max(estCost, roundVnd(unitPrice * 1.2));
    const unitFmt = new Intl.NumberFormat("vi-VN").format(unitPrice);

    return {
      ...d,
      base_cost_vnd: unitPrice,
      estimated_cost_vnd: estCost,
      min_cost_vnd: minCost,
      max_cost_vnd: maxCost,
      db_service_code: matched.code,
      unit_price_note: `Tham khảo theo bảng giá xưởng: ${matched.name} (${unitFmt}đ)`,
    };
  });

  const totals = recomputeDamageTotals(syncedDamages);

  return {
    ...report,
    damages: syncedDamages,
    recommended_items: dbItems,
    db_pricing_applied: true,
    db_reference_total_vnd: dbRefTotal,
    total_estimated_area_cm2: totals.total_estimated_area_cm2,
    total_area_ratio: totals.total_area_ratio,
    subtotal_cost_vnd: totals.subtotal_cost_vnd,
    combo_discount_vnd: totals.combo_discount_vnd,
    combo_discount_note: totals.combo_discount_note,
    total_estimated_cost_vnd: totals.total_estimated_cost_vnd,
    total_min_cost_vnd: totals.total_min_cost_vnd,
    total_max_cost_vnd: totals.total_max_cost_vnd,
  };
}
