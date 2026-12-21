/**
 * Seed 100 dịch vụ + danh mục + phụ tùng + định mức + giá theo hãng/dòng xe.
 *
 * Chạy:
 *   node scripts/seed-100-services.mjs
 *   node scripts/seed-100-services.mjs --rollback
 *
 * Dùng HTTP API của inventory-service qua api-gateway (không cần driver MySQL),
 * cùng pattern với `seed-demo-services.mjs`.
 *
 * ## Ba tầng giá trị cần phân biệt
 *
 * Model giá của dự án có 3 mức ưu tiên (`ServiceCatalogServiceImpl#getQuote`):
 *   1. EXACT  - `service_vehicle_pricings` khớp đúng brand + model
 *   2. BRAND  - khớp brand, model = 'ALL'
 *   3. BASE   - không có cấu hình nào → dùng `services.base_labor_price`
 *
 * Script này tạo cả 3 tầng để mọi nhánh fallback đều có dữ liệu kiểm thử:
 *   - BASE   : mọi dịch vụ đều có `baseLaborPrice`
 *   - BRAND  : mỗi dịch vụ có 1 dòng `(brand, 'ALL')` cho từng hãng
 *   - EXACT  : mỗi dịch vụ có dòng `(brand, model)` cho dòng xe phổ biến
 *
 * ## Định mức phụ tùng (BOM)
 *
 * Seed ở mức `(brand='ALL', model='ALL')` để áp cho mọi xe, trừ vài dịch vụ
 * được thêm dòng `(brand, 'ALL')` nhằm minh hoạ fallback BRAND.
 */
import { SERVICE_CATEGORIES, PART_CATEGORIES, PARTS, VEHICLES } from "./seed-data/catalog-100-categories-parts.mjs";
import { SERVICES_PART_1 } from "./seed-data/services-part1.mjs";
import { SERVICES_PART_2 } from "./seed-data/services-part2.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:8000";
const ADMIN = { username: "admin", password: "Admin@123" };
const ROLLBACK = process.argv.includes("--rollback");

const SERVICES = [...SERVICES_PART_1, ...SERVICES_PART_2];

/** Giá công theo dòng xe = baseLaborPrice × hệ số, làm tròn 10.000đ. */
function priceFor(base, multiplier) {
  const raw = base * multiplier;
  return Math.round(raw / 10000) * 10000;
}

/** Thời lượng theo dòng xe: xe sang cần lâu hơn một chút. */
function durationFor(baseMinutes, multiplier) {
  return Math.max(15, Math.round((baseMinutes * (0.85 + multiplier * 0.15)) / 5) * 5);
}

async function api(path, { method = "GET", body, token } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  return { status: res.status, code: json.code, message: json.message, result: json.result, ok: res.ok };
}

/** Lấy toàn bộ bản ghi của một endpoint có phân trang (`size` tối đa 100). */
async function fetchAll(path, token) {
  const out = [];
  for (let page = 0; page < 20; page++) {
    const res = await api(`${path}${path.includes("?") ? "&" : "?"}page=${page}&size=100`, { token });
    const items = res.result?.items ?? res.result?.content ?? [];
    out.push(...items);
    const totalPages = res.result?.totalPages ?? 1;
    if (page + 1 >= totalPages || items.length === 0) break;
  }
  return out;
}

const stats = { created: 0, updated: 0, failed: 0, skipped: 0 };
const failures = [];

function note(ok, label, res) {
  if (ok) {
    stats.created++;
  } else {
    stats.failed++;
    failures.push(`${label}: ${res?.code ?? ""} ${res?.message ?? res?.status ?? ""}`);
    if (failures.length <= 15) {
      console.log(`    !! ${label} -> ${res?.status} ${res?.code ?? ""} ${res?.message ?? ""}`);
    }
  }
}

async function main() {
  console.log(`== Seed 100 dịch vụ (${SERVICES.length} dịch vụ, ${PARTS.length} phụ tùng) ==`);

  // ── 0. Đăng nhập ────────────────────────────────────────────────────────
  const login = await api("/api/auth/login", { method: "POST", body: ADMIN });
  const token = login.result?.accessToken;
  if (!token) throw new Error(`Đăng nhập admin thất bại: ${login.code} ${login.message}`);
  console.log("[0] Đăng nhập admin: OK");

  // ── 1. Danh mục ─────────────────────────────────────────────────────────
  const existingSvcCats = await fetchAll("/api/service-categories", token);
  const svcCatIdByCode = new Map(existingSvcCats.map((c) => [c.code, c.id]));

  for (const [code, name, description] of SERVICE_CATEGORIES) {
    if (svcCatIdByCode.has(code)) {
      stats.skipped++;
      continue;
    }
    const res = await api("/api/service-categories", {
      method: "POST",
      token,
      body: { code, name, description },
    });
    if (res.result?.id) {
      svcCatIdByCode.set(code, res.result.id);
      stats.created++;
    } else {
      note(false, `danh mục dịch vụ ${code}`, res);
    }
  }
  console.log(`[1] Danh mục dịch vụ: ${svcCatIdByCode.size}`);

  const existingPartCats = await fetchAll("/api/part-categories", token);
  const partCatIdByCode = new Map(existingPartCats.map((c) => [c.code, c.id]));

  for (const [code, name, description] of PART_CATEGORIES) {
    if (partCatIdByCode.has(code)) {
      stats.skipped++;
      continue;
    }
    const res = await api("/api/part-categories", {
      method: "POST",
      token,
      body: { code, name, description },
    });
    if (res.result?.id) {
      partCatIdByCode.set(code, res.result.id);
      stats.created++;
    } else {
      note(false, `danh mục phụ tùng ${code}`, res);
    }
  }
  console.log(`[2] Danh mục phụ tùng: ${partCatIdByCode.size}`);

  if (ROLLBACK) {
    await rollback(token);
    return;
  }

  // ── 3. Phụ tùng ─────────────────────────────────────────────────────────
  const existingParts = await fetchAll("/api/parts", token);
  const partIdBySku = new Map(existingParts.map((p) => [p.sku, p.id]));

  for (const [sku, name, catCode, brand, unit, sellingPrice, minStockLevel] of PARTS) {
    const categoryId = partCatIdByCode.get(catCode);
    if (!categoryId) {
      note(false, `phụ tùng ${sku} (thiếu nhóm ${catCode})`, { status: 0 });
      continue;
    }
    const payload = { categoryId, sku, name, brand, unit, sellingPrice, minStockLevel, isActive: true };
    const existingId = partIdBySku.get(sku);
    const res = existingId
      ? await api(`/api/parts/${existingId}`, { method: "PUT", token, body: payload })
      : await api("/api/parts", { method: "POST", token, body: payload });
    if (res.result?.id) {
      partIdBySku.set(sku, res.result.id);
      existingId ? stats.updated++ : stats.created++;
    } else {
      note(false, `phụ tùng ${sku}`, res);
    }
  }
  console.log(`[3] Phụ tùng: ${partIdBySku.size}`);

  // ── 4. Dịch vụ ──────────────────────────────────────────────────────────
  const existingServices = await fetchAll("/api/services", token);
  const svcIdByCode = new Map(existingServices.map((s) => [s.code, s.id]));

  for (const [code, name, catCode, duration, techs, price, partSkus] of SERVICES) {
    const categoryId = svcCatIdByCode.get(catCode);
    if (!categoryId) {
      note(false, `dịch vụ ${code} (thiếu nhóm ${catCode})`, { status: 0 });
      continue;
    }
    const payload = {
      categoryId,
      code,
      name,
      description: `${name} - thực hiện bởi kỹ thuật viên có chứng chỉ, bảo hành 6 tháng.`,
      duration_minutes: duration,
      required_techs: techs,
      baseLaborPrice: price,
      isActive: true,
    };
    const existingId = svcIdByCode.get(code);
    const res = existingId
      ? await api(`/api/services/${existingId}`, { method: "PUT", token, body: payload })
      : await api("/api/services", { method: "POST", token, body: payload });
    if (res.result?.id) {
      svcIdByCode.set(code, res.result.id);
      existingId ? stats.updated++ : stats.created++;
    } else {
      note(false, `dịch vụ ${code}`, res);
    }
  }
  console.log(`[4] Dịch vụ: ${svcIdByCode.size}`);

  // ── 5. Định mức phụ tùng (BOM) ──────────────────────────────────────────
  let bomCount = 0;
  for (const [code, , , , , , partSkus] of SERVICES) {
    const serviceId = svcIdByCode.get(code);
    if (!serviceId) continue;

    const existingBoms = await api(`/api/services/${serviceId}/bom`, { token });
    const existingPartIds = new Set((existingBoms.result ?? []).map((b) => b.partId));

    for (const sku of partSkus) {
      const partId = partIdBySku.get(sku);
      if (!partId) {
        note(false, `BOM ${code}/${sku} (thiếu phụ tùng)`, { status: 0 });
        continue;
      }
      if (existingPartIds.has(partId)) {
        stats.skipped++;
        bomCount++;
        continue;
      }
      // brand/model để trống → backend tự điền 'ALL'/'ALL' (áp mọi xe).
      const res = await api(`/api/services/${serviceId}/bom`, {
        method: "POST",
        token,
        body: { partId, default_quantity: 1, note: "Định mức mặc định" },
      });
      if (res.result?.id) {
        stats.created++;
        bomCount++;
      } else {
        note(false, `BOM ${code}/${sku}`, res);
      }
    }
  }
  console.log(`[5] Định mức phụ tùng: ${bomCount}`);

  // ── 6. Giá theo hãng/dòng xe ────────────────────────────────────────────
  // Ở mức BRAND (model='ALL') cho mọi hãng, và EXACT cho dòng xe đầu tiên
  // của mỗi hãng - vừa đủ phủ cả 3 nhánh fallback mà không nhân số bản ghi
  // lên quá lớn (100 dịch vụ × 16 dòng xe × 2 tầng).
  let pricingCount = 0;
  const exactModels = new Set();
  for (const [brand, model] of VEHICLES) {
    const key = `${brand}|${model}`;
    if (exactModels.has(key)) continue;
    exactModels.add(key);
  }

  for (const [code, , catCode, duration, , price] of SERVICES) {
    const serviceId = svcIdByCode.get(code);
    if (!serviceId) continue;

    // 6a. Tầng BRAND: mọi hãng đều có mức giá riêng, model = 'ALL'.
    const brandsSeen = new Map();
    for (const [brand, , multiplier] of VEHICLES) {
      if (brandsSeen.has(brand)) continue;
      brandsSeen.set(brand, multiplier);
    }
    for (const [brand, multiplier] of brandsSeen) {
      const res = await api(`/api/services/${serviceId}/pricings`, {
        method: "PUT",
        token,
        body: {
          brand,
          model: "ALL",
          unitPrice: priceFor(price, multiplier),
          durationMinutes: durationFor(duration, multiplier),
        },
      });
      if (res.result?.id) {
        pricingCount++;
        stats.created++;
      } else {
        note(false, `pricing ${code} ${brand}/ALL`, res);
      }
    }

    // 6b. Tầng EXACT: dòng xe phổ biến, giá cao hơn tầng brand 8%.
    for (const [brand, model, multiplier] of VEHICLES) {
      const res = await api(`/api/services/${serviceId}/pricings`, {
        method: "PUT",
        token,
        body: {
          brand,
          model,
          unitPrice: priceFor(price, multiplier * 1.08),
          durationMinutes: durationFor(duration, multiplier),
        },
      });
      if (res.result?.id) {
        pricingCount++;
        stats.created++;
      } else {
        note(false, `pricing ${code} ${brand}/${model}`, res);
      }
    }
  }
  console.log(`[6] Cấu hình giá theo xe: ${pricingCount}`);

  // ── 7. Kiểm tra lại ─────────────────────────────────────────────────────
  const finalServices = await fetchAll("/api/services", token);
  const finalParts = await fetchAll("/api/parts", token);
  console.log(`\n== Kết quả ==`);
  console.log(`  Dịch vụ : ${finalServices.length} / ${SERVICES.length} mong đợi`);
  console.log(`  Phụ tùng: ${finalParts.length} / ${PARTS.length} mong đợi`);

  const byCat = new Map();
  for (const s of finalServices) {
    const cat = svcCatIdByCode.get(
      [...svcCatIdByCode.entries()].find(([, id]) => id === s.categoryId)?.[0] ?? "",
    );
    const name = SERVICE_CATEGORIES.find(([c]) => svcCatIdByCode.get(c) === s.categoryId)?.[1] ?? "Khác";
    byCat.set(name, (byCat.get(name) ?? 0) + 1);
  }
  for (const [name, count] of byCat) console.log(`    - ${name}: ${count}`);

  console.log(`\n  Tạo mới: ${stats.created} | Cập nhật: ${stats.updated} | Bỏ qua: ${stats.skipped} | Lỗi: ${stats.failed}`);
  if (failures.length > 0) {
    console.log(`\n  ${failures.length} lỗi (hiển thị tối đa 15 ở trên).`);
  }
}

/**
 * Xoá dữ liệu do script tạo. Thứ tự quan trọng: BOM và pricing phải xoá
 * trước dịch vụ vì FK `ON DELETE RESTRICT` (parts) / CASCADE (boms, pricing).
 */
async function rollback(token) {
  console.log("\n== Rollback ==");
  const services = await fetchAll("/api/services", token);
  const codes = new Set(SERVICES.map(([c]) => c));
  for (const s of services) {
    if (!codes.has(s.code)) continue;
    const res = await api(`/api/services/${s.id}`, { method: "DELETE", token });
    console.log(`  xoá dịch vụ ${s.code} -> ${res.status}`);
  }

  const parts = await fetchAll("/api/parts", token);
  const skus = new Set(PARTS.map(([s]) => s));
  for (const p of parts) {
    if (!skus.has(p.sku)) continue;
    const res = await api(`/api/parts/${p.id}`, { method: "DELETE", token });
    console.log(`  xoá phụ tùng ${p.sku} -> ${res.status}`);
  }
  console.log("Rollback xong.");
}

main().catch((err) => {
  console.error("Seed thất bại:", err.message);
  process.exit(1);
});
