import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";

// ---- 公共辅助 ----

async function attachScreenshot(page, testInfo, name) {
  const screenshotPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach(name, {
    path: screenshotPath,
    contentType: "image/png",
  });
}

// 设置弹窗容器：role="dialog" 且 aria-label「设置」（诊断确认弹窗 div 自带 aria-label="设置"）。
function settingsDialog(page) {
  return page.getByRole("dialog", { name: "设置", exact: true }).first();
}

// 设置弹窗标题：弹窗内 <h2>设置</h2>。
function settingsDialogTitle(page) {
  return settingsDialog(page).getByRole("heading", { name: "设置", exact: true }).first();
}

// 设置弹窗右上角关闭按钮（X）：纯 SVG 图标、无文本，accessible name 来自 aria-label「关闭设置」。
function settingsCloseButton(page) {
  return settingsDialog(page).getByRole("button", { name: "关闭设置", exact: true }).first();
}

// 「添加模型 / 修改模型 / 删除模型」弹窗：都是 role="dialog"，按 aria-label 精确定位。
function modelDialog(page, name) {
  return page.getByRole("dialog", { name, exact: true }).first();
}

// 点击侧栏左下角用户信息区域，展开悬浮菜单。
// 该区域含用户名文本（如「自动化测试_*」），用用户名前缀作为结构特征定位。
async function openUserMenu(page) {
  const sidebar = page.locator('[data-sidebar="sidebar"]');
  const userInfo = sidebar.getByText(/自动化测试_/).first();
  await expect(
    userInfo,
    "侧栏左下角未找到用户信息区域（用户名「自动化测试_*」）。",
  ).toBeVisible();
  await userInfo.click();
}

// 打开「设置」弹窗：左下角用户菜单 → 点「设置」→ 等弹窗打开。
// SET-002 ~ SET-014 都以本函数作为进入设置弹窗的公共入口。
async function openSettings(page) {
  // 弹窗已打开则直接复用（SET-002 等可能遗留打开状态），避免重复展开菜单点击
  if (await page.locator('[role="dialog"][aria-label="设置"]').isVisible().catch(() => false)) {
    return;
  }

  await openUserMenu(page);

  // 菜单项「设置」：点击菜单项元素本身（menuitem/button），而非内部文本，
  // 避免点击文本节点未触发菜单项动作。
  const settingsEntry = page
    .getByRole("menuitem", { name: "设置" })
    .or(page.getByRole("button", { name: "设置" }))
    .first();
  await expect(settingsEntry, "悬浮菜单中未找到「设置」入口。").toBeVisible();
  await settingsEntry.click();

  // 菜单项与弹窗标题都叫「设置」，改用弹窗特有的关闭按钮确认弹窗已打开
  await expect(
    settingsCloseButton(page),
    "点击「设置」后未打开设置弹窗（未找到弹窗关闭按钮）。",
  ).toBeVisible({ timeout: 15_000 });
}

// 在已打开的设置弹窗内，点击左侧导航进入指定面板（等待右侧主标题切换）。
async function enterSettingsPanel(page, name) {
  const nav = settingsDialog(page).locator("nav").first();
  const navItem = nav.getByRole("button", { name, exact: true }).first();
  await expect(navItem, `左侧导航中未找到「${name}」。`).toBeVisible();
  await navItem.click();
  await expect(
    settingsDialog(page).getByRole("heading", { name, exact: true }).first(),
    `未进入「${name}」面板（右侧主标题未变为「${name}」）。`,
  ).toBeVisible();
}

// 关闭设置弹窗（右上角 X）→ 截图 → 重新打开并回到「系统设置」面板 → 截图。
// 用于验证设置项修改后，关闭弹窗再重新打开是否持久保留。
async function closeAndReopenSystemSettings(page, testInfo, name) {
  const closeButton = settingsCloseButton(page);
  await expect(closeButton, "弹窗右上角未找到关闭按钮。").toBeVisible();
  await closeButton.click();
  await expect(settingsDialog(page), "点击关闭按钮后设置弹窗未消失。").toBeHidden({ timeout: 10_000 });
  await attachScreenshot(page, testInfo, `${name}-关闭弹窗后`);

  await openSettings(page);
  await enterSettingsPanel(page, "系统设置");
  await attachScreenshot(page, testInfo, `${name}-重新打开后`);
}

// 读取自定义下拉框当前显示值：取 data-slot="select-value" 的文本。
// 触发器的 textContent 还包含 ▼ 图标文本，直接读会导致值比对不相等。
async function dropdownCurrentValue(dropdown) {
  const value = await dropdown.locator('[data-slot="select-value"]').textContent().catch(() => "");
  return (value || "").trim();
}

// 通过文本选择自定义下拉框（base-ui Select）的选项：
// 点击触发器展开 → 在全局范围用 getByText 点击目标选项（选项渲染在 portal 中）→ 断言显示值更新。
async function chooseDropdownText(page, dropdown, optionText) {
  await dropdown.click();
  const option = page.getByText(optionText, { exact: true }).last();
  await expect(option, `下拉列表中未找到「${optionText}」。`).toBeVisible();
  await option.click();
  await expect
    .poll(async () => dropdownCurrentValue(dropdown), { timeout: 10_000 })
    .toBe(optionText);
}

// 在「软件配置」面板内：点「编辑」打开「快捷键设置」弹窗，将「发送消息」快捷键设为 Enter / Ctrl+Enter 并保存。
async function setSendShortcut(page, option) {
  const editButton = settingsDialog(page).getByRole("button", { name: "编辑", exact: true }).first();
  await expect(editButton, "「软件配置」面板中未找到「编辑」按钮。").toBeVisible();
  await editButton.click();

  const shortcutDialog = page.getByRole("dialog", { name: "快捷键设置", exact: true }).first();
  await expect(shortcutDialog, "未弹出「快捷键设置」弹窗。").toBeVisible();
  await shortcutDialog.getByRole("button", { name: option, exact: true }).click();
  await shortcutDialog.getByRole("button", { name: "保存", exact: true }).click();
  await expect(shortcutDialog, "保存后「快捷键设置」弹窗未关闭。").toBeHidden({ timeout: 10_000 });
}

// 在「软件配置」面板内打开「快捷键设置」弹窗，断言「发送消息」快捷键保持为 option，再点「取消」关闭（不保存）。
// 选中项带 bg-[var(--mw-brand)] + text-white，未选中项为 text-[var(--mw-gray-2)]，用 text-white 区分。
// 传入 testInfo + label 时，会在弹窗打开（可见选中态）时先截图，再点「取消」关闭。
async function expectSendShortcut(page, option, testInfo, label) {
  const editButton = settingsDialog(page).getByRole("button", { name: "编辑", exact: true }).first();
  await expect(editButton, "「软件配置」面板中未找到「编辑」按钮。").toBeVisible();
  await editButton.click();

  const shortcutDialog = page.getByRole("dialog", { name: "快捷键设置", exact: true }).first();
  await expect(shortcutDialog, "未弹出「快捷键设置」弹窗。").toBeVisible();
  await expect(
    shortcutDialog.getByRole("button", { name: option, exact: true }),
    `「发送消息」快捷键未保持为「${option}」。`,
  ).toHaveClass(/text-white/);

  if (testInfo && label) {
    await attachScreenshot(page, testInfo, label);
  }

  await shortcutDialog.getByRole("button", { name: "取消", exact: true }).click();
  await expect(shortcutDialog, "点「取消」后「快捷键设置」弹窗未关闭。").toBeHidden({ timeout: 10_000 });
}

// ---- 侧栏「工作任务」任务会话辅助（复用 my-experts 的删除逻辑） ----

// 任务名称不确定，不能按名称匹配。任务项是「工作任务」区里带相对时间戳的按钮
// （如「问候 1小时前」「加载 mobilework-ex... 3分钟前」），用相对时间后缀作为结构特征定位。
const TASK_TIME_RE = /(刚刚|昨天|前天|\d+\s*(秒|分钟|小时|天|周|个月|年)前)/;

function taskItems(page) {
  return page.getByRole("button", { name: TASK_TIME_RE });
}

// 删除单个任务会话：Hover 呼出隐藏的 ⋮ → 点 ⋮ → 下拉点「删除」→ 确认弹窗点「删除」。
// 确认弹窗是自定义组件、没有原生 dialog role，不能用 getByRole("dialog") 定位，
// 故按文案 + button role 定位。始终操作 .first()，由调用方循环清空。
async function deleteTaskSession(page) {
  const taskButton = taskItems(page).first();
  await taskButton.hover();

  const moreButton = taskButton.locator("xpath=following-sibling::button[1]");
  await expect(moreButton, "Hover 后未呼出三点菜单按钮。").toBeVisible();
  await moreButton.click();

  const deleteMenuItem = page.getByText("删除", { exact: true }).first();
  await expect(deleteMenuItem, "下拉弹窗中未找到「删除」选项。").toBeVisible();
  await deleteMenuItem.click();

  const confirmTitle = page.getByText("删除会话", { exact: false }).first();
  await expect(confirmTitle, "未出现「删除会话？」确认弹窗。").toBeVisible({
    timeout: 15_000,
  });
  const confirmButton = page.getByRole("button", { name: "删除", exact: true }).last();
  await expect(confirmButton, "确认弹窗中未找到「删除」按钮。").toBeVisible();
  await confirmButton.click();

  await expect(confirmTitle, "删除后确认弹窗未关闭。").toBeHidden({ timeout: 10_000 });
}

// ---- 测试 ----

test.describe.serial("设置弹窗", () => {
  test("SET-001：打开/关闭设置弹窗", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    // 步骤 1-2：展开左下角用户菜单 → 点「设置」→ 打开设置弹窗
    await openSettings(page);

    // 步骤 3：断言弹窗标题「设置」可见
    await expect(
      settingsDialogTitle(page),
      "设置弹窗未显示标题「设置」。",
    ).toBeVisible();
    await attachScreenshot(page, testInfo, "SET-001-弹窗打开");

    // 步骤 4：点右上角关闭按钮，断言弹窗消失
    const closeButton = settingsCloseButton(page);
    await expect(closeButton, "弹窗右上角未找到关闭按钮。").toBeVisible();
    await closeButton.click();

    await expect(
      settingsDialogTitle(page),
      "点击关闭按钮后设置弹窗未消失。",
    ).toBeHidden({ timeout: 10_000 });
    await attachScreenshot(page, testInfo, "SET-001-弹窗关闭");
  });

  test("SET-002：左侧导航项切换", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await openSettings(page);

    // 步骤 1：定义导航项列表
    const navItems = ["账户管理", "系统设置", "记忆", "模型", "个性化", "软件配置"];

    // 左侧导航容器（<nav>）
    const nav = settingsDialog(page).locator("nav").first();

    // 步骤 2-3：遍历点击每个导航项，等待右侧内容切换后截图
    for (const itemName of navItems) {
      const navItem = nav.getByRole("button", { name: itemName, exact: true }).first();
      await expect(navItem, `左侧导航中未找到「${itemName}」。`).toBeVisible();
      await navItem.click();

      // 等待右侧内容区域主标题切换为当前导航项名称，保证内容加载完成
      const contentTitle = settingsDialog(page)
        .getByRole("heading", { name: itemName, exact: true })
        .first();
      await expect(
        contentTitle,
        `点击「${itemName}」后右侧主标题未切换。`,
      ).toBeVisible();

      await attachScreenshot(page, testInfo, itemName);
    }
  });
});

test.describe.serial("设置弹窗 - 系统设置", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await openSettings(page);
    await enterSettingsPanel(page, "系统设置");
  });

  test("SET-003：语言下拉框切换", async ({ page }, testInfo) => {
    // 语言下拉框：base-ui Select，触发按钮 role=combobox、aria-label「语言」
    const languageSelect = page.getByRole("combobox", { name: "语言", exact: true }).first();
    await expect(languageSelect, "「语言」行内未找到下拉框。").toBeVisible();

    // 打开下拉列表并截图
    await languageSelect.click();
    await attachScreenshot(page, testInfo, "SET-003-语言下拉框打开");

    // 当前仅提供「简体中文」一种语言，断言无其它语言选项
    const options = page.getByRole("option");
    await expect(options, "语言下拉列表未弹出。").toHaveCount(1, { timeout: 10_000 });
    await expect(options.first(), "唯一语言选项不是「简体中文」。").toHaveText("简体中文");

    // 持久化：语言无其它选项，关闭弹窗重开后应仍为「简体中文」
    await closeAndReopenSystemSettings(page, testInfo, "SET-003");

    const reopenedLanguage = page.getByRole("combobox", { name: "语言", exact: true }).first();
    await expect(reopenedLanguage, "重新打开后语言下拉框未保留「简体中文」。").toContainText(
      "简体中文",
    );
  });

  test("SET-004：字体大小调节", async ({ page }, testInfo) => {
    // 字体大小是 <input type="range">（role=slider），value 0=小12 / 1=默认14 / 2=大18。
    // 设置项会持久化，重复运行时初始值可能是上次改动后的值，不能写死「默认14」。
    const slider = settingsDialog(page).getByRole("slider").first();
    await expect(slider, "未找到字体大小滑块控件。").toBeVisible();

    const beforeValue = (await slider.inputValue().catch(() => "")) || "1";

    // 调节前截图，便于与调节后对比
    await attachScreenshot(page, testInfo, "SET-004-字体大小调节前");

    // 选一个与当前值不同的目标，保证值确实发生变化：
    // 当前已是小12(0)则改点「大18」(2)，否则点「小12」(0)。
    const targetLabel = beforeValue === "0" ? "大18" : "小12";
    const targetValue = beforeValue === "0" ? "2" : "0";

    const targetButton = page.getByRole("button", { name: targetLabel, exact: true }).first();
    await expect(targetButton, `未找到「${targetLabel}」刻度标签。`).toBeVisible();
    await targetButton.click();

    await expect(slider, `点击「${targetLabel}」后滑块未变为 value=${targetValue}。`).toHaveValue(
      targetValue,
      { timeout: 10_000 },
    );

    await attachScreenshot(page, testInfo, "SET-004-字体大小调节后");

    // 持久化：关闭弹窗重开后滑块仍应停在调节后的值
    await closeAndReopenSystemSettings(page, testInfo, "SET-004");

    await expect(slider, "重新打开后字体大小未持久保留。").toHaveValue(targetValue, {
      timeout: 10_000,
    });

    // 恢复原字号：点回原刻度标签（value 0=小12 / 1=默认14 / 2=大18）
    const fontValueToLabel = { "0": "小12", "1": "默认14", "2": "大18" };
    const restoreLabel = fontValueToLabel[beforeValue] || "默认14";
    const restoreButton = page.getByRole("button", { name: restoreLabel, exact: true }).first();
    await expect(restoreButton, `未找到「${restoreLabel}」刻度标签。`).toBeVisible();
    await restoreButton.click();
    await expect(slider, "恢复原字体大小失败。").toHaveValue(beforeValue, { timeout: 10_000 });
  });

  test("SET-005：主题颜色切换", async ({ page }, testInfo) => {
    const themes = ["浅色", "深色", "跟随系统"];

    // 切换前截图，便于与切换后对比
    await attachScreenshot(page, testInfo, "SET-005-主题颜色切换前");

    // 找出当前选中的主题（选中态按钮带背景 class bg-[var(--mw-surface)]）
    let currentTheme = null;
    for (const theme of themes) {
      const themeButton = page.getByRole("button", { name: theme, exact: true }).first();
      await expect(themeButton, `未找到主题颜色选项「${theme}」。`).toBeVisible();
      const cls = (await themeButton.getAttribute("class").catch(() => "")) || "";
      if (cls.includes("bg-[")) {
        currentTheme = theme;
        break;
      }
    }
    if (!currentTheme) {
      throw new Error("未能识别当前选中的主题颜色。");
    }

    // 选一个与当前不同的目标主题
    const targetTheme = themes.find((t) => t !== currentTheme);
    const targetButton = page.getByRole("button", { name: targetTheme, exact: true }).first();
    await targetButton.click();
    await expect(targetButton, `点击「${targetTheme}」后未变为激活态。`).toHaveClass(/bg-\[/, {
      timeout: 5_000,
    });

    await attachScreenshot(page, testInfo, "SET-005-主题颜色切换后");

    // 持久化：关闭弹窗重开后目标主题仍应处于激活态
    await closeAndReopenSystemSettings(page, testInfo, "SET-005");

    await expect(
      page.getByRole("button", { name: targetTheme, exact: true }).first(),
      "重新打开后主题颜色未持久保留。",
    ).toHaveClass(/bg-\[/, { timeout: 5_000 });

    // 恢复原主题
    const restoreButton = page.getByRole("button", { name: currentTheme, exact: true }).first();
    await restoreButton.click();
    await expect(restoreButton, "恢复原主题颜色失败。").toHaveClass(/bg-\[/, { timeout: 5_000 });
  });

  test("SET-006：窗口关闭行为偏好设置下拉框", async ({ page }, testInfo) => {
    // 下拉框：base-ui Select，触发按钮 role=combobox、aria-label「窗口关闭行为偏好设置」
    const dropdown = page
      .getByRole("combobox", { name: "窗口关闭行为偏好设置", exact: true })
      .first();
    await expect(dropdown, "「窗口关闭行为偏好设置」行内未找到下拉框。").toBeVisible();

    const beforeText = await dropdownCurrentValue(dropdown);

    // 切换前截图，便于与切换后对比
    await attachScreenshot(page, testInfo, "SET-006-窗口关闭行为切换前");

    // 两个选项：直接退出应用 / 最小化到系统托盘；切换到另一个
    const targetText = beforeText === "直接退出应用" ? "最小化到系统托盘" : "直接退出应用";

    await chooseDropdownText(page, dropdown, targetText);
    await attachScreenshot(page, testInfo, "SET-006-窗口关闭行为切换后");

    // 持久化：关闭弹窗重开后应保留切换后的选项
    await closeAndReopenSystemSettings(page, testInfo, "SET-006");

    const reopenedDropdown = page
      .getByRole("combobox", { name: "窗口关闭行为偏好设置", exact: true })
      .first();
    await expect(reopenedDropdown, "重新打开后窗口关闭行为未持久保留。").toContainText(targetText);

    // 恢复原选项：切回 beforeText
    await chooseDropdownText(page, reopenedDropdown, beforeText);
    await attachScreenshot(page, testInfo, "SET-006-窗口关闭行为恢复后");
  });
});

test.describe.serial("设置弹窗 - 记忆", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await openSettings(page);
    await enterSettingsPanel(page, "记忆");
  });

  test("SET-007：自动生成记忆 + 从最近对话更新 + 重置记忆", async ({ page }, testInfo) => {
    // ---- 步骤 1：开启「自动生成记忆」开关 ----
    const autoGenSwitch = page
      .getByText("自动生成记忆", { exact: true })
      .locator("xpath=ancestor::*[.//*[@role='switch']][1]")
      .getByRole("switch")
      .first();
    await expect(autoGenSwitch, "「自动生成记忆」行内未找到开关。").toBeVisible();

    const wasChecked = await autoGenSwitch.isChecked().catch(() => false);
    if (!wasChecked) {
      await autoGenSwitch.click();
    }
    await expect(autoGenSwitch, "「自动生成记忆」开关未成功开启。").toBeChecked();
    await attachScreenshot(page, testInfo, "SET-007-自动生成记忆开启");

    // ---- 步骤 2：关闭设置，回主界面新建对话并发送测试消息 ----
    const closeButton = settingsCloseButton(page);
    await expect(closeButton, "弹窗右上角未找到关闭按钮。").toBeVisible();
    await closeButton.click();
    await expect(settingsDialog(page), "点击关闭按钮后设置弹窗未消失。").toBeHidden({ timeout: 10_000 });

    const newTaskButton = page.getByRole("button", { name: "新建任务" }).first();
    await expect(newTaskButton, "主界面未找到「新建任务」按钮。").toBeVisible();
    await newTaskButton.click();

    const input = page
      .getByPlaceholder(/今天帮你做些什么|输入/i)
      .or(page.getByRole("textbox"))
      .first();
    await expect(input, "未找到对话输入框。").toBeVisible();
    await input.fill("测试记忆功能，重复一遍我说的话");
    await input.press("Enter");

    // 确认消息已发出，再等待 AI 回复完成落库（回复 DOM 结构未知，按指导硬性等待）
    await expect(
      page.getByText("测试记忆功能，重复一遍我说的话"),
      "测试消息未成功发送。",
    ).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(3000);

    // ---- 步骤 3：重开设置，进入记忆面板，点击「从最近对话更新」 ----
    await openSettings(page);
    await enterSettingsPanel(page, "记忆");

    const updateButton = page
      .getByRole("button", { name: "从最近对话更新", exact: true })
      .or(page.getByText("从最近对话更新", { exact: true }))
      .first();
    await expect(updateButton, "记忆面板中未找到「从最近对话更新」入口。").toBeVisible();
    await updateButton.click();

    // ---- 步骤 4：验证记忆卡片生成 ----
    await expect(
      page.getByText("## 工作背景"),
      "更新后未生成包含「## 工作背景」的记忆卡片。",
    ).toBeVisible({ timeout: 10_000 });
    await attachScreenshot(page, testInfo, "SET-007-记忆更新后");

    // ---- 步骤 5：点击记忆卡片打开「管理记忆」弹窗 ----
    await page.getByText("## 工作背景").first().click();
    const manageMemoryDialog = page.getByRole("dialog").filter({ hasText: "管理记忆" }).last();
    await expect(manageMemoryDialog, "点击记忆卡片后未弹出「管理记忆」弹窗。").toBeVisible();
    await attachScreenshot(page, testInfo, "SET-007-管理记忆弹窗");

    // ---- 步骤 6：点击「重置记忆」 ----
    const resetButton = manageMemoryDialog
      .getByRole("button", { name: "重置记忆", exact: true })
      .first();
    await expect(resetButton, "「管理记忆」弹窗内未找到「重置记忆」按钮。").toBeVisible();
    await resetButton.click();

    // ---- 步骤 7：二次确认弹窗点击「重置」，验证恢复初始状态 ----
    const confirmDialog = page
      .getByRole("dialog")
      .filter({ hasText: "此操作将清空当前全部记忆，该操作不可恢复" })
      .last();
    await expect(confirmDialog, "未弹出二次确认弹窗。").toBeVisible();
    await attachScreenshot(page, testInfo, "SET-007-二次确认弹窗");

    await confirmDialog.getByRole("button", { name: "重置", exact: true }).first().click();

    await expect(confirmDialog, "点击「重置」后二次确认弹窗未消失。").toBeHidden({ timeout: 10_000 });
    await expect(manageMemoryDialog, "点击「重置」后「管理记忆」弹窗未消失。").toBeHidden({
      timeout: 10_000,
    });
    await expect(page.getByText("暂无对话记忆"), "重置后记忆面板未回到初始状态。").toBeVisible({
      timeout: 10_000,
    });
    await attachScreenshot(page, testInfo, "SET-007-重置后");

    // ---- 恢复「自动生成记忆」开关到原状态 ----
    if (!wasChecked) {
      await autoGenSwitch.click();
      await expect(autoGenSwitch, "恢复「自动生成记忆」开关失败。").not.toBeChecked();
    }

    // ---- 清理：关闭设置弹窗，删除本次在侧栏「工作任务」遗留的任务会话 ----
    await settingsCloseButton(page).click();
    await expect(settingsDialog(page), "点击关闭按钮后设置弹窗未消失。").toBeHidden({ timeout: 10_000 });

    const items = taskItems(page);
    await attachScreenshot(page, testInfo, "SET-007-删除任务会话前");

    while ((await items.count()) > 0) {
      await deleteTaskSession(page);
    }

    await attachScreenshot(page, testInfo, "SET-007-删除任务会话后");
  });
});

test.describe.serial("设置弹窗 - 模型", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await openSettings(page);
    await enterSettingsPanel(page, "模型");
  });

  test("SET-008：添加模型 - 编辑 - 删除", async ({ page }, testInfo) => {
    test.setTimeout(120_000);

    const testModelName = `TestModel_${Date.now()}`;
    // 模型行、编辑/删除按钮的 aria-label 都形如「编辑/删除 提供商 · 模型名」，
    // 其中提供商全角括号、中间「 · 」分隔符容易写错，故按钮用正则 + 模型名匹配，避免拼写分隔符。
    const providerOptionLabel = "阿里百炼（通义千问）";

    // ---- 步骤 1 & 2：点击「添加模型」，选择提供商 ----
    await page.getByRole("button", { name: "添加模型", exact: true }).first().click();

    const addModelDialog = modelDialog(page, "添加模型");
    await expect(addModelDialog, "点击「添加模型」后未弹出「添加模型」弹窗。").toBeVisible();
    await attachScreenshot(page, testInfo, "SET-008-添加模型弹窗");

    // 提供商是原生 <select aria-label="提供商">，选项文本用全角括号「阿里百炼（通义千问）」。
    const providerSelect = addModelDialog.getByLabel("提供商");
    await expect(providerSelect, "弹窗中未找到「提供商」下拉框。").toBeVisible();
    await providerSelect.selectOption({ label: providerOptionLabel });
    await attachScreenshot(page, testInfo, "SET-008-选择提供商");

    // ---- 步骤 3 & 4：填写 API KEY 和模型名称 ----
    const apiKeyBox = addModelDialog.getByLabel("Bearer Token");
    await expect(apiKeyBox, "弹窗中未找到「Bearer Token」输入框。").toBeVisible();
    await apiKeyBox.fill("test-key-123");
    await attachScreenshot(page, testInfo, "SET-008-填写APIKEY");

    const modelNameBox = addModelDialog.getByLabel("模型名称");
    await expect(modelNameBox, "弹窗中未找到「模型名称」输入框。").toBeVisible();
    await modelNameBox.fill(testModelName);
    await attachScreenshot(page, testInfo, "SET-008-填写模型名称");

    // ---- 步骤 5 & 6：保存并验证列表渲染 ----
    await addModelDialog.getByRole("button", { name: "保存", exact: true }).click();
    await expect(addModelDialog, "保存后「添加模型」弹窗未关闭。").toBeHidden({ timeout: 10_000 });

    await expect(
      page.getByText(testModelName).first(),
      "「已保存模型」列表中未出现新添加的模型。",
    ).toBeVisible({ timeout: 10_000 });
    await attachScreenshot(page, testInfo, "SET-008-添加成功");

    // ---- 步骤 7 & 8：打开编辑并再次保存 ----
    const editButton = page
      .getByRole("button", { name: new RegExp(`编辑.*${testModelName}`) })
      .first();
    await expect(editButton, "模型行内未找到编辑按钮。").toBeVisible();
    await editButton.click();

    const editModelDialog = modelDialog(page, "修改模型");
    await expect(editModelDialog, "点击编辑按钮后未弹出「修改模型」弹窗。").toBeVisible();
    await expect(
      editModelDialog.getByLabel("模型名称"),
      "编辑弹窗中模型名称未回显。",
    ).toHaveValue(testModelName);
    await attachScreenshot(page, testInfo, "SET-008-编辑弹窗");

    await editModelDialog.getByRole("button", { name: "保存", exact: true }).click();
    await expect(editModelDialog, "再次保存后「修改模型」弹窗未关闭。").toBeHidden({ timeout: 10_000 });
    await attachScreenshot(page, testInfo, "SET-008-编辑保存后");

    // ---- 步骤 9：删除与二次确认 ----
    const deleteButton = page
      .getByRole("button", { name: new RegExp(`删除.*${testModelName}`) })
      .first();
    await expect(deleteButton, "模型行内未找到删除按钮。").toBeVisible();
    await deleteButton.click();

    const deleteModelDialog = modelDialog(page, "删除模型");
    await expect(deleteModelDialog, "未弹出「删除模型」二次确认弹窗。").toBeVisible();
    await attachScreenshot(page, testInfo, "SET-008-删除确认弹窗");
    await deleteModelDialog.getByRole("button", { name: "删除", exact: true }).click();

    await expect(deleteModelDialog, "删除后「删除模型」弹窗未关闭。").toBeHidden({ timeout: 10_000 });
    await expect(
      page.getByText(testModelName).first(),
      "删除后模型仍出现在列表中。",
    ).toBeHidden({ timeout: 10_000 });
    await attachScreenshot(page, testInfo, "SET-008-删除后");
  });

  test("SET-009：添加模型 - Bearer Token 必填校验", async ({ page }, testInfo) => {
    test.setTimeout(120_000);

    const testModelName = `ErrorTestModel_${Date.now()}`;
    const providerOptionLabel = "阿里百炼（通义千问）";

    // ---- 步骤 1：打开添加模型弹窗，选择提供商 ----
    await page.getByRole("button", { name: "添加模型", exact: true }).first().click();

    const addModelDialog = modelDialog(page, "添加模型");
    await expect(addModelDialog, "点击「添加模型」后未弹出「添加模型」弹窗。").toBeVisible();
    await attachScreenshot(page, testInfo, "SET-009-添加模型弹窗");

    const providerSelect = addModelDialog.getByLabel("提供商");
    await expect(providerSelect, "弹窗中未找到「提供商」下拉框。").toBeVisible();
    await providerSelect.selectOption({ label: providerOptionLabel });
    await attachScreenshot(page, testInfo, "SET-009-选择提供商");

    // ---- 步骤 2：填入模型名称，故意留空 Bearer Token（若有默认值则清空） ----
    const modelNameBox = addModelDialog.getByLabel("模型名称");
    await expect(modelNameBox, "弹窗中未找到「模型名称」输入框。").toBeVisible();
    await modelNameBox.fill(testModelName);

    const apiKeyBox = addModelDialog.getByLabel("Bearer Token");
    await expect(apiKeyBox, "弹窗中未找到「Bearer Token」输入框。").toBeVisible();
    await apiKeyBox.fill("");
    await attachScreenshot(page, testInfo, "SET-009-留空APIKEY");

    // ---- 步骤 3：Bearer Token 为空时「保存」按钮保持禁用（方式 A） ----
    const saveButton = addModelDialog.getByRole("button", { name: "保存", exact: true });
    await expect(saveButton, "Bearer Token 为空时「保存」按钮应处于禁用状态。").toBeDisabled();
    await attachScreenshot(page, testInfo, "SET-009-保存禁用");

    // ---- 步骤 4：取消并清理，确认未新增模型 ----
    await addModelDialog.getByRole("button", { name: "取消", exact: true }).click();
    await expect(addModelDialog, "点击「取消」后「添加模型」弹窗未关闭。").toBeHidden({ timeout: 10_000 });
    await expect(
      page.getByText(testModelName).first(),
      "取消后模型列表中不应出现新添加的模型。",
    ).toBeHidden({ timeout: 10_000 });
    await attachScreenshot(page, testInfo, "SET-009-取消清理后");
  });
});

test.describe.serial("设置弹窗 - 个性化", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await openSettings(page);
    await enterSettingsPanel(page, "个性化");
  });

  test("SET-010：个性化 - 风格语调切换与自定义指令保存", async ({ page }, testInfo) => {
    test.setTimeout(120_000);

    const toneOptions = ["简洁高效", "严谨详尽", "亲和友好"];

    // ---- 任务 1：基本风格和语调（随机切换到非当前项） ----
    const toneDropdown = page.getByRole("combobox", { name: "基本风格和语调" }).first();
    await expect(toneDropdown, "个性化面板中未找到「基本风格和语调」下拉框。").toBeVisible();

    const originalTone = await dropdownCurrentValue(toneDropdown);
    await attachScreenshot(page, testInfo, "SET-010-初始风格语调");
    const candidates = toneOptions.filter((option) => option !== originalTone);
    const targetTone = candidates[Math.floor(Math.random() * candidates.length)];

    await chooseDropdownText(page, toneDropdown, targetTone);
    await attachScreenshot(page, testInfo, "SET-010-切换风格语调");

    // ---- 任务 2：自定义指令输入与保存 ----
    const instructionBox = page.getByLabel("自定义指令");
    await expect(instructionBox, "个性化面板中未找到「自定义指令」输入框。").toBeVisible();
    const originalInstruction = await instructionBox.inputValue();

    const testStr = `自动化测试指令_${Date.now()}`;
    await instructionBox.fill(testStr);
    await attachScreenshot(page, testInfo, "SET-010-填写自定义指令");

    const confirmButton = page.getByRole("button", { name: "确认", exact: true });
    await expect(confirmButton, "自定义指令区域未找到「确认」按钮。").toBeVisible();
    await confirmButton.click();
    await attachScreenshot(page, testInfo, "SET-010-保存自定义指令");

    // 断言保存成功：textarea 值未被清空/重置
    await expect(instructionBox, "保存后「自定义指令」内容被清空或重置。").toHaveValue(testStr);

    // ---- 恢复自定义指令与风格语调，避免残留 ----
    await instructionBox.fill(originalInstruction);
    await expect(confirmButton, "恢复自定义指令时「确认」按钮应可点击。").toBeEnabled();
    await confirmButton.click();
    await chooseDropdownText(page, toneDropdown, originalTone);
    await attachScreenshot(page, testInfo, "SET-010-恢复后");
  });
});

test.describe.serial("设置弹窗 - 软件配置", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await openSettings(page);
    await enterSettingsPanel(page, "软件配置");
  });

  test("SET-011：软件配置 - 开机启动开关交互与持久化", async ({ page }, testInfo) => {
    test.setTimeout(120_000);

    const autoStartSwitch = page.getByRole("switch", { name: "开机启动" });
    await expect(autoStartSwitch, "软件配置面板中未找到「开机启动」开关。").toBeVisible();

    // ---- 步骤 1：获取初始状态 ----
    const initialState = await autoStartSwitch.isChecked();
    await attachScreenshot(page, testInfo, "SET-011-初始状态");

    // ---- 步骤 2：切换状态并验证即时响应 ----
    await autoStartSwitch.click();
    await expect(autoStartSwitch, "点击「开机启动」开关后状态未翻转。").toBeChecked({
      checked: !initialState,
    });
    // 开关为自动保存，等待持久化落地后再关闭弹窗
    await page.waitForTimeout(500);
    await attachScreenshot(page, testInfo, "SET-011-切换后");

    // ---- 步骤 3：验证持久化（关闭弹窗后重新打开） ----
    const closeButton = settingsCloseButton(page);
    await expect(closeButton, "弹窗右上角未找到关闭按钮。").toBeVisible();
    await closeButton.click();
    await expect(settingsDialog(page), "点击关闭按钮后设置弹窗未消失。").toBeHidden({ timeout: 10_000 });
    await attachScreenshot(page, testInfo, "SET-011-关闭弹窗后");

    await openSettings(page);
    await enterSettingsPanel(page, "软件配置");
    await attachScreenshot(page, testInfo, "SET-011-重新打开后");

    const reopenedSwitch = page.getByRole("switch", { name: "开机启动" });
    await expect(reopenedSwitch, "重新打开设置弹窗后「开机启动」开关状态未保持。").toBeChecked({
      checked: !initialState,
    });

    // ---- 步骤 4：恢复初始状态，避免污染后续环境 ----
    await reopenedSwitch.click();
    await expect(reopenedSwitch, "恢复「开机启动」初始状态失败。").toBeChecked({
      checked: initialState,
    });
    await page.waitForTimeout(500);
    await attachScreenshot(page, testInfo, "SET-011-恢复初始状态");
  });

  test("SET-012：软件配置 - 发送消息快捷键切换与生效", async ({ page }, testInfo) => {
    test.setTimeout(180_000);

    // 测试消息：普通、无害的自然对话，仅需模型文字回应，避免触发工具调用/权限弹窗或任务空转
    const sendMsg1 = "你好，请用一句话介绍你自己";
    const sendMsg2 = "请用一句话总结你的主要功能";
    // 切换快捷键后，新对话的「第一次输入」仍沿用旧绑定（Enter 直接发送），需先发一条热身消息消耗掉旧绑定
    const warmupMsg = "这是一条热身消息";

    // 聊天输入框是 contenteditable div；侧栏「搜索对话…」是 <input>，会被 getByRole("textbox") 误匹配，故按 contenteditable 精确定位
    const input = page.locator('div[contenteditable="true"]');
    await attachScreenshot(page, testInfo, "SET-012-初始软件配置");

    // ---- 步骤 1：主界面用默认 Enter 发送 ----
    await settingsCloseButton(page).click();
    await expect(settingsDialog(page), "点击关闭按钮后设置弹窗未消失。").toBeHidden({ timeout: 10_000 });

    await page.getByRole("button", { name: "新建任务" }).first().click();
    await expect(input, "未找到对话输入框。").toBeVisible();
    await input.fill(sendMsg1);
    await input.press("Enter");
    await expect(input, "按下 Enter 后消息未发送（输入框未清空）。").not.toContainText(sendMsg1);
    await attachScreenshot(page, testInfo, "SET-012-Enter发送成功");

    // ---- 步骤 2：进入设置，将「发送消息」快捷键改为 Ctrl+Enter 并验证持久化 ----
    await openSettings(page);
    await enterSettingsPanel(page, "软件配置");
    await setSendShortcut(page, "Ctrl+Enter");
    // 关闭弹窗后重新打开，验证快捷键选择持久保留
    await settingsCloseButton(page).click();
    await expect(settingsDialog(page), "点击关闭按钮后设置弹窗未消失。").toBeHidden({ timeout: 10_000 });
    await openSettings(page);
    await enterSettingsPanel(page, "软件配置");
    await expectSendShortcut(page, "Ctrl+Enter", testInfo, "SET-012-修改为CtrlEnter并持久化");

    // ---- 步骤 3：验证切换后的行为（反向 Enter 换行、正向 Ctrl+Enter 发送） ----
    await settingsCloseButton(page).click();
    await expect(settingsDialog(page), "点击关闭按钮后设置弹窗未消失。").toBeHidden({ timeout: 10_000 });

    // 步骤 1 的消息会触发一次模型调用，网络异常时会长时间挂起并阻塞同一对话内的下一次发送，
    // 故换一个新对话验证，避开该挂起调用对后续发送的阻塞。
    await page.getByRole("button", { name: "新建任务" }).first().click();
    await expect(input, "未找到对话输入框。").toBeVisible();

    // 实测：切换快捷键后，新对话的「第一次输入」仍沿用旧绑定（Enter 直接发送），从第二次输入起才生效。
    // 先发一条热身消息把旧绑定消耗掉（并等输入框清空，避免与下一步 fill 竞态），再从第二次输入验证反向行为。
    await input.fill(warmupMsg);
    await input.press("Enter");
    await expect(input, "热身消息未发送（输入框未清空）。").not.toContainText(warmupMsg);

    // 反向：第二次输入起，单按 Enter 应换行而非发送（输入框保留内容）
    await input.fill(sendMsg2);
    await input.press("Enter");
    await expect(input, "配置为 Ctrl+Enter 后，单按 Enter 不应发送消息（应换行）。").toContainText(sendMsg2);
    await attachScreenshot(page, testInfo, "SET-012-Enter换行不发送");

    // 正向：Ctrl+Enter 应发送。热身消息已在本对话触发一次挂起的模型调用，会阻塞本对话的下一次发送，
    // 故再起一个新对话，让 Ctrl+Enter 成为该对话的首次发送。
    await page.getByRole("button", { name: "新建任务" }).first().click();
    await expect(input, "未找到对话输入框。").toBeVisible();
    await input.fill(sendMsg2);
    // Lexical 编辑器里 locator.press("Control+Enter") 会先 focus() 重置选区导致发送失效，改用 page.keyboard.press
    await page.keyboard.press("Control+Enter");
    await expect(input, "按下 Ctrl+Enter 后消息未发送（输入框未清空）。").not.toContainText(sendMsg2);
    await attachScreenshot(page, testInfo, "SET-012-CtrlEnter发送成功");

    // ---- 步骤 4：恢复 Enter 快捷键，并清理测试任务 ----
    await openSettings(page);
    await enterSettingsPanel(page, "软件配置");
    await setSendShortcut(page, "Enter");
    // 重新打开「快捷键设置」弹窗，确认已恢复为 Enter 并在弹窗打开时截图
    await expectSendShortcut(page, "Enter", testInfo, "SET-012-恢复Enter");

    await settingsCloseButton(page).click();
    await expect(settingsDialog(page), "点击关闭按钮后设置弹窗未消失。").toBeHidden({ timeout: 10_000 });

    const items = taskItems(page);
    await attachScreenshot(page, testInfo, "SET-012-删除任务前");
    while ((await items.count()) > 0) {
      await deleteTaskSession(page);
    }
    await attachScreenshot(page, testInfo, "SET-012-删除任务后");
  });
});
