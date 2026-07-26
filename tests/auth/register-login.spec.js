import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";

async function logoutIfNeeded(page) {
  await page.waitForLoadState("domcontentloaded");
  if (/#\/(?:login|register)$/.test(page.url())) return;

  const accountTriggers = [
    page.getByRole("button", { name: "账号", exact: true }),
    page.locator('button[title^="账号"]'),
    page.locator('[data-sidebar="sidebar"] button:has(img[alt])').last(),
    page.locator('button:has(img[alt])').last(),
  ];

  let accountOpened = false;
  for (const trigger of accountTriggers) {
    if (await trigger.isVisible().catch(() => false)) {
      await trigger.click();
      accountOpened = true;
      break;
    }
  }

  if (!accountOpened) {
    throw new Error("客户端已登录，但未找到账号菜单入口，无法执行退出登录。");
  }

  const logoutAction = page.getByText("退出登录", { exact: true }).last();
  await expect(
    logoutAction,
    "账号菜单中没有显示“退出登录”。",
  ).toBeVisible();
  await logoutAction.click();

  const confirmLogout = page.getByRole("button", {
    name: "确认登出",
    exact: true,
  });
  const needsConfirmation = await confirmLogout
    .waitFor({ state: "visible", timeout: 2_000 })
    .then(() => true)
    .catch(() => false);
  if (needsConfirmation) {
    await confirmLogout.click();
  }

  await expect(
    page,
    "退出登录后没有返回登录页面。",
  ).toHaveURL(/#\/login$/, { timeout: 30_000 });
}

async function openLoginPage(page) {
  if (page.url().endsWith("#/register")) {
    await page.getByRole("link", { name: "立即登录", exact: true }).click();
  }
  await expect(page).toHaveURL(/#\/login$/);
}

async function openRegisterPage(page) {
  if (page.url().endsWith("#/login")) {
    await page.getByRole("link", { name: "立即注册", exact: true }).click();
  }
  await expect(page).toHaveURL(/#\/register$/);
}

async function attachScreenshot(page, testInfo, name) {
  const screenshotPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach(name, {
    path: screenshotPath,
    contentType: "image/png",
  });
}

test("登录页显示完整的登录控件", async ({ page }, testInfo) => {
  await logoutIfNeeded(page);
  await openLoginPage(page);

  await expect(page.getByPlaceholder("请输入用户名")).toBeVisible();
  await expect(page.getByPlaceholder("请输入密码")).toHaveAttribute(
    "type",
    "password",
  );
  await expect(page.getByText("记住登录", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /登\s*录/ }),
  ).toBeEnabled();
  await expect(
    page.getByRole("link", { name: "立即注册", exact: true }),
  ).toBeVisible();

  await attachScreenshot(page, testInfo, "登录页完整控件");
});

test("记住登录选项可以勾选和取消", async ({ page }) => {
  await logoutIfNeeded(page);
  await openLoginPage(page);

  const rememberLogin = page.getByRole("checkbox");
  const wasChecked = await rememberLogin.isChecked();

  if (wasChecked) {
    await rememberLogin.uncheck();
    await expect(rememberLogin).not.toBeChecked();
    await rememberLogin.check();
    await expect(rememberLogin).toBeChecked();
  } else {
    await rememberLogin.check();
    await expect(rememberLogin).toBeChecked();
    await rememberLogin.uncheck();
    await expect(rememberLogin).not.toBeChecked();
  }
});

test("错误账号密码不能登录", async ({ page }) => {
  await logoutIfNeeded(page);
  await openLoginPage(page);

  await page
    .getByPlaceholder("请输入用户名")
    .fill(`playwright_not_exists_${Date.now()}`);
  await page.getByPlaceholder("请输入密码").fill("invalid-password");
  await page.getByRole("button", { name: /登\s*录/ }).click();

  await expect(page.getByText("账号不存在", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/#\/login$/);
});

test("可以从登录页进入注册页并返回", async ({ page }) => {
  await logoutIfNeeded(page);
  await openLoginPage(page);

  await page.getByRole("link", { name: "立即注册", exact: true }).click();
  await expect(page).toHaveURL(/#\/register$/);
  await expect(
    page.getByText("注册账号", { exact: true }),
  ).toBeVisible();

  await page.getByRole("link", { name: "立即登录", exact: true }).click();
  await expect(page).toHaveURL(/#\/login$/);
});

test("注册页显示完整的注册控件", async ({ page }, testInfo) => {
  await logoutIfNeeded(page);
  await openRegisterPage(page);

  await expect(page.getByPlaceholder("请输入用户名")).toBeVisible();
  await expect(page.getByPlaceholder("请输入显示名称")).toBeVisible();
  await expect(
    page.getByPlaceholder("请输入密码（至少6位）"),
  ).toHaveAttribute("type", "password");
  await expect(
    page.getByPlaceholder("请再次输入密码"),
  ).toHaveAttribute("type", "password");
  await expect(
    page.getByRole("button", { name: /注\s*册/ }),
  ).toBeEnabled();
  await expect(
    page.getByRole("link", { name: "立即登录", exact: true }),
  ).toBeVisible();

  await attachScreenshot(page, testInfo, "注册页完整控件");
});

test("注册时两次密码不一致会提示错误", async ({ page }) => {
  await logoutIfNeeded(page);
  await openRegisterPage(page);

  await page
    .getByPlaceholder("请输入用户名")
    .fill(`pw_invalid_${Date.now()}`);
  await page.getByPlaceholder("请输入密码（至少6位）").fill("abcdef");
  await page.getByPlaceholder("请再次输入密码").fill("abcdefg");
  await page.getByRole("button", { name: /注\s*册/ }).click();

  await expect(
    page.getByText("两次输入的密码不一致", { exact: true }).first(),
  ).toBeVisible();
  await expect(page).toHaveURL(/#\/register$/);
});

test("注册成功后可以使用新账号登录", async ({ page }, testInfo) => {
  const uniqueSuffix = `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
  const username = `pw_auto_${uniqueSuffix}`;
  const displayName = `自动化测试_${uniqueSuffix}`;
  const password = `Pw${uniqueSuffix}Aa`;

  await logoutIfNeeded(page);
  await openRegisterPage(page);

  await page.getByPlaceholder("请输入用户名").fill(username);
  await page.getByPlaceholder("请输入显示名称").fill(displayName);
  await page.getByPlaceholder("请输入密码（至少6位）").fill(password);
  await page.getByPlaceholder("请再次输入密码").fill(password);
  await page.getByRole("button", { name: /注\s*册/ }).click();

  await expect(
    page,
    "注册成功后没有返回登录页面。",
  ).toHaveURL(/#\/login$/, { timeout: 30_000 });
  await expect(
    page.getByText("注册成功，请登录", { exact: true }),
    "返回登录页后没有显示注册成功提示。",
  ).toBeVisible();
  await attachScreenshot(page, testInfo, "注册成功");

  await page.getByPlaceholder("请输入用户名").fill(username);
  await page.getByPlaceholder("请输入密码").fill(password);
  const rememberLogin = page.getByRole("checkbox");
  if (!(await rememberLogin.isChecked())) await rememberLogin.check();
  await page.getByRole("button", { name: /登\s*录/ }).click();

  await expect(
    page,
    "使用刚注册的账号登录后没有进入工作区。",
  ).toHaveURL(/#\/workspace\/[^/]+(?:\/|$)/, { timeout: 30_000 });
  await expect(
    page.getByRole("button", { name: "新建任务", exact: true }).first(),
    "登录成功后没有显示工作区的“新建任务”按钮。",
  ).toBeVisible();
  await attachScreenshot(page, testInfo, "登录成功");
});
