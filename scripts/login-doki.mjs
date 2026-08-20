import { chromium } from "@playwright/test";
import { ensureLoggedIn, getFixedCredentials } from "../lib/helpers/auth.js";

const PORTS = [9223, 9224, 9225, 9226, 9227];

async function findEndpoint() {
  for (const port of PORTS) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) {
        const v = await res.json();
        if (String(v["User-Agent"] ?? "").includes("MobileWork/")) {
          return `http://127.0.0.1:${port}`;
        }
      }
    } catch {}
  }
  return null;
}

const creds = getFixedCredentials();
const endpoint = await findEndpoint();
if (!endpoint) { console.log("未找到运行中的 MobileWork"); process.exit(1); }

const browser = await chromium.connectOverCDP(endpoint);
const ctx = browser.contexts()[0];
let page = ctx.pages().find((p) => /index\.html/.test(p.url())) ?? ctx.pages()[0];

console.log("登录前 URL:", page.url());
console.log(`\n开始确保登录目标账号: ${creds.username} ...`);

const ok = await ensureLoggedIn(page, { timeout: 20000 });

console.log("\n登录后 URL:", page.url());
console.log("ensureLoggedIn 返回:", ok);

await page.waitForTimeout(2000);
const bodyText = await page.locator("body").innerText().catch(() => "");

// 确认账号
console.log("\n----- 结果 -----");
if (/#\/workspace/.test(page.url()) && bodyText.includes(creds.username)) {
  console.log(`✅ 已登录目标账号 ${creds.username}`);
} else if (/#\/workspace/.test(page.url())) {
  console.log("已进入工作区，但未在页面文本中确认到用户名");
} else {
  console.log("❌ 未进入工作区");
}

// 检查模型状态
console.log("\n----- 模型/工作空间状态 -----");
const errors = ["无法连接", "模型已不可用", "模型不可用", "Failed to load", "unavailable", "server error"];
let hasError = false;
for (const kw of errors) {
  if (bodyText.includes(kw)) { console.log(`  ⚠ ${kw}`); hasError = true; }
}
if (!hasError) console.log("  ✅ 未检测到模型/工作空间错误");

await browser.close();
