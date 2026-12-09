/**
 * Chụp lại các màn hình trạng thái (bell panel, chat widget) với selector CHÍNH XÁC.
 *
 * Lý do: bản trước dùng `header button.last()` — trên giao diện khách hàng
 * nút cuối cùng là "Mở menu" (mobile), không phải chuông thông báo.
 *
 * Run:  node LamDocx/_scripts/capture-states2.mjs
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:5173";
const HERE = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const OUT = path.resolve(HERE, "..", "images");
fs.mkdirSync(OUT, { recursive: true });

const lines = [];
const log = (...a) => {
  const s = a.join(" ");
  lines.push(s);
  console.log(s);
};

async function settle(page, ms = 1200) {
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(ms);
}

async function shot(page, name) {
  await settle(page);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  log(`  [ok] ${name}.png`);
}

/** Click 1 phần tử có aria-label/title khớp chính xác (không phụ thuộc thứ tự). */
async function clickByLabel(page, label) {
  const loc = page.locator(`[aria-label="${label}"]`).first();
  if ((await loc.count()) === 0) {
    const alt = page.locator(`[title="${label}"]`).first();
    if ((await alt.count()) === 0) return false;
    await alt.click().catch(() => {});
  } else {
    await loc.click().catch(() => {});
  }
  await page.waitForTimeout(1300);
  return true;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: "vi-VN",
});
const page = await ctx.newPage();
await page.route("**/api/notifications/stream**", (r) =>
  r.fulfill({ status: 200, contentType: "text/event-stream", body: "" }),
);
page.setDefaultTimeout(20_000);
page.setDefaultNavigationTimeout(30_000);

// Login
await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(800);
await page.locator('input[autocomplete="username"]').first().fill("admin");
await page.locator('input[type="password"]').first().fill("Admin@123");
await page.locator('button[type="submit"]').first().click();
await page.waitForTimeout(2500);
log("logged in");

// 1. Public site — notification bell (aria-label="Thông báo")
try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  const ok = await clickByLabel(page, "Thông báo");
  const text = await page.innerText("body");
  log(`  bell clicked=${ok} | panel open=${text.includes("Đánh dấu đã đọc")}`);
  await shot(page, "79-customer-notification-panel");
} catch (e) {
  log(`  [FAIL] 79: ${e.message}`);
}

// 2. Admin — notification bell
try {
  await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  const ok = await clickByLabel(page, "Thông báo");
  const text = await page.innerText("body");
  log(`  bell clicked=${ok} | panel open=${text.includes("Đánh dấu đã đọc")}`);
  await shot(page, "78-admin-notification-panel");
} catch (e) {
  log(`  [FAIL] 78: ${e.message}`);
}

// 3. Public site — AI floating chat widget
try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2200);
  const ok = await clickByLabel(page, "Mở trợ lý AI AutoCare");
  const text = await page.innerText("body");
  log(`  chat FAB clicked=${ok} | widget open=${/gõ|xin chào|trợ lý|assistant/i.test(text)}`);
  await shot(page, "80-ai-floating-chat");
} catch (e) {
  log(`  [FAIL] 80: ${e.message}`);
}

// 4. Admin — AI floating chat widget (AdminLayout khong render widget,
//    nên thu lai chat tren trang khach hang o tren).
// 5. Admin — user menu / avatar dropdown
try {
  await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const ok = await clickByLabel(page, "Tài khoản");
  log(`  account menu clicked=${ok}`);
  await shot(page, "87-admin-account-menu");
} catch (e) {
  log(`  [FAIL] 87: ${e.message}`);
}

// 6. Public — user account dropdown
try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const ok = await clickByLabel(page, "Tài khoản");
  log(`  account menu clicked=${ok}`);
  await shot(page, "88-customer-account-menu");
} catch (e) {
  log(`  [FAIL] 88: ${e.message}`);
}

// 7. Public — cart / service cart popover
try {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  const ok = await clickByLabel(page, "Giỏ dịch vụ");
  log(`  cart clicked=${ok}`);
  await shot(page, "89-customer-service-cart");
} catch (e) {
  log(`  [FAIL] 89: ${e.message}`);
}

await browser.close();
fs.writeFileSync(path.join(HERE, "states2.log"), lines.join("\n"), "utf8");
log("DONE");
