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
const page = ctx.pages().find((p) => /index\.html/.test(p.url())) ?? ctx.pages()[0];

console.log("===== 控制台日志（最近 50 条）=====");
const logs = [];
page.on("console", (msg) => {
  const text = msg.text();
  if (text.includes("workspace") || text.includes("model") || text.includes("error") || text.includes("timeout") || text.includes("failed")) {
    logs.push(`[${msg.type()}] ${text}`);
  }
});

await page.waitForTimeout(3000);

if (logs.length === 0) {
  // 读取已有的控制台消息（需要刷新触发）
  console.log("（等待新日志或手动触发操作以查看控制台输出）");
} else {
  logs.slice(-50).forEach((l) => console.log(l));
}

console.log("\n===== 网络请求错误（最近 10 条）=====");
const netErrors = [];
page.on("requestfailed", (req) => {
  netErrors.push(`${req.method()} ${req.url()} - ${req.failure()?.errorText}`);
});

await page.waitForTimeout(2000);
if (netErrors.length === 0) {
  console.log("（暂无失败请求，可能需要触发新操作）");
} else {
  netErrors.slice(-10).forEach((e) => console.log(e));
}

await browser.close();
