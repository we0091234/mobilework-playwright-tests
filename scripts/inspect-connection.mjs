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

// 点击"编辑连接"查看工作空间连接配置
const editConn = page.getByText("编辑连接", { exact: true }).last();
if (await editConn.isVisible({ timeout: 3000 }).catch(() => false)) {
  await editConn.click().catch(() => {});
  await page.waitForTimeout(1500);

  console.log("===== 编辑连接对话框内容 =====");
  // 读取对话框文本
  const dialog = page.locator('[role="dialog"], [data-slot="dialog-content"]').last();
  const dialogText = await dialog.innerText().catch(() => "");
  console.log(dialogText || "(无对话框文本)");

  // 读取所有输入框的值和占位符
  console.log("\n===== 连接配置字段 =====");
  const inputs = page.locator('[role="dialog"] input, [data-slot="dialog-content"] input');
  const cnt = await inputs.count().catch(() => 0);
  for (let i = 0; i < cnt; i++) {
    const ph = await inputs.nth(i).getAttribute("placeholder").catch(() => "");
    const val = await inputs.nth(i).inputValue().catch(() => "");
    const label = await inputs.nth(i).getAttribute("aria-label").catch(() => "");
    console.log(`  [${i}] placeholder="${ph}" label="${label}" value="${val}"`);
  }

  // 关闭对话框
  await page.keyboard.press("Escape").catch(() => {});
} else {
  console.log("未找到'编辑连接'按钮");
}

await browser.close();
