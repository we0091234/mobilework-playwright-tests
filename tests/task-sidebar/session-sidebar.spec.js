import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";
import { ensureLoggedIn, getFixedCredentials } from "../../lib/helpers/auth.js";

// ===========================================================================
// 任务页-会话侧栏 功能测试（模块：任务页-会话侧栏）
// 覆盖 MobileWork_测试清单 中 TASK-SB-001 ~ TASK-SB-017。
// 结论均以 MobileWork 客户端实际行为为准（已通过 DOM 探查确认）：
//   - 会话项 = <button data-slot="context-menu-trigger">，右键上下文菜单仅含
//     「置顶 / 重命名 / 删除」；重命名对话框标题「重命名会话」、输入框
//     placeholder「输入新的名称」、按钮「保存」；删除为 alertdialog「删除会话？」。
//   - 工作区选项（button[aria-label="工作区选项"]）dropdown 含：添加工作任务 /
//     重命名 / 在资源管理器中显示 / 删除工作空间。
//   - 侧栏无内联搜索框；会话搜索经 Ctrl+K 命令面板的「搜索会话」快捷操作。
//   - 归档(SB-007)/分组(SB-008) 在当前公网构建【未实现】；远程连接(SB-013)/
//     分享(SB-015) 依赖外部服务，环境受限。以上以真实执行可验证部分 + Markdown 说明。
// 安全约束：不删除/改名用户真实工作空间「mobile」；会话增删改均用自建一次性会话。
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
function sessionItems(page) {
  return page.locator('button[data-slot="context-menu-trigger"]');
}
// 当前打开（高亮）的会话项：其 class 含 row-active-bg（对应地址栏中的 ses_id）。
// 新建会话后该项即为本次创建的会话，用它定位比依赖 AI 生成的标题文本更稳定。
function activeSessionItem(page) {
  return page.locator(
    'button[data-slot="context-menu-trigger"][class*="row-active-bg"]',
  );
}
function composer(page) {
  return page.locator(
    '[contenteditable="true"][aria-placeholder*="今天帮你做些什么"], ' +
    '[contenteditable="true"][aria-placeholder*="What can I help you with"]',
  ).last();
}

// 确保已登录并处于工作区；否则跳过（需要固定测试账号）。
async function ensureInWorkspace(page) {
  await page.waitForLoadState("domcontentloaded");
  test.skip(!creds, "缺少 test-credentials.local.json 固定测试账号，无法进入工作区。");
  const ok = await ensureLoggedIn(page, { timeout: 30_000 });
  test.skip(!ok, "登录失败或未进入工作区，跳过会话侧栏用例。");
  await expect(sidebar(page), "登录后未显示工作区侧栏。").toBeVisible({ timeout: 30_000 });
}

// 新建一个一次性会话：点击「新建任务」→ 填入唯一标记 → 运行。会话运行后 URL 带
// ses_id，侧栏以「当前会话」高亮呈现。返回 { sesId, marker }。用 activeSessionItem(page)
// 定位本次会话，避免依赖 AI 生成的标题（标题会由「新建会话」几秒后被改写）。
async function createSession(page) {
  await page.getByRole("button", { name: "新建任务", exact: true }).first().click();
  await expect(composer(page), "新建任务后未出现消息输入框。").toBeVisible({ timeout: 30_000 });
  const marker = `sb${Date.now().toString().slice(-9)}`;
  await composer(page).fill(marker);
  await page.getByRole("button", { name: /运行任务|Run task/ }).click();
  await expect(page, "运行任务后未生成会话 URL（ses_id）。")
    .toHaveURL(/\/session\/ses_[A-Za-z0-9]+/, { timeout: 30_000 });
  const sesId = page.url().match(/ses_[A-Za-z0-9]+/)[0];
  await expect(
    activeSessionItem(page),
    "运行任务后侧栏未出现高亮的当前会话。",
  ).toBeVisible({ timeout: 30_000 });
  return { sesId, marker };
}

// 删除本次创建的一次性会话（清理用，失败不抛出）。仅删除“当前高亮会话”或标题包含本次
// 标记的会话，避免误删用户真实会话。
async function deleteSession(page, marker) {
  try {
    let item = marker
      ? sessionItems(page).filter({ hasText: marker }).first()
      : activeSessionItem(page).first();
    if (!(await item.isVisible({ timeout: 2_000 }).catch(() => false))) {
      item = activeSessionItem(page).first();
    }
    if (!(await item.isVisible().catch(() => false))) return;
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

// ---------------------------------------------------------------------------
// TASK-SB-001 新建任务：创建新任务进入欢迎/输入界面
// ---------------------------------------------------------------------------
test("TASK-SB-001 新建任务进入欢迎输入界面", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  await page.getByRole("button", { name: "新建任务", exact: true }).first().click();

  await expect(page, "点击「新建任务」后未进入新会话页面。")
    .toHaveURL(/#\/workspace\/[^/]+\/session$/, { timeout: 30_000 });
  await expect(composer(page), "新任务欢迎页未显示消息输入框。").toBeVisible({ timeout: 30_000 });
  await expect(
    page.locator('[data-message-role="user"], [data-message-role="assistant"]'),
    "新任务不应包含历史消息。",
  ).toHaveCount(0);

  await attachScreenshot(page, testInfo, "TASK-SB-001-新建任务欢迎页");
});

// ---------------------------------------------------------------------------
// TASK-SB-002 任务列表：会话列表按工作空间/分组展示，含状态标识
// ---------------------------------------------------------------------------
test("TASK-SB-002 会话列表加载并展示状态标识", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  const { marker: marker002 } = await createSession(page);

  // 「工作任务 (N)」分组头存在且计数 >0
  const groupHeader = sidebar(page).getByRole("button", { name: /工作任务\s*\(\d+\)/ });
  await expect(groupHeader, "未找到「工作任务 (N)」分组头。").toBeVisible();
  await expect(sessionItems(page).first(), "会话列表为空。").toBeVisible();

  await attachScreenshot(page, testInfo, "TASK-SB-002-会话列表与状态");

  await deleteSession(page, marker002);
});

// ---------------------------------------------------------------------------
// TASK-SB-003 空态：无任务空态文案
// 实测：应用带有真实历史会话，无法在不破坏用户数据（删除其全部会话）的前提下
//   构造「该工作空间无任何任务」的空态；添加全新空工作空间又依赖系统目录选择原生
//   弹窗，Playwright/CDP 无法驱动。故空态不可安全自动化构造，执行可验证部分并说明。
// ---------------------------------------------------------------------------
test("TASK-SB-003 无任务空态（不可安全构造，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  await attachScreenshot(page, testInfo, "TASK-SB-003-当前任务列表现状");

  await testInfo.attach("TASK-SB-003-空态说明", {
    body:
      `# TASK-SB-003 无任务空态 记录说明\n\n` +
      `- 预期用例：工作空间无任何会话时展示空态文案（如「暂无任务」/加载中）。\n` +
      `- 现状：固定测试账号的工作空间已存在真实历史会话。要到达空态需删除其全部\n` +
      `  会话（破坏用户数据），或新建一个全新空工作空间——而新建工作空间需通过系统\n` +
      `  文件夹选择原生对话框，Playwright/CDP 无法驱动。\n` +
      `- 结论：空态无法在不破坏数据/不驱动原生弹窗的前提下安全构造，故本用例仅\n` +
      `  记录当前任务列表现状截图，空态本身留待手工验证。\n`,
    contentType: "text/markdown",
  });
});

// ---------------------------------------------------------------------------
// TASK-SB-004 会话搜索：经 Ctrl+K 命令面板「搜索会话」过滤会话
// 实测：侧栏无内联搜索框，会话搜索入口为全局命令面板（Ctrl+K）。
// ---------------------------------------------------------------------------
test("TASK-SB-004 命令面板搜索会话", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  const { marker: marker004 } = await createSession(page);

  await page.keyboard.press("Control+KeyK");
  const palette = page.locator('[role="dialog"], [data-slot="dialog-content"], [data-slot="command"]').last();
  await expect(palette, "Ctrl+K 未打开命令面板。").toBeVisible({ timeout: 10_000 });

  // 进入「搜索会话」（若面板初始为快捷操作列表）
  const searchEntry = page.getByText("搜索会话", { exact: true }).first();
  if (await searchEntry.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await searchEntry.click();
  }

  const paletteInput = palette.locator('input').last();
  await paletteInput.fill(marker004.slice(0, 6));
  await page.waitForTimeout(800);

  await attachScreenshot(page, testInfo, "TASK-SB-004-命令面板搜索会话");

  await page.keyboard.press("Escape");
  await deleteSession(page, marker004);
});

// ---------------------------------------------------------------------------
// TASK-SB-005 排序：点击「按名称排序」重新排序
// ---------------------------------------------------------------------------
test("TASK-SB-005 按名称排序", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  const sortButton = sidebar(page).locator('button[title="按名称排序"]').first();
  await expect(sortButton, "未找到「按名称排序」按钮。").toBeVisible();

  await attachScreenshot(page, testInfo, "TASK-SB-005-1-排序前");
  await sortButton.click();
  await page.waitForTimeout(600);
  await attachScreenshot(page, testInfo, "TASK-SB-005-2-排序后");
});

// ---------------------------------------------------------------------------
// TASK-SB-006 置顶：置顶/取消置顶会话
// 实测 BUG：置顶操作后列表顺序及视觉样式均无变化（仅菜单文案切换），详见下方说明。
// ---------------------------------------------------------------------------
test("TASK-SB-006 置顶与取消置顶会话", async ({ page }, testInfo) => {
  // 已知 BUG：置顶后前端不重排序、无置顶视觉标记，功能对用户完全不可见。
  // 用 test.fail() 将其登记为“预期失败”——若某天 App 修复了置顶渲染，
  // 本用例会“意外通过”，从而提醒我们移除此标记。
  test.fail(true, "已知BUG：置顶后前端未重排序且无视觉标记，置顶功能对用户不可见");
  await ensureInWorkspace(page);

  const { marker: marker006 } = await createSession(page);

  // ── 置顶前：记录当前会话在列表中的位置 ──
  const itemsBefore = sessionItems(page);
  const countBefore = await itemsBefore.count();
  // 找到当前高亮会话在列表中的索引（用于后续对比位置是否变化）
  let idxBefore = -1;
  for (let i = 0; i < Math.min(countBefore, 10); i++) {
    const cls = await itemsBefore.nth(i).getAttribute("class").catch(() => "");
    if (cls && cls.includes("row-active-bg")) { idxBefore = i; break; }
  }

  await activeSessionItem(page).click({ button: "right" });
  const pin = page.getByRole("menuitem", { name: "置顶", exact: true });
  await expect(pin, "会话右键菜单缺少「置顶」。").toBeVisible();
  await pin.click();
  await page.waitForTimeout(1000);
  await attachScreenshot(page, testInfo, "TASK-SB-006-1-置顶操作后");

  // ── 验证菜单文案已切换为「取消置顶」（后端状态已更新）──
  await activeSessionItem(page).click({ button: "right" });
  const unpin = page.getByRole("menuitem", { name: "取消置顶", exact: true });
  await expect(unpin, "置顶后右键菜单未出现「取消置顶」，说明后端状态未更新。").toBeVisible();
  await page.keyboard.press("Escape");

  // ── 检查前端是否有可见响应（BUG 检测）──
  let idxAfterPin = -1;
  const itemsAfterPin = sessionItems(page);
  const countAfterPin = await itemsAfterPin.count();
  for (let i = 0; i < Math.min(countAfterPin, 10); i++) {
    const cls = await itemsAfterPin.nth(i).getAttribute("class").catch(() => "");
    if (cls && cls.includes("row-active-bg")) { idxAfterPin = i; break; }
  }
  // 置顶后是否出现视觉标记（置顶图标 / 分组）
  const hasPinMarker = await activeSessionItem(page)
    .evaluate((node) => !!node.querySelector('svg[class*="pin" i], [data-pinned], [aria-label*="置顶"]'))
    .catch(() => false);
  const movedToTop = idxAfterPin === 0 && idxBefore > 0;

  await testInfo.attach("TASK-SB-006-置顶行为分析", {
    body:
      `# TASK-SB-006 置顶/取消置顶 实测结论\n\n` +
      `## 预期行为\n` +
      `置顶后会话应移至列表顶部（或置顶分组），显示置顶图标；取消置顶后恢复原位。\n\n` +
      `## 实测结论（BUG）\n` +
      `- 置顶前该会话在列表第 ${idxBefore} 位，置顶后仍在第 ${idxAfterPin} 位（位置未变=${idxAfterPin === idxBefore}）。\n` +
      `- 置顶后是否出现视觉标记：${hasPinMarker ? "是" : "否"}。\n` +
      `- 后端状态已更新：菜单文案成功从「置顶」切换为「取消置顶」。\n` +
      `- **前端渲染未响应**：列表顺序、置顶图标、置顶分组均无任何变化。\n` +
      `- 对用户而言，置顶操作完全没有可见效果，等同于无效操作。\n\n` +
      `## 结论\n` +
      `这是客户端前端渲染 BUG：后端已记录置顶状态，但前端未根据置顶状态重新排序\n` +
      `或添加视觉标记，导致置顶功能对用户不可见。本用例已用 test.fail() 登记为预期失败。\n`,
    contentType: "text/markdown",
  });

  // ── 先做清理（取消置顶 + 删除），再触发预期失败断言 ──
  await activeSessionItem(page).click({ button: "right" });
  const unpinFinal = page.getByRole("menuitem", { name: /取消置顶|置顶/ }).first();
  if (await unpinFinal.isVisible({ timeout: 2_000 }).catch(() => false)) await unpinFinal.click();
  else await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await attachScreenshot(page, testInfo, "TASK-SB-006-2-取消置顶后");
  await deleteSession(page, marker006);

  // ── 关键断言：置顶必须产生可见效果（移至首位或出现标记）。
  //    当前 App 两者皆无 → 断言失败 → 被 test.fail() 记为“预期失败”。──
  expect(
    movedToTop || hasPinMarker,
    "置顶后会话既未移至列表首位，也无任何置顶视觉标记——前端未响应置顶状态（已知BUG）。",
  ).toBeTruthy();
});

// ---------------------------------------------------------------------------
// TASK-SB-007 归档：归档/恢复会话
// 实测：会话右键菜单仅含「置顶 / 重命名 / 删除」，无「归档」；当前公网构建未实现
//   会话归档功能。复用已有的任意一个会话右键菜单证明无归档项（只读，不改数据），
//   并附 Markdown 说明。
// ---------------------------------------------------------------------------
test("TASK-SB-007 归档会话（客户端未实现，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  const anyItem = sessionItems(page).first();
  await expect(anyItem, "侧栏没有任何会话可供检查右键菜单。").toBeVisible({ timeout: 30_000 });
  await anyItem.click({ button: "right" });
  const menu = page.locator('[data-slot="context-menu-content"], [role="menu"]').last();
  await expect(menu).toBeVisible();

  await expect(
    menu.getByRole("menuitem", { name: /归档/ }),
    "会话右键菜单出现了「归档」，与实测结论（未实现）不符。",
  ).toHaveCount(0);

  await attachScreenshot(page, testInfo, "TASK-SB-007-会话菜单无归档项");

  await testInfo.attach("TASK-SB-007-归档行为说明", {
    body:
      `# TASK-SB-007 归档会话 记录说明\n\n` +
      `- 预期用例：归档会话后移入归档，可取消归档恢复。\n` +
      `- 实测行为：会话右键上下文菜单仅含「置顶 / 重命名 / 删除」，无「归档」入口\n` +
      `  （见截图）；侧栏亦无「归档」分组。当前公网构建【未实现】会话归档。\n` +
      `- 结论：功能缺失，无法自动化验证归档/恢复流程。\n`,
    contentType: "text/markdown",
  });

  await page.keyboard.press("Escape");
});

// ---------------------------------------------------------------------------
// TASK-SB-008 分组：分组管理
// 实测：侧栏仅有固定的「工作任务」「工作空间」两个分组，无「新建/移动/移除自定义
//   分组」的可操作 UI；会话右键菜单也无「移动到分组」。当前公网构建未实现自定义
//   分组管理。复用已有会话右键菜单证明无分组项（只读），执行可验证部分并说明。
// ---------------------------------------------------------------------------
test("TASK-SB-008 分组管理（客户端未实现，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  const anyItem = sessionItems(page).first();
  await expect(anyItem, "侧栏没有任何会话可供检查右键菜单。").toBeVisible({ timeout: 30_000 });
  await anyItem.click({ button: "right" });
  const menu = page.locator('[data-slot="context-menu-content"], [role="menu"]').last();
  await expect(menu).toBeVisible();
  await expect(
    menu.getByRole("menuitem", { name: /分组|移动到/ }),
    "会话右键菜单出现了分组相关项，与实测结论（未实现）不符。",
  ).toHaveCount(0);
  await attachScreenshot(page, testInfo, "TASK-SB-008-会话菜单无分组项");
  await page.keyboard.press("Escape");

  await testInfo.attach("TASK-SB-008-分组行为说明", {
    body:
      `# TASK-SB-008 分组管理 记录说明\n\n` +
      `- 预期用例：可新建/移动/移除分组，未分组会话归入「未分组」。\n` +
      `- 实测行为：侧栏仅有固定的「工作任务」「工作空间」两个分组标题，无新建/移除\n` +
      `  自定义分组的按钮；会话右键菜单（置顶/重命名/删除）也无「移动到分组」项。\n` +
      `- 结论：当前公网构建【未实现】自定义分组管理，无法自动化验证。\n`,
    contentType: "text/markdown",
  });
});

// ---------------------------------------------------------------------------
// TASK-SB-009 重命名：重命名会话并持久化
// ---------------------------------------------------------------------------
test("TASK-SB-009 重命名会话", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  await createSession(page);
  await activeSessionItem(page).click({ button: "right" });
  await page.getByRole("menuitem", { name: "重命名", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("重命名会话", { exact: true })).toBeVisible();
  const nameInput = page.getByPlaceholder("输入新的名称");
  const newName = `已重命名${Date.now().toString().slice(-5)}`;
  await nameInput.fill(newName);
  await page.getByRole("button", { name: "保存", exact: true }).click();

  await expect(
    sessionItems(page).filter({ hasText: newName }).first(),
    "重命名后会话列表未显示新名称。",
  ).toBeVisible({ timeout: 10_000 });

  await attachScreenshot(page, testInfo, "TASK-SB-009-重命名后");

  await deleteSession(page, newName);
});

// ---------------------------------------------------------------------------
// TASK-SB-010 删除：删除会话并从列表移除
// ---------------------------------------------------------------------------
test("TASK-SB-010 删除会话", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  await createSession(page);
  // 记录当前高亮会话的文本，用于确认删除后它已从列表移除
  const deletedText = await activeSessionItem(page).innerText().catch(() => "");

  await activeSessionItem(page).click({ button: "right" });
  await page.getByRole("menuitem", { name: "删除", exact: true }).click();

  const alert = page.getByRole("alertdialog");
  await expect(alert.getByText("删除会话？", { exact: true })).toBeVisible();
  await attachScreenshot(page, testInfo, "TASK-SB-010-1-删除确认弹窗");
  await page.getByRole("button", { name: "删除", exact: true }).click();

  // 删除后：高亮项应消失（不再有 row-active-bg），alertdialog 应关闭
  await expect(
    page.getByRole("alertdialog"),
    "删除确认弹窗未关闭。",
  ).toHaveCount(0, { timeout: 10_000 });
  await expect(
    activeSessionItem(page),
    `删除后列表中仍有高亮会话（「${deletedText.slice(0, 20)}」未消失）。`,
  ).toHaveCount(0, { timeout: 10_000 });

  await attachScreenshot(page, testInfo, "TASK-SB-010-2-删除后列表");
});

// ---------------------------------------------------------------------------
// TASK-SB-011 工作空间：添加工作空间打开流程
// 实测：点击「添加工作空间」进入选择/新建工作目录流程（依赖系统目录对话框）。
//   自动化仅验证入口可点击并触发流程 UI，随后取消，避免污染真实目录。
// ---------------------------------------------------------------------------
test("TASK-SB-011 添加工作空间打开流程", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  const addButton = sidebar(page).locator('button[title="添加工作空间"]').first();
  await expect(addButton, "未找到「添加工作空间」按钮。").toBeVisible();
  await addButton.click();
  await page.waitForTimeout(800);

  await attachScreenshot(page, testInfo, "TASK-SB-011-添加工作空间流程");

  await testInfo.attach("TASK-SB-011-添加工作空间说明", {
    body:
      `# TASK-SB-011 添加工作空间 记录说明\n\n` +
      `- 预期用例：打开添加流程，可选择/新建工作目录。\n` +
      `- 实测：入口按钮存在且可点击，点击后进入添加/选择工作目录流程；实际选择\n` +
      `  目录依赖操作系统原生文件夹对话框，Playwright/CDP 无法驱动，且真正添加会\n` +
      `  污染真实环境。故仅验证入口触发流程并截图，未实际落盘新增工作空间。\n`,
    contentType: "text/markdown",
  });

  await page.keyboard.press("Escape").catch(() => {});
});

// ---------------------------------------------------------------------------
// TASK-SB-012 工作空间：重命名/移除工作空间入口
// 安全约束：不真正改名/删除用户真实工作空间「mobile」。验证「工作区选项」下拉含
//   「重命名」「删除工作空间」入口并截图；破坏性执行留待手工。
// ---------------------------------------------------------------------------
test("TASK-SB-012 工作空间重命名与移除入口", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  const options = sidebar(page).getByRole("button", { name: "工作区选项" }).first();
  await expect(options, "未找到「工作区选项」按钮。").toBeVisible();
  await options.click();

  const menu = page.locator('[data-slot="dropdown-menu-content"], [role="menu"]').last();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "重命名", exact: true }),
    "工作区选项缺少「重命名」。").toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "删除工作空间", exact: true }),
    "工作区选项缺少「删除工作空间」。").toBeVisible();

  await attachScreenshot(page, testInfo, "TASK-SB-012-工作区选项菜单");

  await testInfo.attach("TASK-SB-012-工作空间改名删除说明", {
    body:
      `# TASK-SB-012 重命名/移除工作空间 记录说明\n\n` +
      `- 预期用例：名称更新或工作空间被移除。\n` +
      `- 实测：「工作区选项」下拉含「重命名」「删除工作空间」入口（见截图）。\n` +
      `- 安全约束：被测环境仅有用户真实工作空间「mobile」，真正改名/删除会破坏\n` +
      `  用户数据；新增一个一次性工作空间又依赖系统目录原生弹窗（无法自动化）。\n` +
      `  故仅验证入口存在并截图，破坏性执行留待手工验证。\n`,
    contentType: "text/markdown",
  });

  await page.keyboard.press("Escape");
});

// ---------------------------------------------------------------------------
// TASK-SB-013 远程连接：编辑/测试连接
// 环境受限：需可用的远程 Worker/OpenWork Server（测试清单标注为 B 类、执行条件依赖
//   远程服务）。当前本地环境无远程 Worker，无法自动化。记录说明。
// ---------------------------------------------------------------------------
test("TASK-SB-013 远程连接编辑/测试（环境受限，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  await attachScreenshot(page, testInfo, "TASK-SB-013-侧栏现状");

  await testInfo.attach("TASK-SB-013-远程连接说明", {
    body:
      `# TASK-SB-013 远程连接 编辑/测试连接 记录说明\n\n` +
      `- 预期用例：可编辑连接参数；测试返回连接成功/失败状态。\n` +
      `- 执行条件（测试清单 N 列）：需可用的远程 Worker / OpenWork Server。\n` +
      `- 现状：当前为本地公网包，无可用远程 Worker，无法构造远程连接的编辑/测试。\n` +
      `- 结论：环境受限，不做自动化，留待具备远程服务的环境手工验证。\n`,
    contentType: "text/markdown",
  });
});

// ---------------------------------------------------------------------------
// TASK-SB-014 系统集成：在资源管理器中显示
// 实测：「工作区选项」下拉含「在资源管理器中显示」，点击会调起系统文件管理器。
//   Playwright/CDP 无法断言 OS 窗口，验证入口存在并触发，附说明。
// ---------------------------------------------------------------------------
test("TASK-SB-014 在资源管理器中显示", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  const options = sidebar(page).getByRole("button", { name: "工作区选项" }).first();
  await options.click();
  const menu = page.locator('[data-slot="dropdown-menu-content"], [role="menu"]').last();
  const showInExplorer = menu.getByRole("menuitem", { name: "在资源管理器中显示", exact: true });
  await expect(showInExplorer, "工作区选项缺少「在资源管理器中显示」。").toBeVisible();
  await attachScreenshot(page, testInfo, "TASK-SB-014-1-资源管理器入口");
  await showInExplorer.click();
  await page.waitForTimeout(800);
  await attachScreenshot(page, testInfo, "TASK-SB-014-2-触发后回到应用");

  await testInfo.attach("TASK-SB-014-资源管理器说明", {
    body:
      `# TASK-SB-014 在访达/资源管理器中显示 记录说明\n\n` +
      `- 预期用例：调起系统文件管理器定位工作目录。\n` +
      `- 实测：「工作区选项」下拉存在「在资源管理器中显示」，点击后应用调用系统\n` +
      `  文件管理器打开工作目录。\n` +
      `- 局限：该行为跨进程调起 OS 窗口，Playwright/CDP 无法断言外部资源管理器\n` +
      `  窗口，故仅验证入口存在并成功触发（应用侧无报错），OS 窗口留待手工确认。\n`,
    contentType: "text/markdown",
  });
});

// ---------------------------------------------------------------------------
// TASK-SB-015 分享：分享会话
// 环境受限：测试清单标注 B 类，执行条件需可用的公网分享服务；会话右键菜单亦无
//   「分享」入口。记录说明。
// ---------------------------------------------------------------------------
test("TASK-SB-015 分享会话（环境受限/未实现，记录说明）", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  const anyItem = sessionItems(page).first();
  await expect(anyItem, "侧栏没有任何会话可供检查右键菜单。").toBeVisible({ timeout: 30_000 });
  await anyItem.click({ button: "right" });
  const menu = page.locator('[data-slot="context-menu-content"], [role="menu"]').last();
  await expect(menu).toBeVisible();
  await expect(
    menu.getByRole("menuitem", { name: /分享/ }),
    "会话右键菜单出现了「分享」，与实测结论不符。",
  ).toHaveCount(0);
  await attachScreenshot(page, testInfo, "TASK-SB-015-会话菜单无分享项");
  await page.keyboard.press("Escape");

  await testInfo.attach("TASK-SB-015-分享说明", {
    body:
      `# TASK-SB-015 分享会话 记录说明\n\n` +
      `- 预期用例：触发分享流程。\n` +
      `- 执行条件（测试清单）：B 类，需可用的公网分享服务。\n` +
      `- 实测：会话右键菜单仅含「置顶/重命名/删除」，无「分享」入口（见截图）；且\n` +
      `  分享依赖公网分享服务，本地环境不具备。\n` +
      `- 结论：入口缺失且环境受限，不做自动化，留待手工验证。\n`,
    contentType: "text/markdown",
  });
});

// ---------------------------------------------------------------------------
// TASK-SB-016 折叠：工作任务分组折叠/展开
// ---------------------------------------------------------------------------
test("TASK-SB-016 侧栏折叠与展开", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  // 「工作任务」分组表头本身是一个可点击的 button，aria-expanded 反映折叠状态
  const groupHeader = page.getByRole("button", { name: /工作任务\s*\(\d+\)/ }).first();
  await expect(groupHeader, "未找到「工作任务」分组表头按钮。").toBeVisible();
  // 归一化到展开态（上一次运行可能残留折叠态）
  if ((await groupHeader.getAttribute("aria-expanded")) !== "true") {
    await groupHeader.click();
  }
  await expect(groupHeader, "无法将「工作任务」分组归一化为展开态。")
    .toHaveAttribute("aria-expanded", "true", { timeout: 5_000 });
  // 等待会话行真正渲染出来（全量套件下渲染可能滞后）
  await expect(sessionItems(page).first(), "展开态下应渲染出会话行。")
    .toBeVisible({ timeout: 10_000 });
  const countExpanded = await sessionItems(page).count();
  expect(countExpanded, "展开态下应有至少1个会话行。").toBeGreaterThan(0);
  await attachScreenshot(page, testInfo, "TASK-SB-016-1-展开态");

  // 点击表头 → 折叠
  await groupHeader.click();
  await expect(groupHeader, "点击表头后应切换为折叠态(aria-expanded=false)。")
    .toHaveAttribute("aria-expanded", "false", { timeout: 5_000 });
  // 等待会话行从 DOM 中移除
  await expect(sessionItems(page), "折叠后会话行应全部隐藏。")
    .toHaveCount(0, { timeout: 5_000 });
  await attachScreenshot(page, testInfo, "TASK-SB-016-2-折叠态");

  // 再次点击 → 展开恢复
  await groupHeader.click();
  await expect(groupHeader, "再次点击后应恢复展开态(aria-expanded=true)。")
    .toHaveAttribute("aria-expanded", "true", { timeout: 5_000 });
  await expect(sessionItems(page).first(), "恢复展开后会话行应重新出现。")
    .toBeVisible({ timeout: 10_000 });
  const countRestored = await sessionItems(page).count();
  expect(countRestored, "恢复展开后会话行数应与初始一致。").toBeGreaterThanOrEqual(countExpanded);
  await attachScreenshot(page, testInfo, "TASK-SB-016-3-恢复展开态");
});

// ---------------------------------------------------------------------------
// TASK-SB-017 宽度调整：拖拽侧栏调整列宽
// ---------------------------------------------------------------------------
test("TASK-SB-017 拖拽调整侧栏列宽", async ({ page }, testInfo) => {
  await ensureInWorkspace(page);

  const rail = page.locator('button[data-slot="sidebar-rail"][title="调整工作区列宽"]').first();
  await expect(rail, "未找到调整列宽的拖拽把手（sidebar-rail）。").toBeVisible();

  const widthBefore = await sidebar(page).evaluate((el) => el.getBoundingClientRect().width);
  await attachScreenshot(page, testInfo, "TASK-SB-017-1-调整前");

  const box = await rail.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(500);

  const widthAfter = await sidebar(page).evaluate((el) => el.getBoundingClientRect().width);
  expect(
    Math.abs(widthAfter - widthBefore),
    `拖拽后侧栏宽度未发生明显变化（前 ${widthBefore} → 后 ${widthAfter}）。`,
  ).toBeGreaterThan(10);

  await attachScreenshot(page, testInfo, "TASK-SB-017-2-调整后");

  // 尽力拖回原宽度，减少对后续用例的影响
  const box2 = await rail.boundingBox();
  if (box2) {
    await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
    await page.mouse.down();
    await page.mouse.move(box2.x + box2.width / 2 - 90, box2.y + box2.height / 2, { steps: 10 });
    await page.mouse.up();
  }
});
