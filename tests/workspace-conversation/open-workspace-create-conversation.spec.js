import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";

test("打开当前工作区并建立新对话", async ({ page }, testInfo) => {
  test.skip(
    !/#\/workspace\/[^/]+(?:\/|$)/.test(page.url()),
    "当前客户端尚未登录或未进入工作区，本用例需要先完成登录。",
  );

  await page
    .getByRole("button", { name: "新建任务", exact: true })
    .first()
    .click();

  await expect
    .poll(() => page.url(), {
      message: "点击“新建任务”后没有进入工作区的新对话页面。",
    })
    .toMatch(/#\/workspace\/[^/]+\/session$/);

  await expect(
    page.getByText("MobileWork，我帮你", { exact: true }).first(),
    "新对话欢迎页面没有显示。",
  ).toBeVisible();

  const composer = page.locator(
    '[contenteditable="true"][aria-placeholder*="今天帮你做些什么"], ' +
    '[contenteditable="true"][aria-placeholder*="What can I help you with"]',
  ).last();

  await expect(
    composer,
    "新对话页面没有显示消息输入框。",
  ).toBeVisible();

  await expect(
    page.locator('[data-message-role="user"], [data-message-role="assistant"]'),
    "新对话页面不应包含旧对话消息。",
  ).toHaveCount(0);

  const screenshotPath = testInfo.outputPath(
    "open-workspace-create-conversation.png",
  );
  await page.screenshot({ path: screenshotPath, fullPage: true });
  await testInfo.attach("打开工作区并建立新对话", {
    path: screenshotPath,
    contentType: "image/png",
  });
});
