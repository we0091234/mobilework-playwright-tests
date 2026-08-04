import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";

// ---- 公共辅助 ----

async function goToExperts(page) {
  // 关闭可能残留的弹窗
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(300);

  if (/#\/experts(?:\/)?$/.test(page.url())) return;

  const navButton = page.getByRole("button", { name: "专家工作区" });
  await expect(
    navButton,
    "侧栏中没有找到「专家工作区」入口。",
  ).toBeVisible();
  await navButton.click();

  await expect(
    page,
    "点击「专家工作区」后没有进入专家工作区页面。",
  ).toHaveURL(/#\/experts(?:\/)?$/);
}

function tabLocator(page, name) {
  return page
    .locator("#root")
    .getByText(name, { exact: true })
    .first();
}

async function switchTab(page, name, expectedUrl) {
  const tab = tabLocator(page, name);
  await expect(tab, `「${name}」Tab 没有显示。`).toBeVisible();
  await tab.click();
  await expect(
    page,
    `点击「${name}」后 URL 没有切换到 ${expectedUrl}。`,
  ).toHaveURL(expectedUrl);
}

async function attachScreenshot(page, testInfo, name) {
  const screenshotPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach(name, {
    path: screenshotPath,
    contentType: "image/png",
  });
}

// ---- EXP-001: Tab 切换 ----

test("EXP-001：专家/技能/工具 Tab 切换，URL 对应正确路由", async ({ page }, testInfo) => {
  test.skip(
    /#\/(?:login|register)$/.test(page.url()),
    "当前客户端尚未登录，本用例需要先完成登录。",
  );

  await goToExperts(page);

  await switchTab(page, "技能", /#\/experts\/skills$/);
  await attachScreenshot(page, testInfo, "EXP-001-技能tab");

  await switchTab(page, "工具", /#\/experts\/connectors$/);
  await attachScreenshot(page, testInfo, "EXP-001-工具tab");

  await switchTab(page, "专家", /#\/experts(?:\/)?$/);
  await attachScreenshot(page, testInfo, "EXP-001-专家tab");
});

// ---- EXP-002: 各 Tab 搜索 ----

test("EXP-002：各 tab 下关键字搜索", async ({ page }, testInfo) => {
  test.skip(
    /#\/(?:login|register)$/.test(page.url()),
    "当前客户端尚未登录，本用例需要先完成登录。",
  );

  await goToExperts(page);

  const searchBox = page.getByPlaceholder("请输入关键词查询");

  const tabs = [
    { name: "专家", url: /#\/experts(?:\/)?$/ },
    { name: "技能", url: /#\/experts\/skills$/ },
    { name: "工具", url: /#\/experts\/connectors$/ },
  ];

  for (const tab of tabs) {
    await switchTab(page, tab.name, tab.url);

    await expect(
      searchBox,
      `「${tab.name}」Tab 下没有显示搜索框。`,
    ).toBeVisible();

    await searchBox.fill(`测试查询_${tab.name}`);
    await expect(
      searchBox,
      `「${tab.name}」Tab 下搜索框未能正常输入。`,
    ).toHaveValue(`测试查询_${tab.name}`);
    await attachScreenshot(page, testInfo, `EXP-002-搜索-${tab.name}tab`);

    await searchBox.clear();
    await expect(
      searchBox,
      `「${tab.name}」Tab 下搜索框清空后仍有内容。`,
    ).toHaveValue("");
  }
});

// ---- EXP-003: 进入我的专家 ----

test("EXP-003：从专家 tab 进入「我的专家」", async ({ page }, testInfo) => {
  test.skip(
    /#\/(?:login|register)$/.test(page.url()),
    "当前客户端尚未登录，本用例需要先完成登录。",
  );

  await goToExperts(page);
  await switchTab(page, "专家", /#\/experts(?:\/)?$/);

  const myExpertsButton = page.getByRole("button", { name: "我的专家", exact: true });
  await expect(
    myExpertsButton,
    "专家 tab 下没有找到「我的专家」按钮。",
  ).toBeVisible();
  await myExpertsButton.click();

  await expect(
    page,
    "点击「我的专家」后没有跳转到 /experts/my。",
  ).toHaveURL(/#\/experts\/my(?:\/)?$/);

  await attachScreenshot(page, testInfo, "EXP-003-我的专家");
});

// ---- 公共：创建技能 ----

async function createSkill(page, skillName, description) {
  // 点击「添加技能」→「创建技能」
  const addSkillButton = page.getByRole("button", { name: "添加技能", exact: true });
  await addSkillButton.click();
  await page.getByText("创建技能", { exact: true }).first().click();

  // 等待弹窗中的输入框出现
  const nameInput = page.getByPlaceholder("例如：周报自动汇总");
  await expect(
    nameInput,
    "点击「创建技能」后创建弹窗的名称输入框未出现。",
  ).toBeVisible({ timeout: 10_000 });

  // 填写表单
  await nameInput.fill(skillName);
  await page.getByPlaceholder(/描述这个技能的目标/).fill(description);

  // 保存
  await page.getByRole("button", { name: "创建" }).click();

  // 弹窗关闭后，确认新技能出现在列表中
  await expect(
    page.getByText(skillName, { exact: false }).first(),
    `创建技能后列表中未找到包含 "${skillName}" 的技能。`,
  ).toBeVisible({ timeout: 15_000 });
}

// ---- 公共：删除技能 ----

async function deleteSkill(page, skillName) {
  // 在卡片上找到三点按钮：通过技能名称定位卡片，再找其中无文字按钮
  const cardText = page.getByText(skillName, { exact: false }).first();
  const cardContainer = cardText.locator("..");
  const moreButton = cardContainer.locator("button").filter({ hasText: "" }).last();
  await moreButton.click();

  // 点击卸载
  await page.getByText("卸载", { exact: true }).first().click();

  // 确认对话框中点击卸载按钮
  const confirmButton = page.getByRole("button", { name: "卸载" });
  await confirmButton.click();

  // 确认已从列表移除
  await expect(
    page.getByText(skillName, { exact: false }),
    "卸载后技能名称仍出现在列表中。",
  ).toHaveCount(0, { timeout: 10_000 });
}

// ---- EXP-006: 创建技能 ----

test("EXP-006：创建技能，填写表单并保存", async ({ page }, testInfo) => {
  test.skip(
    /#\/(?:login|register)$/.test(page.url()),
    "当前客户端尚未登录，本用例需要先完成登录。",
  );

  await goToExperts(page);
  await switchTab(page, "技能", /#\/experts\/skills$/);

  const skillName = "testskill";

  // 步骤1：点击「添加技能」打开下拉
  await page.getByRole("button", { name: "添加技能", exact: true }).click();
  await attachScreenshot(page, testInfo, "EXP-006-步骤1-添加技能下拉");

  // 步骤2：点击「创建技能」打开弹窗
  await page.getByText("创建技能", { exact: true }).first().click();
  const nameInput = page.getByPlaceholder("例如：周报自动汇总");
  await expect(
    nameInput,
    "创建弹窗的名称输入框未出现。",
  ).toBeVisible({ timeout: 10_000 });

  // 步骤3：填写表单
  await nameInput.fill(skillName);
  await page.getByPlaceholder(/描述这个技能的目标/).fill("自动化测试创建的技能，验证后可删除。");
  await attachScreenshot(page, testInfo, "EXP-006-步骤2-填写表单");

  // 步骤4：保存
  await page.getByRole("button", { name: "创建" }).click();
  await expect(
    page.getByText(skillName, { exact: false }).first(),
    `创建技能后列表中未找到 "${skillName}"。`,
  ).toBeVisible({ timeout: 15_000 });
  await attachScreenshot(page, testInfo, "EXP-006-步骤3-创建成功");

  // 步骤5：卸载清理
  const cardText = page.getByText(skillName, { exact: false }).first();
  const cardContainer = cardText.locator("..");
  await cardContainer.locator("button").filter({ hasText: "" }).last().click();
  await attachScreenshot(page, testInfo, "EXP-006-步骤4-卸载菜单");

  await page.getByText("卸载", { exact: true }).first().click();
  await page.getByRole("button", { name: "卸载" }).click();
  await expect(
    page.getByText(skillName, { exact: false }),
    "卸载后技能仍出现在列表中。",
  ).toHaveCount(0, { timeout: 10_000 });
  await attachScreenshot(page, testInfo, "EXP-006-步骤5-卸载完成");
});

// ---- EXP-007: 技能详情 ----

test("EXP-007：点击技能卡片查看详情并可返回", async ({ page }, testInfo) => {
  test.skip(
    /#\/(?:login|register)$/.test(page.url()),
    "当前客户端尚未登录，本用例需要先完成登录。",
  );

  await goToExperts(page);
  await switchTab(page, "技能", /#\/experts\/skills$/);

  const skillName = "testskill";
  await createSkill(page, skillName, "用于测试技能详情展示。");
  await attachScreenshot(page, testInfo, "EXP-007-步骤1-技能已创建");

  // 点击卡片进入详情
  await page.getByText(skillName, { exact: false }).first().click();
  await expect(
    page.getByText("返回全部技能", { exact: true }),
    "进入技能详情后没有找到「返回全部技能」。",
  ).toBeVisible({ timeout: 15_000 });
  await attachScreenshot(page, testInfo, "EXP-007-步骤2-技能详情");

  // 返回列表
  await page.getByText("返回全部技能", { exact: true }).click();
  await expect(page).toHaveURL(/#\/experts\/skills$/);
  await attachScreenshot(page, testInfo, "EXP-007-步骤3-返回列表");

  // 清理
  await deleteSkill(page, skillName);
});

// ---- EXP-008: 编辑技能 ----

test("EXP-008：编辑已安装技能", async ({ page }, testInfo) => {
  test.skip(
    /#\/(?:login|register)$/.test(page.url()),
    "当前客户端尚未登录，本用例需要先完成登录。",
  );

  await goToExperts(page);
  await switchTab(page, "技能", /#\/experts\/skills$/);

  const skillName = "testskill";
  await createSkill(page, skillName, "用于测试技能编辑。");
  await attachScreenshot(page, testInfo, "EXP-008-步骤1-技能已创建");

  // 点击三点按钮打开菜单
  const cardText = page.getByText(skillName, { exact: false }).first();
  const cardContainer = cardText.locator("..");
  await cardContainer.locator("button").filter({ hasText: "" }).last().click();
  await attachScreenshot(page, testInfo, "EXP-008-步骤2-操作菜单");

  // 点击编辑
  await page.getByText("编辑", { exact: true }).first().click();

  // 修改描述
  const newDescription = "编辑后的测试技能描述";
  const descTextbox = page.getByPlaceholder(/描述这个技能/);
  await expect(
    descTextbox,
    "点击编辑后没有进入编辑界面。",
  ).toBeVisible({ timeout: 15_000 });
  await descTextbox.clear();
  await descTextbox.fill(newDescription);
  await attachScreenshot(page, testInfo, "EXP-008-步骤3-编辑表单");

  // 保存
  await page.getByRole("button", { name: "保存" }).click();

  // 重新打开详情验证
  await page.getByText(skillName, { exact: false }).first().click();
  await expect(
    page.getByText(newDescription, { exact: false }).first(),
    "编辑保存后，新描述未出现在详情中。",
  ).toBeVisible({ timeout: 15_000 });
  await attachScreenshot(page, testInfo, "EXP-008-步骤4-编辑后详情");

  // 返回列表并清理
  await page.getByText("返回全部技能", { exact: true }).click();
  await expect(page).toHaveURL(/#\/experts\/skills$/);
  await deleteSkill(page, skillName);
  await attachScreenshot(page, testInfo, "EXP-008-步骤5-清理完成");
});

// ---- EXP-009: 连接器开关 ----

test("EXP-009：连接器开关切换", async ({ page }, testInfo) => {
  test.skip(
    /#\/(?:login|register)$/.test(page.url()),
    "当前客户端尚未登录，本用例需要先完成登录。",
  );

  await goToExperts(page);
  await switchTab(page, "工具", /#\/experts\/connectors$/);

  const toolName = "testconnector";

  // 进入我的工具
  await page.getByRole("button", { name: "我的工具", exact: true }).click();

  // 创建连接器
  await page.getByRole("button", { name: "【创建】" }).click();
  const nameInput = page.getByPlaceholder("例如：企业内部 ERP");
  await expect(nameInput, "创建工具表单未出现。").toBeVisible({ timeout: 10_000 });
  await nameInput.fill(toolName);
  await page.getByPlaceholder("https://api.example.com/mcp").fill(
    "https://mcp.map.baidu.com/mcp?ak=skVXX9PitBGesHOdLqUbHQDsAFd",
  );
  const createBtn = page.getByRole("button", { name: "创建", exact: true });
  await expect(createBtn, "创建按钮未启用，请检查表单必填字段是否已填写。").toBeEnabled({ timeout: 10_000 });
  await createBtn.click();
  await expect(
    page.getByText(toolName, { exact: false }).first(),
    "创建连接器后列表中未找到。",
  ).toBeVisible({ timeout: 15_000 });
  await attachScreenshot(page, testInfo, "EXP-009-步骤1-连接器已创建");

  // 找到连接器卡片上的开关并切换
  const toolCard = page.getByText(toolName, { exact: false }).first();
  const cardContainer = toolCard.locator("..");
  // 卡片的第一个无文字按钮是开关（绿色toggle），第二个是三点
  const toggleSwitch = cardContainer.locator("button").filter({ hasText: "" }).first();
  await toggleSwitch.click();
  await page.waitForTimeout(300);
  await attachScreenshot(page, testInfo, "EXP-009-步骤2-开关已切换");

  // 再次切换回来
  await toggleSwitch.click();
  await page.waitForTimeout(300);
  await attachScreenshot(page, testInfo, "EXP-009-步骤3-开关已恢复");

  // 清理：删除连接器（点删除即删，无确认弹窗）
  await page.getByText(toolName, { exact: false }).first().locator("..").locator("..")
    .locator("button").filter({ hasText: "" }).last().click();
  await page.getByText("删除", { exact: true }).first().click();
  await page.waitForTimeout(300);
  await attachScreenshot(page, testInfo, "EXP-009-步骤4-删除完成");
});

// ---- EXP-010: 新增自定义工具 ----

test("EXP-010：在工具 tab 下新增自定义工具", async ({ page }, testInfo) => {
  test.skip(
    /#\/(?:login|register)$/.test(page.url()),
    "当前客户端尚未登录，本用例需要先完成登录。",
  );

  await goToExperts(page);
  await switchTab(page, "工具", /#\/experts\/connectors$/);

  const toolName = "testtool";

  // 进入我的工具
  const myToolsButton = page.getByRole("button", { name: "我的工具", exact: true });
  await expect(
    myToolsButton,
    "工具 tab 下没有找到「我的工具」按钮。",
  ).toBeVisible();
  await myToolsButton.click();
  await attachScreenshot(page, testInfo, "EXP-010-步骤1-我的工具");

  // 点击创建
  await page.getByRole("button", { name: "【创建】" }).click();

  // 填写表单
  const nameInput = page.getByPlaceholder("例如：企业内部 ERP");
  await expect(
    nameInput,
    "创建工具表单中没有找到名称输入框。",
  ).toBeVisible({ timeout: 10_000 });
  await nameInput.fill(toolName);
  await page.getByPlaceholder("https://api.example.com/mcp").fill(
    "https://mcp.map.baidu.com/mcp?ak=skVXX9PitBGesHOdLqUbHQDsAFd",
  );
  await attachScreenshot(page, testInfo, "EXP-010-步骤2-填写工具表单");

  // 保存
  const createBtn = page.getByRole("button", { name: "创建", exact: true });
  await expect(createBtn, "创建按钮未启用。").toBeEnabled({ timeout: 10_000 });
  await createBtn.click();

  // 确认新工具出现在列表中
  await expect(
    page.getByText(toolName, { exact: false }).first(),
    `创建工具后列表中未找到 "${toolName}"。`,
  ).toBeVisible({ timeout: 15_000 });
  await attachScreenshot(page, testInfo, "EXP-010-步骤3-工具创建成功");

  // 清理：删除工具（点删除即删，无确认弹窗）
  await page.getByText(toolName, { exact: false }).first().locator("..").locator("..")
    .locator("button").filter({ hasText: "" }).last().click();
  await page.getByText("删除", { exact: true }).first().click();
  await attachScreenshot(page, testInfo, "EXP-010-步骤4-删除完成");
});

// ---- EXP-011: 工具空态 ----

test("EXP-011：无自定义工具时显示空态", async ({ page }, testInfo) => {
  test.skip(
    /#\/(?:login|register)$/.test(page.url()),
    "当前客户端尚未登录，本用例需要先完成登录。",
  );

  await goToExperts(page);
  await switchTab(page, "工具", /#\/experts\/connectors$/);

  const myToolsButton = page.getByRole("button", { name: "我的工具", exact: true });
  await expect(
    myToolsButton,
    "工具 tab 下没有找到「我的工具」按钮。",
  ).toBeVisible();
  await myToolsButton.click();

  // 验证空态文案
  await expect(
    page.getByText("暂无工具", { exact: false }).first(),
    "无自定义工具时没有显示「暂无工具」。",
  ).toBeVisible();

  await attachScreenshot(page, testInfo, "EXP-011-工具空态");
});
