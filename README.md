# MobileWork Playwright 自动化测试（Python）

本分支使用 Python、pytest 和 Playwright 测试已经安装的 `MobileWork.exe`，不依赖也
不包含 MobileWork 源码。

- Python 实现：当前 `python-playwright` 分支；
- JavaScript 实现：[main 分支](https://github.com/we0091234/mobilework-playwright-tests/tree/main)。

两个分支包含相同的 3 个测试模块和 9 条测试，可用于对照学习。

## 5 分钟开始

### 1. 准备环境

- Windows 10/11；
- uv；
- 已安装 MobileWork。

项目通过 `.python-version` 和 `pyproject.toml` 固定使用 Python 3.13。uv 会自动下载
和管理该 Python 版本，不要求提前在系统中安装 Python 3.13。

检查版本：

```powershell
uv --version
```

如果尚未安装 uv，可参考 [uv 官方安装文档](https://docs.astral.sh/uv/getting-started/installation/)。

### 2. 安装 Python 和测试依赖

```powershell
cd E:\work\mobilework\mobilework_playwright_tests
uv sync
uv run python --version
```

本项目连接 MobileWork 内置 Chromium，不需要执行
`uv run playwright install chromium`。

### 3. 配置 EXE 路径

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
维护自己的配置，不要修改公共启动器。

### 4. 运行一条测试

确保 MobileWork 已登录并配置可用模型，然后运行：

```powershell
uv run python scripts/run_tests.py tests/smoke/test_message.py
```

成功时会显示：

```text
1 passed
```

## 当前测试模块

| 模块 | 命令 | 用途 | 重要前置条件或副作用 |
|---|---|---|---|
| 消息冒烟 | `uv run python scripts/run_tests.py tests/smoke/test_message.py` | 发送消息并校验回复 | 账号需配置可用模型 |
| 工作区对话 | `uv run python scripts/run_tests.py tests/workspace-conversation` | 新建空对话并检查页面 | 会留下一个新对话 |
| 注册登录 | `uv run python scripts/run_tests.py tests/auth` | 运行 7 条注册登录测试 | 会退出当前账号、创建并登录新测试账号 |

注册登录模块会改变客户端登录状态，建议单独运行。执行后如需继续测试消息，请重新
登录已配置模型的测试账号。

各模块的完整流程、前置条件和副作用见
[现有测试示例说明](docs/test-examples.md)。

## 常用命令

```powershell
# 查看测试清单，不执行
uv run python scripts/run_tests.py --collect-only

# 运行全部测试
uv run python scripts/run_tests.py

# 运行一个目录
uv run python scripts/run_tests.py tests/auth

# 运行一个文件
uv run python scripts/run_tests.py tests/smoke/test_message.py

# 按测试名称运行
uv run python scripts/run_tests.py tests/auth -k "错误账号密码不能登录"

# 打开最新 HTML 报告
uv run python scripts/show_latest_report.py
```

一条测试失败后，pytest 会保存错误、截图和 trace，然后继续运行下一条测试。全部
执行完成后，如果存在失败，命令最终返回退出码 `1`。

## 测试结果

每次运行使用独立的“UTC 时间 + 模块”目录，不会覆盖之前的结果：

```text
test-results/
├─ 20260726-140000-123-auth/
└─ 20260726-141500-456-message/

playwright-report/
├─ 20260726-140000-123-auth/
└─ 20260726-141500-456-message/
```

失败用例通常包含：

```text
test-failed-1.png
trace.zip
error-context.md
```

打开最新报告：

```powershell
uv run python scripts/show_latest_report.py
```

打开指定 trace：

```powershell
uv run playwright show-trace "test-results\运行目录\测试目录\trace.zip"
```

## 编写新测试

在对应模块下创建 `test_*.py`。公共 fixture 会自动提供 `page`：

```python
from playwright.sync_api import Page, expect


def test_打开设置页面后显示模型设置(page: Page) -> None:
    page.get_by_role("button", name="设置").click()
    expect(
        page.get_by_text("模型设置", exact=True),
        "设置页面没有显示模型设置入口。",
    ).to_be_visible()
```

公共 fixture 会自动：

```text
读取本地配置
→ 连接或启动 MobileWork
→ 等待启动流程完成并进入可操作页面
→ 在本次测试会话中复用客户端连接
→ 为每条用例提供 page
→ 保存失败截图、错误上下文和 trace
→ 清理 Playwright 连接
```

成功结果需要截图时，再声明 `artifacts`：

```python
def test_示例(page: Page, artifacts) -> None:
    artifacts.screenshot("success")
```

新测试不要直接调用 `launch_mobilework()`，也不要复制 CDP 连接和关闭逻辑。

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
│  └─ mobilework_app.py
├─ scripts/
│  ├─ run_tests.py
│  └─ show_latest_report.py
├─ conftest.py
├─ mobilework.config.example.json
├─ pyproject.toml
└─ uv.lock
```

测试文件按功能模块划分，不按人员姓名划分。MobileWork 是单实例应用，测试必须
保持串行；不要安装或启用 pytest-xdist 并行执行这些测试。

## 详细文档

- [现有测试示例说明](docs/test-examples.md)
- [如何编写测试](docs/writing-tests.md)
- [常见问题排查](docs/troubleshooting.md)
- [分支与 PR 规范](CONTRIBUTING.md)
