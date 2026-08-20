import { chromium } from "@playwright/test";

const PORTS = [9223, 9224, 9225, 9226, 9227];
async function findEndpoint() {
  for (const port of PORTS) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) {
        const v = await res.json();
        if (String(v["User-Agent"] ?? "").includes("MobileWork/")) return `http://127.0.0.1:${port}`;
      }
    } catch {}
  }
  return null;
}

const endpoint = await findEndpoint();
const browser = await chromium.connectOverCDP(endpoint);
const ctx = browser.contexts()[0];
let page = ctx.pages().find((p) => /index\.html/.test(p.url())) ?? ctx.pages()[0];

console.log("URL:", page.url());

// 全页文本
const body = await page.locator("body").innerText().catch(() => "");
console.log("\n===== 完整页面文本 =====");
console.log(body);

// 尝试打开账号菜单看真实用户名
console.log("\n===== 尝试读取账号信息 =====");
const triggers = [
  page.getByRole("button", { name: "账号", exact: true }),
  page.locator('button[title^="账号"]'),
  page.locator('[data-sidebar="sidebar"] button:has(img[alt])').last(),
];
for (const t of triggers) {
  const cnt = await t.count().catch(() => 0);
  if (cnt > 0) {
    const title = await t.first().getAttribute("title").catch(() => null);
    const alt = await t.first().locator("img").getAttribute("alt").catch(() => null);
    if (title) console.log("  账号按钮 title:", title);
    if (alt) console.log("  头像 alt:", alt);
  }
}

await browser.close();
