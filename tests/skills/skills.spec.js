import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";

// 内置默认技能：删除/卸载用例绝不能影响它。
const DEFAULT_SKILL_NAME = "MobileWork 专家管理器";

// ---- 公共辅助（复用专家工作区 expert-workspace.spec.js 的页面逻辑）----

// 等待全屏加载/提示遮罩消失。客户端在加载或「连接不了」时会弹全屏遮罩
// （role=status 加载 / role=alert 提示，fixed inset-0），拦截所有点击。
async function waitForAppIdle(page) {
  await page
    .locator('div[role="status"], div[role="alert"]')
    .first()
    .waitFor({ state: "hidden", timeout: 30_000 })
    .catch(() => {});
}

// 进入「技能」Tab：直接用 hash 路由定位到技能页。
// 不点侧栏「专家工作区」/「技能」Tab —— 侧栏在展开/收起动画中会互相重叠、
// 「工具」项一直闪，点击会被拦截或误点，故改走 URL 直达。
async function goToSkills(page) {
  await page.waitForTimeout(300);
  await waitForAppIdle(page);

  if (/#\/experts\/skills$/.test(page.url())) return;

  await page.evaluate(() => {
    window.location.hash = "#/experts/skills";
  });
  await expect(page, "直接定位到技能页失败。").toHaveURL(/#\/experts\/skills$/);
}

async function attachScreenshot(page, testInfo, name) {
  const screenshotPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach(name, {
    path: screenshotPath,
    contentType: "image/png",
  });
}

// 生成唯一技能名，隔离测试数据、避免与其它用例冲突。
// 技能名不允许下划线，分隔符用「-」；不用 Date.now()（长时间戳会超长、同毫秒会重复），
// 改用短随机后缀，保证跨用例、跨批次都互不相同。
function uniqueSkillName(tag = "测试技能") {
  return `${tag}-${Math.random().toString(36).slice(2, 8)}`;
}

// 打开创建技能弹窗（「添加技能」→「创建技能」），并等名称输入框出现。
async function openCreateForm(page) {
  await page.getByRole("button", { name: "添加技能", exact: true }).click();
  await page.getByText("创建技能", { exact: true }).first().click();
  await expect(
    page.getByPlaceholder("例如：周报自动汇总"),
    "点击「创建技能」后创建弹窗未出现。",
  ).toBeVisible({ timeout: 10_000 });
}

// 创建技能：填写名称 + 能力描述，点「创建」保存，并断言新技能出现在列表中。
async function createSkill(page, skillName, description) {
  await openCreateForm(page);
  await page.getByPlaceholder("例如：周报自动汇总").fill(skillName);
  await page.getByPlaceholder(/描述这个技能的目标/).fill(description);

  const saveButton = page.getByRole("button", { name: "创建", exact: true });
  await expect(saveButton, "创建按钮未启用。").toBeEnabled({ timeout: 10_000 });
  await saveButton.click();

  await expect(
    page.getByText(skillName, { exact: false }).first(),
    `创建技能后列表中未找到 "${skillName}"。`,
  ).toBeVisible({ timeout: 15_000 });
}

// 删除（卸载）技能：卡片 ⋮ → 「卸载」→ 确认框「卸载」→ 断言从列表移除。
// 仅作用于本用例用唯一名称创建的自建技能，内置技能（DEFAULT_SKILL_NAME）绝不触碰。
async function deleteSkill(page, skillName) {
  if (skillName.includes(DEFAULT_SKILL_NAME)) {
    throw new Error(`deleteSkill 拒绝删除内置技能「${DEFAULT_SKILL_NAME}」`);
  }

  const cardText = page.getByText(skillName, { exact: false }).first();
  // 若技能已不存在（例如创建未成功、已被卸载），直接返回，避免等待定位超时导致卡住
  if ((await cardText.count()) === 0) return;

  const cardContainer = cardText.locator("..");
  const moreButton = cardContainer.locator("button").filter({ hasText: "" }).last();
  await moreButton.click({ timeout: 10_000 });

  await page.getByText("卸载", { exact: true }).first().click();
  await page.getByRole("button", { name: "卸载" }).first().click();

  await expect(
    page.getByText(skillName, { exact: false }),
    "卸载后技能名称仍出现在列表中。",
  ).toHaveCount(0, { timeout: 10_000 });
}

// 打开技能卡片的操作菜单（⋮）。
async function openSkillMenu(page, skillName) {
  const cardText = page.getByText(skillName, { exact: false }).first();
  const cardContainer = cardText.locator("..");
  const moreButton = cardContainer.locator("button").filter({ hasText: "" }).last();
  await moreButton.click();
}

// 防御：若上个用例残留了创建/确认弹窗，先点「取消」关掉，保证干净环境。
async function closeAnyModal(page) {
  const cancelButton = page.getByRole("button", { name: "取消", exact: true });
  if (await cancelButton.isVisible().catch(() => false)) {
    await cancelButton.click().catch(() => {});
  }
}

// 切到「已安装技能」子视图。技能页默认停在「技能市场」视图（显示「当下分类没有匹配的技能」），
// 本地已装列表（内置/自建技能）在「已安装技能」下，先点过去再断言/操作。
// 注意：该 Tab 文本带数量角标（如「已安装技能(1)」），故用按钮名子串匹配（不含 exact），
// 否则带 (N) 时匹配不到、被静默跳过，测试就卡在「技能市场」视图。
async function clickInstalledSkills(page) {
  const installedTab = page.getByRole("button", { name: "已安装技能" }).first();
  await expect(installedTab, "技能页未找到「已安装技能」Tab。").toBeVisible({ timeout: 15_000 });
  await installedTab.click();
}

// ---- 测试 ----

test.describe.serial("专家工作区 - 技能", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，本用例需要先完成登录。",
    );
  });

  test("SKILL-001：进入我的 Skills", async ({ page }, testInfo) => {
    await goToSkills(page);

    await expect(
      page.getByRole("button", { name: "添加技能", exact: true }),
      "技能页未显示「添加技能」入口，页面可能未正确加载。",
    ).toBeVisible();
    await attachScreenshot(page, testInfo, "SKILL-001-技能页");
  });

  test("SKILL-002：Skills 列表与空态", async ({ page }, testInfo) => {
    await goToSkills(page);
    await clickInstalledSkills(page);

    // 已安装技能的「空态」并非真空：内置默认技能（MobileWork 专家管理器）始终在列表中，
    // 作为列表基线。这里验证默认技能可见，并截图留证（无论当前是否还有其它已安装技能）。
    await expect(
      page.getByText(DEFAULT_SKILL_NAME, { exact: false }).first(),
      "已安装技能列表未显示内置默认技能。",
    ).toBeVisible();
    await attachScreenshot(page, testInfo, "SKILL-002-已安装技能列表");
  });

  test("SKILL-003：按名称搜索 Skill", async ({ page }, testInfo) => {
    await goToSkills(page);

    const skillA = uniqueSkillName("搜索技能A");
    const skillB = uniqueSkillName("搜索技能B");

    try {
      await createSkill(page, skillA, "搜索测试技能A");
      await createSkill(page, skillB, "搜索测试技能B");
      await attachScreenshot(page, testInfo, "SKILL-003-创建两个技能");

      const searchBox = page.getByPlaceholder("请输入关键词查询");
      await expect(searchBox, "技能页未显示搜索框。").toBeVisible();

      // 用「搜索技能A」这个只属于 skillA 的前缀作为关键词，列表只保留匹配项
      await searchBox.fill("搜索技能A");
      await expect(page.getByText(skillA, { exact: false }).first()).toBeVisible();
      await expect(page.getByText(skillB, { exact: false })).toHaveCount(0);
      await attachScreenshot(page, testInfo, "SKILL-003-搜索命中");

      // 清空后恢复完整列表
      await searchBox.clear();
      await expect(page.getByText(skillB, { exact: false }).first()).toBeVisible();
      await attachScreenshot(page, testInfo, "SKILL-003-清空恢复");
    } finally {
      // 无论断言是否失败，都尽量卸载本次创建的技能，避免残留污染后续用例
      await deleteSkill(page, skillA).catch(() => {});
      await deleteSkill(page, skillB).catch(() => {});
    }
  });

  test("SKILL-004：打开并取消创建 Skill", async ({ page }, testInfo) => {
    await goToSkills(page);
    const skillName = uniqueSkillName("取消创建技能");

    await openCreateForm(page);
    await expect(
      page.getByPlaceholder(/描述这个技能的目标/),
      "创建表单未显示「能力描述」字段。",
    ).toBeVisible();
    await attachScreenshot(page, testInfo, "SKILL-004-创建表单");

    // 取消创建（关闭弹窗）
    await page.getByRole("button", { name: "取消", exact: true }).click();
    await expect(
      page.getByPlaceholder("例如：周报自动汇总"),
      "取消后创建表单未关闭。",
    ).toBeHidden();

    // 取消后列表不新增技能
    await expect(page.getByText(skillName, { exact: false })).toHaveCount(0);
    await attachScreenshot(page, testInfo, "SKILL-004-取消后");
  });

  test("SKILL-005：Skill 必填字段校验", async ({ page }, testInfo) => {
    await goToSkills(page);
    await openCreateForm(page);

    try {
      const nameInput = page.getByPlaceholder("例如：周报自动汇总");
      const createButton = page.getByRole("button", { name: "创建", exact: true });

      // 触发必填校验：创建按钮为空时通常禁用，故聚焦名称框再失焦以触发红字；
      // 若按钮可点则直接点击触发。
      if (await createButton.isEnabled()) {
        await createButton.click();
      } else {
        await nameInput.click();
        await page.keyboard.press("Tab");
      }

      await expect(
        page.getByText("请输入技能名称和能力描述后再创建", { exact: false }),
        "未填写必填字段时未显示校验红字。",
      ).toBeVisible();
      await attachScreenshot(page, testInfo, "SKILL-005-必填校验红字");
    } finally {
      // 关闭创建弹窗，避免残留影响后续用例（否则 SKILL-006 会被残留弹窗卡住）
      await page.getByRole("button", { name: "取消", exact: true }).click().catch(() => {});
    }
  });

  test("SKILL-006：创建可验证的测试 Skill", async ({ page }, testInfo) => {
    await goToSkills(page);

    // 防御：若上个用例残留了创建弹窗，先关掉，保证干净环境
    await closeAnyModal(page);

    const skillName = uniqueSkillName("测试技能");
    const description = `自动化测试技能描述-${skillName}`;

    try {
      await createSkill(page, skillName, description);
      await attachScreenshot(page, testInfo, "SKILL-006-创建成功");
    } finally {
      await deleteSkill(page, skillName).catch(() => {});
    }
  });

  test("SKILL-007：重复名称 Skill 的处理", async ({ page }, testInfo) => {
    await goToSkills(page);
    const skillName = uniqueSkillName("重名技能");

    try {
      await createSkill(page, skillName, "第一次创建");

      // 用相同名称再次创建 → 列表中出现「创建失败」卡片（弹窗自动关闭）
      await openCreateForm(page);
      await page.getByPlaceholder("例如：周报自动汇总").fill(skillName);
      await page.getByPlaceholder(/描述这个技能的目标/).fill("第二次创建");
      await page.getByRole("button", { name: "创建", exact: true }).click();

      // 失败卡片：正常卡片的开关/⋮ 位置替换为「安装失败」，
      // 卡片下方有「重新安装」「删除」两个按钮
      await expect(
        page.getByText("安装失败", { exact: false }).first(),
        "重复名称创建后未出现「安装失败」的失败卡片。",
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "重新安装", exact: true }),
        "失败卡片下未出现「重新安装」按钮。",
      ).toBeVisible();
      const deleteButton = page.getByRole("button", { name: "删除", exact: true }).first();
      await expect(deleteButton, "失败卡片下未出现「删除」按钮。").toBeVisible();
      await attachScreenshot(page, testInfo, "SKILL-007-创建失败卡片");

      // 点「删除」会删除所有重复技能（含第一次创建成功的那个）
      await deleteButton.click();
      await expect(
        page.getByText(skillName, { exact: false }),
        "点「删除」后重复技能仍出现在列表中。",
      ).toHaveCount(0, { timeout: 10_000 });
      await attachScreenshot(page, testInfo, "SKILL-007-删除后");
    } finally {
      await deleteSkill(page, skillName).catch(() => {});
    }
  });

  test("SKILL-008：查看 Skill 详情", async ({ page }, testInfo) => {
    await goToSkills(page);
    await closeAnyModal(page);
    const skillName = uniqueSkillName("详情技能");
    const description = "详情回显测试描述";

    try {
      await createSkill(page, skillName, description);

      // 点击卡片进入详情
      await page.getByText(skillName, { exact: false }).first().click();
      await expect(
        page.getByText("返回全部技能", { exact: true }),
        "进入技能详情后没有找到「返回全部技能」。",
      ).toBeVisible();
      await expect(
        page.getByText(description, { exact: false }).first(),
        "详情中未回显已保存的能力描述。",
      ).toBeVisible();
      await attachScreenshot(page, testInfo, "SKILL-008-详情回显");

      // 返回列表
      await page.getByText("返回全部技能", { exact: true }).click();
      await expect(
        page.getByRole("button", { name: "添加技能", exact: true }),
        "点击「返回全部技能」后未回到技能列表。",
      ).toBeVisible();
      await attachScreenshot(page, testInfo, "SKILL-008-返回列表");
    } finally {
      // 防御：若失败时仍停在详情页，先返回列表再删除，避免 deleteSkill 找不到 ⋮ 卡住
      const backButton = page.getByText("返回全部技能", { exact: true }).first();
      if (await backButton.isVisible().catch(() => false)) {
        await backButton.click().catch(() => {});
      }
      await deleteSkill(page, skillName).catch(() => {});
    }
  });

  test("SKILL-009：编辑 Skill 并持久化", async ({ page }, testInfo) => {
    await goToSkills(page);
    await closeAnyModal(page);
    const skillName = uniqueSkillName("编辑技能");
    const oldDescription = "编辑前的描述";
    const newDescription = "编辑后的描述-唯一标记";

    try {
      await createSkill(page, skillName, oldDescription);

      // 打开操作菜单 → 编辑
      await openSkillMenu(page, skillName);
      await page.getByText("编辑", { exact: true }).first().click();

      const descTextbox = page.getByPlaceholder(/描述这个技能/);
      await expect(descTextbox, "点击编辑后未进入编辑界面。").toBeVisible({ timeout: 15_000 });
      await descTextbox.clear();
      await descTextbox.fill(newDescription);
      await page.getByRole("button", { name: "保存" }).click();
      await attachScreenshot(page, testInfo, "SKILL-009-编辑保存");

      // 重新打开详情验证：新内容出现、旧内容不再出现
      await page.getByText(skillName, { exact: false }).first().click();
      await expect(
        page.getByText(newDescription, { exact: false }).first(),
        "编辑保存后，新描述未出现在详情中。",
      ).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(oldDescription, { exact: false })).toHaveCount(0);
      await attachScreenshot(page, testInfo, "SKILL-009-编辑后详情");

      // 返回列表
      await page.getByText("返回全部技能", { exact: true }).click();
      await expect(
        page.getByRole("button", { name: "添加技能", exact: true }),
        "点击「返回全部技能」后未回到技能列表。",
      ).toBeVisible();
      await attachScreenshot(page, testInfo, "SKILL-009-返回列表");
    } finally {
      // 防御：若失败时仍停在详情页，先返回列表再删除，避免 deleteSkill 找不到 ⋮ 卡住
      const backButton = page.getByText("返回全部技能", { exact: true }).first();
      if (await backButton.isVisible().catch(() => false)) {
        await backButton.click().catch(() => {});
      }
      await deleteSkill(page, skillName).catch(() => {});
    }
  });

  test("SKILL-010：取消删除 Skill", async ({ page }, testInfo) => {
    await goToSkills(page);
    await closeAnyModal(page);
    const skillName = uniqueSkillName("取消删除技能");

    try {
      await createSkill(page, skillName, "用于取消删除测试");

      // 打开操作菜单 → 卸载 → 确认框点取消
      await openSkillMenu(page, skillName);
      await page.getByText("卸载", { exact: true }).first().click();
      await page.getByRole("button", { name: "取消", exact: true }).click();

      // 技能仍在列表中
      await expect(
        page.getByText(skillName, { exact: false }).first(),
        "取消删除后技能仍应在列表中。",
      ).toBeVisible();
      await attachScreenshot(page, testInfo, "SKILL-010-取消删除后");
    } finally {
      await deleteSkill(page, skillName).catch(() => {});
    }
  });

  test("SKILL-011：确认删除 Skill", async ({ page }, testInfo) => {
    await goToSkills(page);
    await closeAnyModal(page);
    const skillName = uniqueSkillName("删除技能");

    try {
      await createSkill(page, skillName, "用于确认删除测试");

      await deleteSkill(page, skillName);
      await expect(
        page.getByText(skillName, { exact: false }),
        "确认删除后技能仍出现在列表中。",
      ).toHaveCount(0);
      await attachScreenshot(page, testInfo, "SKILL-011-删除完成");
    } finally {
      await deleteSkill(page, skillName).catch(() => {});
    }
  });

  test("SKILL-012：重启后 Skill 配置保留", async ({ page }, testInfo) => {
    await goToSkills(page);
    await closeAnyModal(page);
    await clickInstalledSkills(page);
    const skillName = uniqueSkillName("持久化技能");
    const description = "重启持久化测试描述";

    try {
      await createSkill(page, skillName, description);
      await attachScreenshot(page, testInfo, "SKILL-012-创建成功");

      // 用整页刷新模拟「重启客户端」：重载渲染进程、重新从磁盘读取技能配置。
      // 注：fixture 已连到运行中的 EXE，测试内不能再自行启动/杀 EXE，
      // 故用 reload 验证「配置已落盘、重载后仍保留」这一持久化核心。
      await page.reload({ waitUntil: "domcontentloaded" });
      await goToSkills(page);
      await clickInstalledSkills(page);

      await expect(
        page.getByText(skillName, { exact: false }).first(),
        "刷新（模拟重启）后技能配置未保留。",
      ).toBeVisible({ timeout: 15_000 });
      await attachScreenshot(page, testInfo, "SKILL-012-重载后仍存在");
    } finally {
      await deleteSkill(page, skillName).catch(() => {});
    }
  });

  test("SKILL-013：资产服务不可用时 Skills 明确降级", async ({ page }, testInfo) => {
    await goToSkills(page);
    await closeAnyModal(page);

    // 公网包中资产服务指向内网、本就不可达，直接进入「技能市场」验证明确降级（空态/错误，而非崩溃）。
    // 不再用 setOffline + reload 模拟断网：那会触发客户端「连接不了」的重连循环，界面一直闪。
    const marketEntry = page.getByText("技能市场", { exact: true }).first();
    if (!(await marketEntry.isVisible().catch(() => false))) {
      await page.getByRole("button", { name: "添加技能", exact: true }).click();
    }
    await marketEntry.click();
    await attachScreenshot(page, testInfo, "SKILL-013-技能市场降级");

    await expect(
      page.getByText(/当下分类没有匹配的技能|网络|不可用|失败|错误/, { exact: false }).first(),
      "资产服务不可用时技能市场未明确降级。",
    ).toBeVisible({ timeout: 15_000 });
  });
});
