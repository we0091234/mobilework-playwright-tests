# 如何编写 MobileWork 测试

## 1. 按功能选择目录

测试按功能模块划分，不按开发人员姓名划分：

```text
tests/
├─ smoke/
├─ auth/
├─ workspace-conversation/
├─ conversation/
├─ settings/
├─ attachment/
└─ electron/
```

例如模型设置测试放在：

```text
tests/settings/model.spec.js
```

文件名使用小写英文和连字符，并以 `.spec.js` 结尾。

## 2. 使用公共 fixture

可直接复制的模板：

```js
import {
  expect,
  test,
} from "../../lib/fixtures/mobilework.fixture.js";

test("打开设置页面后显示模型设置", async ({ page }) => {
  await test.step("进入设置页面", async () => {
    await page.getByRole("button", { name: "设置" }).click();
  });

  await test.step("检查模型设置入口", async () => {
    await expect(
      page.getByText("模型设置", { exact: true }),
      "设置页面没有显示模型设置入口。",
    ).toBeVisible();
  });
});
```

注意：

- 从公共 fixture 导入，不要直接从 `@playwright/test` 导入；
- 通过 `async ({ page })` 获取 MobileWork 页面；
- 每个异步操作都要使用 `await`；
- 不要在测试中自行启动 EXE 或连接调试端口；
- `test.step()` 可以让 HTML 报告更容易阅读。

## 3. 操作后必须断言

操作示例：

```js
await page.getByRole("button", { name: "新建任务" }).click();
await page.getByPlaceholder("请输入用户名").fill("test-user");
await page.getByRole("checkbox").check();
```

断言示例：

```js
await expect(page.getByText("保存成功")).toBeVisible();
await expect(page).toHaveURL(/#\/settings/);
await expect(page.getByRole("button", { name: "保存" })).toBeEnabled();
```

不能只点击而不检查结果。

## 4. 元素定位顺序

优先使用用户可以感知的属性：

```js
page.getByRole("button", { name: "新建任务" });
page.getByLabel("用户名");
page.getByPlaceholder("请输入用户名");
page.getByText("保存成功", { exact: true });
```

页面提供稳定测试属性时使用：

```js
page.locator('[data-testid="model-picker"]');
```

尽量不要依赖样式类：

```js
// 不推荐，样式调整后容易失效
page.locator(".mt-4.flex.rounded-xl");
```

存在多个同名元素时先缩小范围，必要时使用 `.first()` 或 `.last()`。不要为了让
测试通过而随意添加它们，应确认选择的是正确元素。

## 5. 等待状态

优先使用 Playwright 自动等待：

```js
await expect(page.getByText("保存成功")).toBeVisible();
await expect(page).toHaveURL(/#\/settings/);
```

等待自定义状态时使用：

```js
await expect
  .poll(() => page.url(), {
    message: "点击后没有进入设置页面。",
  })
  .toContain("/settings");
```

不要使用固定休眠：

```js
// 不推荐
await page.waitForTimeout(5000);
```

## 6. 使用唯一测试数据

创建账号、会话或文件时使用唯一名称：

```js
const uniqueId = Date.now();
const username = `pw_auto_${uniqueId}`;
const conversationName = `自动化对话_${uniqueId}`;
```

可以清理的数据应在测试结束后清理；无法自动清理时，需要在 PR 中说明副作用。

## 7. 跳过、失败和软断言

环境前置条件不满足时可以跳过：

```js
test.skip(
  page.url().endsWith("#/login"),
  "本用例需要先登录。",
);
```

用户操作已执行但产品返回错误时，应让用例失败：

```js
throw new Error(`模型执行失败：${errorText}`);
```

多个互不依赖的展示检查可以使用软断言：

```js
await expect.soft(page.getByText("模型设置")).toBeVisible();
await expect.soft(page.getByText("个性化")).toBeVisible();
await expect.soft(page.getByText("系统设置")).toBeVisible();
```

软断言失败后会继续当前用例，最后仍将该用例标记为失败。

## 8. 截图和附件

失败截图和 trace 已自动处理。成功结果需要作为证据时：

```js
test("示例", async ({ page }, testInfo) => {
  const screenshotPath = testInfo.outputPath("success.png");
  await page.screenshot({
    path: screenshotPath,
    fullPage: true,
  });
  await testInfo.attach("success.png", {
    path: screenshotPath,
    contentType: "image/png",
  });
});
```

必须使用 `testInfo.outputPath()`，避免不同测试覆盖同一个截图。

## 9. 运行新测试

先检查测试能否被发现：

```powershell
pnpm test -- --list
```

运行单个文件：

```powershell
pnpm test -- tests/settings/model.spec.js
```

模块稳定后可以在 `package.json` 添加快捷命令：

```json
{
  "scripts": {
    "test:settings": "playwright test tests/settings"
  }
}
```

然后运行：

```powershell
pnpm test:settings
```

## 10. 提交前检查

- 测试可以单独运行；
- 前置条件明确；
- 使用稳定定位；
- 不依赖其他测试产生的数据；
- 不写入账号、密码、Token；
- 操作后有关键结果断言；
- 失败信息能够指出具体步骤；
- 测试数据使用唯一名称；
- 数据副作用已清理或在 PR 中说明；
- 没有修改 `workers: 1` 和 `fullyParallel: false`。
