/**
 * Smoke test cho 100 dịch vụ vừa seed.
 *
 * Kiểm tra 3 nhánh fallback giá của `ServiceCatalogServiceImpl#getQuote`:
 *   EXACT  - brand + model khớp
 *   BRAND  - chỉ brand khớp (model = ALL)
 *   BASE   - không có cấu hình nào
 *
 * Chạy: node scripts/verify-100-services.mjs
 */
const BASE = process.env.BASE_URL ?? "http://localhost:8000";
const ADMIN = { username: "admin", password: "Admin@123" };

let pass = 0;
let fail = 0;
const problems = [];

function check(label, cond, detail) {
  if (cond) {
    pass++;
  } else {
    fail++;
    problems.push(`${label}${detail ? ` (${detail})` : ""}`);
  }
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
  const json = await res.json().catch(() => ({}));
  return { status: res.status, code: json.code, message: json.message, result: json.result };
}

async function fetchAll(path, token) {
  const out = [];
  for (let page = 0; page < 20; page++) {
    const res = await api(`${path}${path.includes("?") ? "&" : "?"}page=${page}&size=100`, { token });
    const items = res.result?.items ?? res.result?.content ?? [];
    out.push(...items);
    if (page + 1 >= (res.result?.totalPages ?? 1) || items.length === 0) break;
  }
  return out;
}

async function main() {
  const login = await api("/api/auth/login", { method: "POST", body: ADMIN });
  const token = login.result?.accessToken;
  if (!token) throw new Error("login fail");

  const services = await fetchAll("/api/services", token);
  check("Số dịch vụ = 100", services.length === 100, `thực tế ${services.length}`);

  const parts = await fetchAll("/api/parts", token);
  check("Số phụ tùng = 73", parts.length === 73, `thực tế ${parts.length}`);

  // Tìm dịch vụ có BOM để test 3 tầng giá: "Thay dầu động cơ & lọc dầu".
  const oilService = services.find((s) => s.code === "SVC-BD-01");
  check("Tìm thấy SVC-BD-01", !!oilService);

  if (oilService) {
    // EXACT: Toyota Vios có dòng giá riêng.
    const exact = await api(`/api/services/${oilService.id}/quote?brand=Toyota&model=Vios`, { token });
    check("EXACT pricingSource", exact.result?.pricingSource === "EXACT", exact.result?.pricingSource);
    check("EXACT có phụ tùng BOM", (exact.result?.bomParts?.length ?? 0) > 0,
      `${exact.result?.bomParts?.length} phụ tùng`);

    // BRAND: hãng có cấu hình nhưng dòng xe lạ → rơi về model=ALL.
    const brand = await api(`/api/services/${oilService.id}/quote?brand=Toyota&model=HILUX`, { token });
    check("BRAND pricingSource", brand.result?.pricingSource === "BRAND", brand.result?.pricingSource);

    // BASE: hãng hoàn toàn lạ → không có cấu hình.
    const base = await api(`/api/services/${oilService.id}/quote?brand=FERRARI&model=SF90`, { token });
    check("BASE pricingSource", base.result?.pricingSource === "BASE", base.result?.pricingSource);
    check("BASE dùng giá gốc", Number(base.result?.unitPrice) === Number(oilService.baseLaborPrice),
      `${base.result?.unitPrice} vs ${oilService.baseLaborPrice}`);

    // Giá xe sang phải cao hơn xe phổ thông.
    const merc = await api(`/api/services/${oilService.id}/quote?brand=Mercedes-Benz&model=C200`, { token });
    const vios = await api(`/api/services/${oilService.id}/quote?brand=Toyota&model=Vios`, { token });
    check("Giá Mercedes > Toyota Vios",
      Number(merc.result?.unitPrice) > Number(vios.result?.unitPrice),
      `${merc.result?.unitPrice} vs ${vios.result?.unitPrice}`);
  }

  // Mọi dịch vụ phải báo giá được (không lỗi 500).
  let quoteErrors = 0;
  for (const s of services) {
    const q = await api(`/api/services/${s.id}/quote?brand=Toyota&model=Vios`, { token });
    if (q.status !== 200 || q.code !== 0) quoteErrors++;
  }
  check("100/100 dịch vụ báo giá được", quoteErrors === 0, `${quoteErrors} lỗi`);

  // Mọi dịch vụ đều có giá ở tầng BRAND cho 10 hãng.
  let missingPricing = 0;
  for (const s of services) {
    const p = await api(`/api/services/${s.id}/pricings`, { token });
    const brands = new Set((p.result ?? []).filter((x) => x.model === "ALL").map((x) => x.brand));
    if (brands.size !== 10) missingPricing++;
  }
  check("100/100 dịch vụ đủ 10 hãng ở tầng BRAND", missingPricing === 0, `${missingPricing} thiếu`);

  console.log(`\n== Kết quả ==`);
  console.log(`  PASS: ${pass} | FAIL: ${fail}`);
  if (problems.length) {
    console.log("\n  Vấn đề:");
    for (const p of problems) console.log(`    - ${p}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("Verify thất bại:", e.message);
  process.exit(1);
});
