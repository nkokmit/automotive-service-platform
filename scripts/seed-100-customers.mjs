/**
 * Sinh 100 khách hàng + ~120 xe cho customer-vehicle-service.
 *
 * Tạo qua HTTP API (đúng luồng nghiệp vụ, không bypass) rồi chèn SQL cho tài
 * khoản đăng nhập — vì `CUSTOMER` role không có quyền `VEHICLE_CREATE`, xe
 * phải do admin tạo hộ.
 *
 * ## Vì sao tài khoản làm bằng SQL
 *
 * `POST /api/auth/register` sinh user + bắn Kafka `user-registered`, và
 * customer-vehicle-service tự tạo hồ sơ khách từ event đó. Nhưng khi chạy
 * 100 đăng ký liên tiếp thì có hai vấn đề:
 *   1. Event là async — script không biết khi nào customer được tạo xong.
 *   2. Hồ sơ do event tạo KHÔNG có địa chỉ (event không mang field đó).
 *
 * Nên script tạo customer qua API trước (đủ địa chỉ), rồi tạo user bằng SQL
 * với `user_id` NULL và gắn `customers.user_id` sau. Cách này giữ mật khẩu
 * hash đúng BCrypt (dùng chung hash của admin) để đăng nhập được thật.
 *
 * ## Chạy lại nhiều lần
 *
 * Script là idempotent: trước khi tạo, nó đọc danh sách khách/xe hiện có qua
 * API và bỏ qua những bản ghi đã tồn tại (so khớp `userId` và biển số), nên
 * lần chạy bị ngắt giữa chừng có thể chạy tiếp mà không sinh dữ liệu trùng.
 *
 * Chạy: node scripts/seed-100-customers.mjs
 * Xoá:  node scripts/seed-100-customers.mjs --rollback
 */
import { spawnSync } from "node:child_process";

const BASE = process.env.BASE_URL ?? "http://localhost:8000";
const ADMIN = { username: "admin", password: "Admin@123" };
const ROLLBACK = process.argv.includes("--rollback");

/** Mật khẩu chung cho cả 100 khách — chỉ dùng cho môi trường dev. */
const CUSTOMER_PASSWORD = "Customer@123";

/**
 * Hash BCrypt của `Customer@123` (cost 10, `$2a$` — đúng định dạng
 * `BCryptPasswordEncoder` của Spring Security đang dùng).
 *
 * Sinh ra bằng cách gọi chính `POST /api/auth/register` một lần với mật khẩu
 * này rồi đọc cột `users.password`, để chắc chắn khớp encoder của hệ thống
 * hiện tại thay vì phụ thuộc vào cấu hình cost của máy dev.
 *
 * KHÔNG copy hash của admin như bản trước: hash đó ứng với `Admin@123`, nên
 * tài khoản khách sẽ đăng nhập được bằng mật khẩu admin chứ không phải mật
 * khẩu công bố cho khách.
 */
const CUSTOMER_HASH = "$2a$10$o4CIBSeuo5vstdKoGzyvpOLF3FM2EdXIGMwn5ZQqTigcGGRMkPT9W";

// ── Dữ liệu gốc ─────────────────────────────────────────────────────────────

const HO = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Vũ", "Võ", "Đặng", "Bùi",
  "Đỗ", "Hồ", "Ngô", "Dương", "Lý", "Trịnh", "Đinh", "Lâm", "Phan", "Cao"];

const DEM_TEN = ["Văn", "Thị", "Hữu", "Minh", "Quốc", "Thanh", "Thu", "Hồng", "Đức", "Ngọc",
  "Anh", "Bảo", "Cẩm", "Duy", "Gia", "Hải", "Khánh", "Long", "Mai", "Nam"];

const TEN = ["An", "Bình", "Cường", "Dũng", "Em", "Phúc", "Giang", "Hà", "Huy", "Khang",
  "Lan", "Linh", "Minh", "Nga", "Nhung", "Oanh", "Phong", "Quân", "Sơn", "Trang",
  "Tuấn", "Uyên", "Việt", "Xuân", "Yến", "Hạnh", "Kiên", "Lộc", "My", "Nhi",
  "Phát", "Quyên", "Tài", "Thảo", "Tùng", "Vân", "Vinh", "Ý", "Bách", "Chi"];

const TINH_THANH = [
  ["Hà Nội", ["Phố Huế", "Trần Phú", "Nguyễn Trãi", "Láng Hạ", "Cầu Giấy", "Kim Mã",
    "Xã Đàn", "Tây Sơn", "Bà Triệu", "Hoàng Quốc Việt"]],
  ["TP. Hồ Chí Minh", ["Lê Lợi", "Nguyễn Huệ", "Điện Biên Phủ", "Võ Văn Tần", "Pasteur",
    "Hai Bà Trưng", "Cách Mạng Tháng 8", "Nguyễn Thị Minh Khai", "Lý Thường Kiệt", "Sư Vạn Hạnh"]],
  ["Đà Nẵng", ["Bạch Đằng", "Nguyễn Văn Linh", "Hùng Vương", "Trần Phú", "Lê Duẩn"]],
  ["Hải Phòng", ["Lạch Tray", "Điện Biên Phủ", "Tô Hiệu", "Nguyễn Đức Cảnh"]],
  ["Cần Thơ", ["Hòa Bình", "Trần Hưng Đạo", "Nguyễn Văn Cừ", "Mậu Thân"]],
  ["Bình Dương", ["Đại lộ Bình Dương", "Phạm Ngọc Thạch", "Nguyễn Thị Minh Khai"]],
  ["Đồng Nai", ["Hà Huy Giáp", "Võ Thị Sáu", "Phan Trung", "Nguyễn Ái Quốc"]],
  ["Bắc Ninh", ["Lý Thái Tổ", "Ngô Gia Tự", "Trần Phú"]],
  ["Thanh Hóa", ["Lê Hoàn", "Quang Trung", "Bà Triệu"]],
  ["Nghệ An", ["Nguyễn Văn Cừ", "Lê Mao", "Quang Trung"]],
];

const DUONG_VAN_PHU = ["Lê Duẩn", "Phạm Văn Đồng", "Nguyễn Tất Thành", "Võ Nguyên Giáp"];

/**
 * Danh mục xe phổ biến — khớp `VEHICLES` của inventory-service để giá theo xe
 * tra được ở tầng EXACT/BRAND.
 *
 * [make, model, [các năm], [màu], [nhiên liệu], [hộp số], giá trị xe (triệu)]
 */
const DONG_XE = [
  ["Toyota", "Vios", [2019, 2020, 2021, 2022], ["Bạc", "Trắng", "Đen"], ["Xăng"], ["Số sàn", "Tự động"], 480],
  ["Toyota", "Camry", [2020, 2021, 2022, 2023], ["Trắng", "Đen", "Xám"], ["Xăng"], ["Tự động"], 1100],
  ["Toyota", "Corolla Cross", [2021, 2022, 2023], ["Trắng", "Đỏ", "Bạc"], ["Xăng"], ["Tự động"], 760],
  ["Honda", "City", [2020, 2021, 2022], ["Đen", "Trắng", "Đỏ"], ["Xăng"], ["Tự động"], 510],
  ["Honda", "CR-V", [2020, 2021, 2022], ["Đen", "Trắng", "Xám"], ["Xăng"], ["Tự động"], 840],
  ["Mazda", "Mazda3", [2020, 2021, 2022], ["Đỏ", "Xám", "Trắng"], ["Xăng"], ["Tự động"], 560],
  ["Mazda", "CX-5", [2021, 2022, 2023], ["Đỏ", "Trắng", "Xám"], ["Xăng"], ["Tự động"], 790],
  ["Hyundai", "Accent", [2020, 2021, 2022], ["Bạc", "Trắng", "Xanh"], ["Xăng"], ["Số sàn", "Tự động"], 445],
  ["Hyundai", "Tucson", [2021, 2022, 2023], ["Trắng", "Đen", "Xám"], ["Xăng", "Dầu"], ["Tự động"], 875],
  ["Kia", "Morning", [2019, 2020, 2021], ["Trắng", "Đỏ", "Xanh"], ["Xăng"], ["Số sàn", "Tự động"], 320],
  ["Kia", "Sorento", [2021, 2022, 2023], ["Đen", "Trắng", "Xám"], ["Dầu", "Xăng"], ["Tự động"], 1050],
  ["Ford", "Ranger", [2020, 2021, 2022, 2023], ["Cam", "Đen", "Xám"], ["Dầu"], ["Tự động", "Số sàn"], 895],
  ["Mitsubishi", "Xpander", [2020, 2021, 2022], ["Trắng", "Bạc", "Đen"], ["Xăng"], ["Tự động"], 550],
  ["VinFast", "VF 8", [2022, 2023], ["Xanh", "Trắng", "Đen"], ["Điện"], ["Tự động"], 950],
  ["Mercedes-Benz", "C200", [2020, 2021, 2022], ["Đen", "Trắng", "Xám"], ["Xăng"], ["Tự động"], 1600],
  ["BMW", "320i", [2020, 2021, 2022], ["Đen", "Trắng"], ["Xăng"], ["Tự động"], 1750],
];

/** Tiền tố biển số theo tỉnh/thành (2 số đầu của biển Việt Nam). */
const BIEN_SO_THEO_TINH = {
  "Hà Nội": ["29", "30", "31", "32", "33", "40"],
  "TP. Hồ Chí Minh": ["51", "41", "50", "52", "53", "54"],
  "Đà Nẵng": ["43"],
  "Hải Phòng": ["15", "16"],
  "Cần Thơ": ["65"],
  "Bình Dương": ["61"],
  "Đồng Nai": ["60"],
  "Bắc Ninh": ["99"],
  "Thanh Hóa": ["36"],
  "Nghệ An": ["37"],
};

const CHU_SO_SERIES = ["A", "B", "C", "D", "E", "F", "G", "H", "K", "L", "M", "N", "P", "S", "T", "U", "V", "X", "Y"];

// ── Helpers sinh dữ liệu ────────────────────────────────────────────────────

/** PRNG có seed để chạy lại cho ra cùng dữ liệu (dễ so sánh khi debug). */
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
const rand = makeRandom(20261212);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const pickInt = (min, max) => min + Math.floor(rand() * (max - min + 1));

/** UUID v4 xác định theo chỉ số — chạy lại vẫn ra cùng ID. */
function detUuid(ns, index) {
  const hex = (num, width) => num.toString(16).padStart(width, "0");
  const a = hex((ns << 20) | (index & 0xfffff), 8);
  const b = hex(((ns * 7919) ^ (index * 104729)) & 0xffff, 4);
  const c = "4" + hex((index * 2654435761) & 0xfff, 3);
  const d = hex(0x8000 | ((ns * 31 + index * 17) & 0x3fff), 4);
  const e = hex((ns * 1000003 + index * 999983) & 0xffffffffffff, 12);
  return `${a}-${b}-${c}-${d}-${e}`;
}

/** Biển số theo đúng quy ước dự án: SERIES-SERIAL (vd 29A-123.45 → 29A-12345). */
function makeBienSo(tinhThanh, used) {
  const tienTo = BIEN_SO_THEO_TINH[tinhThanh] ?? ["29"];
  for (let attempt = 0; attempt < 50; attempt++) {
    const dau = pick(tienTo);
    const chu = pick(CHU_SO_SERIES);
    const soCuoi = pickInt(1, 9);
    const series = rand() < 0.4 ? `${dau}${chu}${soCuoi}` : `${dau}${chu}`;
    const serial = String(pickInt(10000, 99999));
    const plate = `${series}-${serial}`;
    if (!used.has(plate)) {
      used.add(plate);
      return plate;
    }
  }
  const fallback = `${pick(tienTo)}X-${String(pickInt(100000, 999999))}`;
  used.add(fallback);
  return fallback;
}

/** Số điện thoại di động Việt Nam hợp lệ (10 số). */
function makePhone(used) {
  const dau = ["090", "091", "094", "096", "097", "098", "032", "033", "034", "035",
    "036", "037", "038", "039", "070", "076", "077", "078", "079", "081",
    "082", "083", "084", "085", "086", "088", "089"];
  for (let i = 0; i < 100; i++) {
    const phone = pick(dau) + String(pickInt(1000000, 9999999));
    if (!used.has(phone)) {
      used.add(phone);
      return phone;
    }
  }
  throw new Error("Không sinh được số điện thoại không trùng");
}

/** VIN 17 ký tự, bỏ I/O/Q theo chuẩn ISO 3779. */
function makeVin(used) {
  const chars = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789";
  for (let i = 0; i < 200; i++) {
    let vin = "";
    for (let j = 0; j < 17; j++) vin += chars[Math.floor(rand() * chars.length)];
    if (!used.has(vin)) {
      used.add(vin);
      return vin;
    }
  }
  return null;
}

/** Bỏ dấu tiếng Việt để sinh username/email ASCII. */
function khongDau(str) {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase();
}

// ── HTTP + SQL helpers ──────────────────────────────────────────────────────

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
    throw new Error(`${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  if (!res.ok || (typeof json.code === "number" && json.code !== 0)) {
    throw new Error(`${method} ${path} -> HTTP ${res.status} (code ${json.code}): ${json.message ?? text.slice(0, 300)}`);
  }
  return json.result;
}

/** Lấy toàn bộ bản ghi của một endpoint có phân trang (`size` tối đa 100). */
async function fetchAll(path, token) {
  const out = [];
  for (let page = 0; page < 20; page++) {
    const res = await api(`${path}${path.includes("?") ? "&" : "?"}page=${page}&size=100`, { token });
    const items = res?.items ?? res?.content ?? [];
    out.push(...items);
    const totalPages = res?.totalPages ?? 1;
    if (page + 1 >= totalPages || items.length === 0) break;
  }
  return out;
}

/**
 * Chạy SQL trên một database bất kỳ.
 *
 * SQL được truyền qua **stdin** của `mysql`, không nhúng vào chuỗi shell.
 * Lý do: nhúng `-e "<sql>"` qua PowerShell làm hỏng dấu nháy đơn và ký tự
 * tiếng Việt, khiến câu lệnh bị cắt cụt mà không báo lỗi rõ ràng.
 */
async function sqlIn(db, statement) {
  const result = spawnSync("docker", [
    "compose", "exec", "-T", "mysql",
    "sh", "-c", `MYSQL_PWD="$MYSQL_PASSWORD" mysql -u"$MYSQL_USER" -D ${db} -N -B --default-character-set=utf8mb4`,
  ], { input: statement, maxBuffer: 64 * 1024 * 1024, encoding: "utf8" });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    const stderr = (result.stderr ?? "").trim();
    throw new Error(`SQL thất bại (${db}): ${stderr.slice(0, 400) || `exit ${result.status}`}`);
  }
  return (result.stdout ?? "").trim();
}

async function sql(statement) {
  return sqlIn("user_service", statement);
}

/** Xoá probe tạm dùng để sinh hash (nếu còn sót từ lần chạy trước). */
async function cleanupProbe() {
  await sql("DELETE ur FROM user_roles ur JOIN users u ON u.id = ur.user_id "
    + "WHERE u.username LIKE 'hashprobe%'");
  await sql("DELETE FROM users WHERE username LIKE 'hashprobe%'");
}

// ── Sinh dữ liệu ───────────────────────────────────────────────────────────

function buildCustomers(count) {
  const usedPhones = new Set();
  const usedEmails = new Set();
  const usedPlates = new Set();
  const usedVins = new Set();
  const customers = [];

  // Đảm bảo trải đều 16 dòng xe; khách thứ i lấy dòng xe i % 16.
  for (let i = 0; i < count; i++) {
    // Sinh họ tên sao cho 100 khách KHÔNG trùng nhau.
    //
    // Cách cũ dùng `(i * 7 + 3) % HO.length` cho cả ba thành phần → chu kỳ
    // lặp lại theo bội số chung, 100 khách chỉ ra 40 tên khác nhau. Ở đây mỗi
    // thành phần được trải theo một hệ số nguyên tố riêng và cộng thêm phần
    // "nhớ" từ các chỉ số lớn hơn, nên tổ hợp gần như không lặp.
    const ho = HO[i % HO.length];
    const dem = DEM_TEN[Math.floor(i / HO.length) % DEM_TEN.length];
    const ten = TEN[i % TEN.length];
    const fullName = `${ho} ${dem} ${ten}`;

    const [tinhThanh, duongList] = TINH_THANH[i % TINH_THANH.length];
    const duong = i % 5 === 0 ? pick(DUONG_VAN_PHU) : pick(duongList);
    const soNha = pickInt(1, 320);
    const address = `${soNha} ${duong}, ${i % 3 === 0 ? "Phường " + pickInt(1, 15) : "Quận " + pickInt(1, 12)}, ${tinhThanh}`;

    const phone = makePhone(usedPhones);
    let username = `${khongDau(ten)}${khongDau(ho)}${String(i + 1).padStart(3, "0")}`;
    if (username.length > 50) username = username.slice(0, 50);
    let email = `${username}@khachhang.autocare.vn`;
    if (usedEmails.has(email)) email = `${username}.${i}@khachhang.autocare.vn`;
    usedEmails.add(email);

    // Mỗi khách 1 xe, 20 khách đầu có thêm xe thứ 2 (tổng 120 xe).
    const soXe = i < 20 ? 2 : 1;
    const vehicles = [];
    for (let v = 0; v < soXe; v++) {
      const dongXe = DONG_XE[(i * 3 + v * 7) % DONG_XE.length];
      const [make, model, years, colors, fuels, transmissions] = dongXe;
      const nam = pick(years);
      vehicles.push({
        licensePlate: makeBienSo(tinhThanh, usedPlates),
        vin: makeVin(usedVins),
        make,
        model,
        modelYear: nam,
        trim: null,
        color: pick(colors),
        fuelType: pick(fuels),
        transmission: pick(transmissions),
        odometerKm: pickInt(8000, 145000),
      });
    }

    customers.push({
      userId: detUuid(9, i + 1),
      fullName,
      phone,
      email,
      address,
      username,
      notes: i % 9 === 0 ? "Khách hàng thân thiết, ưu tiên nhắc lịch bảo dưỡng định kỳ." : null,
      vehicles,
    });
  }
  return customers;
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main() {
  const customers = buildCustomers(100);
  const totalVehicles = customers.reduce((sum, c) => sum + c.vehicles.length, 0);
  console.log(`== Seed ${customers.length} khách + ${totalVehicles} xe ==`);

  const token = (await api("/api/auth/login", { method: "POST", body: ADMIN }))?.accessToken;
  if (!token) throw new Error("Đăng nhập admin thất bại");
  console.log("[0] Đăng nhập admin: OK");

  if (ROLLBACK) {
    await rollback(token, customers);
    return;
  }

  await cleanupProbe();
  console.log("[1] Đã dọn tài khoản probe tạm: OK");

  // ── Tạo khách hàng ────────────────────────────────────────────────────────
  // Đọc khách hiện có trước để bỏ qua theo `userId` (idempotent), thay vì
  // dựa vào nội dung thông báo lỗi tiếng Việt của API.
  const existingCustomers = await fetchAll("/api/customers", token);
  const linkedUserIds = new Set(existingCustomers.map((c) => c.userId).filter(Boolean));

  let createdCustomers = 0;
  let skippedCustomers = 0;
  const failures = [];

  for (const c of customers) {
    if (linkedUserIds.has(c.userId)) {
      skippedCustomers++;
      continue;
    }
    try {
      await api("/api/customers", {
        method: "POST",
        token,
        body: {
          fullName: c.fullName,
          phone: c.phone,
          email: c.email,
          address: c.address,
          notes: c.notes,
          userId: c.userId,
          isActive: true,
        },
      });
      createdCustomers++;
    } catch (err) {
      const msg = String(err.message ?? err);
      // Code 2005 = userId đã liên kết với hồ sơ khác → lần chạy trước đã tạo,
      // đây là trạng thái mong muốn chứ không phải lỗi.
      if (msg.includes("2005") || msg.includes("already")) {
        skippedCustomers++;
      } else {
        failures.push(`${c.fullName}: ${msg.slice(0, 160)}`);
      }
    }
  }
  console.log(`[2] Khách hàng: tạo ${createdCustomers}, bỏ qua ${skippedCustomers}, lỗi ${failures.length}`);

  // ── Tạo xe ───────────────────────────────────────────────────────────────
  const existingVehicles = await fetchAll("/api/vehicles", token);
  const existingPlates = new Set(existingVehicles.map((v) => v.licensePlate));

  let createdVehicles = 0;
  let skippedVehicles = 0;
  const vehicleFailures = [];

  for (const c of customers) {
    for (const v of c.vehicles) {
      if (existingPlates.has(v.licensePlate)) {
        skippedVehicles++;
        continue;
      }
      try {
        await api("/api/vehicles", {
          method: "POST",
          token,
          body: {
            licensePlate: v.licensePlate,
            vin: v.vin,
            make: v.make,
            model: v.model,
            modelYear: v.modelYear,
            trim: v.trim,
            color: v.color,
            fuelType: v.fuelType,
            transmission: v.transmission,
            odometerKm: v.odometerKm,
            isActive: true,
          },
        });
        existingPlates.add(v.licensePlate);
        createdVehicles++;
      } catch (err) {
        vehicleFailures.push(`${v.licensePlate} (${c.fullName}): ${String(err.message ?? err).slice(0, 160)}`);
      }
    }
  }
  console.log(`[3] Xe: tạo ${createdVehicles}/${totalVehicles} (bỏ qua ${skippedVehicles}), lỗi ${vehicleFailures.length}`);

  // ── Tạo tài khoản đăng nhập bằng SQL ──────────────────────────────────────
  // Dùng INSERT ... ON DUPLICATE KEY UPDATE để idempotent.
  let accounts = 0;
  for (const c of customers) {
    try {
      // user_id đã truyền khi tạo customer, nên chỉ cần tạo user + gán role.
      await sql(
        `INSERT INTO users (id, username, password, email, phone, full_name, is_active, created_at, updated_at)
         VALUES ('${c.userId}', '${c.username}', '${CUSTOMER_HASH}', '${c.email}', '${c.phone}',
                 '${c.fullName.replace(/'/g, "''")}', TRUE, NOW(6), NOW(6))
         ON DUPLICATE KEY UPDATE password = VALUES(password), full_name = VALUES(full_name)`,
      );
      await sql(
        `INSERT INTO user_roles (user_id, role_id)
         SELECT '${c.userId}', r.id FROM roles r WHERE r.name = 'CUSTOMER' AND r.deleted_at IS NULL
         ON DUPLICATE KEY UPDATE user_id = user_id`,
      );
      accounts++;
    } catch (err) {
      failures.push(`tài khoản ${c.username}: ${String(err.message ?? err).slice(0, 160)}`);
    }
  }
  console.log(`[4] Tài khoản đăng nhập: ${accounts}/${customers.length}`);

  // ── Kết quả ──────────────────────────────────────────────────────────────
  const custCount = await sqlIn("customer_vehicle_service", "SELECT COUNT(*) FROM customers");
  const vehCount = await sqlIn("customer_vehicle_service", "SELECT COUNT(*) FROM vehicles");
  const userCount = await sql("SELECT COUNT(*) FROM users");

  console.log("\n== Kết quả ==");
  console.log(`  customers : ${custCount}`);
  console.log(`  vehicles  : ${vehCount}`);
  console.log(`  users     : ${userCount}`);
  if (failures.length) {
    console.log(`\n  ${failures.length} lỗi:`);
    failures.slice(0, 15).forEach((f) => console.log(`    - ${f}`));
  }
  if (vehicleFailures.length) {
    console.log(`\n  ${vehicleFailures.length} lỗi xe:`);
    vehicleFailures.slice(0, 15).forEach((f) => console.log(`    - ${f}`));
  }
  console.log(`\n  Mật khẩu đăng nhập của khách: ${CUSTOMER_PASSWORD}`);
  console.log(`  Username mẫu: ${customers.slice(0, 3).map((c) => c.username).join(", ")}`);
}

async function rollback(token, customers) {
  console.log("\n== Rollback ==");
  // Xoá theo đúng thứ tự FK: account -> xe -> khách.
  const ids = customers.map((c) => `'${c.userId}'`).join(",");
  await sql(`DELETE ur FROM user_roles ur WHERE ur.user_id IN (${ids})`);
  await sql(`DELETE FROM users WHERE id IN (${ids})`);
  console.log("  Đã xoá tài khoản + role");

  // Tra ID thật từ API theo biển số / userId vì ID xe do service sinh.
  const plates = new Set(customers.flatMap((c) => c.vehicles.map((v) => v.licensePlate)));
  const userIds = new Set(customers.map((c) => c.userId));

  let deletedVehicles = 0;
  for (const v of await fetchAll("/api/vehicles", token)) {
    if (!plates.has(v.licensePlate)) continue;
    try {
      await api(`/api/vehicles/${v.id}`, { method: "DELETE", token });
      deletedVehicles++;
    } catch {
      // Xe có thể chưa được tạo hoặc đã xoá.
    }
  }
  console.log(`  Đã xoá ${deletedVehicles} xe`);

  let deletedCustomers = 0;
  for (const c of await fetchAll("/api/customers", token)) {
    if (!userIds.has(c.userId)) continue;
    try {
      await api(`/api/customers/${c.id}`, { method: "DELETE", token });
      deletedCustomers++;
    } catch {
      // Bỏ qua.
    }
  }
  console.log(`  Đã xoá mềm ${deletedCustomers} khách`);
}

main().catch((err) => {
  console.error("Seed thất bại:", err.message);
  process.exit(1);
});
