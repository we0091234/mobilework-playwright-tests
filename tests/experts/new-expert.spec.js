import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";

// ---- 测试数据 ----

// 每次运行生成唯一时间戳后缀（compact base36），避免与上一次运行已创建的同名专家/技能冲突。
const RUN_SUFFIX = Date.now().toString(36);
const EXPERT_DISPLAY_NAME = `回显测试专家-${RUN_SUFFIX}`;

// 创建专家提示词：专家名、slug 与内部 agents/commands/skills 名称统一加唯一时间戳后缀，可重复创建（不创建工具）。
const EXPERT_PROMPT = `新建一个测试用专家，专家名必须为“${EXPERT_DISPLAY_NAME}”，slug 以及内部的 agents、commands、skills 名称都使用相同唯一后缀 ${RUN_SUFFIX}，并保持简短不冗余，避免与已存在的同名专家/agents/commands/skills 冲突。唯一功能是重复用户输入的话回显。创建过程中无需询问，直接按照标准可行流程实现；创建完成之后自动安装，无需询问；最后只输出“创建专家成功”，不需要任何其它报告和说明`;

// 查询专家已绑定技能的提示词：让专家只输出技能名，并以「技能查询完毕」收尾。
const QUERY_PROMPT = `你绑定了哪些你专用的技能，只输出技能名，输出结束之后不需要任何说明，仅输出“技能查询完毕”`;

// ---- 公共辅助 ----

async function attachScreenshot(page, testInfo, name) {
  const screenshotPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach(name, {
    path: screenshotPath,
    contentType: "image/png",
  });
}

// 主输入框是 Lexical 富文本编辑器（contenteditable div，非原生 input/textarea）。
// 用 data-lexical-editor 精确定位，避免与「输入名称搜索」等其它 textbox 冲突。
function mainInput(page) {
  return page.locator('[data-lexical-editor="true"]');
}

// 在 Lexical 编辑器中插入文本：先等编辑器可编辑并聚焦、光标移到内容末尾（技能标签之后），
// 再用真实键盘事件插入（走 Lexical 输入管线；document.execCommand 在编辑器被清空后不可靠）。
async function insertPrompt(page, text) {
  await page.waitForFunction(
    () => {
      const editor = document.querySelector('[data-lexical-editor="true"]');
      if (!editor) return false;
      if (!editor.isContentEditable) {
        editor.focus();
        return false;
      }
      editor.focus();
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false); // 折叠到末尾（技能标签之后）
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    },
    { timeout: 30_000 },
  );

  await page.keyboard.insertText(text);

  // 校验插入生效（重试等待，避免 Lexical 异步处理导致误判）
  await page.waitForFunction(
    (needle) => {
      const editor = document.querySelector('[data-lexical-editor="true"]');
      return !!editor && editor.textContent.includes(needle);
    },
    text.slice(0, 20),
    { timeout: 5_000 },
  );
}

// 清空编辑器文本：先等编辑器从只读（contenteditable=false）变为可编辑，再用真实键盘事件
// Ctrl+A + Backspace 让 Lexical 走自己的输入管线全选并删除（会把技能标签一起删掉）。
async function clearEditorText(page) {
  const input = mainInput(page);
  await input.click();

  await page.waitForFunction(
    () => {
      const editor = document.querySelector('[data-lexical-editor="true"]');
      if (!editor) return false;
      if (!editor.isContentEditable) {
        editor.focus();
        return false;
      }
      return true;
    },
    { timeout: 30_000 },
  );

  await input.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Backspace");
}

// 等待技能执行完成：循环点击「允许一次」权限按钮，直到出现整段文本恰为 successText（可带引号）的短消息。
// 用首尾锚定，避免误匹配输入框或已提交提示词里含 successText 的子串。
async function waitForSkillDone(page, successText) {
  const allowOnce = page.getByRole("button", { name: /允许一次/ }).first();
  const success = page
    .getByText(new RegExp(`^["“”]?${successText}["“”]?$`))
    .first();
  const deadline = Date.now() + 5 * 60 * 1000;
  while (Date.now() < deadline) {
    if (await success.isVisible().catch(() => false)) break;
    if (await allowOnce.isVisible().catch(() => false)) {
      await allowOnce.click().catch(() => {});
    }
    await page.waitForTimeout(1000);
  }

  await expect(
    success,
    `等待「${successText}」超时，技能可能未执行成功。`,
  ).toBeVisible({ timeout: 30 * 1000 });
}

// 选择「MobileWork 专家管理器」技能，插入提示词、回车提交，等待技能完成（循环点「允许一次」）。
// testInfo + stepPrefix 用于在关键步骤截图（一步一截），仅创建流程使用。
async function runExpertManagerSkill(page, prompt, successText, testInfo, stepPrefix) {
  const skillButton = page.getByRole("button", { name: "技能", exact: true });
  await expect(skillButton, "输入框下方未找到「技能」按钮。").toBeVisible();
  await skillButton.click();
  await page.getByText("MobileWork 专家管理器", { exact: true }).first().click();

  // 选中技能后，技能悬浮窗可能未自动收起，会遮挡主输入框；主动按 Esc 收起
  await page.keyboard.press("Escape");
  await attachScreenshot(page, testInfo, `${stepPrefix}-步骤2-选择技能`);

  await insertPrompt(page, prompt);
  await attachScreenshot(page, testInfo, `${stepPrefix}-步骤3-输入提示词`);
  await mainInput(page).press("Enter");

  // 执行过程中会弹出「运行 shell 命令？」等权限确认，循环点击「允许一次」直到成功
  await waitForSkillDone(page, successText);
  await attachScreenshot(page, testInfo, `${stepPrefix}-步骤4-技能执行完成`);
}

// 创建专家：新建任务 → 走「MobileWork 专家管理器」技能流程，等「创建专家成功」
async function createExpertViaTask(page, testInfo, stepPrefix) {
  // 步骤1：点击左上角「新建任务」
  const newTask = page.getByRole("button", { name: "新建任务", exact: true });
  await expect(newTask, "侧栏中未找到「新建任务」按钮。").toBeVisible();
  await newTask.click();
  await attachScreenshot(page, testInfo, `${stepPrefix}-步骤1-点击新建任务`);

  // 步骤2：选技能 → 输入提示词 → 回车 → 等「创建专家成功」
  await runExpertManagerSkill(page, EXPERT_PROMPT, "创建专家成功", testInfo, stepPrefix);
}

// 进入「我的专家」页（#/experts/my）：不在该页时先回到专家工作区主页面，再点「我的专家」。
// 路由与入口与 expert-workspace.spec.js 中 EXP-003 一致。
async function goToMyExperts(page) {
  if (/#\/experts\/my(?:\/)?$/.test(page.url())) return;

  if (!/#\/experts(?:\/)?$/.test(page.url())) {
    const navButton = page.getByRole("button", { name: "专家工作区" });
    await expect(navButton, "侧栏中没有找到「专家工作区」入口。").toBeVisible();
    await navButton.click();
    await expect(
      page,
      "点击「专家工作区」后没有进入专家工作区页面。",
    ).toHaveURL(/#\/experts(?:\/)?$/);
  }

  const myExpertsButton = page.getByRole("button", { name: "我的专家", exact: true });
  await expect(
    myExpertsButton,
    "专家工作区页面没有找到「我的专家」按钮。",
  ).toBeVisible();
  await myExpertsButton.click();
  await expect(
    page,
    "点击「我的专家」后没有进入我的专家页。",
  ).toHaveURL(/#\/experts\/my(?:\/)?$/);
}

// 回到专家工作区主页面（#/experts）：从「我的专家」页点「返回全部专家」，其它页面点侧栏「专家工作区」。
async function goToWorkspace(page) {
  if (/#\/experts(?:\/)?$/.test(page.url())) return;

  if (/#\/experts\/my(?:\/)?$/.test(page.url())) {
    const backAll = page.getByText("返回全部专家", { exact: true }).first();
    await expect(backAll, "我的专家页没有找到「返回全部专家」按钮。").toBeVisible();
    await backAll.click();
  } else {
    const navButton = page.getByRole("button", { name: "专家工作区" });
    await expect(navButton, "侧栏中没有找到「专家工作区」入口。").toBeVisible();
    await navButton.click();
  }

  await expect(
    page,
    "未回到专家工作区（#/experts）页面。",
  ).toHaveURL(/#\/experts(?:\/)?$/);
}

// 专家卡片是「我的专家」页里的 article 实体，不依赖专家名定位（专家名带时间戳、跨运行不可预测）。
// 列表里可能有多个专家卡片，本模块只关心「存在一个测试专家」即可，统一操作第一个。
function expertCard(page) {
  return page.getByRole("article").first();
}

// 打开专家卡片的三点菜单（⋮）：卡片内最后一个按钮即 ⋮（位于「立即使用」右侧）
async function openCardMenu(page) {
  await expertCard(page).getByRole("button").last().click();
}

// 关闭专家详情弹窗：详情弹窗是自定义组件、没有原生 dialog role（与「删除会话」确认弹窗一致，
// 不能用 getByRole("dialog") 定位），Escape 也关不掉。改为点右上角叉按钮：它通常是带
// aria-label / title / class 含「close/关闭」的图标按钮，点击后等「试试这样问我」消失即已关闭。
async function closeDetailDialog(page) {
  const closeButton = page
    .locator(
      'button[aria-label*="close" i], button[aria-label*="关闭"], ' +
        'button[title*="close" i], button[title*="关闭"], button[class*="close" i]',
    )
    .first();

  await expect(
    closeButton,
    "详情弹窗内未找到右上角关闭（叉）按钮。",
  ).toBeVisible({ timeout: 15_000 });
  await closeButton.click();

  await expect(
    page.getByText("试试这样问我", { exact: true }).first(),
    "点击关闭按钮后详情弹窗仍未关闭。",
  ).toBeHidden({ timeout: 10_000 });
}

// ---- 收尾清理辅助 ----

// 任务名称不确定，不能按名称匹配。任务项是侧栏「工作任务」区里带相对时间戳的按钮
// （如「问候 1小时前」「加载 mobilework-ex... 3分钟前」），用相对时间后缀作为结构特征定位。
const TASK_TIME_RE = /(刚刚|昨天|前天|\d+\s*(秒|分钟|小时|天|周|个月|年)前)/;

function taskItems(page) {
  return page.getByRole("button", { name: TASK_TIME_RE });
}

// 删除单个任务会话：Hover 呼出隐藏的 ⋮ → 点 ⋮ → 下拉点「删除」→ 确认弹窗点「删除」。
// 确认弹窗是自定义组件、没有原生 dialog role，按文案 + button role 定位。始终操作 .first()。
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
  await expect(confirmTitle, "未出现「删除会话」确认弹窗。").toBeVisible({
    timeout: 15_000,
  });
  const confirmButton = page.getByRole("button", { name: "删除", exact: true }).last();
  await expect(confirmButton, "确认弹窗中未找到「删除」按钮。").toBeVisible();
  await confirmButton.click();

  await expect(confirmTitle, "删除后确认弹窗未关闭。").toBeHidden({ timeout: 10_000 });
}

// 删除「我的专家」列表里的第一个专家卡片：⋮ → 删除 → 确认弹窗点「永久删除」。
// 删除流程与 my-experts.spec.js 的 EXP-MY-004 一致，卡片定位改为 article 实体（不依赖专家名）。
// 全量跑完后应用侧偶有渲染延迟，「删除」第一次点下去不弹确认框（菜单被误关），
// 故先等「删除」就绪再点，未出确认框则重开菜单重试，最多 3 次。
async function deleteFirstExpert(page) {
  const confirmTitle = page.getByText(/这会永久删除本地源包/).first();

  for (let attempt = 0; attempt < 3; attempt++) {
    await openCardMenu(page);
    const deleteMenuItem = page.getByText("删除", { exact: true }).first();
    await expect(deleteMenuItem, "三点菜单中未找到「删除」选项。").toBeVisible({ timeout: 10_000 });
    await deleteMenuItem.click();

    const appeared = await confirmTitle
      .waitFor({ state: "visible", timeout: 3_000 })
      .then(() => true)
      .catch(() => false);
    if (appeared) break;
    if (attempt < 2) await page.waitForTimeout(1_500);
  }

  await expect(confirmTitle, "未出现删除确认弹窗。").toBeVisible({ timeout: 15_000 });
  const confirmButton = page.getByRole("button", { name: "永久删除", exact: true });
  await expect(confirmButton, "删除确认弹窗中未找到「永久删除」按钮。").toBeVisible();
  await confirmButton.click();

  await expect(confirmTitle, "删除后确认弹窗未关闭。").toBeHidden({ timeout: 10_000 });
}

// 进入「技能」页（#/experts/skills）：直接改 hash 直达，避免侧栏「技能」Tab 在收起/展开动画中重叠被误点。
async function goToSkills(page) {
  if (/#\/experts\/skills$/.test(page.url())) return;

  await page.evaluate(() => {
    window.location.hash = "#/experts/skills";
  });
  await expect(page, "直接定位到技能页失败。").toHaveURL(/#\/experts\/skills$/);
}

// 清除「技能-已安装技能」里本运行创建的技能（名称含 RUN_SUFFIX）。
// 内置「MobileWork 专家管理器」不含 RUN_SUFFIX，不会被误删。
// 卸载流程与 skills.spec.js 一致：卡片 ⋮ → 「卸载」→ 确认框「卸载」。
async function clearInstalledSkills(page, testInfo) {
  await goToSkills(page);

  const installedTab = page.getByRole("button", { name: "已安装技能" }).first();
  await expect(installedTab, "技能页未找到「已安装技能」Tab。").toBeVisible({ timeout: 15_000 });
  await installedTab.click();

  // 等已安装列表渲染完成：内置技能是列表基线，出现即说明列表已加载
  await expect(
    page.getByText("MobileWork 专家管理器", { exact: false }).first(),
    "「已安装技能」列表未加载（未找到内置技能）。",
  ).toBeVisible({ timeout: 15_000 });

  const skillTexts = page.getByText(RUN_SUFFIX, { exact: false });
  if ((await skillTexts.count()) > 0) {
    await attachScreenshot(page, testInfo, "收尾-步骤5-技能删除前");
    while ((await skillTexts.count()) > 0) {
      const before = await skillTexts.count();

      const cardText = skillTexts.first();
      const cardContainer = cardText.locator("..");
      const moreButton = cardContainer.locator("button").filter({ hasText: "" }).last();
      // 内置「MobileWork 专家管理器」只有「重新安装」、没有 ⋮，找不到 ⋮ 就跳过、不再强断言卡死
      if ((await moreButton.count()) === 0) break;
      await moreButton.click({ timeout: 10_000 });

      await page.getByText("卸载", { exact: true }).first().click();
      await page.getByRole("button", { name: "卸载" }).first().click();

      await expect
        .poll(async () => skillTexts.count(), { timeout: 15_000 })
        .toBeLessThan(before);
    }
    await attachScreenshot(page, testInfo, "收尾-步骤6-技能删除后");
  }
}

// ---- 测试 ----

test.describe.serial("新建专家页", () => {
  test("EXP-NE-001：进入「我的专家」页", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await attachScreenshot(page, testInfo, "01-步骤1-导航前");

    await goToMyExperts(page);

    // 确认已落在「我的专家」页（存在「返回全部专家」入口）
    await expect(
      page.getByText("返回全部专家", { exact: true }).first(),
      "进入「我的专家」页后未找到「返回全部专家」入口。",
    ).toBeVisible();
    await attachScreenshot(page, testInfo, "01-步骤2-进入我的专家页");
  });

  test("EXP-NE-002：创建测试专家（回显测试专家）", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );
    test.setTimeout(6 * 60 * 1000);

    await createExpertViaTask(page, testInfo, "02");

    // 创建成功后进入「我的专家」页，确认专家出现在列表中，并截图留证
    await goToMyExperts(page);
    await expect(
      page.getByText(EXPERT_DISPLAY_NAME, { exact: true }).first(),
      `创建后「我的专家」列表中未找到「${EXPERT_DISPLAY_NAME}」。`,
    ).toBeVisible({ timeout: 15_000 });
    await attachScreenshot(page, testInfo, "02-步骤5-我的专家列表出现专家");
  });

  test("EXP-NE-003：查看专家详情", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await goToMyExperts(page);
    await attachScreenshot(page, testInfo, "03-步骤1-我的专家页");

    // 打开专家卡片的三点菜单 → 查看专家
    await openCardMenu(page);
    await attachScreenshot(page, testInfo, "03-步骤2-打开三点菜单");
    await page.getByText("查看专家", { exact: true }).first().click();

    // 详情页内应出现「试试这样问我」区域（详情页的稳定标记，不依赖专家名）
    await expect(
      page.getByText("试试这样问我", { exact: true }).first(),
      "点击「查看专家」后未出现详情页（未找到「试试这样问我」）。",
    ).toBeVisible({ timeout: 15_000 });
    await attachScreenshot(page, testInfo, "03-步骤3-查看专家详情");

    // 关闭详情弹窗（Escape 关不掉，点右上角叉），回到「我的专家」列表，再回到专家工作区，
    // 避免残留弹窗遮挡后续用例
    await closeDetailDialog(page);
    await attachScreenshot(page, testInfo, "03-步骤4-关闭详情弹窗");
    await goToMyExperts(page);
    await goToWorkspace(page);
  });

  test("EXP-NE-004：点击专家卡片 - 立即使用专家", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await goToMyExperts(page);
    await attachScreenshot(page, testInfo, "04-步骤1-我的专家页");

    // 点击专家卡片上的「立即使用」按钮
    const useNow = expertCard(page).getByRole("button", {
      name: "立即使用",
      exact: true,
    });
    await expect(useNow, "专家卡片上未找到「立即使用」按钮。").toBeVisible();
    await useNow.click();

    await attachScreenshot(page, testInfo, "04-步骤2-点击立即使用后");

    // 「立即使用」后应从「我的专家」列表跳转到使用该专家的会话页面
    await expect(
      page,
      "点击「立即使用」后没有离开「我的专家」页。",
    ).not.toHaveURL(/#\/experts\/my(?:\/)?$/);

    // 测试结束回到专家工作区，避免影响后续用例
    await goToWorkspace(page);
  });

  test("EXP-NE-005：专家详情页「试试这样问我」", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await goToMyExperts(page);
    await attachScreenshot(page, testInfo, "05-步骤1-我的专家页");

    // 打开专家详情（⋮ → 查看专家）
    await openCardMenu(page);
    await attachScreenshot(page, testInfo, "05-步骤2-打开三点菜单");
    await page.getByText("查看专家", { exact: true }).first().click();

    // 详情弹窗内「试试这样问我」区域：标题正下方是带 > 箭头的可点击示例问题长条。
    // 长条文案不固定，因此按「标题的正下方兄弟元素」定位，不按文案匹配。
    const tryAskTitle = page.getByText("试试这样问我", { exact: true }).first();
    await expect(
      tryAskTitle,
      "专家详情弹窗内未找到「试试这样问我」区域。",
    ).toBeVisible({ timeout: 15_000 });
    await attachScreenshot(page, testInfo, "05-步骤3-查看专家详情");

    const exampleBar = tryAskTitle.locator("xpath=following-sibling::*[1]").first();
    await expect(
      exampleBar,
      "「试试这样问我」下方未找到可点击的示例问题长条。",
    ).toBeVisible({ timeout: 15_000 });
    await exampleBar.click();

    // 点击后跳转到对话页，预设提示词已在输入框中
    await expect(
      mainInput(page),
      "点击示例问题长条后没有进入带输入框的对话页。",
    ).toBeVisible({ timeout: 15_000 });
    await attachScreenshot(page, testInfo, "05-步骤4-点击示例问题跳转对话页");
    await mainInput(page).press("Enter");
    await attachScreenshot(page, testInfo, "05-步骤5-回车提交后");

    // 测试结束回到专家工作区，避免影响后续用例
    await goToWorkspace(page);
  });

  test("EXP-NE-006：立即使用后查询专家已绑定技能", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );
    test.setTimeout(6 * 60 * 1000);

    await goToMyExperts(page);
    await attachScreenshot(page, testInfo, "06-步骤1-我的专家页");

    // 点击「立即使用」跳转到使用该专家的会话页，输入框已预置提示词
    const useNow = expertCard(page).getByRole("button", {
      name: "立即使用",
      exact: true,
    });
    await expect(useNow, "专家卡片上未找到「立即使用」按钮。").toBeVisible();
    await useNow.click();
    await expect(
      mainInput(page),
      "点击「立即使用」后没有进入带输入框的会话页。",
    ).toBeVisible({ timeout: 15_000 });
    await attachScreenshot(page, testInfo, "06-步骤2-点击立即使用进入会话页");

    // 清除预置提示词
    await clearEditorText(page);
    await attachScreenshot(page, testInfo, "06-步骤3-清除预置提示词后");

    // 输入查询提示词并回车提交
    await insertPrompt(page, QUERY_PROMPT);
    await attachScreenshot(page, testInfo, "06-步骤4-输入查询提示词");
    await mainInput(page).press("Enter");

    // 等待专家回复：出现「技能查询完毕」即可截图。
    // 用负向预查排除自己刚发送的提示词（其中也含「技能查询完毕」字样），避免误命中用户消息。
    const done = page
      .getByText(/^(?![\s\S]*你绑定了哪些)[\s\S]*技能查询完毕/)
      .first();
    await expect(
      done,
      "等待专家回复「技能查询完毕」超时。",
    ).toBeVisible({ timeout: 120_000 });
    await attachScreenshot(page, testInfo, "06-步骤5-收到技能查询完毕");

    // 测试结束回到专家工作区
    await goToWorkspace(page);
  });

  test("收尾：清理任务会话、专家和技能", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );
    test.setTimeout(6 * 60 * 1000);

    // 先到「我的专家」页：侧栏「工作任务」在这里可见，专家卡片也在这里
    await goToMyExperts(page);

    // 1. 清除侧栏「工作任务」遗留任务会话（有就循环删，参考 my-experts 收尾）
    const items = taskItems(page);
    if ((await items.count()) > 0) {
      await attachScreenshot(page, testInfo, "收尾-步骤1-任务删除前");
      while ((await items.count()) > 0) {
        await deleteTaskSession(page);
      }
      await attachScreenshot(page, testInfo, "收尾-步骤2-任务删除后");
    }

    // 2. 删除「我的专家」里所有专家（有就循环删，卡片定位不依赖专家名）
    const cards = page.getByRole("article");
    if ((await cards.count()) > 0) {
      await attachScreenshot(page, testInfo, "收尾-步骤3-专家删除前");
      while ((await cards.count()) > 0) {
        const before = await cards.count();
        await deleteFirstExpert(page);
        await expect
          .poll(async () => cards.count(), { timeout: 15_000 })
          .toBeLessThan(before);
      }
      await attachScreenshot(page, testInfo, "收尾-步骤4-专家删除后");
    }

    // 3. 清除「技能-已安装技能」里本运行创建的技能（名称含 RUN_SUFFIX）
    await clearInstalledSkills(page, testInfo);

    // 收尾后回到专家工作区
    await goToWorkspace(page);
  });
});
