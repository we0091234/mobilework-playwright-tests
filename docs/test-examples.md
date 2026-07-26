# 现有测试示例说明

当前共有 3 个测试文件、9 条测试。运行前先完成根目录 README 中的安装和本地配置。

## 公共 fixture

三个示例文件都从下面的公共 fixture 导入：

```js
import {
  expect,
  test,
} from "../../lib/fixtures/mobilework.fixture.js";
```

测试通过 `async ({ page })` 获得 MobileWork 主窗口：

```js
test("示例", async ({ page }) => {
  await expect(page.locator("#root")).toBeVisible();
});
```

fixture 负责启动或连接 MobileWork、等待客户端初始化完成、提供页面以及测试后的
连接清理。测试文件只负责业务操作和断言。

## 消息冒烟测试

文件：

```text
tests/smoke/message.spec.js
```

运行：

```powershell
pnpm test:message
```

前置条件：

- 客户端已经登录；
- 当前账号配置了可用模型；
- 模型网络正常且账户余额充足；
- 当前页面可以看到消息输入框。

测试流程：

1. 找到消息输入框；
2. 使用时间戳生成唯一标识；
3. 发送要求模型原样回复唯一标识的消息；
4. 检查本次用户消息已展示；
5. 等待包含唯一标识的助手回复；
6. 同时监测本次消息之后出现的模型或 Agent 错误；
7. 校验成功回复并保存截图。

唯一标识用于避免把历史回复误认为本次回复：

```js
const marker = `PLAYWRIGHT_OK_${Date.now()}`;
```

出现 `402 Payment Required` 表示 Playwright 已完成发送，但模型账户余额不足。该
用例应失败，需要充值或切换模型，不能仅记录日志后返回。

## 工作区新对话测试

文件：

```text
tests/workspace-conversation/open-workspace-create-conversation.spec.js
```

运行：

```powershell
pnpm test:workspace-conversation
```

前置条件：

- 客户端已经登录；
- 当前页面已经进入某个工作区。

测试流程：

1. 点击“新建任务”；
2. 检查 URL 进入工作区的新会话地址；
3. 检查新会话欢迎内容；
4. 检查消息输入框可见；
5. 检查新会话没有带入旧消息；
6. 保存成功截图。

副作用：当前账号中会留下一个新的空对话。

## 注册登录测试

文件：

```text
tests/auth/register-login.spec.js
```

运行全部 7 条测试：

```powershell
pnpm test:auth
```

其中包括：

1. 登录页显示完整的登录控件；
2. “记住登录”可以勾选和取消；
3. 错误账号密码不能登录；
4. 可以从登录页进入注册页并返回；
5. 注册页显示完整的注册控件；
6. 两次密码不一致会提示错误；
7. 注册成功后可以使用新账号登录。

运行其中一条：

```powershell
pnpm test -- tests/auth/register-login.spec.js --grep "记住登录"
```

这组测试会：

- 退出当前账号；
- 向当前后端提交错误登录请求；
- 创建一个以 `pw_auto_` 开头的新账号；
- 最终登录新创建的账号。

只允许在测试环境运行，不要使用生产账号和生产后端。测试账号需要按后端规则定期
清理。新账号通常没有原账号的模型、工作区和凭据配置。

## 推荐运行顺序

日常功能检查：

```powershell
pnpm test:workspace-conversation
pnpm test:message
```

注册登录模块单独执行：

```powershell
pnpm test:auth
```

目前不建议在日常账号上直接执行 `pnpm test` 后不检查状态，因为全量测试包含注册
流程，可能将客户端切换到没有模型配置的新账号。CI 全量运行需要专用后端、账号和
测试数据清理策略。

## 失败后是否继续

Playwright 默认只停止当前失败用例，然后继续执行下一条。当前模块只有一条测试时，
失败后没有下一条可执行，看起来会像整个测试停止。

致命错误应直接抛出：

```js
throw new Error(`模型执行失败：${errorText}`);
```

不要只 `console.log()` 后返回，否则报告会错误地显示通过。
