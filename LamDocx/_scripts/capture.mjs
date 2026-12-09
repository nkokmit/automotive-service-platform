/**
 * Capture screenshots of every AutoCare screen for the thesis document.
 *
 * Run:  node LamDocx/_scripts/capture.mjs
 *
 * Output: LamDocx/images/*.png  (one file per screen)
 * Log:    LamDocx/_scripts/capture.log
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const OUT = path.resolve("LamDocx/images");
const LOG = path.resolve("LamDocx/_scripts/capture.log");

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.dirname(LOG), { recursive: true });

const lines = [];
function log(...a) {
  const s = a.join(" ");
  lines.push(s);
  console.log(s);
}

/**
 * Wait for fonts to settle so screenshots are not half-painted.
 *
 * KHÔNG dùng `networkidle`: admin pages mở luôn 1 SSE stream
 * (`/api/notifications/stream`) nên network không bao giờ rảnh → chờ vô hạn.
 */
async function settle(page, ms = 1200) {
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(ms);
}

async function shot(page, name, { fullPage = false } = {}) {
  await settle(page);
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage });
  log(`  [ok] ${name}.png`);
}

/** Login via the real UI so the session/token flow is exercised. */
async function login(page, username, password) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(700);
  const user = page.locator('input[autocomplete="username"]').first();
  await user.fill(username);
  await page.locator('input[type="password"]').first().fill(password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForTimeout(2500);
}

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: "vi-VN",
});
const page = await ctx.newPage();

// Chặn SSE / long-poll để trang không treo khi chụp (chỉ ảnh, không cần data thật).
await page.route("**/api/notifications/stream**", (route) =>
  route.fulfill({ status: 200, contentType: "text/event-stream", body: "" }),
);

// Chặn an toàn: không screen nào được treo quá 45s.
page.setDefaultTimeout(45_000);
page.setDefaultNavigationTimeout(45_000);

page.on("pageerror", (e) => log(`  [pageerror] ${e.message}`));

// ─────────────────────────────────────────────────────────────
// 1. Public / customer-facing screens (no login required)
// ─────────────────────────────────────────────────────────────
log("== PUBLIC ==");
const publicScreens = [
  ["01-home", "/"],
  ["02-services-list", "/services"],
  ["03-booking", "/booking"],
  ["04-news-list", "/news"],
  ["05-search", "/search?q=thay+dau"],
  ["06-ai-damage", "/ai/damage"],
  ["07-ai-assistant", "/ai/assistant"],
  ["08-help", "/help"],
  ["09-terms", "/terms"],
  ["10-privacy", "/privacy"],
  ["11-not-found", "/khong-ton-tai"],
];

for (const [name, url] of publicScreens) {
  try {
    await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded" });
    await shot(page, name);
  } catch (e) {
    log(`  [FAIL] ${name}: ${e.message}`);
  }
}

// Login screen — capture separately (before logging in).
try {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await shot(page, "12-login");
  // register tab
  const tabs = page.locator("button", { hasText: "Đăng ký" });
  if (await tabs.count()) {
    await tabs.first().click();
    await page.waitForTimeout(500);
    await shot(page, "13-register");
  }
} catch (e) {
  log(`  [FAIL] login: ${e.message}`);
}

// ─────────────────────────────────────────────────────────────
// 2. Log in as admin
// ─────────────────────────────────────────────────────────────
log("== LOGIN admin ==");
await login(page, "admin", "Admin@123");
log("  url after login: " + page.url());

const adminScreens = [
  ["20-admin-dashboard", "/admin"],
  ["21-admin-services", "/admin/services"],
  ["22-admin-categories", "/admin/categories"],
  ["23-admin-parts", "/admin/parts"],
  ["24-admin-suppliers", "/admin/suppliers"],
  ["25-admin-purchase-orders", "/admin/purchase-orders"],
  ["26-admin-inventory-transactions", "/admin/inventory-transactions"],
  ["27-admin-bookings", "/admin/bookings"],
  ["28-admin-work-orders", "/admin/work-orders"],
  ["29-admin-work-orders-mine", "/admin/work-orders/mine"],
  ["30-admin-reviews", "/admin/reviews"],
  ["31-admin-schedule", "/admin/schedule"],
  ["32-admin-staff", "/admin/staff"],
  ["33-admin-work-shifts", "/admin/work-shifts"],
  ["34-admin-invoices", "/admin/invoices"],
  ["35-admin-vehicles", "/admin/vehicles"],
  ["36-admin-users", "/admin/users"],
  ["37-admin-roles", "/admin/roles"],
  ["38-admin-permissions", "/admin/permissions"],
  ["39-admin-notification-templates", "/admin/notification-templates"],
  ["40-admin-news", "/admin/news"],
  ["41-admin-news-categories", "/admin/news-categories"],
  ["42-admin-reports", "/admin/reports"],
];

for (const [name, url] of adminScreens) {
  try {
    await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded" });
    await shot(page, name);
  } catch (e) {
    log(`  [FAIL] ${name}: ${e.message}`);
  }
}

// Full-page captures of the most important screens.
for (const [name, url] of [
  ["50-full-home", "/"],
  ["51-full-admin-dashboard", "/admin"],
  ["52-full-admin-bookings", "/admin/bookings"],
  ["53-full-admin-work-orders", "/admin/work-orders"],
]) {
  try {
    await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded" });
    await shot(page, name, { fullPage: true });
  } catch (e) {
    log(`  [FAIL] ${name}: ${e.message}`);
  }
}

// ─────────────────────────────────────────────────────────────
// 3. Customer screens (login as a customer if such account exists)
// ─────────────────────────────────────────────────────────────
log("== CUSTOMER ==");
try {
  await page.goto(`${BASE}/profile`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    localStorage.removeItem("autocare:accessToken");
    localStorage.removeItem("autocare:refreshToken");
    localStorage.removeItem("autocare:auth");
  });
  await login(page, "admin", "Admin@123");
  await page.goto(`${BASE}/profile`, { waitUntil: "domcontentloaded" });
  await shot(page, "60-profile");
} catch (e) {
  log(`  [FAIL] profile: ${e.message}`);
}

await browser.close();
fs.writeFileSync(LOG, lines.join("\n"), "utf8");
log(`\nDONE -> ${OUT}`);
