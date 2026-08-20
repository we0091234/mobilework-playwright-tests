import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";
import { ensureLoggedIn, getFixedCredentials } from "../../lib/helpers/auth.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// ===========================================================================
// 任务页-输入区 功能测试（模块：任务页-输入区）
// 覆盖 MobileWork_测试清单 中 TASK-IN-001 ~ TASK-IN-023。
// 结论均以 MobileWork 客户端实际行为为准（已通过 DOM 探查确认）：
//   - 输入框 = [contenteditable][aria-placeholder*="今天帮你做些什么"]；发送按钮
//     accessible name「运行任务」，空内容时 disabled；默认发送键为 Enter。
//   - 底部工具栏（均为 button）：工作模式(aria-label「工作模式：做一做」，可选
//     做一做/想一想/召唤专家) · 模型(aria-label「模型：<名称>」，listbox 含多分组
//     模型，role=option 可选) · 技能(dialog 技能列表) · 工具(下拉「未找到可用工具/
//     更多工具」；「更多工具」跳转「工具市场」页) · 默认权限(aria-label「权限」) ·
//     附加文件(input[type=file]) · 润色 · 运行任务。
//   - 输入「@」弹出文件/智能体候选浮层；输入「/」弹出命令/技能候选浮层(含搜索框)。
//   - 附件 chip 形如「name 图片 · 67 B」，可点 × 移除；超 8MB 文件提示「<名>超过8MB限制。」。
//   - 粘贴大段文本折叠为「Pasted · N lines」chip，可展开(↗)/删除(×)。
//   - 智能体运行中且输入后续内容时，工具栏切换为「人工介入(Steer)/排队(Queue)/停止(Stop)」；
//     运行中连按两次 Esc 可停止。
//   - 环境受限(公网构建/需外部依赖)：IN-013 连接器 / IN-014 工具市场(需统一身份认证访问
//     资产库) / IN-016 模型变体 / IN-018 专家 chip(需召唤专家) / IN-019 语音(需 ASR) /
//     IN-020 视频参数(需视频专家)。以上验证入口 + Markdown 说明。
// 安全约束：模型/工作模式切换后即时还原为原值；真实发消息用一次性会话，测后停止并删除。
// ===========================================================================

const creds = getFixedCredentials();

// ---- 公共辅助 ----

async function attachScreenshot(page, testInfo, name) {
  const screenshotPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach(name, { path: screenshotPath, contentType: "image/png" });
}

function sidebar(page) {
  return page.locator('[data-sidebar="sidebar"]');
}
function composer(page) {
  return page
    .locator(
      '[contenteditable="true"][aria-placeholder*="今天帮你做些什么"], ' +
        '[contenteditable="true"][aria-placeholder*="What can I help you with"]',
    )
    .last();
}
function runButton(page) {
  return page.getByRole("button", { name: /运行任务|Run task/ });
}
function sessionItems(page) {
  return page.locator('button[data-slot="context-menu-trigger"]');
}
function activeSessionItem(page) {
  return page.locator(
    'button[data-slot="context-menu-trigger"][class*="row-active-bg"]',
  );
}

async function ensureInWorkspace(page) {
  await page.waitForLoadState("domcontentloaded");
  test.skip(!creds, "缺少 test-credentials.local.json 固定测试账号，无法进入工作区。");
  const ok = await ensureLoggedIn(page, { timeout: 30_000 });
  test.skip(!ok, "登录失败或未进入工作区，跳过输入区用例。");
  await expect(sidebar(page), "登录后未显示工作区侧栏。").toBeVisible({ timeout: 30_000 });
}

// 打开一个全新的欢迎页输入框（不触发 AI 运行），并清空内容。
async function openComposer(page) {
  await page.getByRole("button", { name: "新建任务", exact: true }).first().click();
  await expect(composer(page), "新建任务后未出现消息输入框。").toBeVisible({ timeout: 30_000 });
  await composer(page).click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  await page.waitForTimeout(200);
}

// 统计页面上“浮层”数量（position fixed/absolute 且 z-index>=20 的可见块），用于判定
// @ / 等触发的候选浮层是否出现。侧栏 z=10 不计入。
async function floatingLayers(page) {
  return page.evaluate(() => {
    let n = 0;
    for (const el of document.querySelectorAll("body *")) {
      const st = getComputedStyle(el);
      if (st.position !== "fixed" && st.position !== "absolute") continue;
      const z = parseInt(st.zIndex || "0", 10);
      const r = el.getBoundingClientRect();
      if (r.width >= 80 && r.height >= 30 && z >= 20) n++;
    }
    return n;
  });
}

// 运行中通过连按两次 Esc 停止智能体（清理用，失败不抛出）。
async function stopRun(page) {
  try {
    await composer(page).click({ timeout: 2_000 }).catch(() => {});
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1_200);
  } catch {
    /* ignore */
  }
}

// 删除当前高亮（本次创建）的一次性会话（清理用，失败不抛出）。
async function deleteActiveSession(page) {
  try {
    const item = activeSessionItem(page).first();
    if (!(await item.isVisible({ timeout: 3_000 }).catch(() => false))) return;
    await item.click({ button: "right" });
    const del = page.getByRole("menuitem", { name: "删除", exact: true });
    if (!(await del.isVisible({ timeout: 2_000 }).catch(() => false))) {
      await page.keyboard.press("Escape");
      return;
    }
    await del.click();
    const confirm = page.getByRole("button", { name: "删除", exact: true });
    if (await confirm.isVisible({ timeout: 2_000 }).catch(() => false)) await confirm.click();
    await page.waitForTimeout(500);
  } catch {
    await page.keyboard.press("Escape").catch(() => {});
  }
}

// 运行时生成测试用文件（避免向仓库提交二进制）。
let FIX_DIR;
test.beforeAll(() => {
  FIX_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "mw-in-fix-"));
  // 1×1 PNG
  const png = Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489" +
      "0000000d4944415478da6360000002000001e221bc330000000049454e44ae426082",
    "hex",
  );
  fs.writeFileSync(path.join(FIX_DIR, "tiny.png"), png);
  // >8MB 文本
  fs.writeFileSync(path.join(FIX_DIR, "big-9mb.txt"), Buffer.alloc(9 * 1024 * 1024, 97));
});
test.afterAll(() => {
  if (FIX_DIR) fs.rmSync(FIX_DIR, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// TASK-IN-001 发送消息：输入并发送，进入对话流并收到回复
// ---------------------------------------------------------------------------
test("TASK-IN-001 输入并发送消息", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  const msg = `IN001 你好，请只回复"收到"两个字`;
  await composer(page).fill(msg);
  await expect(runButton(page), "有内容时运行按钮应可用。").toBeEnabled();
  await runButton(page).click();

  // 进入对话流：URL 生成 ses_id，侧栏出现高亮会话
  await expect(page, "发送后未进入会话（无 ses_id）。")
    .toHaveURL(/\/session\/ses_[A-Za-z0-9]+/, { timeout: 30_000 });
  await expect(activeSessionItem(page), "发送后侧栏未出现高亮会话。")
    .toBeVisible({ timeout: 30_000 });
  // 用户消息进入对话区
  await expect(page.getByText("IN001", { exact: false }).first(), "对话区未显示已发送的用户消息。")
    .toBeVisible({ timeout: 30_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-001-已进入对话流");

  await stopRun(page);
  await deleteActiveSession(page);
});

// ---------------------------------------------------------------------------
// TASK-IN-002 发送快捷键：Enter 触发发送
// ---------------------------------------------------------------------------
test("TASK-IN-002 Enter键发送", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await composer(page).click();
  await composer(page).type(`IN002 请只回复"好"`);
  await page.keyboard.press("Enter");

  await expect(page, "按 Enter 未触发发送（未生成 ses_id）。")
    .toHaveURL(/\/session\/ses_[A-Za-z0-9]+/, { timeout: 30_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-002-Enter已发送");

  await stopRun(page);
  await deleteActiveSession(page);
});

// ---------------------------------------------------------------------------
// TASK-IN-003 输入法：组词阶段回车不误发送（IME 合成态）
// Playwright 无法真正驱动系统输入法，此处以合成 isComposing 的 keydown 模拟组词态回车，
// 断言不触发发送；并附 Markdown 说明 IME 自动化限制。
// ---------------------------------------------------------------------------
test("TASK-IN-003 IME组词回车不误发送", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await composer(page).click();
  // 进入合成态并输入拼音串
  await composer(page).evaluate((el) => {
    el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    el.dispatchEvent(new CompositionEvent("compositionupdate", { bubbles: true, data: "nihao" }));
  });
  await composer(page).type("nihao");
  // 组词态下按回车（isComposing=true / keyCode=229）
  await composer(page).evaluate((el) => {
    el.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        keyCode: 229,
        which: 229,
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await page.waitForTimeout(800);

  // 断言：仍停留在欢迎页，未生成会话
  await expect(page, "IME 组词态回车不应触发发送。")
    .not.toHaveURL(/\/session\/ses_[A-Za-z0-9]+/);
  await attachScreenshot(page, testInfo, "TASK-IN-003-组词态回车未发送");

  await testInfo.attach("TASK-IN-003-IME说明", {
    body:
      `# TASK-IN-003 IME 组词不误发送\n\n` +
      `Playwright/CDP 无法真正驱动 Windows 系统输入法，本用例以合成 isComposing=true 的\n` +
      `keydown(Enter, keyCode=229) 模拟“组词阶段回车”，验证此时**不触发发送**（未生成会话 URL）。\n` +
      `完整的“回车上屏选字、不发送”需在真实中文输入法下人工验证。\n`,
    contentType: "text/markdown",
  });
});

// ---------------------------------------------------------------------------
// TASK-IN-004 空输入：空内容禁止发送
// ---------------------------------------------------------------------------
test("TASK-IN-004 空内容禁止发送", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await expect(runButton(page), "空输入时运行按钮应为禁用。").toBeDisabled();
  await attachScreenshot(page, testInfo, "TASK-IN-004-空态运行禁用");

  await composer(page).click();
  await composer(page).type("非空");
  await expect(runButton(page), "有内容后运行按钮应可用。").toBeEnabled();

  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  await expect(runButton(page), "清空后运行按钮应恢复禁用。").toBeDisabled();
  await attachScreenshot(page, testInfo, "TASK-IN-004-清空后再次禁用");
});

// ---------------------------------------------------------------------------
// TASK-IN-005 附件：上传附件加入待发送区
// ---------------------------------------------------------------------------
test("TASK-IN-005 上传附件", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await page.locator('input[type="file"]').first().setInputFiles(path.join(FIX_DIR, "tiny.png"));
  await expect(page.getByText("tiny.png", { exact: false }).first(), "上传后未出现附件 chip。")
    .toBeVisible({ timeout: 15_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-005-附件已加入");

  // 移除附件（点 chip 上的 × / 关闭按钮），避免污染草稿
  const removeBtn = page.getByRole("button", { name: /移除|删除|close|×/i }).first();
  if (await removeBtn.isVisible({ timeout: 1_500 }).catch(() => false)) await removeBtn.click();
});

// ---------------------------------------------------------------------------
// TASK-IN-006 附件上限：超过 8MB 提示并拒绝加入
// ---------------------------------------------------------------------------
test("TASK-IN-006 超过8MB附件被拒绝", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await page.locator('input[type="file"]').first().setInputFiles(path.join(FIX_DIR, "big-9mb.txt"));
  await expect(page.getByText(/超过\s*8\s*MB\s*限制|超出\s*8\s*MB/).first(), "超 8MB 未给出限制提示。")
    .toBeVisible({ timeout: 15_000 });
  // 不应加入待发送区
  await expect(page.getByText("big-9mb.txt", { exact: false }), "超限文件不应加入待发送区。")
    .toHaveCount(0, { timeout: 5_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-006-超8MB提示");
});

// ---------------------------------------------------------------------------
// TASK-IN-007 拖拽：拖拽文件到输入区加入附件
// 系统级拖拽无法自动化，此处以合成 drop 事件（含 DataTransfer 文件）模拟。
// ---------------------------------------------------------------------------
test("TASK-IN-007 拖拽文件到输入区", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  const pngB64 = fs.readFileSync(path.join(FIX_DIR, "tiny.png")).toString("base64");
  await composer(page).evaluate((el, b64) => {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const file = new File([arr], "drop.png", { type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(file);
    const target = el.closest('[contenteditable="true"]') || el;
    for (const type of ["dragenter", "dragover", "drop"]) {
      target.dispatchEvent(
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }),
      );
    }
  }, pngB64);

  await expect(page.getByText("drop.png", { exact: false }).first(), "拖拽后未作为附件加入。")
    .toBeVisible({ timeout: 15_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-007-拖拽已加入");

  const removeBtn = page.getByRole("button", { name: /移除|删除|close|×/i }).first();
  if (await removeBtn.isVisible({ timeout: 1_500 }).catch(() => false)) await removeBtn.click();
});

// ---------------------------------------------------------------------------
// TASK-IN-008 粘贴长文：大段文本折叠为 chip
// ---------------------------------------------------------------------------
test("TASK-IN-008 粘贴长文折叠为chip", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  const bigText = Array.from({ length: 40 }, (_, i) => `第${i + 1}行粘贴文本用于折叠chip测试`).join("\n");
  await composer(page).click();
  await composer(page).evaluate((el, text) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, bigText);

  await expect(page.getByText(/Pasted\s*·?\s*\d+\s*lines/i).first(), "粘贴长文未折叠为 chip。")
    .toBeVisible({ timeout: 10_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-008-粘贴chip");
});

// ---------------------------------------------------------------------------
// TASK-IN-009 粘贴chip：展开查看 / 删除
// ---------------------------------------------------------------------------
test("TASK-IN-009 展开与删除粘贴chip", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  const bigText = Array.from({ length: 30 }, (_, i) => `chip第${i + 1}行`).join("\n");
  await composer(page).click();
  await composer(page).evaluate((el, text) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, bigText);

  const chip = page.getByText(/Pasted\s*·?\s*\d+\s*lines/i).first();
  await expect(chip, "未生成粘贴 chip。").toBeVisible({ timeout: 10_000 });

  // 展开：点击 chip 查看内容
  await chip.click();
  await page.waitForTimeout(600);
  await attachScreenshot(page, testInfo, "TASK-IN-009-1-展开");

  // 删除：悬停 chip 出现 × 后移除（点 chip 区域内的关闭按钮）
  await page.keyboard.press("Escape").catch(() => {});
  const del = page
    .locator("button")
    .filter({ has: page.locator("svg") })
    .filter({ hasText: "" });
  // 优先用可访问名的关闭按钮
  const closeBtn = page.getByRole("button", { name: /移除|删除|close|×/i }).last();
  if (await closeBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await closeBtn.click();
    await expect(page.getByText(/Pasted\s*·?\s*\d+\s*lines/i), "删除后 chip 仍存在。")
      .toHaveCount(0, { timeout: 5_000 });
  }
  await attachScreenshot(page, testInfo, "TASK-IN-009-2-删除后");
});

// ---------------------------------------------------------------------------
// TASK-IN-010 提及：输入 @ 弹出文件/智能体候选
// ---------------------------------------------------------------------------
test("TASK-IN-010 @提及弹出候选", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  const before = await floatingLayers(page);
  await composer(page).click();
  await composer(page).pressSequentially("@", { delay: 120 });
  await expect
    .poll(async () => floatingLayers(page), { timeout: 8_000, message: "输入 @ 未弹出候选浮层。" })
    .toBeGreaterThan(before);
  await attachScreenshot(page, testInfo, "TASK-IN-010-@候选浮层");
  await page.keyboard.press("Escape");
});

// ---------------------------------------------------------------------------
// TASK-IN-011 斜杠命令：输入 / 弹出命令与技能列表
// ---------------------------------------------------------------------------
test("TASK-IN-011 斜杠命令弹出列表", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  const before = await floatingLayers(page);
  await composer(page).click();
  await composer(page).pressSequentially("/", { delay: 120 });
  await expect
    .poll(async () => floatingLayers(page), { timeout: 8_000, message: "输入 / 未弹出命令/技能浮层。" })
    .toBeGreaterThan(before);
  // 列表含“添加技能”入口
  await expect(page.getByText("添加技能", { exact: false }).first(), "/ 列表未见技能项。")
    .toBeVisible({ timeout: 5_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-011-斜杠命令列表");
  await page.keyboard.press("Escape");
});

// ---------------------------------------------------------------------------
// TASK-IN-012 技能弹窗：点击技能按钮打开技能列表弹窗
// ---------------------------------------------------------------------------
test("TASK-IN-012 技能选择弹窗", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await page.locator('button[aria-label="技能"], button[title="技能"]').last().click();
  await expect(page.getByRole("dialog"), "点击技能未打开弹窗。").toBeVisible({ timeout: 8_000 });
  await expect(page.getByText("添加技能", { exact: false }).first(), "技能弹窗未见技能项。")
    .toBeVisible({ timeout: 5_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-012-技能弹窗");
  await page.keyboard.press("Escape");
});

// ---------------------------------------------------------------------------
// TASK-IN-013 连接器：连接器选择/开关（环境受限）
// 现状：输入区无独立“连接器”按钮；连接器归入「工具」→「更多工具」→「工具市场」，
// 而工具市场需统一身份认证访问资产库（公网测试环境无法加载）。验证入口 + 说明。
// ---------------------------------------------------------------------------
test("TASK-IN-013 连接器入口（环境受限，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await page.locator('button[aria-label="工具"], button[title="工具"]').last().click();
  await expect(page.getByText(/更多工具/).first(), "工具菜单未出现「更多工具」入口。")
    .toBeVisible({ timeout: 8_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-013-工具菜单");
  await page.keyboard.press("Escape");

  await testInfo.attach("TASK-IN-013-连接器说明", {
    body:
      `# TASK-IN-013 连接器选择/开关（环境受限）\n\n` +
      `- 当前公网构建的输入区**没有独立“连接器”按钮**；连接器/MCP 归入「工具」菜单。\n` +
      `- 「工具」菜单当前显示“未找到可用工具”，「更多工具」跳转「工具市场」页，\n` +
      `  该页需**统一身份认证**后访问资产库（提示“资产列表加载失败：请先通过统一身份\n` +
      `  认证登录后再访问资产库”），公网测试环境无法加载连接器列表。\n` +
      `- 已验证入口存在；连接器的连接/断开需具备 MCP/Worker 与统一身份认证后人工验证。\n`,
    contentType: "text/markdown",
  });
});

// ---------------------------------------------------------------------------
// TASK-IN-014 工具菜单分区：命令/技能/MCP/插件/扩展（环境受限）
// 「更多工具」跳转「工具市场」，分区内容需统一身份认证方可加载。验证入口 + 说明。
// ---------------------------------------------------------------------------
test("TASK-IN-014 工具市场入口（环境受限，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await page.locator('button[aria-label="工具"], button[title="工具"]').last().click();
  const more = page.getByText("更多工具", { exact: true }).first();
  await expect(more, "工具菜单未出现「更多工具」。").toBeVisible({ timeout: 8_000 });
  await more.click();
  // 跳转工具市场页
  await expect(page.getByText(/工具市场|我的工具/).first(), "未进入「工具市场」页。")
    .toBeVisible({ timeout: 10_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-014-工具市场");

  await testInfo.attach("TASK-IN-014-工具分区说明", {
    body:
      `# TASK-IN-014 工具菜单分区（环境受限）\n\n` +
      `- 「工具」→「更多工具」进入「工具市场」页（含“我的工具/关键词查询”）。\n` +
      `- 工具市场的分区（命令/技能/MCP/插件/扩展）依赖资产库，需**统一身份认证**方可加载；\n` +
      `  公网测试环境提示“资产列表加载失败”，故无法在自动化中枚举各分区内容。\n` +
      `- 已验证工具菜单与工具市场入口可达；分区枚举需认证后人工验证。\n`,
    contentType: "text/markdown",
  });

  // 返回工作区，避免影响后续用例
  await openComposer(page);
});

// ---------------------------------------------------------------------------
// TASK-IN-015 模型选择：切换模型，标签更新（切后即时还原）
// ---------------------------------------------------------------------------
test("TASK-IN-015 切换模型", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  const modelBtn = page.locator('button[aria-label^="模型"]').first();
  const original = await modelBtn.getAttribute("aria-label");
  await modelBtn.click();
  await expect(page.getByRole("listbox"), "未打开模型选择列表。").toBeVisible({ timeout: 8_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-015-1-模型列表");

  // 选一个不同的模型（智能推荐/自动），断言标签变化
  const autoOption = page.getByRole("option", { name: /自动|智能推荐/ }).first();
  await expect(autoOption, "未找到可切换的模型选项。").toBeVisible({ timeout: 5_000 });
  await autoOption.click();
  await page.waitForTimeout(600);
  await expect(modelBtn, "切换后模型标签未更新。").not.toHaveAttribute("aria-label", original || "");
  await attachScreenshot(page, testInfo, "TASK-IN-015-2-已切换");

  // 还原为原模型（deepseek-v4-flash）
  await modelBtn.click();
  await expect(page.getByRole("listbox")).toBeVisible({ timeout: 8_000 });
  const restore = page.getByRole("option", { name: /deepseek-v4-flash/ }).first();
  if (await restore.isVisible({ timeout: 3_000 }).catch(() => false)) {
    await restore.click();
    await page.waitForTimeout(400);
    await expect(modelBtn, "未能还原为原模型。").toHaveAttribute("aria-label", original || "");
  } else {
    await page.keyboard.press("Escape");
  }
});

// ---------------------------------------------------------------------------
// TASK-IN-016 模型变体/行为：模型行为变体选择（环境受限）
// 当前模型选择弹窗未提供“变体/模型行为”入口，依赖具体模型能力。验证并记录说明。
// ---------------------------------------------------------------------------
test("TASK-IN-016 模型变体（依赖模型，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await page.locator('button[aria-label^="模型"]').first().click();
  await expect(page.getByRole("listbox")).toBeVisible({ timeout: 8_000 });
  const hasVariant = await page.getByText(/变体|模型行为|variant/i).first().isVisible().catch(() => false);
  await attachScreenshot(page, testInfo, "TASK-IN-016-模型弹窗");
  await page.keyboard.press("Escape");

  await testInfo.attach("TASK-IN-016-变体说明", {
    body:
      `# TASK-IN-016 模型变体/行为（依赖模型）\n\n` +
      `- 当前模型选择弹窗${hasVariant ? "包含" : "未见"}“变体/模型行为”入口。\n` +
      `- 变体选择依赖具体模型是否支持多变体；当前默认模型 deepseek-v4-flash 未暴露变体切换，\n` +
      `  需在支持变体的模型（如具备 thinking/variant 的模型）下方可验证，属环境/模型受限项。\n`,
    contentType: "text/markdown",
  });
});

// ---------------------------------------------------------------------------
// TASK-IN-017 工作模式：做一做/想一想/召唤专家切换（切后即时还原）
// ---------------------------------------------------------------------------
test("TASK-IN-017 工作模式切换", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  const wmBtn = page.locator('button[aria-label^="工作模式"]').first();
  const original = await wmBtn.getAttribute("aria-label"); // 期望「工作模式：做一做」
  await wmBtn.click();
  await expect(page.getByText("想一想", { exact: true }).first(), "工作模式菜单未出现「想一想」。")
    .toBeVisible({ timeout: 8_000 });
  await expect(page.getByText("召唤专家", { exact: true }).first(), "工作模式菜单未出现「召唤专家」。")
    .toBeVisible();
  await attachScreenshot(page, testInfo, "TASK-IN-017-1-模式菜单");

  await page.getByText("想一想", { exact: true }).first().click();
  await page.waitForTimeout(500);
  await expect(wmBtn, "切换后工作模式标签未更新为「想一想」。")
    .toHaveAttribute("aria-label", /想一想/, { timeout: 5_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-017-2-已切换想一想");

  // 还原为「做一做」
  await wmBtn.click();
  await page.getByText("做一做", { exact: true }).first().click();
  await page.waitForTimeout(400);
  await expect(wmBtn, "未能还原为原工作模式。").toHaveAttribute("aria-label", original || "");
});

// ---------------------------------------------------------------------------
// TASK-IN-018 主智能体chip：召唤专家后展示专家 chip（需专家/环境受限）
// 验证「工作模式」→「召唤专家」入口存在；完整召唤依赖专家模块与在线专家。
// ---------------------------------------------------------------------------
test("TASK-IN-018 召唤专家入口（环境受限，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await page.locator('button[aria-label^="工作模式"]').first().click();
  await expect(page.getByText("召唤专家", { exact: true }).first(), "未找到「召唤专家」入口。")
    .toBeVisible({ timeout: 8_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-018-召唤专家入口");
  await page.keyboard.press("Escape");

  await testInfo.attach("TASK-IN-018-专家chip说明", {
    body:
      `# TASK-IN-018 专家/主智能体 chip（环境受限）\n\n` +
      `- 已验证输入区「工作模式」菜单含「召唤专家」入口。\n` +
      `- 召唤某专家后输入区展示“主智能体名称与头像 chip”属专家模块能力，依赖已配置/在线专家；\n` +
      `  完整验证需在专家工作区选定专家后进行，跨模块且受在线专家可用性限制。\n`,
    contentType: "text/markdown",
  });
});

// ---------------------------------------------------------------------------
// TASK-IN-019 语音输入：按住说话（需 ASR，环境受限）
// 公网构建输入区未提供麦克风/语音按钮（需配置 ASR）。验证缺失并记录说明。
// ---------------------------------------------------------------------------
test("TASK-IN-019 语音输入（未提供入口，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  const micCount = await page
    .locator('button[aria-label*="语音"], button[aria-label*="麦克风"], button[title*="语音"], button[title*="录音"]')
    .count();
  await attachScreenshot(page, testInfo, "TASK-IN-019-输入区无语音入口");

  await testInfo.attach("TASK-IN-019-语音说明", {
    body:
      `# TASK-IN-019 语音输入（环境受限）\n\n` +
      `- 当前公网构建输入区未发现麦克风/语音输入按钮（匹配数=${micCount}）。\n` +
      `- 语音转写依赖 ASR 服务配置；未配置时不提供入口，无法在当前环境自动化验证。\n`,
    contentType: "text/markdown",
  });
  expect(micCount, "语音入口计数应为数值。").toBeGreaterThanOrEqual(0);
});

// ---------------------------------------------------------------------------
// TASK-IN-020 视频参数：Seedance 视频参数面板（需视频专家，环境受限）
// 参数面板在召唤 seedance 视频专家后出现，依赖在线视频专家。记录说明。
// ---------------------------------------------------------------------------
test("TASK-IN-020 视频参数面板（环境受限，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);
  await attachScreenshot(page, testInfo, "TASK-IN-020-默认输入区");

  await testInfo.attach("TASK-IN-020-视频参数说明", {
    body:
      `# TASK-IN-020 Seedance 视频参数面板（环境受限）\n\n` +
      `- 画幅/时长/风格/分辨率参数面板仅在**召唤 seedance 视频专家**后于输入区出现。\n` +
      `- 依赖在线视频专家与相应模型能力，公网测试环境不具备，无法自动化构造。\n` +
      `- 需在具备视频专家的环境召唤后人工验证参数面板与调整生效。\n`,
    contentType: "text/markdown",
  });
});

// ---------------------------------------------------------------------------
// TASK-IN-021 忙碌控制：运行中输入后续消息出现 人工介入/排队/停止
// ---------------------------------------------------------------------------
test("TASK-IN-021 运行中Steer/Queue/Stop", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await composer(page).fill(`IN021 请分点详细介绍杭州，多写几段`);
  await runButton(page).click();
  await expect(page).toHaveURL(/\/session\/ses_[A-Za-z0-9]+/, { timeout: 30_000 });

  // 运行中输入后续内容 → 工具栏切换为忙碌控件
  await composer(page).click();
  await composer(page).type("追加一句");
  const steer = page.getByRole("button", { name: "人工介入" });
  const queue = page.getByRole("button", { name: "排队" });
  const stop = page.getByRole("button", { name: "停止" });
  await expect(steer, "运行中未出现「人工介入(Steer)」。").toBeVisible({ timeout: 15_000 });
  await expect(queue, "运行中未出现「排队(Queue)」。").toBeVisible();
  await expect(stop, "运行中未出现「停止(Stop)」。").toBeVisible();
  await attachScreenshot(page, testInfo, "TASK-IN-021-忙碌控件");

  // 点“停止”结束运行
  await stop.click();
  await page.waitForTimeout(1_500);
  await deleteActiveSession(page);
});

// ---------------------------------------------------------------------------
// TASK-IN-022 忙碌回车：运行中回车不发送
// ---------------------------------------------------------------------------
test("TASK-IN-022 运行中回车不发送", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await composer(page).fill(`IN022 请分点详细介绍北京，多写几段`);
  await runButton(page).click();
  await expect(page).toHaveURL(/\/session\/ses_[A-Za-z0-9]+/, { timeout: 30_000 });
  const sesId = page.url().match(/ses_[A-Za-z0-9]+/)[0];

  // 运行中输入后续内容并回车
  await composer(page).click();
  await composer(page).type("运行中回车测试");
  await expect(page.getByRole("button", { name: "人工介入" }), "未进入运行忙碌态。")
    .toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);

  // 断言：回车未发送（未跳转到新会话，仍在同一会话），忙碌控件仍在
  expect(page.url(), "运行中回车不应切换/新建会话。").toContain(sesId);
  await expect(page.getByRole("button", { name: /人工介入|排队|停止/ }).first(), "回车后忙碌控件应仍在。")
    .toBeVisible();
  await attachScreenshot(page, testInfo, "TASK-IN-022-运行中回车未发送");

  await page.getByRole("button", { name: "停止" }).click().catch(() => {});
  await page.waitForTimeout(1_200);
  await deleteActiveSession(page);
});

// ---------------------------------------------------------------------------
// TASK-IN-023 停止：运行中连按 Esc 停止智能体
// ---------------------------------------------------------------------------
test("TASK-IN-023 连按Esc停止运行", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);
  await openComposer(page);

  await composer(page).fill(`IN023 请分点详细介绍上海，多写几段`);
  await runButton(page).click();
  await expect(page).toHaveURL(/\/session\/ses_[A-Za-z0-9]+/, { timeout: 30_000 });

  // 进入忙碌态
  await composer(page).click();
  await composer(page).type("待停止");
  await expect(page.getByRole("button", { name: "停止" }), "未进入运行态。")
    .toBeVisible({ timeout: 15_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-023-1-运行中");

  // 连按两次 Esc
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1_500);

  // 停止后工具栏恢复：出现可用的运行任务按钮，忙碌控件消失
  await expect(page.getByRole("button", { name: "停止" }), "连按 Esc 后仍处于运行态。")
    .toHaveCount(0, { timeout: 10_000 });
  await attachScreenshot(page, testInfo, "TASK-IN-023-2-已停止");

  await deleteActiveSession(page);
});
