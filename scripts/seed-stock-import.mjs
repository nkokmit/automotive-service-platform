/**
 * Nạp tồn kho cho 73 phụ tùng bằng luồng đơn nhập hàng thật.
 *
 * Vì sao không UPDATE thẳng `parts.on_hand_stock`: khi phiếu sửa chữa xuất
 * phụ tùng, inventory-service ghi sổ `inventory_transactions` (IMPORT/EXPORT).
 * Nếu tồn kho ban đầu được tạo bằng SQL thì sổ kho sẽ âm vô lý — xuất 5 nhưng
 * chưa từng nhập gì. Dùng Purchase Order cho ra sổ kho có nguồn gốc đầy đủ.
 *
 * Luồng: tạo nhà cung cấp → tạo PO (DRAFT) → approve → complete (nhập kho).
 * Chạy: node scripts/seed-stock-import.mjs
 */
const BASE = process.env.BASE_URL ?? "http://localhost:8000";
const ADMIN = { username: "admin", password: "Admin@123" };

/** Số lượng nhập mỗi phụ tùng — đủ cho ~100 hành trình có dùng phụ tùng. */
const IMPORT_QTY = 400;

const SUPPLIERS = [
  { code: "NCC-MOBIS", name: "Công ty TNHH Phụ tùng Mobis Việt Nam", taxCode: "0301234567",
    phone: "02838221100", email: "sales@mobis.com.vn", address: "KCN Tân Tạo, Quận Bình Tân, TP. Hồ Chí Minh" },
  { code: "NCC-DENSO", name: "Công ty TNHH Denso Việt Nam", taxCode: "0302345678",
    phone: "02837653300", email: "contact@denso.com.vn", address: "KCN Amata, Biên Hòa, Đồng Nai" },
  { code: "NCC-BOSCH", name: "Công ty TNHH Bosch Việt Nam", taxCode: "0303456789",
    phone: "02838219000", email: "info@bosch.com.vn", address: "KCN Long Hậu, Cần Giuộc, Long An" },
];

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
  if (!res.ok || (typeof json.code === "number" && json.code !== 0)) {
    throw new Error(`${method} ${path} -> HTTP ${res.status} (code ${json.code}): ${json.message ?? text.slice(0, 200)}`);
  }
  return json.result;
}

/** Lấy toàn bộ phụ tùng qua phân trang (API giới hạn size ≤ 100). */
async function fetchAllParts(token) {
  const all = [];
  let page = 0;
  for (;;) {
    const res = await api(`/api/parts?page=${page}&size=100`, { token });
    const items = res?.items ?? [];
    all.push(...items);
    if (items.length < 100 || all.length >= (res?.totalItems ?? 0)) break;
    page++;
    if (page > 50) break;
  }
  return all;
}

async function main() {
  const token = (await api("/api/auth/login", { method: "POST", body: ADMIN })).accessToken;
  if (!token) throw new Error("Đăng nhập admin thất bại");
  console.log("[0] Đăng nhập admin: OK");

  // ── Nhà cung cấp ─────────────────────────────────────────────────────────
  const existing = await api("/api/suppliers?size=100", { token });
  const supplierMap = new Map((existing?.items ?? []).map((s) => [s.code, s.id]));
  for (const s of SUPPLIERS) {
    if (supplierMap.has(s.code)) continue;
    const created = await api("/api/suppliers", { method: "POST", token, body: { ...s, isActive: true } });
    supplierMap.set(s.code, created.id);
  }
  console.log(`[1] Nhà cung cấp: ${supplierMap.size}`);

  // ── Phụ tùng cần nạp ─────────────────────────────────────────────────────
  const parts = await fetchAllParts(token);
  const needStock = parts.filter((p) => (p.onHandStock ?? 0) === 0);
  console.log(`[2] Phụ tùng: ${parts.length} tổng, ${needStock.length} đang hết hàng`);

  if (needStock.length === 0) {
    console.log("Không còn phụ tùng nào cần nhập kho.");
    return;
  }

  // ── Tạo đơn nhập hàng, chia theo nhà cung cấp ────────────────────────────
  const supplierIds = SUPPLIERS.map((s) => supplierMap.get(s.code)).filter(Boolean);
  if (supplierIds.length === 0) throw new Error("Không có nhà cung cấp nào");

  // Chia phụ tùng thành 3 nhóm theo thứ tự, mỗi nhóm một nhà cung cấp, để
  // danh sách đơn nhập hàng trông tự nhiên thay vì 1 đơn khổng lồ.
  const groups = supplierIds.map(() => []);
  needStock.forEach((p, i) => groups[i % supplierIds.length].push(p));

  let imported = 0;
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    if (group.length === 0) continue;

    const items = group.map((p) => ({
      partId: p.id,
      quantity: IMPORT_QTY,
      // Giá nhập = 70% giá bán lẻ, làm tròn 2 chữ số.
      importPrice: Number((Number(p.sellingPrice ?? 0) * 0.7).toFixed(2)),
    }));

    const po = await api("/api/purchase-orders", {
      method: "POST",
      token,
      body: {
        supplierId: supplierIds[g],
        note: `Nhập kho định kỳ quý 4/2026 — lô ${g + 1}`,
        items,
      },
    });
    await api(`/api/purchase-orders/${po.id}/approve`, { method: "POST", token });
    const done = await api(`/api/purchase-orders/${po.id}/complete`, { method: "POST", token });
    imported += group.length;
    console.log(`[3] PO ${done.code ?? po.code}: nhập ${group.length} phụ tùng × ${IMPORT_QTY} → ${done.status ?? "COMPLETED"}`);
  }

  // ── Kết quả ──────────────────────────────────────────────────────────────
  const after = await fetchAllParts(token);
  const totalStock = after.reduce((sum, p) => sum + (p.onHandStock ?? 0), 0);
  const stillZero = after.filter((p) => (p.onHandStock ?? 0) === 0).length;
  console.log("\n== Kết quả ==");
  console.log(`  Phụ tùng đã nhập : ${imported}`);
  console.log(`  Tổng tồn kho     : ${totalStock}`);
  console.log(`  Còn hết hàng     : ${stillZero}`);
}

main().catch((err) => {
  console.error("Nạp kho thất bại:", err.message);
  process.exit(1);
});
