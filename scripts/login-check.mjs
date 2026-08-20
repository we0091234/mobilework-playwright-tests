import { chromium } from "@playwright/test";

const PORTS = [9223, 9224, 9225, 9226, 9227];
const USERNAME = "Doki";
const PASSWORD = "wgtdam123321^";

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

const endpoint = await findEndpoint();
if (!endpoint) { console.log("未找到运行中的 MobileWork"); process.exit(1); }
console.log("连接:", endpoint);

const browser = await chromium.connectOverCDP(endpoint);
const ctx = browser.contexts()[0];
let page = ctx.pages().find((p) => /workspace|login|register/.test(p.url())) ?? ctx.pages()[0];

console.log("当前 URL:", page.url());

// 若已登录，先退出
if (!/#\/(login|register)$/.test(page.url())) {
  console.log("检测到已登录，尝试退出...");
  await page.waitForLoadState("domcontentloaded");

  const triggers = [
    page.getByRole("button", { name: "账号", exact: true }),
    page.locator('button[title^="账号"]'),
    page.locator('[data-sidebar="sidebar"] button:has(img[alt])').last(),
    page.locator('button:has(img[alt])').last(),
  ];
  let opened = false;
  for (const t of triggers) {
    if (await t.isVisible({ timeout: 2000 }).catch(() => false)) {
      await t.click();
      await page.waitForTimeout(1000);
      opened = true;
      break;
    }
  }

  if (opened) {
    const logout = page.getByText("退出登录", { exact: true }).last();
    if (await logout.isVisible({ timeout: 3000 }).catch(() => false)) {
      await logout.click();
      await page.waitForTimeout(1000);

      const confirm = page.getByRole("button", { name: "确认登出", exact: true });
      if (await confirm.isVisible({ timeout: 3000 }).catch(() => false)) {
        await confirm.click();
      }

      await page.waitForURL(/#\/login$/, { timeout: 20000 }).catch(() => {});
    } else {
      console.log("账号菜单打开，但未找到退出登录按钮");
    }
  } else {
    console.log("⚠ 未找到账号菜单入口，尝试手动退出");
  }

  console.log("退出后 URL:", page.url());

  // 如果还没到登录页，截图看看现在在哪里
  if (!/#\/login$/.test(page.url())) {
    await page.screenshot({ path: "/d/文件/mobilework-playwright-tests/logout-failed.png" });
    console.log("⚠ 退出失败，已截图到 logout-failed.png，请手动退出后重新运行");
    process.exit(1);
  }
}

// 进入登录页
if (page.url().endsWith("#/register")) {
  await page.getByRole("link", { name: "立即登录", exact: true }).click().catch(() => {});
}

// 填入固定账号
console.log(`\n尝试登录账号: ${USERNAME}`);
await page.getByPlaceholder("请输入用户名").fill(USERNAME);
await page.getByPlaceholder("请输入密码").fill(PASSWORD);
const remember = page.getByRole("checkbox");
if (await remember.isVisible().catch(() => false) && !(await remember.isChecked().catch(() => false))) {
  await remember.check().catch(() => {});
}
await page.getByRole("button", { name: /登\s*录/ }).click();

// 等待结果
await page.waitForTimeout(3000);
const afterUrl = page.url();
console.log("登录后 URL:", afterUrl);

const body = await page.locator("body").innerText().catch(() => "");
console.log("\n----- 页面提示(前600字) -----");
console.log(body.slice(0, 600));

if (/#\/workspace/.test(afterUrl)) {
  console.log("\n✅ 登录成功，已进入工作区");
} else {
  console.log("\n❌ 未进入工作区，可能登录失败（账号不存在/密码错误）");
}

await browser.close();
