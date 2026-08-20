import { chromium } from "@playwright/test";

const PORTS = [9223, 9224, 9225, 9226, 9227];

function findEndpoint() {
  return (async () => {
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
  })();
}

const endpoint = await findEndpoint();
if (!endpoint) {
  console.log("未找到运行中的 MobileWork");
  process.exit(1);
}
console.log("连接:", endpoint);

const browser = await chromium.connectOverCDP(endpoint);
const ctx = browser.contexts()[0];
const pages = ctx.pages();

for (const page of pages) {
  const title = await page.title().catch(() => "");
  if (!/MobileWork/i.test(title) && !(await page.locator("#root").count().catch(() => 0))) continue;

  console.log("\n===== 主窗口 =====");
  console.log("URL:", page.url());

  // 全页可见文本
  const bodyText = await page.locator("body").innerText().catch(() => "");
  console.log("\n----- 页面文本(前1500字) -----");
  console.log(bodyText.slice(0, 1500));

  // 查找错误/提示类元素
  const errorKeywords = ["无法", "失败", "不可用", "错误", "未连接", "连接失败", "DEK", "vault", "secret", "尚未生效", "余额"];
  console.log("\n----- 命中的错误/提示 -----");
  for (const kw of errorKeywords) {
    const loc = page.getByText(kw, { exact: false });
    const cnt = await loc.count().catch(() => 0);
    if (cnt > 0) {
      for (let i = 0; i < Math.min(cnt, 3); i++) {
        const t = await loc.nth(i).innerText().catch(() => "");
        if (t) console.log(`  [${kw}] ${t.replace(/\n/g, " ").slice(0, 120)}`);
      }
    }
  }
}

await browser.close();
