import { chromium } from "@playwright/test";
import { getFixedCredentials } from "../lib/helpers/auth.js";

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
if (!creds) {
  console.log("未找到 test-credentials.local.json");
  process.exit(1);
}
console.log("目标账号:", creds.username);

const endpoint = await findEndpoint();
if (!endpoint) {
  console.log("未找到运行中的 MobileWork");
  process.exit(1);
}

const browser = await chromium.connectOverCDP(endpoint);
const ctx = browser.contexts()[0];
let page = ctx.pages().find((p) => /workspace|login|register|index\.html/.test(p.url())) ?? ctx.pages()[0];

console.log("当前 URL:", page.url());
const bodyText = await page.locator("body").innerText().catch(() => "");

// 判断当前账号
console.log("\n----- 当前状态 -----");
if (/#\/(login|register)$/.test(page.url())) {
  console.log("状态: 在登录/注册页（未登录）");
} else if (bodyText.includes(creds.username)) {
  console.log(`状态: 已登录目标账号 ${creds.username} ✅`);
} else {
  console.log("状态: 已登录，但不是目标账号（可能是随机测试账号）");
}

// 检查错误提示
const errors = ["无法连接", "模型已不可用", "模型不可用", "Failed to load", "unavailable", "server error"];
console.log("\n----- 错误检测 -----");
let hasError = false;
for (const kw of errors) {
  if (bodyText.includes(kw)) {
    console.log(`  ⚠ 命中: ${kw}`);
    hasError = true;
  }
}
if (!hasError) console.log("  未检测到明显错误");

await browser.close();
