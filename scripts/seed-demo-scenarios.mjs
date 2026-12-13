/**
 * Seed đa dạng các trường hợp Phiếu sửa chữa (Work Order) và Hóa đơn (Invoice):
 *   1. WO: CREATED (mới tiếp nhận)
 *   2. WO: DIAGNOSING (đang chẩn đoán)
 *   3. WO: PENDING_APPROVAL (đã gửi báo giá chờ khách duyệt)
 *   4. WO: IN_PROGRESS (đang sửa chữa)
 *   5. WO: PENDING_PAYMENT + Invoice: UNPAID (chưa thanh toán)
 *   6. WO: PENDING_PAYMENT + Invoice: PARTIALLY_PAID (thanh toán 50% BANK_TRANSFER)
 *   7. WO: CLOSED/PENDING_PAYMENT + Invoice: PAID (thanh toán 100% CARD)
 *   8. Invoice: REFUNDED (đã thanh toán CASH rồi hoàn tiền)
 *
 * Chạy:
 *   $jwt = (Get-Content .env | Where-Object { $_ -match '^JWT_SECRET=' } | Select-Object -First 1).Substring(11).Trim()
 *   $env:JWT_SECRET = $jwt; node scripts/seed-demo-scenarios.mjs
 */
import { randomUUID, createHmac } from "node:crypto";

const BASE = process.env.BASE_URL ?? "http://localhost:8000";
const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  console.error("!! Thieu bien moi truong JWT_SECRET (lay tu .env).");
  process.exit(1);
}

const ADMIN_ID = "10000000-0000-0000-0000-000000000001";

function b64url(input) {
  return Buffer.from(input).toString("base64url");
}

function sign(payload) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const p = b64url(JSON.stringify({ ...payload, iat: now, exp: now + 3600 }));
  const sig = createHmac("sha256", Buffer.from(SECRET, "base64"))
    .update(`${h}.${p}`)
    .digest("base64url");
  return `${h}.${p}.${sig}`;
}

const ALL_PERMS = [
  "BOOKING_AVAILABILITY_READ", "BOOKING_CANCEL", "BOOKING_CHECK_IN", "BOOKING_CREATE",
  "BOOKING_READ", "BOOKING_RESCHEDULE", "BOOKING_STATUS_UPDATE",
  "CUSTOMER_READ", "CUSTOMER_CREATE", "CUSTOMER_UPDATE",
  "VEHICLE_READ", "VEHICLE_CREATE", "VEHICLE_UPDATE",
  "SERVICE_READ", "SERVICE_WRITE", "PART_READ", "PART_WRITE",
  "STAFF_READ", "STAFF_SCHEDULE_READ",
  "WORK_ORDER_READ", "WORK_ORDER_CREATE", "WORK_ORDER_DIAGNOSIS_START",
  "WORK_ORDER_COMPLETE", "WORK_ORDER_CANCEL",
  "ESTIMATE_READ", "ESTIMATE_CREATE", "ESTIMATE_UPDATE", "ESTIMATE_SUBMIT", "ESTIMATE_DECISION_RECORD",
  "SERVICE_LINE_ASSIGN", "SERVICE_LINE_START", "SERVICE_LINE_COMPLETE", "SERVICE_LINE_READ_ASSIGNED",
  "INVOICE_READ", "INVOICE_WRITE", "PAYMENT_READ", "PAYMENT_WRITE", "PAYMENT_REFUND",
  "WARRANTY_READ", "WARRANTY_READ_SELF",
  "ROLE_ADMIN",
];

const TOKEN = sign({
  userId: ADMIN_ID,
  sub: ADMIN_ID,
  authorities: ALL_PERMS,
});

async function call(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TOKEN}`,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json;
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

function addDaysIso(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86400_000 + 7 * 3600_000);
  return d.toISOString().slice(0, 10);
}

async function createCheckedInBookingAndWO(customer, vehicle, serviceList, slotCursor, note, odometer) {
  const today = addDaysIso(0);
  const qs = new URLSearchParams({ from: today, to: today });
  for (const s of serviceList) qs.append("serviceIds", s.id);

  const slots = await call("GET", `/api/bookings/availability?${qs.toString()}`);
  const picked = slots?.[0];
  if (!picked) {
    throw new Error(`Het khung gio trong hom nay cho kich ban "${note}"`);
  }
  slotCursor.idx += 1;

  const booking = await call("POST", "/api/staff/bookings", {
    source: "WALK_IN",
    customerId: customer.id,
    startAt: picked.startAt,
    serviceIds: serviceList.map((s) => s.id),
    licensePlate: vehicle.licensePlate,
    customerNote: note,
  });

  await call("POST", `/api/staff/bookings/${booking.id}/check-in`, {
    vehicleId: vehicle.id,
    odometerIn: odometer,
    vehicleCondition: note,
  });

  const wo = await call("POST", "/api/work-orders", {
    bookingId: booking.id,
    odometerIn: odometer,
    vehicleCondition: note,
  });

  return { booking, wo };
}

async function createAndSubmitEstimate(woId, serviceList) {
  await call("POST", `/api/work-orders/${woId}/start-diagnosis`);
  const est = await call("POST", `/api/work-orders/${woId}/estimates`, { type: "INITIAL" });
  const lines = [];
  for (const s of serviceList) {
    const line = await call("POST", `/api/estimates/${est.id}/services`, {
      serviceId: s.id,
      quantity: 1,
    });
    lines.push(line);
  }
  await call("POST", `/api/estimates/${est.id}/submit`);
  return { est, lines };
}

async function approveEstimate(estId, lines) {
  await call("PATCH", `/api/estimates/${estId}/decision`, {
    items: lines.map((l) => ({
      itemType: "SERVICE",
      itemId: l.id,
      decision: "APPROVED",
    })),
  });
}

async function main() {
  const customersPage = await call("GET", "/api/customers?size=20");
  const vehiclesPage = await call("GET", "/api/vehicles?size=20");
  const servicesPage = await call("GET", "/api/services?isActive=true&size=20");
  const staffPage = await call("GET", "/api/staff?size=20");

  const customers = (customersPage?.items ?? []).filter((c) => c.isActive !== false);
  const vehicles = (vehiclesPage?.items ?? []).filter((v) => v.isActive !== false);
  const services = (servicesPage?.items ?? []).filter((s) => (s.duration_minutes ?? 60) <= 120);
  const staff = staffPage?.items ?? [];
  const adminTech = staff.find((s) => s.userId === ADMIN_ID) ?? staff[0];

  if (!customers.length || !vehicles.length || services.length < 2 || !adminTech) {
    throw new Error("Thieu du lieu nen (customer / vehicle / services / staff).");
  }

  const pickCust = (i) => customers[i % customers.length];
  const pickVeh = (i) => vehicles[i % vehicles.length];
  const pickSvc = (i) => services[i % services.length];
  const slotCursor = { idx: 0 };

  console.log("=== Seed 7 kich ban Work Order & Hoa don ===\n");

  // 1. WO: CREATED
  {
    const { wo } = await createCheckedInBookingAndWO(
      pickCust(0), pickVeh(0), [pickSvc(0)], slotCursor,
      "Kịch bản 1: Mới tiếp nhận xe kiểm tra định kỳ", 22000
    );
    console.log(`[1] WO CREATED          -> ${wo.code} (${wo.id})`);
  }

  // 2. WO: DIAGNOSING
  {
    const { wo } = await createCheckedInBookingAndWO(
      pickCust(1), pickVeh(1), [pickSvc(1)], slotCursor,
      "Kịch bản 2: Đang chẩn đoán tiếng kêu gầm trước", 34500
    );
    await call("POST", `/api/work-orders/${wo.id}/start-diagnosis`);
    console.log(`[2] WO DIAGNOSING       -> ${wo.code} (${wo.id})`);
  }

  // 3. WO: PENDING_APPROVAL (2 dịch vụ chờ khách duyệt báo giá)
  {
    const svcs = [pickSvc(0), pickSvc(2)];
    const { wo } = await createCheckedInBookingAndWO(
      pickCust(0), pickVeh(1), svcs, slotCursor,
      "Kịch bản 3: Đã lập báo giá 2 hạng mục, chờ khách duyệt", 41000
    );
    const { est } = await createAndSubmitEstimate(wo.id, svcs);
    console.log(`[3] WO PENDING_APPROVAL -> ${wo.code} | EST: ${est.code}`);
  }

  // 4. WO: IN_PROGRESS (đang thực hiện sửa chữa)
  {
    const svcs = [pickSvc(1), pickSvc(3)];
    const { wo } = await createCheckedInBookingAndWO(
      pickCust(1), pickVeh(0), svcs, slotCursor,
      "Kịch bản 4: Kỹ thuật viên đang thực hiện sửa chữa", 52000
    );
    const { est, lines } = await createAndSubmitEstimate(wo.id, svcs);
    await approveEstimate(est.id, lines);
    await call("PATCH", `/api/work-order-service-lines/${lines[0].id}/assign`, { mechanicId: adminTech.id });
    await call("POST", `/api/work-order-service-lines/${lines[0].id}/start`);
    console.log(`[4] WO IN_PROGRESS      -> ${wo.code} (line 1 IN_PROGRESS)`);
  }

  // 5. WO: PENDING_PAYMENT + Invoice: UNPAID
  {
    const svcs = [pickSvc(2), pickSvc(4)];
    const { wo } = await createCheckedInBookingAndWO(
      pickCust(0), pickVeh(0), svcs, slotCursor,
      "Kịch bản 5: Hoàn thành sửa chữa, hóa đơn CHƯA thanh toán", 60000
    );
    const { est, lines } = await createAndSubmitEstimate(wo.id, svcs);
    await approveEstimate(est.id, lines);
    for (const line of lines) {
      await call("PATCH", `/api/work-order-service-lines/${line.id}/assign`, { mechanicId: adminTech.id });
      await call("POST", `/api/work-order-service-lines/${line.id}/start`);
      await call("POST", `/api/work-order-service-lines/${line.id}/complete`);
    }
    await call("POST", `/api/work-orders/${wo.id}/complete`);
    const inv = await call("POST", `/api/invoices/from-work-order/${wo.id}`);
    console.log(`[5] INV UNPAID          -> ${inv.code} | WO: ${wo.code} | ${inv.grandTotal} VND`);
  }

  // 6. WO: PENDING_PAYMENT + Invoice: PARTIALLY_PAID (50% BANK_TRANSFER)
  {
    const svcs = [pickSvc(3), pickSvc(5)];
    const { wo } = await createCheckedInBookingAndWO(
      pickCust(1), pickVeh(1), svcs, slotCursor,
      "Kịch bản 6: Hóa đơn thanh toán MỘT PHẦN (50% chuyển khoản)", 48000
    );
    const { est, lines } = await createAndSubmitEstimate(wo.id, svcs);
    await approveEstimate(est.id, lines);
    for (const line of lines) {
      await call("PATCH", `/api/work-order-service-lines/${line.id}/assign`, { mechanicId: adminTech.id });
      await call("POST", `/api/work-order-service-lines/${line.id}/start`);
      await call("POST", `/api/work-order-service-lines/${line.id}/complete`);
    }
    await call("POST", `/api/work-orders/${wo.id}/complete`);
    const inv = await call("POST", `/api/invoices/from-work-order/${wo.id}`);
    const half = Math.floor(Number(inv.grandTotal) / 2);
    const pay = await call("POST", "/api/payments", {
      invoiceId: inv.id,
      idempotencyKey: randomUUID(),
      paymentMethod: "BANK_TRANSFER",
      amount: half,
      transactionRef: "CK-" + Date.now(),
      note: "Khách chuyển khoản trước 50%",
    });
    console.log(`[6] INV PARTIALLY_PAID  -> ${inv.code} | Paid ${half}/${inv.grandTotal} (${pay.code})`);
  }

  // 7. WO: CLOSED + Invoice: PAID (100% CARD)
  {
    const svcs = [pickSvc(4)];
    const { wo } = await createCheckedInBookingAndWO(
      pickCust(0), pickVeh(1), svcs, slotCursor,
      "Kịch bản 7: Hóa đơn ĐÃ THANH TOÁN ĐỦ bằng thẻ", 29000
    );
    const { est, lines } = await createAndSubmitEstimate(wo.id, svcs);
    await approveEstimate(est.id, lines);
    for (const line of lines) {
      await call("PATCH", `/api/work-order-service-lines/${line.id}/assign`, { mechanicId: adminTech.id });
      await call("POST", `/api/work-order-service-lines/${line.id}/start`);
      await call("POST", `/api/work-order-service-lines/${line.id}/complete`);
    }
    await call("POST", `/api/work-orders/${wo.id}/complete`);
    const inv = await call("POST", `/api/invoices/from-work-order/${wo.id}`);
    const pay = await call("POST", "/api/payments", {
      invoiceId: inv.id,
      idempotencyKey: randomUUID(),
      paymentMethod: "CARD",
      amount: Number(inv.grandTotal),
      transactionRef: "CARD-" + Date.now(),
      note: "Thanh toán đủ bằng thẻ Visa",
    });
    console.log(`[7] INV PAID (CARD)     -> ${inv.code} | Paid ${inv.grandTotal} (${pay.code})`);
  }

  // 8. Invoice: REFUNDED (CASH -> Refund)
  {
    const svcs = [pickSvc(5)];
    const { wo } = await createCheckedInBookingAndWO(
      pickCust(1), pickVeh(0), svcs, slotCursor,
      "Kịch bản 8: Hóa đơn đã thanh toán tiền mặt và HOÀN TIỀN", 15000
    );
    const { est, lines } = await createAndSubmitEstimate(wo.id, svcs);
    await approveEstimate(est.id, lines);
    for (const line of lines) {
      await call("PATCH", `/api/work-order-service-lines/${line.id}/assign`, { mechanicId: adminTech.id });
      await call("POST", `/api/work-order-service-lines/${line.id}/start`);
      await call("POST", `/api/work-order-service-lines/${line.id}/complete`);
    }
    await call("POST", `/api/work-orders/${wo.id}/complete`);
    const inv = await call("POST", `/api/invoices/from-work-order/${wo.id}`);
    const pay = await call("POST", "/api/payments", {
      invoiceId: inv.id,
      idempotencyKey: randomUUID(),
      paymentMethod: "CASH",
      amount: Number(inv.grandTotal),
      transactionRef: "CASH-" + Date.now(),
      note: "Thanh toán tiền mặt",
    });
    await call("POST", `/api/payments/${pay.id}/refund`, {
      reason: "Hoàn tiền theo yêu cầu bảo hành dịch vụ",
    });
    console.log(`[8] INV REFUNDED        -> ${inv.code} | Refunded ${pay.code}`);
  }

  console.log("\n=== HOAN TAT SEED 8 KICH BAN ===");
}

main().catch((err) => {
  console.error("!! Loi:", err.message);
  process.exit(1);
});
