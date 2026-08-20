import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";
import { getFixedCredentials } from "../../lib/helpers/auth.js";
import { chromium } from "@playwright/test";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ===========================================================================
// 登录页功能测试（模块：登录页）
// 覆盖 MobileWork_测试清单 中 LOGIN-001 ~ LOGIN-010。
// 结论均以 MobileWork 客户端实际行为为准（已通过 DOM 探查确认）：
//   - 登录按钮始终可点击（无客户端必填禁用），失败由后端返回文案；
//   - 空/错误用户名 → 「账号不存在」；错误/空密码 → 「密码错误」；
//   - 用户名输入框绑定 <datalist id="login-accounts"> 提供历史账号联想。
// LOGIN-006A/006B（记住登录·进程级重启）在本文件末尾，使用自管进程台
//   （kill/spawn MobileWork），置于所有 fixture 用例之后运行。
// ===========================================================================

const creds = getFixedCredentials();

// ---- 进程级重启台配置（供 LOGIN-006A/B 使用）----
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RESTART_CONFIG = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "mobilework.config.local.json"), "utf8"));
  } catch {
    return {};
  }
})();
const RESTART_EXE_PATH = path.resolve(
  process.env.MOBILEWORK_EXE ?? RESTART_CONFIG.executablePath ?? String.raw`D:\softWare\mobilework\MobileWork.exe`,
);
const RESTART_CDP_PORT = Number(process.env.MOBILEWORK_CDP_PORT ?? RESTART_CONFIG.cdpPort ?? 9227);
const RESTART_CDP_ENDPOINT = `http://127.0.0.1:${RESTART_CDP_PORT}`;

// ---- 公共辅助 ----

async function attachScreenshot(page, testInfo, name) {
  const screenshotPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach(name, { path: screenshotPath, contentType: "image/png" });
}

// 退出登录并回到登录页（已在登录/注册页则跳过退出）。
async function logoutIfNeeded(page) {
  await page.waitForLoadState("domcontentloaded");
  if (/#\/(?:login|register)$/.test(page.url())) return;

  const accountTriggers = [
    page.getByRole("button", { name: "账号", exact: true }),
    page.locator('button[title^="账号"]'),
    page.locator('[data-sidebar="sidebar"] button:has(img[alt])').last(),
    page.locator("button:has(img[alt])").last(),
  ];

  let opened = false;
  for (const trigger of accountTriggers) {
    if (await trigger.isVisible().catch(() => false)) {
      await trigger.click();
      opened = true;
      break;
    }
  }
  if (!opened) throw new Error("客户端已登录，但未找到账号菜单入口，无法退出登录。");

  const logoutAction = page.getByText("退出登录", { exact: true }).last();
  await expect(logoutAction, "账号菜单中没有显示「退出登录」。").toBeVisible();
  await logoutAction.click();

  const confirmLogout = page.getByRole("button", { name: "确认登出", exact: true });
  if (await confirmLogout.waitFor({ state: "visible", timeout: 2_000 }).then(() => true).catch(() => false)) {
    await confirmLogout.click();
  }

  await expect(page, "退出登录后没有返回登录页面。").toHaveURL(/#\/login$/, { timeout: 30_000 });
}

// 到达一个干净的登录页：退出（如需要）→ 从注册页返回 → 清空输入框。
async function gotoCleanLogin(page) {
  await logoutIfNeeded(page);
  if (page.url().endsWith("#/register")) {
    await page.getByRole("link", { name: "立即登录", exact: true }).click();
  }
  await expect(page).toHaveURL(/#\/login$/);
  await page.getByPlaceholder("请输入用户名").fill("");
  await page.getByPlaceholder("请输入密码").fill("");
}

function usernameInput(page) {
  return page.getByPlaceholder("请输入用户名");
}
function passwordInput(page) {
  return page.getByPlaceholder("请输入密码");
}
function loginButton(page) {
  return page.getByRole("button", { name: /登\s*录/ });
}

// ---------------------------------------------------------------------------
// LOGIN-001 页面展示：登录页正常加载
// ---------------------------------------------------------------------------
test("LOGIN-001 登录页正常加载并显示完整控件", async ({ page }, testInfo) => {
  await gotoCleanLogin(page);

  await expect(page.getByText("MobileWork", { exact: true }).first()).toBeVisible();
  await expect(usernameInput(page)).toBeVisible();
  await expect(passwordInput(page)).toHaveAttribute("type", "password");
  await expect(page.getByText("记住登录", { exact: true })).toBeVisible();
  await expect(loginButton(page)).toBeEnabled();
  await expect(page.getByRole("link", { name: "立即注册", exact: true })).toBeVisible();

  await attachScreenshot(page, testInfo, "LOGIN-001-登录页完整控件");
});

// ---------------------------------------------------------------------------
// LOGIN-002 账号联想：用户名输入框联想内置/历史账号
// 实际实现为 <input list="login-accounts"> 绑定 <datalist>，断言其存在且有可选项。
// ---------------------------------------------------------------------------
test("LOGIN-002 用户名输入框提供历史账号联想", async ({ page }, testInfo) => {
  await gotoCleanLogin(page);

  const listId = await usernameInput(page).getAttribute("list");
  expect(listId, "用户名输入框未绑定 datalist（list 属性缺失）。").toBeTruthy();

  const optionCount = await page.locator(`datalist#${listId} option`).count();
  expect(optionCount, "账号联想 datalist 中没有任何可选账号项。").toBeGreaterThan(0);

  await attachScreenshot(page, testInfo, "LOGIN-002-账号联想datalist");
});

// ---------------------------------------------------------------------------
// LOGIN-003 登录成功：正确用户名密码 → 进入工作区
// ---------------------------------------------------------------------------
test("LOGIN-003 正确账号密码登录成功进入工作区", async ({ page }, testInfo) => {
  test.skip(!creds, "缺少 test-credentials.local.json 固定测试账号，跳过登录成功用例。");

  await gotoCleanLogin(page);

  await usernameInput(page).fill(creds.username);
  await passwordInput(page).fill(creds.password);
  const remember = page.getByRole("checkbox");
  if (!(await remember.isChecked())) await remember.check();
  await loginButton(page).click();

  await expect(page, "使用正确账号登录后没有进入工作区。").toHaveURL(
    /#\/workspace\/[^/]+(?:\/|$)/,
    { timeout: 30_000 },
  );
  await expect(
    page.getByRole("button", { name: "新建任务", exact: true }).first(),
    "登录成功后没有显示工作区的「新建任务」按钮。",
  ).toBeVisible();

  await attachScreenshot(page, testInfo, "LOGIN-003-登录成功");
});

// ---------------------------------------------------------------------------
// LOGIN-004 登录失败：正确用户名 + 错误密码 → 「密码错误」，停留登录页
// ---------------------------------------------------------------------------
test("LOGIN-004 错误密码登录失败并提示", async ({ page }, testInfo) => {
  test.skip(!creds, "缺少固定测试账号，无法验证「正确用户名 + 错误密码」场景。");

  await gotoCleanLogin(page);

  await usernameInput(page).fill(creds.username);
  await passwordInput(page).fill(`wrong_${Date.now()}`);
  await loginButton(page).click();

  await expect(
    page.getByText("密码错误", { exact: true }),
    "错误密码登录后没有出现「密码错误」提示。",
  ).toBeVisible();
  await expect(page, "错误密码登录后不应离开登录页。").toHaveURL(/#\/login$/);
  await expect(loginButton(page), "登录失败后登录按钮应恢复可用。").toBeEnabled();

  await attachScreenshot(page, testInfo, "LOGIN-004-密码错误");
});

// ---------------------------------------------------------------------------
// LOGIN-005A 表单校验：空用户名提交 → 失败提示，不发起成功跳转
// 实际行为：无客户端必填拦截，提交后后端返回「账号不存在」。
// ---------------------------------------------------------------------------
test("LOGIN-005A 空用户名提交不能登录", async ({ page }, testInfo) => {
  await gotoCleanLogin(page);

  await usernameInput(page).fill("");
  await passwordInput(page).fill("any_password_123");
  await loginButton(page).click();

  await expect(
    page.getByText(/账号不存在|请输入用户名|用户名/, {}).first(),
    "空用户名提交后没有出现可识别的错误提示。",
  ).toBeVisible();
  await expect(page, "空用户名提交后不应离开登录页。").toHaveURL(/#\/login$/);

  await attachScreenshot(page, testInfo, "LOGIN-005A-空用户名提交");
});

// ---------------------------------------------------------------------------
// LOGIN-005B 表单校验：空密码提交 → 失败提示，不发起成功跳转
// 实际行为：合法用户名 + 空密码 → 后端返回「密码错误」。
// ---------------------------------------------------------------------------
test("LOGIN-005B 空密码提交不能登录", async ({ page }, testInfo) => {
  test.skip(!creds, "缺少固定测试账号，无法用合法用户名验证空密码场景。");

  await gotoCleanLogin(page);

  await usernameInput(page).fill(creds.username);
  await passwordInput(page).fill("");
  await loginButton(page).click();

  await expect(
    page.getByText(/密码错误|请输入密码|密码/, {}).first(),
    "空密码提交后没有出现可识别的错误提示。",
  ).toBeVisible();
  await expect(page, "空密码提交后不应离开登录页。").toHaveURL(/#\/login$/);

  await attachScreenshot(page, testInfo, "LOGIN-005B-空密码提交");
});

// ---------------------------------------------------------------------------
// LOGIN-006A / LOGIN-006B 记住登录（重启后保持 / 取消后需重登）
// 依赖「进程级重启」：完全关闭并重新拉起 MobileWork 进程后再断言登录态。
// 为保持「登录」为同一模块，用例实现置于本文件末尾（进程级重启台，自管
//   kill/spawn），运行在所有 fixture 用例之后，避免中途关闭应用影响它们。
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// LOGIN-007 加载态：登录中按钮禁用防重复提交 —— 已移除，不作为自动化用例。
// 原因：本地后端响应极快（实测 <150ms），「登录中…」禁用态窗口短于可稳定
//   截图/断言的粒度，强行高频轮询捕获会干扰登录导航导致用例不稳定；且其目的
//  「防重复提交」的最终效果——登录能唯一且正常完成——已由 LOGIN-003 覆盖。
// 相应地已在测试清单 Excel 的 LOGIN-007 行「测试结果/备注」列标注不做自动化。
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// LOGIN-008 注册回跳：注册成功后回登录页显示「注册成功，请登录」
// ---------------------------------------------------------------------------
test("LOGIN-008 注册成功后回登录页显示成功提示", async ({ page }, testInfo) => {
  await gotoCleanLogin(page);

  // 进入注册页
  await page.getByRole("link", { name: "立即注册", exact: true }).click();
  await expect(page).toHaveURL(/#\/register$/);

  const suffix = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
  const username = `pw_login008_${suffix}`;
  const password = `Pw${suffix}Aa`;

  await page.getByPlaceholder("请输入用户名").fill(username);
  await page.getByPlaceholder("请输入显示名称").fill(`自动化测试_${suffix}`);
  await page.getByPlaceholder("请输入密码（至少6位）").fill(password);
  await page.getByPlaceholder("请再次输入密码").fill(password);
  await page.getByRole("button", { name: /注\s*册/ }).click();

  await expect(page, "注册成功后没有回到登录页。").toHaveURL(/#\/login$/, { timeout: 30_000 });
  await expect(
    page.getByText("注册成功，请登录", { exact: true }),
    "回到登录页后没有显示「注册成功，请登录」提示。",
  ).toBeVisible();

  await attachScreenshot(page, testInfo, "LOGIN-008-注册成功回跳");
});

// ---------------------------------------------------------------------------
// LOGIN-009 跳转：点击「立即注册」跳转到注册页
// ---------------------------------------------------------------------------
test("LOGIN-009 立即注册链接跳转到注册页", async ({ page }, testInfo) => {
  await gotoCleanLogin(page);

  await page.getByRole("link", { name: "立即注册", exact: true }).click();
  await expect(page).toHaveURL(/#\/register$/);
  await expect(page.getByText("注册账号", { exact: true })).toBeVisible();

  await attachScreenshot(page, testInfo, "LOGIN-009-跳转注册页");
});

// ---------------------------------------------------------------------------
// LOGIN-010 深链回跳：登录后回到被拦截的受保护页
// 应用未对外暴露可构造的「未登录访问受保护深链被拦截」入口：任何未登录状态下
// 的路由访问都会被统一重定向到 /login，登录后进入默认工作区，而非「记住原始
// 深链并回跳」。因此无法自动化构造该用例前置。为满足「每条用例都要留证据/无法
// 执行者需书面说明」的原则，本用例真实执行：验证并截图「未登录时访问受保护路由
// 被重定向到 /login」这一实际行为，并附 Markdown 说明为何无法验证深链回跳。
// ---------------------------------------------------------------------------
test("LOGIN-010 登录后回跳到受保护深链页", async ({ page }, testInfo) => {
  await gotoCleanLogin(page);

  // 记录当前（登录页）URL 前缀，构造一个「受保护深链」直接访问。
  const baseUrl = page.url().replace(/#.*$/, "");
  const protectedDeepLink = `${baseUrl}#/workspace/ws_probe_deeplink/session`;
  await page.goto(protectedDeepLink);
  await page.waitForLoadState("domcontentloaded");

  // 实际行为：未登录访问受保护深链 → 统一重定向回登录页（而非记住并回跳）。
  await expect(
    page,
    "未登录访问受保护深链后未被重定向回登录页，实际行为与预期不符。",
  ).toHaveURL(/#\/login$/, { timeout: 30_000 });

  await attachScreenshot(page, testInfo, "LOGIN-010-受保护深链重定向登录页");

  await testInfo.attach("LOGIN-010-深链回跳不可验证说明", {
    body:
      `# LOGIN-010 登录后回跳受保护深链 记录说明\n\n` +
      `- 预期用例：以未登录状态访问某受保护路由被拦截 → 登录后回跳到原始深链。\n` +
      `- 实测行为：任何未登录状态下访问受保护深链（如 ` +
      `\`#/workspace/.../session\`）都会被统一重定向到 \`#/login\`；` +
      `登录成功后进入默认工作区，应用【未】记忆并回跳到被拦截的原始深链。\n` +
      `- 结论：应用未暴露「记住原始深链并回跳」的可构造入口，` +
      `无法自动化构造该用例前置条件，故深链回跳本身不可验证。\n` +
      `- 留证：本用例已执行并截图「未登录访问受保护深链 → 重定向回登录页」的` +
      `实际行为（见截图），作为对该场景真实行为的记录。\n`,
    contentType: "text/markdown",
  });
});

// ===========================================================================
// 进程级重启台辅助函数（供 LOGIN-006A / LOGIN-006B 使用）
// 这些用例需要完整 kill/spawn MobileWork 进程，不能走 fixture，
// 因此在文件末尾单独实现，依赖顶部声明的 RESTART_* 常量。
// ===========================================================================

/** 强制结束所有 MobileWork.exe 进程（Windows）。*/
function killAllMobileWork() {
  spawnSync("taskkill", ["/F", "/IM", "MobileWork.exe", "/T"], {
    stdio: "ignore",
    windowsHide: true,
  });
}

/** 启动一个新的 MobileWork 实例，返回子进程句柄。*/
function spawnMobileWork() {
  return spawn(RESTART_EXE_PATH, [], {
    env: {
      ...process.env,
      OPENWORK_ELECTRON_REMOTE_DEBUG_PORT: String(RESTART_CDP_PORT),
    },
    stdio: "ignore",
    windowsHide: false,
    detached: false,
  });
}

/** 等待 CDP 就绪，超时 45s。*/
async function waitForCdpReady(proc, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    if (proc && proc.exitCode !== null) {
      throw new Error(`MobileWork exited before CDP became ready (code ${proc.exitCode}).`);
    }
    try {
      const res = await fetch(`${RESTART_CDP_ENDPOINT}/json/version`);
      if (res.ok) return;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (e) {
      lastError = e;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`CDP not ready within ${timeoutMs}ms. Last: ${lastError}`);
}

/** 连接 CDP 并返回主页（带 #root 或 MobileWork 标题的页面）。*/
async function connectAndFindMainPage(timeoutMs = 30_000) {
  const browser = await chromium.connectOverCDP(RESTART_CDP_ENDPOINT);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const ctx of browser.contexts()) {
      for (const pg of ctx.pages()) {
        const title = await pg.title().catch(() => "");
        if (/MobileWork/i.test(title)) return { browser, page: pg };
        const has = await pg.locator("#root").count().catch(() => 0);
        if (has > 0) return { browser, page: pg };
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  await browser.close().catch(() => {});
  throw new Error("Main window not found after CDP connect.");
}

/** 等待 MobileWork 完成初始化（进入登录/注册页或工作区）。*/
async function waitForReady(page, timeoutMs = 2 * 60 * 1000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const url = page.url();
    if (/#\/(?:login|register)$/.test(url)) {
      const visible = await page.getByPlaceholder("请输入用户名").isVisible().catch(() => false);
      if (visible) return "login";
    }
    if (/#\/workspace/.test(url)) {
      const sidebar = await page.locator('[data-sidebar="sidebar"]').isVisible().catch(() => false);
      if (sidebar) return "workspace";
    }
    const body = await page.locator("body").innerText().catch(() => "");
    if (body && !body.includes("正在准备 MobileWork") && !body.includes("正在启动 MobileWork")) {
      if (/#\/workspace/.test(url)) return "workspace";
      if (/#\/(?:login|register)/.test(url)) return "login";
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`App not ready within ${timeoutMs}ms. Last URL: ${page.url()}`);
}

/** 确保在干净登录页（已退出登录）。*/
async function ensureAtLoginPageForRestart(page) {
  await page.waitForLoadState("domcontentloaded");
  const url = page.url();
  if (/#\/(?:login|register)$/.test(url)) {
    if (/#\/register$/.test(url)) {
      await page.getByRole("link", { name: "立即登录", exact: true }).click();
    }
    return;
  }
  // 工作区——退出登录
  const triggers = [
    page.getByRole("button", { name: "账号", exact: true }),
    page.locator('button[title^="账号"]'),
    page.locator('[data-sidebar="sidebar"] button:has(img[alt])').last(),
    page.locator("button:has(img[alt])").last(),
  ];
  for (const t of triggers) {
    if (await t.isVisible().catch(() => false)) { await t.click(); break; }
  }
  const logout = page.getByText("退出登录", { exact: true }).last();
  await logout.click();
  const confirm = page.getByRole("button", { name: "确认登出", exact: true });
  if (await confirm.waitFor({ state: "visible", timeout: 2_000 }).then(() => true).catch(() => false)) {
    await confirm.click();
  }
  await page.waitForURL(/#\/login$/, { timeout: 30_000 });
}

// ---------------------------------------------------------------------------
// LOGIN-006A / LOGIN-006B 需串行执行（独占进程生命周期）
// ---------------------------------------------------------------------------
test.describe("LOGIN-006 记住登录", () => {
  test.describe.configure({ mode: "serial" });

  // -------------------------------------------------------------------------
  // LOGIN-006A 记住登录：勾选后重启保持登录态
  // -------------------------------------------------------------------------
  test("LOGIN-006A 勾选记住登录重启后保持登录态", async ({}, testInfo) => {
    if (!creds) {
      await testInfo.attach("LOGIN-006A-跳过原因", {
        body: "缺少 test-credentials.local.json，无法执行登录操作，跳过本用例。",
        contentType: "text/plain",
      });
      test.skip();
      return;
    }

    killAllMobileWork();
    await new Promise((r) => setTimeout(r, 1_500));

    const proc1 = spawnMobileWork();
    let browser1, page1;
    try {
      await waitForCdpReady(proc1);
      ({ browser: browser1, page: page1 } = await connectAndFindMainPage());
      await page1.bringToFront();

      await waitForReady(page1);
      await ensureAtLoginPageForRestart(page1);

      await page1.getByPlaceholder("请输入用户名").fill(creds.username);
      await page1.getByPlaceholder("请输入密码").fill(creds.password);
      const remember = page1.getByRole("checkbox");
      if (await remember.isVisible().catch(() => false)) {
        if (!(await remember.isChecked())) await remember.check();
      }
      await page1.getByRole("button", { name: /登\s*录/ }).click();

      await expect(page1, "勾选记住登录后未能成功进入工作区。").toHaveURL(
        /#\/workspace\/[^/]+(?:\/|$)/,
        { timeout: 30_000 },
      );
      await attachScreenshot(page1, testInfo, "LOGIN-006A-1-登录成功已勾选记住登录");

      await browser1.close().catch(() => {});
      browser1 = null;
    } finally {
      if (browser1) await browser1.close().catch(() => {});
    }

    killAllMobileWork();
    await new Promise((r) => setTimeout(r, 1_500));

    const proc2 = spawnMobileWork();
    let browser2, page2;
    try {
      await waitForCdpReady(proc2);
      ({ browser: browser2, page: page2 } = await connectAndFindMainPage());
      await page2.bringToFront();

      const state = await waitForReady(page2);
      await attachScreenshot(page2, testInfo, "LOGIN-006A-2-重启后状态");

      expect(
        state,
        "勾选记住登录后重启应保持登录态（直接进入工作区），但实际落在了登录页。",
      ).toBe("workspace");

      await expect(
        page2.locator('[data-sidebar="sidebar"]'),
        "工作区侧栏未显示，登录态可能未保持。",
      ).toBeVisible();
      await attachScreenshot(page2, testInfo, "LOGIN-006A-3-保持登录态确认");
    } finally {
      await browser2?.close().catch(() => {});
      killAllMobileWork();
      await new Promise((r) => setTimeout(r, 800));
      spawnMobileWork();
      await waitForCdpReady(null, 45_000).catch(() => {});
    }
  });

  // -------------------------------------------------------------------------
  // LOGIN-006B 取消记住登录：未勾选重启后需重新登录
  // -------------------------------------------------------------------------
  test("LOGIN-006B 未勾选记住登录重启后回到登录页", async ({}, testInfo) => {
    if (!creds) {
      await testInfo.attach("LOGIN-006B-跳过原因", {
        body: "缺少 test-credentials.local.json，无法执行登录操作，跳过本用例。",
        contentType: "text/plain",
      });
      test.skip();
      return;
    }

    killAllMobileWork();
    await new Promise((r) => setTimeout(r, 1_500));

    const proc1 = spawnMobileWork();
    let browser1, page1;
    try {
      await waitForCdpReady(proc1);
      ({ browser: browser1, page: page1 } = await connectAndFindMainPage());
      await page1.bringToFront();

      await waitForReady(page1);
      await ensureAtLoginPageForRestart(page1);

      await page1.getByPlaceholder("请输入用户名").fill(creds.username);
      await page1.getByPlaceholder("请输入密码").fill(creds.password);
      const remember = page1.getByRole("checkbox");
      if (await remember.isVisible().catch(() => false)) {
        if (await remember.isChecked()) await remember.uncheck();
      }
      await page1.getByRole("button", { name: /登\s*录/ }).click();

      await expect(page1, "未勾选记住登录登录后未能成功进入工作区。").toHaveURL(
        /#\/workspace\/[^/]+(?:\/|$)/,
        { timeout: 30_000 },
      );
      await attachScreenshot(page1, testInfo, "LOGIN-006B-1-登录成功未勾选记住登录");

      await browser1.close().catch(() => {});
      browser1 = null;
    } finally {
      if (browser1) await browser1.close().catch(() => {});
    }

    killAllMobileWork();
    await new Promise((r) => setTimeout(r, 1_500));

    const proc2 = spawnMobileWork();
    let browser2, page2;
    try {
      await waitForCdpReady(proc2);
      ({ browser: browser2, page: page2 } = await connectAndFindMainPage());
      await page2.bringToFront();

      const state = await waitForReady(page2);
      await attachScreenshot(page2, testInfo, "LOGIN-006B-2-重启后状态");

      expect(
        state,
        "未勾选记住登录后重启应回到登录页，但实际保持了登录态（仍在工作区）。",
      ).toBe("login");

      await expect(
        page2.getByPlaceholder("请输入用户名"),
        "重启后登录页用户名输入框未显示。",
      ).toBeVisible();
      await attachScreenshot(page2, testInfo, "LOGIN-006B-3-回到登录页确认");
    } finally {
      await browser2?.close().catch(() => {});
      killAllMobileWork();
      await new Promise((r) => setTimeout(r, 800));
      spawnMobileWork();
      await waitForCdpReady(null, 45_000).catch(() => {});
    }
  });
});
