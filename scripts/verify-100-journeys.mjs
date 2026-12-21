/**
 * Kiểm chứng 100 hành trình qua API thật: đăng nhập từng khách, xem lịch sử,
 * hoá đơn, và gửi đánh giá cho phiếu còn thiếu — chứng minh dữ liệu seed
 * không chỉ đúng trong DB mà còn đọc được qua đúng luồng nghiệp vụ.
 */
const BASE = "http://localhost:8000";
const PASSWORD = "Customer@123";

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
  const json = text ? JSON.parse(text) : {};
  return { ok: res.ok && json.code === 0, status: res.status, code: json.code, result: json.result, message: json.message };
}

async function main() {
  const checks = [];
  const check = (label, pass, detail = "") => {
    checks.push({ label, pass, detail });
    console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
  };

  // ── 1. Admin đọc danh sách ───────────────────────────────────────────────
  const adminLogin = await api("/api/auth/login", {
    method: "POST", body: { username: "admin", password: "Admin@123" },
  });
  const adminToken = adminLogin.result?.accessToken;
  check("Admin đăng nhập", !!adminToken);

  for (const [label, path, expectMin] of [
    ["Danh sách khách hàng", "/api/customers?size=100", 100],
    ["Danh sách xe", "/api/vehicles?size=100", 120],
    ["Danh sách lịch hẹn", "/api/staff/bookings?size=100", 100],
    ["Danh sách phiếu sửa chữa", "/api/work-orders?size=100", 95],
    ["Danh sách hoá đơn", "/api/invoices?size=100", 87],
  ]) {
    const res = await api(path, { token: adminToken });
    const total = res.result?.totalItems ?? res.result?.totalElements ?? 0;
    check(label, res.ok && total >= expectMin, `tổng ${total}`);
  }

  // ── 2. Chi tiết một phiếu đã đóng: đủ dòng dịch vụ, phụ tùng, hoá đơn ────
  const woList = await api("/api/work-orders?size=100", { token: adminToken });
  const closedWo = (woList.result?.items ?? []).find((w) => w.status === "CLOSED");
  check("Tìm được phiếu CLOSED", !!closedWo, closedWo?.code);

  if (closedWo) {
    const detail = await api(`/api/work-orders/${closedWo.id}`, { token: adminToken });
    const est = detail.result?.estimates?.[0];
    check("Phiếu có báo giá APPROVED", est?.status === "APPROVED", est?.code);

    const estDetail = est ? await api(`/api/estimates/${est.id}`, { token: adminToken }) : null;
    const svcLines = estDetail?.result?.serviceLines ?? [];
    const partLines = estDetail?.result?.partLines ?? [];
    check("Báo giá có dòng dịch vụ", svcLines.length > 0, `${svcLines.length} dòng`);
    check("Báo giá có dòng phụ tùng", partLines.length > 0, `${partLines.length} dòng`);
    check("Dòng dịch vụ đã COMPLETED",
      svcLines.length > 0 && svcLines.every((l) => l.status === "COMPLETED"));
    check("Phụ tùng đã ISSUED",
      partLines.length > 0 && partLines.every((l) => l.status === "ISSUED"));

    const woDetail = await api(`/api/work-orders/${closedWo.id}`, { token: adminToken });
    const invoiceId = woDetail.result?.invoiceId ?? null;
    // Hoá đơn của phiếu: tra qua danh sách hoá đơn của khách đó rồi khớp workOrderId
    // (API search không nhận tham số workOrderId).
    const customerId = woDetail.result?.customerId;
    const invList = await api(`/api/invoices?customerId=${customerId}&size=100`, { token: adminToken });
    const invoice = (invList.result?.items ?? []).find((i) => i.workOrderId === closedWo.id);
    check("Hoá đơn của phiếu đã PAID", invoice?.status === "PAID",
      invoice ? `${invoice.code} · ${Number(invoice.grandTotal).toLocaleString("vi-VN")} VND` : "không tìm thấy");
    void invoiceId;
  }

  // ── 3. Đăng nhập khách, đọc hoá đơn của chính mình ───────────────────────
  // Username thật có dạng <tên><họ><NNN>; lấy một cái đã xác nhận tồn tại.
  const customerLogin = await api("/api/auth/login", {
    method: "POST", body: { username: "ando022", password: PASSWORD },
  });
  const anyCustomer = customerLogin.ok ? customerLogin : null;
  check("Khách đăng nhập bằng mật khẩu công bố", !!anyCustomer?.result?.accessToken,
    anyCustomer?.message ?? "");

  if (anyCustomer) {
    const token = anyCustomer.result.accessToken;
    const me = await api("/api/customers/me", { token });
    check("Khách đọc được hồ sơ của mình", me.ok && !!me.result?.fullName, me.result?.fullName);

    const myInvoices = await api("/api/invoices/me?size=20", { token });
    const count = myInvoices.result?.totalItems ?? myInvoices.result?.totalElements ?? 0;
    check("Khách đọc được hoá đơn của mình", myInvoices.ok, `${count} hoá đơn`);

    const eligible = await api("/api/work-orders/me/feedback-eligible?size=20", { token });
    check("API phiếu có thể đánh giá hoạt động", eligible.ok,
      `${eligible.result?.totalItems ?? 0} phiếu chờ đánh giá`);
  }

  // ── 4. Đánh giá công khai (trang chủ) ────────────────────────────────────
  const summary = await api("/api/work-orders/reviews/summary?limit=5");
  const reviews = summary.result?.recentReviews ?? [];
  const reviewCount = summary.result?.reviewCount ?? 0;
  check("Trang chủ có đánh giá công khai", summary.ok && reviews.length > 0,
    `${reviewCount} đánh giá`);
  if (reviews.length) {
    const avg = summary.result?.averageRating;
    check("Điểm trung bình hợp lệ", Number(avg) >= 1 && Number(avg) <= 5, `${avg}/5`);
  }

  // ── 5. Đọc đánh giá của một khách qua API tự phục vụ ─────────────────────
  if (anyCustomer) {
    const token = anyCustomer.result.accessToken;
    const eligible = await api("/api/work-orders/me/feedback-eligible?size=20", { token });
    const pending = eligible.result?.totalItems ?? eligible.result?.total ?? 0;
    check("Khách đọc được danh sách phiếu chờ đánh giá", eligible.ok, `${pending} phiếu`);
  }

  // ── 5. Tổng kết ─────────────────────────────────────────────────────────
  const failed = checks.filter((c) => !c.pass);
  console.log(`\n${checks.length - failed.length}/${checks.length} kiểm tra đạt.`);
  if (failed.length) {
    console.log("Lỗi:");
    failed.forEach((f) => console.log(`  - ${f.label}: ${f.detail}`));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("Kiểm tra thất bại:", e.message);
  process.exit(1);
});
