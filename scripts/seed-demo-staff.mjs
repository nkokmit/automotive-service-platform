// Tạo dữ liệu mẫu cho staff-service: ca làm việc + kỹ thuật viên + lịch định kỳ T2-CN.
// Chạy: node scripts/seed-demo-staff.mjs
const BASE = process.env.BASE_URL ?? "http://localhost:8000";
const ADMIN = { username: "admin", password: "Admin@123" };

const SHIFTS = [
  { code: "SHIFT_MORNING", name: "Ca sáng", startTime: "08:00:00", endTime: "12:00:00", isActive: true },
  { code: "SHIFT_AFTERNOON", name: "Ca chiều", startTime: "13:00:00", endTime: "18:00:00", isActive: true },
];

const ADMIN_USER_ID = "10000000-0000-0000-0000-000000000001";

const TECHNICIANS = [
  { userId: ADMIN_USER_ID, employeeCode: "KTV-01", fullName: "Trần Minh Tuấn", phone: "0911000001", email: "ktv01@autocare.vn", position: "Kỹ thuật viên máy gầm", isActive: true },
  { employeeCode: "KTV-02", fullName: "Lê Hoàng Nam", phone: "0911000002", email: "ktv02@autocare.vn", position: "Kỹ thuật viên điện - điều hòa", isActive: true },
  { employeeCode: "KTV-03", fullName: "Phạm Quốc Bảo", phone: "0911000003", email: "ktv03@autocare.vn", position: "Kỹ thuật viên đồng sơn", isActive: true },
];

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

async function req(method, path, token, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function main() {
  const login = await req("POST", "/api/auth/login", null, ADMIN);
  const token = login.data?.result?.accessToken;
  if (!token) throw new Error(`Admin login failed: ${JSON.stringify(login.data)}`);
  console.log("[1] admin login OK");

  // 1. Work shifts
  const existingShiftsRes = await req("GET", "/api/work-shifts?size=50", token);
  const existingShifts = existingShiftsRes.data?.result?.items ?? existingShiftsRes.data?.result ?? [];
  const shiftMap = new Map(existingShifts.map((s) => [s.code, s.id]));

  for (const s of SHIFTS) {
    if (shiftMap.has(s.code)) {
      console.log(`[2] ca "${s.code}" da ton tai`);
      continue;
    }
    const created = await req("POST", "/api/work-shifts", token, s);
    const id = created.data?.result?.id;
    console.log(`[2] tao ca "${s.code}" ->`, created.status, created.data?.code, id ?? created.data?.message);
    if (id) shiftMap.set(s.code, id);
  }
  const shiftIds = SHIFTS.map((s) => shiftMap.get(s.code)).filter(Boolean);
  if (shiftIds.length === 0) throw new Error("Khong tao duoc ca lam viec");

  // 2. Staff members
  const existingStaffRes = await req("GET", "/api/staff?size=50", token);
  const existingStaff = existingStaffRes.data?.result?.items ?? existingStaffRes.data?.result ?? [];
  const staffMap = new Map(existingStaff.map((st) => [st.employeeCode, st.id]));

  for (const tech of TECHNICIANS) {
    if (staffMap.has(tech.employeeCode)) {
      console.log(`[3] ky thuat vien "${tech.employeeCode}" da ton tai`);
      continue;
    }
    const created = await req("POST", "/api/staff", token, tech);
    const id = created.data?.result?.id;
    console.log(`[3] tao KTV "${tech.fullName}" ->`, created.status, created.data?.code, id ?? created.data?.message);
    if (id) staffMap.set(tech.employeeCode, id);
  }

  // 3. Recurring schedules Mon-Sun
  const weeklySchedules = DAYS.map((dayOfWeek) => ({ dayOfWeek, shiftIds }));
  for (const tech of TECHNICIANS) {
    const staffId = staffMap.get(tech.employeeCode);
    if (!staffId) continue;
    const sched = await req("PUT", `/api/staff/${staffId}/recurring-schedules`, token, {
      effectiveFrom: "2026-01-01",
      effectiveTo: null,
      weeklySchedules,
    });
    console.log(`[4] gan lich dinh ky T2-CN cho ${tech.employeeCode} ->`, sched.status, sched.data?.code);
  }

  console.log("Done seeding staff & schedules!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
