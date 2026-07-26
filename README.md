# MobileWork Playwright 自动化测试

本项目使用 Playwright 测试已经安装的 `MobileWork.exe`，不依赖也不包含
MobileWork 源码。

## 5 分钟开始

### 1. 准备环境

- Windows 10/11；
- Node.js 22 或更高版本，建议使用当前 LTS；
- pnpm 11.4.0；
- 已安装 MobileWork。

检查版本：

```powershell
node --version
pnpm --version
```

没有 pnpm 时安装：

```powershell
npm install --global pnpm@11.4.0
```

### 2. 安装测试依赖

```powershell
cd E:\work\mobilework\mobilework_playwright_tests
pnpm install
```

本项目连接 MobileWork 内置 Chromium，不需要执行 `playwright install chromium`。

### 3. 配置 EXE 路径

复制本地配置：

```powershell
Copy-Item mobilework.config.example.json mobilework.config.local.json
```

编辑 `mobilework.config.local.json`：

```json
{
  "executablePath": "D:\\softWare\\mobilework\\MobileWork.exe",
  "cdpPort": 9227
}
```

Windows 路径中的 `\` 在 JSON 中需要写成 `\\`。本地配置已被 Git 忽略，每个人
维护自己的配置，不要修改公共启动代码。

### 4. 运行一条测试

确保 MobileWork 已登录并配置可用模型，然后运行：

```powershell
pnpm test:message
```

成功时会显示：

```text
1 passed
```

## 当前测试模块

| 模块 | 命令 | 用途 | 重要前置条件或副作用 |
|---|---|---|---|
| 消息冒烟 | `pnpm test:message` | 发送消息并校验回复 | 账号需配置可用模型 |
| 工作区对话 | `pnpm test:workspace-conversation` | 新建空对话并检查页面 | 会留下一个新对话 |
| 注册登录 | `pnpm test:auth` | 运行 7 条注册登录测试 | 会退出当前账号、创建并登录新测试账号 |

注册登录模块会改变客户端登录状态，建议单独运行。执行后如需继续测试消息，请重新
登录已配置模型的测试账号。

各模块的完整流程、前置条件和副作用见
[现有测试示例说明](docs/test-examples.md)。

## 常用命令

```powershell
# 查看测试清单，不执行
pnpm test -- --list

# 运行全部测试
pnpm test

# 运行一个目录
pnpm test -- tests/auth

# 运行一个文件
pnpm test -- tests/smoke/message.spec.js

# 按测试名称运行
pnpm test -- tests/auth/register-login.spec.js --grep "错误账号密码不能登录"

# 打开最新 HTML 报告
pnpm show-report
```

`pnpm test -- tests/auth` 中的 `--` 表示将后面的参数传给 Playwright。

一条测试失败后，Playwright 会保存错误、截图和 trace，然后继续运行下一条测试。
全部执行完成后，如果存在失败，命令最终返回退出码 `1`。

## 测试结果

每次运行使用独立的“UTC 时间 + 模块”目录，不会覆盖之前的结果：

```text
test-results/
├─ 20260724-093724-427-workspace-conversation/
└─ 20260724-093900-309-message/

playwright-report/
├─ 20260724-093724-427-workspace-conversation/
└─ 20260724-093900-309-message/
```

失败用例通常包含：

```text
test-failed-1.png
trace.zip
error-context.md
```

打开最新报告：

```powershell
pnpm show-report
```

打开指定旧报告：

```powershell
pnpm exec playwright show-report "playwright-report\具体运行目录"
```

## 编写新测试

在对应模块下创建 `*.spec.js`，并统一使用公共 MobileWork fixture：

```js
import {
  expect,
  test,
} from "../../lib/fixtures/mobilework.fixture.js";

test("打开设置页面后显示模型设置", async ({ page }) => {
  await page.getByRole("button", { name: "设置" }).click();

  await expect(
    page.getByText("模型设置", { exact: true }),
    "设置页面没有显示模型设置入口。",
  ).toBeVisible();
});
```

公共 fixture 会自动：

```text
读取本地配置
→ 连接或启动 MobileWork
→ 等待启动流程完成并进入可操作页面
→ 提供 page
→ 保存失败截图和 trace
→ 清理 Playwright 连接
```

新测试不要直接调用 `launchMobileWork()`，也不要复制 CDP 连接和关闭逻辑。

更完整的定位、等待、断言、截图和测试数据规范见
[如何编写测试](docs/writing-tests.md)。

## 项目结构

```text
mobilework_playwright_tests/
├─ tests/
│  ├─ auth/
│  ├─ smoke/
│  └─ workspace-conversation/
├─ lib/
│  ├─ fixtures/
│  │  └─ mobilework.fixture.js
│  └─ mobilework-app.js
├─ scripts/
│  └─ show-latest-report.js
├─ mobilework.config.example.json
├─ playwright.config.js
└─ package.json
```

测试文件按功能模块划分，不按人员姓名划分。MobileWork 是单实例应用，测试必须
保持串行：

```js
workers: 1,
fullyParallel: false,
```

## 详细文档

- [现有测试示例说明](docs/test-examples.md)
- [如何编写测试](docs/writing-tests.md)
- [常见问题排查](docs/troubleshooting.md)
- [分支与 PR 规范](CONTRIBUTING.md)
