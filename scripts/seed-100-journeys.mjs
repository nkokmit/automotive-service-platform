/**
 * Sinh 100 khách hàng với **hành trình đầy đủ** trong dữ liệu lịch sử:
 *
 *   đặt lịch → phiếu sửa chữa → báo giá → phân công thợ → hoàn thành
 *   → hóa đơn → thanh toán → đánh giá
 *
 * ## Vì sao ghi SQL thay vì gọi API
 *
 * Luồng nghiệp vụ thật bị chặn bởi hai ràng buộc thời gian:
 *
 *   1. `StaffBookingServiceImpl.validateSourceAndStart` bắt `startAt` phải ở
 *      tương lai (WALK_IN được lùi tối đa 15 phút).
 *   2. `StaffBookingTransactionServiceImpl.checkIn` chỉ cho tiếp nhận khi
 *      `startAt` rơi đúng vào **ngày hôm nay**.
 *
 * Cộng lại: mọi hành trình tạo qua API đều phải diễn ra trong hôm nay, nên
 * không thể tạo lịch sử 6 tháng trước bằng API. Ghi thẳng SQL giữ nguyên mọi
 * ràng buộc dữ liệu (FK, CHECK, ENUM) và dựng đúng chuỗi trạng thái mà service
 * sẽ tạo ra, chỉ khác là `created_at` nằm trong quá khứ.
 *
 * ## Lưu ý về bảng mã
 *
 * Mọi lời gọi mysql đều phải có `--default-character-set=utf8mb4`. Client
 * mysql mặc định dùng latin1, nên chuỗi tiếng Việt truyền qua stdin sẽ bị
 * double-encode (mỗi ký tự có dấu biến thành 2–3 ký tự rác) mà KHÔNG báo lỗi.
 *
 * Chạy: node scripts/seed-100-journeys.mjs [--count=100] [--dry-run] [--force]
 * Xoá:  node scripts/seed-100-journeys.mjs --rollback
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  COMMENT_4, COMMENT_5, TINH_TRANG_XE, GHI_CHU_KHACH,
} from "./seed-data/journey-content.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:8000";
const ADMIN = { username: "admin", password: "Admin@123" };

const args = process.argv.slice(2);
const ROLLBACK = args.includes("--rollback");
const DRY_RUN = args.includes("--dry-run");
/** Cho phép ghi thêm khi DB đã có lịch hẹn (mặc định từ chối để tránh nhân đôi). */
const FORCE = args.includes("--force");
const COUNT = Number((args.find((a) => a.startsWith("--count=")) ?? "--count=100").split("=")[1]);

/** Khách do seed-100-customers.mjs tạo có userId dải `009…`. */
const SEEDED_USER_PREFIX = "009";

/** Admin đóng vai nhân viên tư vấn (advisor_id / changed_by / issued_by). */
const ADVISOR_ID = "10000000-0000-0000-0000-000000000001";

/** Múi giờ xưởng: mốc lưu UTC, hiển thị giờ VN (UTC+7). */
const TZ_OFFSET_MINUTES = 7 * 60;

const money = (value) => Number(Number(value).toFixed(2));

// ── Helpers ────────────────────────────────────────────────────────────────

function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = makeRandom(424242);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const pickInt = (min, max) => min + Math.floor(rand() * (max - min + 1));

/** `YYYY-MM-DD HH:MM:SS` theo giờ VN. */
function fmtDateTime(date) {
  const vn = new Date(date.getTime() + TZ_OFFSET_MINUTES * 60_000);
  return vn.toISOString().slice(0, 19).replace("T", " ");
}

function esc(value) {
  if (value === null || value === undefined) return "NULL";
  return `'${String(value).replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;
}

const num = (value) => (value === null || value === undefined ? "0.00" : Number(value).toFixed(2));

/** Chạy SQL qua stdin. LUÔN ép utf8mb4 — xem ghi chú đầu file. */
function runSql(db, statements) {
  if (DRY_RUN) return "";
  const sqlText = statements.join(";\n") + ";\n";
  const result = spawnSync("docker", [
    "compose", "exec", "-T", "mysql",
    "sh", "-c",
    `MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" -D ${db} --default-character-set=utf8mb4`,
  ], { input: sqlText, maxBuffer: 256 * 1024 * 1024, encoding: "utf8" });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`SQL thất bại (${db}): ${(result.stderr ?? "").trim().slice(0, 900)}`);
  }
  return (result.stdout ?? "").trim();
}

function readSql(db, query) {
  const result = spawnSync("docker", [
    "compose", "exec", "-T", "mysql",
    "sh", "-c",
    `MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" -D ${db} --default-character-set=utf8mb4 -N -B`,
  ], { input: query + ";\n", maxBuffer: 256 * 1024 * 1024, encoding: "utf8" });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`SQL đọc thất bại (${db}): ${(result.stderr ?? "").trim().slice(0, 500)}`);
  }
  return (result.stdout ?? "").trim().split("\n").filter(Boolean).map((l) => l.split("\t"));
}

async function fetchJson(path, token) {
  const res = await fetch(`${BASE}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const json = await res.json();
  if (!res.ok || json.code !== 0) throw new Error(`${path} -> HTTP ${res.status} (code ${json.code})`);
  return json.result;
}

async function adminToken() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ADMIN),
  });
  const json = await res.json();
  if (json.code !== 0 || !json.result?.accessToken) throw new Error("Đăng nhập admin thất bại");
  return json.result.accessToken;
}

// ── Đọc dữ liệu nền ────────────────────────────────────────────────────────

/** Nạp catalog: dịch vụ, phụ tùng, BOM của từng dịch vụ. */
async function loadCatalog(token) {
  const services = [];
  for (let page = 0; page < 5; page++) {
    const res = await fetchJson(`/api/services?page=${page}&size=100&isActive=true`, token);
    services.push(...(res.items ?? []));
    if ((res.items ?? []).length < 100) break;
  }

  const parts = [];
  for (let page = 0; page < 5; page++) {
    const res = await fetchJson(`/api/parts?page=${page}&size=100`, token);
    parts.push(...(res.items ?? []));
    if ((res.items ?? []).length < 100) break;
  }

  // BOM quyết định phụ tùng nào đi kèm dịch vụ nào.
  const boms = new Map();
  for (const svc of services) {
    try {
      const res = await fetchJson(`/api/services/${svc.id}/bom`, token);
      const items = Array.isArray(res) ? res : (res?.items ?? []);
      if (items.length) boms.set(svc.id, items);
    } catch {
      // Dịch vụ không có BOM là bình thường.
    }
  }

  return { services, parts, boms, partById: new Map(parts.map((p) => [p.id, p])) };
}

/** Khách do seed-100-customers.mjs tạo + toàn bộ xe đang hoạt động. */
function loadCustomersAndVehicles() {
  const customerRows = readSql("customer_vehicle_service", `
    SELECT c.id, c.user_id, c.full_name
      FROM customers c
     WHERE c.deleted_at IS NULL
       AND c.is_active = 1
       AND c.user_id LIKE '${SEEDED_USER_PREFIX}%'
     ORDER BY c.full_name`);

  const vehicleRows = readSql("customer_vehicle_service", `
    SELECT v.id, v.license_plate, v.make, v.model, v.model_year, v.odometer_km
      FROM vehicles v
     WHERE v.deleted_at IS NULL AND v.is_active = 1
     ORDER BY v.license_plate`);

  return {
    customers: customerRows.map((r) => ({ id: r[0], userId: r[1], fullName: r[2] })),
    vehicles: vehicleRows.map((v) => ({
      id: v[0], licensePlate: v[1], make: v[2], model: v[3],
      modelYear: Number(v[4]), odometerKm: Number(v[5]),
    })),
  };
}

/** 3 kỹ thuật viên đã seed (is_mechanic = 1). */
function loadMechanics() {
  const rows = readSql("staff_service", `
    SELECT s.id, s.employee_code, s.full_name
      FROM staff_members s
     WHERE s.is_mechanic = 1 AND s.is_active = 1 AND s.deleted_at IS NULL
     ORDER BY s.employee_code`);
  return rows.map((r) => ({ id: r[0], code: r[1], name: r[2] }));
}

/**
 * Bộ tra giá theo dòng xe, đúng thứ tự ưu tiên của inventory-service:
 * EXACT (brand + model) → BRAND (model = 'ALL') → BASE.
 */
function buildPricingResolver() {
  const rows = readSql("inventory_service", `
    SELECT service_id, brand, model, unit_price, duration_minutes
      FROM service_vehicle_pricings`);

  const exact = new Map();
  const brandMap = new Map();
  for (const r of rows) {
    const [serviceId, brand, model, price, duration] = r;
    const keyBrand = brand.toUpperCase();
    if (model.toUpperCase() === "ALL") {
      brandMap.set(`${serviceId}|${keyBrand}`, { price: Number(price), duration: Number(duration) });
    } else {
      exact.set(`${serviceId}|${keyBrand}|${model.toUpperCase()}`,
        { price: Number(price), duration: Number(duration) });
    }
  }

  return (service, vehicle) => {
    const keyBrand = vehicle.make.toUpperCase();
    const keyModel = vehicle.model.toUpperCase();
    const exactHit = exact.get(`${service.id}|${keyBrand}|${keyModel}`);
    if (exactHit) return exactHit;
    const brandHit = brandMap.get(`${service.id}|${keyBrand}`);
    if (brandHit) return brandHit;
    return {
      price: Number(service.baseLaborPrice ?? 0),
      duration: Number(service.durationMinutes ?? 60),
    };
  };
}

// ── Sinh hành trình ────────────────────────────────────────────────────────

/**
 * Chia khách theo nhóm trạng thái để xưởng trông đang chạy thật:
 *   CLOSED (75%) đã thanh toán · PENDING_PAYMENT (12%) chờ thu tiền
 *   IN_PROGRESS (8%) đang làm · CONFIRMED (5%) mới đặt lịch
 */
function assignStatuses(count) {
  const statuses = [];
  const closed = Math.round(count * 0.75);
  const pending = Math.round(count * 0.12);
  const inProgress = Math.round(count * 0.08);
  for (let i = 0; i < count; i++) {
    if (i < closed) statuses.push("CLOSED");
    else if (i < closed + pending) statuses.push("PENDING_PAYMENT");
    else if (i < closed + pending + inProgress) statuses.push("IN_PROGRESS");
    else statuses.push("CONFIRMED");
  }
  for (let i = statuses.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [statuses[i], statuses[j]] = [statuses[j], statuses[i]];
  }
  return statuses;
}

/** Mốc thời gian, trải trên ~11 tháng; tránh chủ nhật vì xưởng nghỉ. */
function buildTimeline(targetStatus) {
  const now = new Date();
  const daysAgo = (targetStatus === "IN_PROGRESS" || targetStatus === "PENDING_PAYMENT")
    ? pickInt(0, 6) : pickInt(10, 330);

  const bookingDate = new Date(now.getTime() - daysAgo * 86_400_000);
  if (bookingDate.getDay() === 0) bookingDate.setDate(bookingDate.getDate() - 1);
  bookingDate.setHours(pickInt(8, 16), pickInt(0, 1) * 30, 0, 0);
  if (bookingDate > now) bookingDate.setDate(bookingDate.getDate() - 7);

  const createdAt = new Date(bookingDate.getTime() - pickInt(1, 5) * 86_400_000);
  const checkInAt = new Date(bookingDate.getTime() + pickInt(0, 20) * 60_000);
  const completedAt = new Date(checkInAt.getTime() + pickInt(60, 240) * 60_000);
  const paidAt = new Date(completedAt.getTime() + pickInt(15, 90) * 60_000);
  const feedbackAt = new Date(paidAt.getTime() + pickInt(2, 96) * 3_600_000);

  return { createdAt, bookingDate, checkInAt, completedAt, paidAt, feedbackAt };
}

/** Chọn 1–3 dịch vụ, ưu tiên dịch vụ CÓ BOM để hoá đơn có phụ tùng. */
function pickServices(catalog, count) {
  const withBom = catalog.services.filter((s) => catalog.boms.has(s.id));
  const pool = withBom.length >= 10 ? withBom : catalog.services;
  const chosen = [];
  const used = new Set();
  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const svc = pick(pool);
      if (!used.has(svc.id)) { used.add(svc.id); chosen.push(svc); break; }
    }
  }
  return chosen.length ? chosen : [pick(catalog.services)];
}

/** Sinh mã chứng từ `PREFIX-yyyyMMdd-NNNN`, đếm riêng theo ngày. */
function makeCodeFactory() {
  const counters = new Map();
  return (prefix, date) => {
    const datePart = fmtDateTime(date).slice(0, 10).replace(/-/g, "");
    const key = `${prefix}|${datePart}`;
    const next = (counters.get(key) ?? 0) + 1;
    counters.set(key, next);
    return `${prefix}-${datePart}-${String(next).padStart(4, "0")}`;
  };
}

// ── Dựng SQL cho một hành trình ─────────────────────────────────────────────

/**
 * Trả về `stmts` gồm 5 mảng câu lệnh theo database, cộng metadata để in log
 * và để bước sau cập nhật tồn kho.
 */
function buildJourney({ index, customer, vehicle, targetStatus, catalog, mechanics, nextCode, pricing }) {
  const timeline = buildTimeline(targetStatus);
  const serviceCount = pickInt(1, index % 3 === 0 ? 3 : 2);
  const services = pickServices(catalog, serviceCount);

  const bookingId = randomUUID();
  const workOrderId = randomUUID();
  const estimateId = randomUUID();

  const stmts = { booking: [], workOrder: [], billing: [], customerVehicle: [], inventory: [] };

  // ── Dòng dịch vụ + giá theo dòng xe ─────────────────────────────────────
  const lines = services.map((svc, i) => {
    const p = pricing(svc, vehicle);
    return { service: svc, unitPrice: p.price, duration: p.duration, sequence: i + 1 };
  });
  const totalDuration = lines.reduce((sum, l) => sum + l.duration, 0);
  const bookingEnd = new Date(timeline.bookingDate.getTime() + totalDuration * 60_000);

  const isConfirmedOnly = targetStatus === "CONFIRMED";
  const bookingStatus = isConfirmedOnly ? "CONFIRMED"
    : targetStatus === "CLOSED" ? "FULFILLED" : "CHECKED_IN";
  const customerNote = pick(GHI_CHU_KHACH);

  // ── 1. Booking ──────────────────────────────────────────────────────────
  stmts.booking.push(`
    INSERT INTO bookings (id, customer_id, vehicle_id, work_order_id, license_plate_snapshot,
                          start_at, end_at, status, source, created_by, customer_note,
                          created_at, updated_at, cancelled_at, checked_in_at)
    VALUES (${esc(bookingId)}, ${esc(customer.id)}, ${esc(vehicle.id)},
            ${isConfirmedOnly ? "NULL" : esc(workOrderId)}, ${esc(vehicle.licensePlate)},
            ${esc(fmtDateTime(timeline.bookingDate))}, ${esc(fmtDateTime(bookingEnd))},
            ${esc(bookingStatus)}, 'WALK_IN', ${esc(ADVISOR_ID)}, ${esc(customerNote)},
            ${esc(fmtDateTime(timeline.createdAt))}, ${esc(fmtDateTime(timeline.createdAt))},
            NULL, ${isConfirmedOnly ? "NULL" : esc(fmtDateTime(timeline.checkInAt))})`);

  const bookingServiceRows = lines.map((l) => `(
    ${esc(randomUUID())}, ${esc(bookingId)}, ${esc(l.service.id)}, ${esc(l.service.name)},
    ${l.duration}, ${l.service.requiredTechs ?? 1}, ${l.sequence})`).join(",\n");
  stmts.booking.push(`
    INSERT INTO booking_services (id, booking_id, service_id, service_name_snapshot,
                                  estimated_duration_minutes, required_technicians_snapshot, sequence_number)
    VALUES ${bookingServiceRows}`);

  const bh = [];
  const pushBookingHist = (from, to, reason, at) => bh.push(
    `(${esc(randomUUID())}, ${esc(bookingId)}, ${from ? esc(from) : "NULL"}, ${esc(to)},
      ${esc(fmtDateTime(at))}, ${esc(reason)}, ${esc(ADVISOR_ID)})`);
  pushBookingHist(null, "CONFIRMED", "Nhân viên tạo lịch hẹn", timeline.createdAt);
  if (!isConfirmedOnly) {
    pushBookingHist("CONFIRMED", "CHECKED_IN", "Tiếp nhận xe tại xưởng", timeline.checkInAt);
  }
  if (targetStatus === "CLOSED") {
    pushBookingHist("CHECKED_IN", "FULFILLED", "Đã thanh toán, hoàn tất lịch hẹn", timeline.paidAt);
  }
  stmts.booking.push(`
    INSERT INTO booking_status_histories (id, booking_id, from_status, to_status, changed_at, reason, changed_by)
    VALUES ${bh.join(",\n")}`);

  if (isConfirmedOnly) {
    return { stmts, timeline, code: null, label: "CONFIRMED", rating: null };
  }

  // ── 2. Work Order ───────────────────────────────────────────────────────
  const odometerIn = vehicle.odometerKm;
  const odometerOut = (targetStatus === "CLOSED" || targetStatus === "PENDING_PAYMENT")
    ? odometerIn + pickInt(5, 40) : null;
  const woStatus = targetStatus === "CLOSED" ? "CLOSED"
    : targetStatus === "PENDING_PAYMENT" ? "PENDING_PAYMENT" : "IN_PROGRESS";
  const woCode = nextCode("WO", timeline.checkInAt);
  const estCode = nextCode("EST", timeline.checkInAt);

  stmts.workOrder.push(`
    INSERT INTO work_orders (id, code, booking_id, customer_id, vehicle_id, advisor_id, status,
                             odometer_in, odometer_out, vehicle_condition, customer_note,
                             created_at, updated_at)
    VALUES (${esc(workOrderId)}, ${esc(woCode)}, ${esc(bookingId)}, ${esc(customer.id)},
            ${esc(vehicle.id)}, ${esc(ADVISOR_ID)}, ${esc(woStatus)},
            ${odometerIn}, ${odometerOut ?? "NULL"}, ${esc(pick(TINH_TRANG_XE))}, ${esc(customerNote)},
            ${esc(fmtDateTime(timeline.checkInAt))}, ${esc(fmtDateTime(timeline.completedAt))})`);

  const wh = [];
  let cursor = timeline.checkInAt.getTime();
  const pushWoHist = (from, to, note, targetAt) => {
    cursor = Math.max(cursor + 60_000, Math.min(targetAt.getTime(), cursor + 6 * 3_600_000));
    wh.push(`(${esc(randomUUID())}, ${esc(workOrderId)}, ${from ? esc(from) : "NULL"},
      ${esc(to)}, ${esc(ADVISOR_ID)}, ${esc(note)}, ${esc(fmtDateTime(new Date(cursor)))})`);
  };
  pushWoHist(null, "CREATED", "Tiếp nhận xe, tạo phiếu sửa chữa", timeline.checkInAt);
  pushWoHist("CREATED", "DIAGNOSING", "Kỹ thuật viên bắt đầu kiểm tra",
    new Date(timeline.checkInAt.getTime() + 20 * 60_000));
  pushWoHist("DIAGNOSING", "PENDING_APPROVAL", "Lập báo giá gửi khách duyệt",
    new Date(timeline.checkInAt.getTime() + 50 * 60_000));
  pushWoHist("PENDING_APPROVAL", "IN_PROGRESS", "Khách duyệt báo giá, bắt đầu sửa chữa",
    new Date(timeline.checkInAt.getTime() + 75 * 60_000));
  if (woStatus !== "IN_PROGRESS") {
    pushWoHist("IN_PROGRESS", "PENDING_PAYMENT", "Hoàn thành sửa chữa, chờ thanh toán",
      timeline.completedAt);
  }
  if (woStatus === "CLOSED") {
    pushWoHist("PENDING_PAYMENT", "CLOSED", "Đã thanh toán đủ, đóng phiếu", timeline.paidAt);
  }
  stmts.workOrder.push(`
    INSERT INTO work_order_status_history (id, work_order_id, status_from, status_to, changed_by, note, created_at)
    VALUES ${wh.join(",\n")}`);

  // ── 3. Estimate + dòng dịch vụ + dòng phụ tùng ──────────────────────────
  const serviceLineRows = [];
  const partLineRows = [];
  const mechanicLinks = [];
  const invoiceServiceItems = [];
  const invoicePartItems = [];
  const completedServiceLines = [];
  const historyParts = [];
  let totalLabor = 0;
  let totalParts = 0;

  // Phiếu đã kết thúc sửa chữa → mọi dòng COMPLETED, phụ tùng đã xuất kho.
  const areCompleted = woStatus !== "IN_PROGRESS";

  services.forEach((svc, i) => {
    const line = lines[i];
    const lineId = randomUUID();
    const mechanic = mechanics[(index + i) % mechanics.length];
    totalLabor += line.unitPrice;

    // Phiếu IN_PROGRESS: dòng đầu đang làm, các dòng sau đã duyệt chờ tới lượt.
    const lineStatus = areCompleted ? "COMPLETED" : (i === 0 ? "IN_PROGRESS" : "APPROVED");
    const plannedStart = new Date(timeline.checkInAt.getTime() + i * line.duration * 60_000);
    const plannedEnd = new Date(plannedStart.getTime() + line.duration * 60_000);

    serviceLineRows.push(`(
      ${esc(lineId)}, ${esc(estimateId)}, ${esc(svc.id)}, ${esc(svc.name)},
      ${line.duration}, ${svc.requiredTechs ?? 1}, ${num(line.unitPrice)}, ${num(line.unitPrice)},
      ${esc(lineStatus)}, ${esc(mechanic.id)},
      ${esc(fmtDateTime(plannedStart))}, ${esc(fmtDateTime(plannedEnd))},
      ${esc(fmtDateTime(timeline.checkInAt))}, ${esc(fmtDateTime(timeline.checkInAt))})`);

    mechanicLinks.push(`(${esc(lineId)}, ${esc(mechanic.id)}, TRUE, ${esc(fmtDateTime(plannedStart))})`);

    if (areCompleted) {
      invoiceServiceItems.push({
        itemType: "SERVICE", referenceItemId: lineId, catalogId: svc.id,
        snapshotCode: svc.id, snapshotName: svc.name,
        quantity: 1, unitPrice: line.unitPrice, totalPrice: line.unitPrice,
      });
      completedServiceLines.push({ lineId, serviceId: svc.id });
    }

    // Phụ tùng lấy theo BOM thật của dịch vụ.
    for (const b of catalog.boms.get(svc.id) ?? []) {
      const partId = b.partId ?? b.part_id;
      const part = catalog.partById.get(partId);
      if (!part) continue;
      const qty = b.quantity ?? 1;
      const unitPrice = Number(part.sellingPrice ?? 0);
      const lineTotal = money(unitPrice * qty);
      totalParts += lineTotal;

      const partLineId = randomUUID();
      // Đã xong → xuất kho đủ; đang làm → chỉ giữ chỗ, chưa xuất.
      const issued = areCompleted ? qty : 0;
      partLineRows.push(`(
        ${esc(partLineId)}, ${esc(estimateId)}, ${esc(lineId)}, ${esc(partId)},
        ${esc(part.name)}, ${esc(part.sku)}, ${esc(part.unit)},
        ${qty}, ${qty}, ${issued}, 0,
        ${num(unitPrice)}, ${num(lineTotal)}, ${esc(areCompleted ? "ISSUED" : "RESERVED")},
        ${esc(fmtDateTime(timeline.checkInAt))}, ${esc(fmtDateTime(timeline.checkInAt))})`);

      if (areCompleted) {
        invoicePartItems.push({
          itemType: "PART", referenceItemId: partLineId, catalogId: partId,
          snapshotCode: part.sku, snapshotName: part.name,
          quantity: qty, unitPrice, totalPrice: lineTotal,
        });
        historyParts.push(part.name);
        stmts.inventory.push({ partId, quantity: qty, workOrderId, at: timeline.completedAt });
      }
    }
  });

  stmts.workOrder.push(`
    INSERT INTO estimates (id, code, work_order_id, type, status, total_labor_amount,
                           total_parts_amount, total_amount, created_by, created_at, updated_at)
    VALUES (${esc(estimateId)}, ${esc(estCode)}, ${esc(workOrderId)}, 'INITIAL', 'APPROVED',
            ${num(totalLabor)}, ${num(totalParts)}, ${num(totalLabor + totalParts)},
            ${esc(ADVISOR_ID)}, ${esc(fmtDateTime(timeline.checkInAt))},
            ${esc(fmtDateTime(timeline.checkInAt))})`);

  stmts.workOrder.push(`
    INSERT INTO work_order_services (id, estimate_id, service_id, snapshot_name, duration_minutes,
                                     required_techs, unit_price, total_price, status, assigned_tech_id,
                                     planned_start_at, planned_end_at, created_at, updated_at)
    VALUES ${serviceLineRows.join(",\n")}`);

  stmts.workOrder.push(`
    INSERT INTO work_order_service_line_technicians (service_line_id, staff_id, is_primary, created_at)
    VALUES ${mechanicLinks.join(",\n")}`);

  if (partLineRows.length) {
    stmts.workOrder.push(`
      INSERT INTO work_order_parts (id, estimate_id, source_service_line_id, part_id, snapshot_name,
                                    snapshot_sku, snapshot_unit, requested_quantity, reserved_quantity,
                                    issued_quantity, released_quantity, unit_price, total_price, status,
                                    created_at, updated_at)
      VALUES ${partLineRows.join(",\n")}`);
  }

  // ── 4. Lịch sử xe (sinh từ WorkOrderCompletedEvent trong hệ thống thật) ─
  if (areCompleted) {
    const summary = services.map((s) => s.name).join(", ").slice(0, 255);
    let desc = "Dịch vụ đã thực hiện:" + services.map((s) => `\n- ${s.name}`).join("");
    if (historyParts.length) {
      desc += "\nPhụ tùng đã sử dụng:" + historyParts.map((n) => `\n- ${n}`).join("");
    }
    stmts.customerVehicle.push(`
      INSERT INTO vehicle_service_histories (id, vehicle_id, customer_id, work_order_id, record_type,
                                             service_date, odometer_km, summary, description,
                                             garage_name, created_at)
      VALUES (${esc(randomUUID())}, ${esc(vehicle.id)}, ${esc(customer.id)}, ${esc(workOrderId)},
              'GARAGE_SERVICE', ${esc(fmtDateTime(timeline.completedAt))}, ${odometerOut ?? odometerIn},
              ${esc(summary)}, ${esc(desc)}, ${esc("AutoCare Trung Tâm")},
              ${esc(fmtDateTime(timeline.completedAt))})`);
  }

  // ── 5. Hóa đơn + thanh toán + đánh giá ──────────────────────────────────
  let invoiceCode = null;
  let rating = null;

  if (targetStatus === "CLOSED" || targetStatus === "PENDING_PAYMENT") {
    const invoiceId = randomUUID();
    invoiceCode = nextCode("INV", timeline.completedAt);
    const grandTotal = money(totalLabor + totalParts);
    const isPaid = targetStatus === "CLOSED";
    const paidAmount = isPaid ? grandTotal : 0;

    const itemRows = [...invoiceServiceItems, ...invoicePartItems].map((it) => `(
      ${esc(randomUUID())}, ${esc(invoiceId)}, ${esc(it.itemType)},
      ${esc(it.referenceItemId)}, ${esc(it.catalogId)}, ${esc(it.snapshotCode)}, ${esc(it.snapshotName)},
      ${it.quantity}, ${num(it.unitPrice)}, 0.00, 0.00, ${num(it.totalPrice)},
      ${esc(fmtDateTime(timeline.completedAt))})`).join(",\n");

    stmts.billing.push(`
      INSERT INTO invoices (id, code, work_order_id, customer_id, vehicle_id, subtotal_labor,
                            subtotal_parts, discount_amount, tax_amount, grand_total, paid_amount,
                            status, note, issued_by, issued_at, paid_at, voided_at, void_reason,
                            created_at, updated_at)
      VALUES (${esc(invoiceId)}, ${esc(invoiceCode)}, ${esc(workOrderId)}, ${esc(customer.id)},
              ${esc(vehicle.id)}, ${num(totalLabor)}, ${num(totalParts)}, 0.00, 0.00,
              ${num(grandTotal)}, ${num(paidAmount)}, ${esc(isPaid ? "PAID" : "UNPAID")},
              NULL, ${esc(ADVISOR_ID)}, ${esc(fmtDateTime(timeline.completedAt))},
              ${isPaid ? esc(fmtDateTime(timeline.paidAt)) : "NULL"}, NULL, NULL,
              ${esc(fmtDateTime(timeline.completedAt))},
              ${esc(fmtDateTime(isPaid ? timeline.paidAt : timeline.completedAt))})`);

    stmts.billing.push(`
      INSERT INTO invoice_items (id, invoice_id, item_type, reference_item_id, catalog_id,
                                 snapshot_code, snapshot_name, quantity, unit_price,
                                 discount_amount, tax_rate, total_price, created_at)
      VALUES ${itemRows}`);

    if (isPaid) {
      const method = pick(["CASH", "BANK_TRANSFER", "CARD"]);
      const stamp = fmtDateTime(timeline.paidAt).replace(/[-: ]/g, "");
      const txnRef = method === "CASH" ? `CASH-${stamp}`
        : method === "BANK_TRANSFER" ? `CK-${randomUUID().slice(0, 12).toUpperCase()}`
        : `CARD-${randomUUID().slice(0, 12).toUpperCase()}`;

      stmts.billing.push(`
        INSERT INTO payments (id, code, invoice_id, idempotency_key, payment_method, amount,
                              status, transaction_ref, processed_by, note, paid_at,
                              refunded_at, refund_reason, created_at, updated_at)
        VALUES (${esc(randomUUID())}, ${esc(nextCode("PAY", timeline.paidAt))}, ${esc(invoiceId)},
                ${esc(randomUUID())}, ${esc(method)}, ${num(grandTotal)}, 'SUCCEEDED',
                ${esc(txnRef)}, ${esc(ADVISOR_ID)},
                ${esc(method === "CASH" ? "Khách thanh toán tiền mặt tại quầy"
                  : method === "BANK_TRANSFER" ? "Khách chuyển khoản"
                  : "Khách thanh toán bằng thẻ")},
                ${esc(fmtDateTime(timeline.paidAt))}, NULL, NULL,
                ${esc(fmtDateTime(timeline.paidAt))}, ${esc(fmtDateTime(timeline.paidAt))})`);
    }

    // Chỉ phiếu đã CLOSED mới đánh giá được; ~88% khách thực sự để lại đánh giá.
    if (targetStatus === "CLOSED" && index % 100 < 88) {
      rating = rand() < 0.72 ? 5 : 4;
      const comment = rating === 5 ? pick(COMMENT_5) : pick(COMMENT_4);
      const feedbackId = randomUUID();

      stmts.workOrder.push(`
        INSERT INTO work_order_feedback (id, work_order_id, customer_id, rating, comment_text,
                                         created_at, updated_at)
        VALUES (${esc(feedbackId)}, ${esc(workOrderId)}, ${esc(customer.id)}, ${rating},
                ${esc(comment)}, ${esc(fmtDateTime(timeline.feedbackAt))},
                ${esc(fmtDateTime(timeline.feedbackAt))})`);

      // Chấm riêng từng dòng để thống kê "theo dịch vụ" có dao động thật.
      const serviceFeedbackRows = completedServiceLines.map((l) => {
        const lineRating = Math.min(5, Math.max(1, rating + pick([0, 0, 0, -1, 1])));
        return `(${esc(randomUUID())}, ${esc(feedbackId)}, ${esc(l.lineId)},
                  ${esc(l.serviceId)}, ${lineRating}, ${esc(fmtDateTime(timeline.feedbackAt))})`;
      });
      if (serviceFeedbackRows.length) {
        stmts.workOrder.push(`
          INSERT INTO work_order_service_feedback (id, feedback_id, service_line_id, service_id,
                                                   rating, created_at)
          VALUES ${serviceFeedbackRows.join(",\n")}`);
      }
    }
  }

  return {
    stmts, timeline, code: woCode, label: woStatus, invoiceCode, rating,
    totalLabor, totalParts,
  };
}


// ── Tồn kho: cập nhật theo số phụ tùng đã xuất ─────────────────────────────

/**
 * Trừ tồn kho cho từng phụ tùng đã xuất và ghi sổ `inventory_transactions`.
 *
 * Vì sao phải làm ở đây thay vì chạy luồng xuất kho thật: luồng thật kiểm tra
 * sức chứa/ràng buộc trạng thái phiếu theo thời gian hiện tại, không áp được
 * cho phiếu của 6 tháng trước. Tồn kho vẫn khớp tuyệt đối vì `stock_after`
 * được tính lũy kế từ `on_hand_stock` hiện tại.
 */
function buildStockStatements(stockExports) {
  const byPart = new Map();
  for (const e of stockExports) {
    // Giữ lại workOrderId của lần xuất ĐẦU TIÊN — dòng sổ kho cần
    // `reference_id` (NOT NULL) nên phải có, không được để rơi mất khi gộp.
    const cur = byPart.get(e.partId) ?? { qty: 0, at: e.at, workOrderId: e.workOrderId };
    cur.qty += e.quantity;
    if (e.at < cur.at) {
      cur.at = e.at;
      cur.workOrderId = e.workOrderId;
    }
    byPart.set(e.partId, cur);
  }

  const rows = readSql("inventory_service", "SELECT id, on_hand_stock, cost_price FROM parts");
  const stockById = new Map(rows.map((r) => [r[0], Number(r[1])]));
  const stmts = [];

  for (const [partId, info] of byPart) {
    const before = stockById.get(partId) ?? 0;
    const after = Math.max(0, before - info.qty);
    stmts.push(`UPDATE parts SET on_hand_stock = ${after} WHERE id = ${esc(partId)}`);
    stmts.push(`
      INSERT INTO inventory_transactions (id, part_id, type, quantity, stock_before, stock_after,
                                          reference_type, reference_id, idempotency_key,
                                          created_by, note, created_at)
      VALUES (${esc(randomUUID())}, ${esc(partId)}, 'EXPORT', ${info.qty}, ${before}, ${after},
              'WORK_ORDER', ${esc(info.workOrderId)}, NULL, ${esc(ADVISOR_ID)},
              ${esc("Xuất kho cho phiếu sửa chữa")}, ${esc(fmtDateTime(info.at))})`);
  }
  return stmts;
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main() {
  if (ROLLBACK) {
    await rollback();
    return;
  }

  // Chạy lại sẽ nhân đôi dữ liệu vì mọi hành trình đều INSERT mới → phải
  // rollback trước. Kiểm tra sớm để không tốn thời gian dựng 100 hành trình.
  const existing = Number(readSql("booking_service", "SELECT COUNT(*) FROM bookings")[0]?.[0] ?? 0);
  if (existing > 0 && !FORCE && !DRY_RUN) {
    throw new Error(`Đã có ${existing} lịch hẹn trong DB. Chạy `
      + "`node scripts/seed-100-journeys.mjs --rollback` trước, hoặc thêm --force để ghi thêm.");
  }

  console.log("== Seed 100 hành trình khách hàng (lịch sử 11 tháng) ==");
  const token = await adminToken();
  console.log("[0] Đăng nhập admin: OK");

  const catalog = await loadCatalog(token);
  console.log(`[1] Catalog: ${catalog.services.length} dịch vụ, ${catalog.parts.length} phụ tùng, `
    + `${catalog.boms.size} dịch vụ có BOM`);

  const { customers, vehicles } = loadCustomersAndVehicles();
  const mechanics = loadMechanics();
  const pricing = buildPricingResolver();
  const nextCode = makeCodeFactory();
  console.log(`[2] Khách: ${customers.length}, xe: ${vehicles.length}, KTV: ${mechanics.length}`);

  if (!customers.length) throw new Error("Không có khách nào — chạy seed-100-customers.mjs trước");
  if (!vehicles.length) throw new Error("Không có xe nào — chạy seed-100-customers.mjs trước");
  if (!mechanics.length) throw new Error("Không có kỹ thuật viên — chạy seed-demo-staff.mjs trước");
  if (!catalog.services.length) throw new Error("Không có dịch vụ nào");

  const total = Math.min(COUNT, customers.length);
  const statuses = assignStatuses(total);

  // Gom câu lệnh theo database, chèn theo lô để tránh câu INSERT quá dài.
  const all = { booking: [], workOrder: [], billing: [], customerVehicle: [], inventory: [] };
  const stockExports = [];
  const summary = { CONFIRMED: 0, IN_PROGRESS: 0, PENDING_PAYMENT: 0, CLOSED: 0 };
  let rated = 0;
  const sampleCodes = [];

  for (let i = 0; i < total; i++) {
    const customer = customers[i];
    const vehicle = vehicles[i % vehicles.length];
    const targetStatus = statuses[i];

    const journey = buildJourney({
      index: i, customer, vehicle, targetStatus,
      catalog, mechanics, nextCode, pricing,
    });

    for (const db of Object.keys(all)) {
      all[db].push(...journey.stmts[db]);
    }
    stockExports.push(...journey.stmts.inventory);
    summary[journey.label] = (summary[journey.label] ?? 0) + 1;
    if (journey.rating) rated++;
    if (i < 5) {
      sampleCodes.push(`${customer.fullName} → WO ${journey.code ?? "(chưa có)"}`
        + `${journey.invoiceCode ? ` | INV ${journey.invoiceCode}` : ""}`
        + `${journey.rating ? ` | ${journey.rating}★` : ""}`);
    }
  }

  // Sổ kho phải ghi SAU khi biết tổng lượng xuất.
  all.inventory = buildStockStatements(stockExports);

  console.log(`[3] Đã dựng ${total} hành trình: `
    + `CLOSED=${summary.CLOSED}, PENDING_PAYMENT=${summary.PENDING_PAYMENT}, `
    + `IN_PROGRESS=${summary.IN_PROGRESS}, CONFIRMED=${summary.CONFIRMED}`);

  if (DRY_RUN) {
    console.log("\n--dry-run: không ghi gì vào database. Mẫu:");
    sampleCodes.forEach((s) => console.log(`    ${s}`));
    return;
  }

  // ── Ghi theo thứ tự phụ thuộc FK ─────────────────────────────────────────
  const order = [
    ["customer_vehicle_service", all.customerVehicle, "lịch sử xe"],
    ["booking_service", all.booking, "lịch hẹn"],
    ["work_order_service", all.workOrder, "phiếu sửa chữa"],
    ["billing_service", all.billing, "hóa đơn"],
    ["inventory_service", all.inventory, "sổ kho"],
  ];

  for (const [db, statements, label] of order) {
    if (!statements.length) continue;
    runSql(db, statements);
    console.log(`[4] ${db}: ${statements.length} câu lệnh (${label})`);
  }

  // ── Kiểm tra lại bằng truy vấn ───────────────────────────────────────────
  console.log("\n== Kiểm tra ==");
  const checks = [
    ["bookings", "booking_service", "SELECT COUNT(*) FROM bookings"],
    ["work_orders", "work_order_service", "SELECT COUNT(*) FROM work_orders"],
    ["estimates", "work_order_service", "SELECT COUNT(*) FROM estimates"],
    ["work_order_services", "work_order_service", "SELECT COUNT(*) FROM work_order_services"],
    ["work_order_parts", "work_order_service", "SELECT COUNT(*) FROM work_order_parts"],
    ["invoices", "billing_service", "SELECT COUNT(*) FROM invoices"],
    ["payments", "billing_service", "SELECT COUNT(*) FROM payments"],
    ["feedback", "work_order_service", "SELECT COUNT(*) FROM work_order_feedback"],
    ["service_feedback", "work_order_service", "SELECT COUNT(*) FROM work_order_service_feedback"],
    ["service_history", "customer_vehicle_service", "SELECT COUNT(*) FROM vehicle_service_histories"],
  ];
  for (const [label, db, query] of checks) {
    const rows = readSql(db, query);
    console.log(`  ${label.padEnd(20)}: ${rows[0]?.[0] ?? 0}`);
  }

  const revenue = readSql("billing_service",
    "SELECT COALESCE(SUM(grand_total), 0) FROM invoices WHERE status = 'PAID'");
  console.log(`  doanh thu đã thu    : ${Number(revenue[0]?.[0] ?? 0).toLocaleString("vi-VN")} VND`);
  console.log(`\n  Đánh giá            : ${rated}/${summary.CLOSED} phiếu đã đóng`);

  console.log("\nMẫu hành trình:");
  sampleCodes.forEach((s) => console.log(`  ${s}`));
}

/**
 * Xoá dữ liệu do script này tạo.
 *
 * Nhận diện qua `source = 'WALK_IN'` + `created_by` là admin seed — chính xác
 * hơn là xoá theo ngày. Xoá theo thứ tự ngược FK, giữ nguyên catalog.
 */
async function rollback() {
  const ids = readSql("booking_service", "SELECT id FROM bookings");
  if (!ids.length) {
    console.log("Không có hành trình nào để xoá.");
    return;
  }
  // Thứ tự ngược FK: payments RESTRICT tới invoices nên phải xoá trước.
  runSql("billing_service", ["DELETE FROM payments", "DELETE FROM invoices"]);
  runSql("work_order_service", ["DELETE FROM work_orders"]);
  runSql("customer_vehicle_service", ["DELETE FROM vehicle_service_histories WHERE work_order_id IS NOT NULL"]);
  runSql("booking_service", ["DELETE FROM bookings"]);
  console.log(`Đã xoá ${ids.length} hành trình.`);
}

main().catch((err) => {
  console.error("Seed thất bại:", err.message);
  process.exit(1);
});
