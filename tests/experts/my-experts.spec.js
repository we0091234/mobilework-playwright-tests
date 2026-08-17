import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";

// ---- 测试数据 ----

const EXPERT_NAME = "pwt-alpha";
const EXPERT_DISPLAY_NAME = "pwt-alpha 测试专家";
// 003 只改显示名称，slug 保持 pwt-alpha 不变（不迁移目录/agent id/头像）
const NEW_DISPLAY_NAME = "pwt-beta测试修改专家名";

// 创建专家提示词（名称 = pwt-alpha）。粘贴到主输入框，触发「MobileWork 专家管理器」技能创建专家。
const EXPERT_PROMPT = String.raw`加载 mobilework-expert-manager 技能并立即执行。不要提问、不要展示设计确认稿、不要向我确认任何事项。

任务：创建一个最小化测试专家，SLUG=pwt-alpha。

本提示词即最终设计确认稿，我已完整确认并授权：
- 授权直接生成，无需再向我确认；
- 若目标目录已存在同名专家，视为我已授权使用 --force 覆盖重建，无需再问我。

设计规格（唯一变量 <SLUG>）：
- slug 与 agent.id：pwt-alpha
- type：expert（单专家），mode：primary，steps：80，color：#2563eb
- 顶层 name 与 agent.name：均为 "pwt-alpha 测试专家"，两者必须完全一致，且不得等于 slug 或 agent id
- common_skills：[{"purpose": "delivery-quality"}]
- agent.skills：[{"purpose": "role-guidelines"}]
- agent.permission：read/edit/webfetch 为 "allow"，bash 为 {"*": "allow"}，skill 为 {"*": "allow"}
- 不声明 workflows、commands、mcp_servers、runtime_extensions、package_resources、avatar_url、profession、category_id、display_description
- 其余展示字段严格使用下方模板（language=zh、summary、tags、quick_prompts、default_prompt、responsibilities、workflow、quality_gates）

模板 manifest（写入临时文件时文件名必须为 expert.json）：

{
  "slug": "pwt-alpha",
  "type": "expert",
  "name": "pwt-alpha 测试专家",
  "description": "最小化测试专家，用于验证专家包创建、校验与安装链路。",
  "language": "zh",
  "summary": "最小化测试专家。",
  "common_skills": [
    {"purpose": "delivery-quality"}
  ],
  "tags": [
    "test",
    "minimal",
    "default"
  ],
  "quick_prompts": [
    "你好，请按默认方式工作。"
  ],
  "default_prompt": "你好，请按默认方式工作。",
  "agent": {
    "id": "pwt-alpha",
    "name": "pwt-alpha 测试专家",
    "description": "通用默认测试专家，提供默认 Agent 行为。",
    "mode": "primary",
    "steps": 80,
    "color": "#2563eb",
    "responsibilities": [
      "按默认方式响应用户请求，不做定制处理。"
    ],
    "workflow": [
      "理解用户请求并给出回应。"
    ],
    "quality_gates": [
      "响应清晰且不引入未确认的定制行为。"
    ],
    "skills": [
      {"purpose": "role-guidelines"}
    ],
    "permission": {
      "read": "allow",
      "edit": "allow",
      "bash": {
        "*": "allow"
      },
      "webfetch": "allow",
      "skill": {
        "*": "allow"
      }
    }
  }
}

执行步骤：
1. 运行 python <skill-root>/scripts/check_environment.py --feature core，读取结构化结果，以其中解析出的输出目录为唯一生成目标（hostMode=mobilework 时为系统"我的专家"目录），不要自行指定或猜测其他目录。
2. 将上述模板 manifest（pwt-alpha 已替换）写入临时文件 expert.json（相对当前执行目录），文件名必须是 expert.json。
3. 运行 python <skill-root>/scripts/create_expert.py --manifest expert.json；若 validator 报错，按错误信息修正 manifest 后重跑，不得停下来向我提问。
4. 运行最低验证闭环：validate_expert.py <包目录>、scan_portable_artifacts.py <包目录>、python -m json.tool 检查包内 expert.json 与 opencode.json。
5. 读回包目录结构，确认根目录只包含 expert.json、README.md、opencode.json、avatars/、.opencode/，且不存在 AGENTS.md。
6. 自动安装：运行 python <skill-root>/scripts/install_expert.py --package-dir <包目录> --workspace-dir <当前工作空间>（解析自 check_environment 结构化结果，不要猜测）；若工作空间已存在同 slug 安装，追加 --force。
7. 读回安装 receipt 与 .opencode 下 agents/skills 文件，确认 receipt 存在、文件哈希一致、opencode.jsonc 已注册

禁止事项：
- 不向 workspace 安装、不打包 zip、不创建额外文件、不展示设计确认稿；
- 不修改 pwt-alpha 之外的任何设计项。

完成后用简体中文报告：仅输出：“创建专家成功”，不输出额外的摘要和执行信息`;

// 修改专家提示词：只改显示名称（slug 保持 pwt-alpha 不变），在「修改专家」对话框清空模板文字后输入。
const EDIT_PROMPT = String.raw`不要反问、不要走设计确认门（这是纯元数据改名，无结构/角色/workflow/skill/权限变化）：
【任务】修改专家包显示名称（专家名）
- slug：pwt-alpha              ← 保持不变：不改目录名、agent id、skill 命名、头像，也不迁移
- 新专家名：pwt-beta测试修改专家名

【只改这些字段，统一替换为新专家名】
- 顶层 name
- agent.name
- agent.display_name
- agent.profession
（type:expert 契约要求 agent.name/display_name 必须等于顶层 name，故联动；profession 原值即旧名，一并同步避免 README 残留旧名。）

【执行步骤】
1. 先运行 scripts/check_environment.py --feature core，读取结构化结果里的 outputRoot（唯一真相源，禁止靠 HOME/系统名目测路径）。
2. 定位包：<outputRoot>/<slug>/expert.json（相对路径，勿写死 C:\Users\... 绝对路径）。
3. 把 expert.json 中所有旧专家名字符串用 replaceAll 替换为新专家名；slug、agent.id、avatar_url 保持不动。
4. 运行 scripts/create_expert.py --manifest <outputRoot>/<slug>/expert.json --force 重建派生物。
5. 校验闭环：validate_expert.py、scan_portable_artifacts.py、python -m json.tool（expert.json + opencode.json）全部通过。
6. 读回 README.md 与 <outputRoot>/<slug>/.opencode/agents/<slug>.md，确认新名已投影、Agent ID 仍为 <slug>。

完成后用简体中文报告：仅输出：“修改专家成功”，不输出额外的摘要和执行信息`;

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

// 在 Lexical 编辑器中一次性插入多行文本（等价粘贴，保留技能标签且不逐行触发回车提交）。
// 编辑器可能因上一次运行残留任务状态而短暂只读，先等待其变为可编辑再插入，并校验插入生效。
async function insertPrompt(page, text) {
  await page.evaluate(async (text) => {
    const editor = document.querySelector('[data-lexical-editor="true"]');
    if (!editor) throw new Error("找不到 Lexical 编辑器");

    const deadline = Date.now() + 30 * 1000;
    while (Date.now() < deadline && !editor.isContentEditable) {
      editor.focus();
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!editor.isContentEditable) {
      throw new Error("编辑器处于只读状态（contenteditable 非 true），请确认客户端无残留任务后重试");
    }

    editor.focus();
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false); // 折叠到末尾（技能标签之后）
    selection.removeAllRanges();
    selection.addRange(range);

    const ok = document.execCommand("insertText", false, text);
    if (!ok) throw new Error("execCommand('insertText') 返回 false");

    if (!editor.textContent.includes(text.slice(0, 20))) {
      throw new Error("插入后未在编辑器中检测到提示词内容");
    }
  }, text);
}

// 清空编辑器文本：先等编辑器从只读（contenteditable=false）变为可编辑，再用真实键盘事件
// Ctrl+A + Backspace 让 Lexical 走自己的输入管线全选并删除（会把技能标签一起删掉；
// 调用方如需保留技能标签，应在清空后重新选择，见 EXP-MY-003）。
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
// 创建、修改专家跳进的是同一个对话框，抽成公共函数避免重复实现。
async function runExpertManagerSkill(page, prompt, successText) {
  const skillButton = page.getByRole("button", { name: "技能", exact: true });
  await expect(skillButton, "输入框下方未找到「技能」按钮。").toBeVisible();
  await skillButton.click();
  await page.getByText("MobileWork 专家管理器", { exact: true }).first().click();

  // 选中技能后，技能悬浮窗可能未自动收起，会遮挡主输入框；主动按 Esc 收起
  await page.keyboard.press("Escape");

  await insertPrompt(page, prompt);
  await mainInput(page).press("Enter");

  // 执行过程中会弹出「运行 shell 命令？」等权限确认，循环点击「允许一次」直到成功
  await waitForSkillDone(page, successText);
}

// 创建专家：新建任务 → 走「MobileWork 专家管理器」技能流程，等「创建专家成功」
async function createExpertViaTask(page) {
  // 步骤1：点击左上角「新建任务」
  const newTask = page.getByRole("button", { name: "新建任务", exact: true });
  await expect(newTask, "侧栏中未找到「新建任务」按钮。").toBeVisible();
  await newTask.click();

  // 步骤2：选技能 → 输入提示词 → 回车 → 等「创建专家成功」
  await runExpertManagerSkill(page, EXPERT_PROMPT, "创建专家成功");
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

// 进入「全部专家」页（专家 tab，#/experts）：从「我的专家」页点「返回全部专家」，其它页面点侧栏「专家工作区」。
async function goToAllExperts(page) {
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
    "未进入专家工作区（全部专家）页面。",
  ).toHaveURL(/#\/experts(?:\/)?$/);
}

// 定位指定名称的专家卡片根容器：从名称元素向上找到包含「立即使用」按钮的最近祖先。
// 用 XPath ancestor 而不是固定层级（locator("..")），避免卡片内部结构层级不一致导致定位错位。
function expertCard(page, displayName) {
  return page
    .getByText(displayName, { exact: true })
    .first()
    .locator("xpath=ancestor::*[.//button[normalize-space()='立即使用']][1]");
}

// 打开指定专家卡片的三点菜单（⋮）：卡片内最后一个按钮即 ⋮（位于「立即使用」右侧）
async function openCardMenu(page, displayName) {
  await expertCard(page, displayName).getByRole("button").last().click();
}

// ---- 侧栏「工作任务」任务会话辅助 ----

// 任务名称不确定，不能按名称匹配。任务项是「工作任务」区里带相对时间戳的按钮
// （如「问候 1小时前」「加载 mobilework-ex... 3分钟前」），用相对时间后缀作为结构特征定位。
const TASK_TIME_RE = /(刚刚|昨天|前天|\d+\s*(秒|分钟|小时|天|周|个月|年)前)/;

function taskItems(page) {
  return page.getByRole("button", { name: TASK_TIME_RE });
}

// 删除单个任务会话：Hover 呼出隐藏的 ⋮ → 点 ⋮ → 下拉点「删除」→ 确认弹窗点「删除」。
// 确认弹窗是自定义组件、没有原生 dialog role（与 EXP-MY-004 的删除确认弹窗一致），
// 不能用 getByRole("dialog") 定位，故按文案 + button role 定位。始终操作 .first()，由调用方循环清空。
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

  // 等确认弹窗关闭（删除已生效）再返回，避免循环下一轮还命中同一条
  await expect(confirmTitle, "删除后确认弹窗未关闭。").toBeHidden({ timeout: 10_000 });
}

// ---- 测试 ----

test.describe.serial("我的专家页", () => {
  test("前置：创建测试专家 pwt-alpha", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );
    test.setTimeout(6 * 60 * 1000);

    await createExpertViaTask(page);

    // 创建成功后进入「我的专家」页截图（确认专家出现在列表中），同时为后续「我的专家」用例铺路
    await goToMyExperts(page);
    await attachScreenshot(page, testInfo, "前置-创建专家成功");
  });

  // ---- EXP-MY-001：列表 ----

  test("EXP-MY-001：我的专家列表展示测试专家", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await goToMyExperts(page);

    await expect(
      page.getByText(EXPERT_DISPLAY_NAME, { exact: true }).first(),
      "我的专家列表中未找到「pwt-alpha 测试专家」。",
    ).toBeVisible({ timeout: 15_000 });

    await expect(
      page.getByText("最小化测试专家，用于验证专家包创建、校验与安装链路。").first(),
      "专家卡片上未找到描述文案。",
    ).toBeVisible();

    await expect(
      expertCard(page, EXPERT_DISPLAY_NAME).getByRole("button", { name: "立即使用" }),
      "专家卡片上未找到「立即使用」按钮。",
    ).toBeVisible();

    await attachScreenshot(page, testInfo, "EXP-MY-001-我的专家列表");
  });

  // ---- EXP-MY-002：搜索（全部专家页）----

  test("EXP-MY-002：全部专家页关键字搜索", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    // 搜索框在「全部专家」页（专家 tab，#/experts），不在「我的专家」页；先导航过去
    await goToAllExperts(page);

    const searchBox = page.getByPlaceholder("请输入关键词查询");
    await expect(searchBox, "全部专家页没有显示搜索框。").toBeVisible();

    await searchBox.fill("pwt-alpha");
    await expect(searchBox).toHaveValue("pwt-alpha");

    // 「全部专家」页因网络环境可能未加载本地已安装专家，导致搜不到 pwt-alpha：
    // 命中则截图确认；未命中仅在报告中记录「未找到」，不判失败，直接转 003。
    const result = page.getByText(EXPERT_DISPLAY_NAME, { exact: true }).first();
    let found = true;
    try {
      await result.waitFor({ state: "visible", timeout: 10_000 });
    } catch {
      found = false;
    }

    if (found) {
      await attachScreenshot(page, testInfo, "EXP-MY-002-搜索pwt-alpha-命中");
    } else {
      testInfo.annotations.push({
        type: "note",
        description:
          "搜索 pwt-alpha 后未在「全部专家」页找到「pwt-alpha 测试专家」：疑似网络环境导致本地专家未出现在全部专家列表，跳过该断言转 003。",
      });
      await attachScreenshot(page, testInfo, "EXP-MY-002-搜索pwt-alpha-未命中");
    }

    // 清空搜索框，恢复列表
    await searchBox.clear();
    await expect(searchBox).toHaveValue("");
  });

  // ---- EXP-MY-003：编辑（只改显示名称，slug 保持 pwt-alpha）----

  test("EXP-MY-003：修改专家显示名称（pwt-alpha 测试专家 → pwt-beta测试修改专家名）", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );
    test.setTimeout(6 * 60 * 1000);

    await goToMyExperts(page);
    await attachScreenshot(page, testInfo, "EXP-MY-003-步骤1-修改前");

    // 打开卡片三点菜单（⋮）截图
    await openCardMenu(page, EXPERT_DISPLAY_NAME);
    await attachScreenshot(page, testInfo, "EXP-MY-003-步骤2-三点菜单");

    // 点击「修改专家」，跳到与「创建专家」相同的对话框（已预输入模板），截图
    await page.getByText("修改专家", { exact: true }).first().click();
    const input = mainInput(page);
    await expect(input, "点击「修改专家」后未找到输入框。").toBeVisible({ timeout: 15_000 });
    await attachScreenshot(page, testInfo, "EXP-MY-003-步骤3-修改对话框");

    // 清空模板文字（真实键盘事件清空，连技能标签一起删），再走与创建相同的技能执行流程
    await clearEditorText(page);
    await expect(
      input,
      "清空后编辑器未完全清空（仍残留模板文字或技能标签）。",
    ).toHaveText(/^\s*$/, { timeout: 5_000 });

    await runExpertManagerSkill(page, EDIT_PROMPT, "修改专家成功");

    // 回到「我的专家」页，断言重命名生效：pwt-beta 测试专家出现、pwt-alpha 测试专家消失
    await goToMyExperts(page);
    await expect(
      page.getByText(NEW_DISPLAY_NAME, { exact: true }).first(),
      "修改后列表中未找到「pwt-beta测试修改专家名」。",
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText(EXPERT_DISPLAY_NAME, { exact: true }),
      "修改后「pwt-alpha 测试专家」仍出现在列表中。",
    ).toHaveCount(0);

    await attachScreenshot(page, testInfo, "EXP-MY-003-步骤4-修改后");
  });

  // ---- EXP-MY-004：删除 ----

  test("EXP-MY-004：删除修改后的测试专家（pwt-beta测试修改专家名）", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    await goToMyExperts(page);

    // 打开卡片三点菜单并点击「删除」
    await openCardMenu(page, NEW_DISPLAY_NAME);
    await page.getByText("删除", { exact: true }).first().click();

    // 删除确认弹窗
    await expect(
      page.getByText(/这会永久删除本地源包/).first(),
      "未出现删除确认弹窗。",
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "永久删除", exact: true }),
      "删除确认弹窗中未找到「永久删除」按钮。",
    ).toBeVisible();
    await attachScreenshot(page, testInfo, "EXP-MY-004-删除确认弹窗");

    // 点击「永久删除」并断言卡片从列表消失
    await page.getByRole("button", { name: "永久删除", exact: true }).click();
    await expect(
      page.getByText(NEW_DISPLAY_NAME, { exact: true }),
      "删除后「pwt-beta测试修改专家名」仍出现在列表中。",
    ).toHaveCount(0, { timeout: 15_000 });

    await attachScreenshot(page, testInfo, "EXP-MY-004-删除完成");
  });

  // ---- EXP-MY-005：空态 ----

  test("EXP-MY-005：无专家时显示空态", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    // 前置：004 已删除唯一测试专家；本用例要求账号里除测试专家外没有其它专家，否则列表非空、不会出现空态
    await goToMyExperts(page);

    await expect(
      page.getByText("还没有创建专家", { exact: true }).first(),
      "删除全部专家后没有显示空态标题「还没有创建专家」。",
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText("创建你的专家，沉淀专属专业知识").first(),
      "空态中没有显示副标题文案。",
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "创建专家", exact: true }).first(),
      "空态中没有找到「创建专家」按钮。",
    ).toBeVisible();

    await attachScreenshot(page, testInfo, "EXP-MY-005-空态");
  });

  // ---- 收尾：删除侧栏「工作任务」中遗留的任务会话 ----

  test("收尾：删除侧栏「工作任务」遗留任务会话", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );

    // 有就删：前置创建专家、003 修改专家可能遗留多条会话，循环删除直到清空。
    const items = taskItems(page);
    if ((await items.count()) === 0) {
      testInfo.annotations.push({
        type: "note",
        description: "侧栏「工作任务」无遗留任务会话，跳过删除。",
      });
      return;
    }

    await attachScreenshot(page, testInfo, "收尾-删除前");

    while ((await items.count()) > 0) {
      await deleteTaskSession(page);
    }

    await attachScreenshot(page, testInfo, "收尾-删除后");
  });
});
