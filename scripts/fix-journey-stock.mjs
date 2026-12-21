/**
 * Ghi sổ kho cho các phụ tùng đã xuất trong 100 hành trình vừa seed.
 *
 * Nguồn sự thật là `work_order_parts`: dòng nào có `status = 'ISSUED'` và
 * `issued_quantity > 0` chính là phụ tùng đã thực sự ra khỏi kho. Tính lại từ
 * đây an toàn hơn là giữ danh sách trong bộ nhớ của script seed — nếu seed bị
 * ngắt giữa chừng, bảng DB luôn phản ánh đúng những gì đã ghi.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const TZ = 7 * 60;
function fmtDateTime(value) {
  const d = value instanceof Date ? value : new Date(String(value).replace(" ", "T") + "Z");
  const vn = new Date(d.getTime() + TZ * 60_000);
  return vn.toISOString().slice(0, 19).replace("T", " ");
}

function readSql(db, query) {
  const r = spawnSync("docker", [
    "compose", "exec", "-T", "mysql",
    "sh", "-c", `MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" -D ${db} --default-character-set=utf8mb4 -N -B`,
  ], { input: query + ";\n", maxBuffer: 64 * 1024 * 1024, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`đọc ${db}: ${(r.stderr ?? "").trim().slice(0, 500)}`);
  return (r.stdout ?? "").trim().split("\n").filter(Boolean).map((l) => l.split("\t"));
}

function runSql(db, statements) {
  const r = spawnSync("docker", [
    "compose", "exec", "-T", "mysql",
    "sh", "-c", `MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" -D ${db} --default-character-set=utf8mb4`,
  ], { input: statements.join(";\n") + ";\n", maxBuffer: 64 * 1024 * 1024, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ghi ${db}: ${(r.stderr ?? "").trim().slice(0, 700)}`);
}

const esc = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);

// Tổng lượng đã xuất theo từng phụ tùng, kèm phiếu sớm nhất để làm reference.
const issued = readSql("work_order_service", `
  SELECT p.part_id,
         SUM(p.issued_quantity) AS total_issued,
         MIN(w.created_at)      AS first_at,
         MIN(w.id)              AS any_work_order
    FROM work_order_parts p
    JOIN estimates e ON e.id = p.estimate_id
    JOIN work_orders w ON w.id = e.work_order_id
   WHERE p.status = 'ISSUED' AND p.issued_quantity > 0
   GROUP BY p.part_id
   ORDER BY p.part_id`);

console.log(`Phụ tùng cần ghi sổ xuất kho: ${issued.length}`);

// Đã có sổ IMPORT từ đơn nhập hàng; tồn kho hiện tại đã trừ hay chưa?
const already = readSql("inventory_service",
  "SELECT COUNT(*) FROM inventory_transactions WHERE type = 'EXPORT'");
if (Number(already[0][0]) > 0) {
  console.log(`Đã có ${already[0][0]} dòng EXPORT — bỏ qua để không trừ 2 lần.`);
  process.exit(0);
}

const parts = readSql("inventory_service", "SELECT id, on_hand_stock FROM parts");
const stockById = new Map(parts.map((r) => [r[0], Number(r[1])]));

const stmts = [];
let totalQty = 0;
let negative = 0;

for (const [partId, totalStr, firstAt, woId] of issued) {
  const qty = Number(totalStr);
  const before = stockById.get(partId) ?? 0;
  const after = before - qty;
  if (after < 0) negative++;

  stmts.push(`UPDATE parts SET on_hand_stock = ${Math.max(0, after)} WHERE id = ${esc(partId)}`);
  stmts.push(`
    INSERT INTO inventory_transactions (id, part_id, type, quantity, stock_before, stock_after,
                                        reference_type, reference_id, idempotency_key,
                                        created_by, note, created_at)
    VALUES (${esc(randomUUID())}, ${esc(partId)}, 'EXPORT', ${qty}, ${before}, ${Math.max(0, after)},
            'WORK_ORDER', ${esc(woId)}, NULL,
            ${esc("10000000-0000-0000-0000-000000000001")},
            ${esc("Xuất kho cho phiếu sửa chữa (seed lịch sử)")},
            ${esc(fmtDateTime(firstAt))})`);
  totalQty += qty;
}

runSql("inventory_service", stmts);
console.log(`Đã ghi ${issued.length} dòng EXPORT, tổng ${totalQty} phụ tùng.`);
if (negative) console.log(`CẢNH BÁO: ${negative} phụ tùng bị âm tồn (đã kẹp về 0).`);

const after = readSql("inventory_service",
  "SELECT COALESCE(SUM(on_hand_stock),0), COUNT(*) FROM parts WHERE on_hand_stock > 0");
console.log(`Tồn kho còn lại: ${after[0][0]} đơn vị trên ${after[0][1]} phụ tùng.`);
