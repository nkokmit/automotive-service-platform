/**
 * Capture INTERACTIVE states of AutoCare for the thesis document:
 * modals, confirm dialogs, detail drawers, toasts, empty states.
 *
 * Run:  node LamDocx/_scripts/capture-states.mjs
 * Output: LamDocx/images/7x-*.png
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1"), "..", "images");
const LOG = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1"), "states.log");

fs.mkdirSync(OUT, { recursive: true });

const lines = [];
function log(...a) {
  const s = a.join(" ");
  lines.push(s);
  console.log(s);
}

async function settle(page, ms = 1100) {
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(ms);
}

async function shot(page, name, fullPage = false) {
  await settle(page);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  log(`  [ok] ${name}.png`);
}

/** Click the first element whose text matches, return true if found. */
async function clickText(page, text, tag = "button") {
  const loc = page.locator(`${tag}`, { hasText: text }).first();
  if ((await loc.count()) === 0) return false;
  await loc.click().catch(() => {});
  await page.waitForTimeout(900);
  return true;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: "vi-VN",
});
const page = await ctx.newPage();
await page.route("**/api/notifications/stream**", (route) =>
  route.fulfill({ status: 200, contentType: "text/event-stream", body: "" }),
);
page.setDefaultTimeout(20_000);
page.setDefaultNavigationTimeout(30_000);
page.on("pageerror", (e) => log(`  [pageerror] ${e.message}`));

// ── Login ───────────────────────────────────────────────────────────────────
await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(800);
await page.locator('input[autocomplete="username"]').first().fill("admin");
await page.locator('input[type="password"]').first().fill("Admin@123");
await page.locator('button[type="submit"]').first().click();
await page.waitForTimeout(2500);
log("logged in");

// ── Admin: Create booking modal ─────────────────────────────────────────────
try {
  await page.goto(`${BASE}/admin/bookings`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const ok = await clickText(page, "Thêm lịch hẹn");
  log(`  create-booking modal button found: ${ok}`);
  if (ok) await shot(page, "70-admin-create-booking-modal");
} catch (e) {
  log(`  [FAIL] 70: ${e.message}`);
}

// ── Admin: Create work order modal ──────────────────────────────────────────
try {
  await page.goto(`${BASE}/admin/work-orders`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const ok = await clickText(page, "Tạo phiếu");
  log(`  create-work-order modal button found: ${ok}`);
  if (ok) await shot(page, "71-admin-create-work-order-modal");
} catch (e) {
  log(`  [FAIL] 71: ${e.message}`);
}

// ── Admin: work order detail drawer ────────────────────────────────────────
try {
  await page.goto(`${BASE}/admin/work-orders`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  // Click the first row-action button in the table body.
  const rowBtn = page.locator("table tbody tr button").first();
  if ((await rowBtn.count()) > 0) {
    await rowBtn.click().catch(() => {});
    await page.waitForTimeout(1500);
    await shot(page, "72-admin-work-order-detail");
  } else {
    log("  [skip] 72: no row buttons");
  }
} catch (e) {
  log(`  [FAIL] 72: ${e.message}`);
}

// ── Admin: vehicles - add customer modal ────────────────────────────────────
try {
  await page.goto(`${BASE}/admin/vehicles`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1800);
  const ok = await clickText(page, "Thêm khách hàng");
  log(`  add-customer modal button found: ${ok}`);
  if (ok) await shot(page, "73-admin-add-customer-modal");
} catch (e) {
  log(`  [FAIL] 73: ${e.message}`);
}

// ── Admin: vehicles - add vehicle modal ─────────────────────────────────────
try {
  await page.goto(`${BASE}/admin/vehicles`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1800);
  const ok = await clickText(page, "Thêm xe");
  log(`  add-vehicle modal button found: ${ok}`);
  if (ok) await shot(page, "74-admin-add-vehicle-modal");
} catch (e) {
  log(`  [FAIL] 74: ${e.message}`);
}

// ── Admin: vehicles - customers sub-tab ─────────────────────────────────────
try {
  await page.goto(`${BASE}/admin/vehicles`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const ok = await clickText(page, "Khách hàng");
  log(`  customers tab found: ${ok}`);
  if (ok) await shot(page, "75-admin-vehicles-customers-tab");
} catch (e) {
  log(`  [FAIL] 75: ${e.message}`);
}

// ── Admin: confirm delete dialog (users) ────────────────────────────────────
try {
  await page.goto(`${BASE}/admin/users`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  // Nút xoá có title="Xoá tài khoản" - bấm đúng nút đó để mở confirm dialog.
  const del = page.locator('table tbody tr button[title="Xoá tài khoản"]').first();
  if ((await del.count()) > 0) {
    await del.click().catch(() => {});
    await page.waitForTimeout(1200);
    await shot(page, "76-admin-confirm-modal");
  } else {
    log("  [skip] 76: no delete button");
  }
} catch (e) {
  log(`  [FAIL] 76: ${e.message}`);
}

// ── Admin: assign role modal (users) ───────────────────────────────────────
try {
  await page.goto(`${BASE}/admin/users`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const role = page.locator('table tbody tr button[title="Gán vai trò"]').first();
  if ((await role.count()) > 0) {
    await role.click().catch(() => {});
    await page.waitForTimeout(1200);
    await shot(page, "85-admin-assign-role-modal");
  }
} catch (e) {
  log(`  [FAIL] 85: ${e.message}`);
}

// ── Admin: roles screen - role edit modal ───────────────────────────────────
try {
  await page.goto(`${BASE}/admin/roles`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  const edit = page.locator('table tbody tr button[title*="Sửa"], table tbody tr button[title*="sửa"]').first();
  if ((await edit.count()) > 0) {
    await edit.click().catch(() => {});
    await page.waitForTimeout(1200);
    await shot(page, "86-admin-role-edit-modal");
  } else {
    log("  [skip] 86: no role edit button");
  }
} catch (e) {
  log(`  [FAIL] 86: ${e.message}`);
}

// ── Admin: work order detail drawer (verify it opened) ──────────────────────
try {
  await page.goto(`${BASE}/admin/work-orders`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const rowBtn = page.locator("table tbody tr button").first();
  if ((await rowBtn.count()) > 0) {
    await rowBtn.click().catch(() => {});
    await page.waitForTimeout(1500);
    await shot(page, "72-admin-work-order-detail");
  }
} catch (e) {
  log(`  [FAIL] 72b: ${e.message}`);
}

// ── Admin: sidebar accordion folder open ────────────────────────────────────
try {
  await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const ok = await clickText(page, "Kho & phụ tùng");
  log(`  sidebar folder found: ${ok}`);
  if (ok) await shot(page, "77-admin-sidebar-folders-open");
} catch (e) {
  log(`  [FAIL] 77: ${e.message}`);
}

// ── Admin: notification bell panel ──────────────────────────────────────────
try {
  await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1800);
  const bell = page.locator("header button").last();
  if ((await bell.count()) > 0) {
    await bell.click().catch(() => {});
    await page.waitForTimeout(1200);
    await shot(page, "78-admin-notification-panel");
  } else {
    log("  [skip] 78: no bell button");
  }
} catch (e) {
  log(`  [FAIL] 78: ${e.message}`);
}

// ── Customer: notification bell panel on public site ────────────────────────
try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1800);
  const bell = page.locator("header button").last();
  if ((await bell.count()) > 0) {
    await bell.click().catch(() => {});
    await page.waitForTimeout(1200);
    await shot(page, "79-customer-notification-panel");
  }
} catch (e) {
  log(`  [FAIL] 79: ${e.message}`);
}

// ── AI: floating chat widget opened ─────────────────────────────────────────
try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1800);
  const fab = page.locator("button").filter({ hasText: /trợ lý|chat|AI/i }).last();
  if ((await fab.count()) > 0) {
    await fab.click().catch(() => {});
    await page.waitForTimeout(1200);
    await shot(page, "80-ai-floating-chat");
  } else {
    log("  [skip] 80: no chat FAB found");
  }
} catch (e) {
  log(`  [FAIL] 80: ${e.message}`);
}

// ── Public: service detail page (first service from list) ──────────────────
try {
  await page.goto(`${BASE}/services`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const link = page.locator('a[href^="/services/"]').first();
  if ((await link.count()) > 0) {
    const href = await link.getAttribute("href");
    await page.goto(`${BASE}${href}`, { waitUntil: "domcontentloaded" });
    await shot(page, "81-service-detail");
  } else {
    log("  [skip] 81: no service link");
  }
} catch (e) {
  log(`  [FAIL] 81: ${e.message}`);
}

// ── Public: news detail page ────────────────────────────────────────────────
try {
  await page.goto(`${BASE}/news`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const link = page.locator('a[href^="/news/"]').first();
  if ((await link.count()) > 0) {
    const href = await link.getAttribute("href");
    await page.goto(`${BASE}${href}`, { waitUntil: "domcontentloaded" });
    await shot(page, "82-news-detail");
  } else {
    log("  [skip] 82: no news link");
  }
} catch (e) {
  log(`  [FAIL] 82: ${e.message}`);
}

// ── Public: search with results ─────────────────────────────────────────────
try {
  await page.goto(`${BASE}/search?q=động%20cơ`, { waitUntil: "domcontentloaded" });
  await shot(page, "83-search-results");
} catch (e) {
  log(`  [FAIL] 83: ${e.message}`);
}

// ── Public: booking page with cart ──────────────────────────────────────────
try {
  await page.goto(`${BASE}/services`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const add = page.locator("button").filter({ hasText: /thêm|chọn|đặt lịch/i }).first();
  if ((await add.count()) > 0) {
    await add.click().catch(() => {});
    await page.waitForTimeout(1000);
    await page.goto(`${BASE}/booking`, { waitUntil: "domcontentloaded" });
    await shot(page, "84-booking-with-cart");
  } else {
    log("  [skip] 84: no add-to-cart button");
  }
} catch (e) {
  log(`  [FAIL] 84: ${e.message}`);
}

await browser.close();
fs.writeFileSync(LOG, lines.join("\n"), "utf8");
log("DONE");
