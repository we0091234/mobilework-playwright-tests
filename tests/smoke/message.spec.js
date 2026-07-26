import { expect, test } from "../../lib/fixtures/mobilework.fixture.js";

async function executionErrorTextAfter(page, marker) {
  return page
    .locator(
      'p.whitespace-pre-wrap.text-destructive, ' +
      '[data-testid="agent-error"], [data-status="error"]',
    )
    .evaluateAll((errors, markerText) => {
      const userMessage = [...document.querySelectorAll('[data-message-role="user"]')]
        .find((element) => element.textContent?.includes(markerText));
      if (!userMessage) return "";

      const errorAfterMessage = errors.find((element) =>
        Boolean(userMessage.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING),
      );
      return errorAfterMessage?.textContent?.trim() ?? "";
    }, marker);
}

test("打开 MobileWork，发送消息并收到回复", async ({ page }, testInfo) => {
    test.skip(
      /#\/(?:login|register)$/.test(page.url()),
      "当前客户端尚未登录，消息测试需要先完成登录和模型配置。",
    );

    const composer = page.locator(
      '[contenteditable="true"][aria-placeholder*="今天帮你做些什么"], ' +
      '[contenteditable="true"][aria-placeholder*="What can I help you with"]',
    ).last();

    await expect(
      composer,
      "未找到消息输入框。请先在 MobileWork 中完成登录、模型配置并进入一个会话。",
    ).toBeVisible({ timeout: 60_000 });

    const assistantMessages = page.locator('[data-message-role="assistant"]');
    const userMessages = page.locator('[data-message-role="user"]');
    const userCountBefore = await userMessages.count();

    const marker = `PLAYWRIGHT_OK_${Date.now()}`;
    const prompt = `这是一个自动化测试。请只回复下面这行文本，不要添加其他内容：\n${marker}`;

    await composer.fill(prompt);
    await page.getByRole("button", { name: /运行任务|Run task/ }).click();

    await expect(userMessages).toHaveCount(userCountBefore + 1);
    await expect(userMessages.last()).toContainText(marker);

    // 当前会话可能包含历史错误，而且长会话会虚拟化旧节点，不能依赖消息
    // 总数变化。成功时直接查找含本次唯一标识的助手消息；失败时只读取
    // 本条用户消息之后出现的错误节点。
    const matchingAssistant = assistantMessages.filter({ hasText: marker }).last();

    await expect
      .poll(
        async () => {
          if (await executionErrorTextAfter(page, marker)) return "error";
          if (await matchingAssistant.isVisible().catch(() => false)) return "assistant";
          return "waiting";
        },
        {
          message: "消息已经发出，但既没有收到助手回复，也没有出现可识别的执行错误。",
          timeout: 2 * 60 * 1000,
        },
      )
      .not.toBe("waiting");

    const errorText = await executionErrorTextAfter(page, marker);
    if (errorText) {
      await testInfo.attach("mobilework-execution-error.txt", {
        body: Buffer.from(errorText, "utf8"),
        contentType: "text/plain",
      });
      throw new Error(`MobileWork 模型或 Agent 执行失败：\n${errorText}`);
    }

    await expect(
      matchingAssistant,
      "收到了助手消息，但回复内容与本次自动化测试不匹配。",
    ).toContainText(marker);

    const successScreenshot = testInfo.outputPath("message-success.png");
    await page.screenshot({
      path: successScreenshot,
      fullPage: true,
    });
    await testInfo.attach("message-success.png", {
      path: successScreenshot,
      contentType: "image/png",
    });
});
