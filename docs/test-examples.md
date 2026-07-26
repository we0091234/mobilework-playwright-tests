# 现有 Python 测试示例说明

当前共有 3 个测试文件、9 条测试。运行前先完成根目录 README 中的安装和本地配置。

## 公共 fixture

pytest 会从根目录 `conftest.py` 自动加载 fixture。测试通过函数参数获得 MobileWork
主窗口：

```python
from playwright.sync_api import Page, expect


def test_示例(page: Page) -> None:
    expect(page.locator("#root")).to_be_visible()
```

fixture 负责启动或连接 MobileWork、等待客户端初始化完成、在本次测试会话中复用
客户端连接、提供页面、保存失败证据以及测试后的连接清理。测试文件只负责业务操作
和断言。

## 消息冒烟测试

文件：

```text
tests/smoke/test_message.py
```

运行：

```powershell
uv run python scripts/run_tests.py tests/smoke/test_message.py
```

流程：

1. 确认客户端已经登录；
2. 定位消息输入框；
3. 生成本次运行的唯一文本；
4. 发送消息；
5. 等待包含唯一文本的助手回复；
6. 如果出现模型或 Agent 错误，让测试失败并保存错误文本；
7. 成功时保存截图。

前置条件：账号已配置可用模型。发送消息会消耗模型额度并在当前会话留下测试消息。

## 工作区对话测试

文件：

```text
tests/workspace-conversation/test_open_workspace_create_conversation.py
```

运行：

```powershell
uv run python scripts/run_tests.py tests/workspace-conversation
```

测试会点击“新建任务”，确认进入新的会话页面、显示欢迎内容和消息输入框，并检查
新会话没有旧消息。执行后会留下一个新对话。

## 注册登录测试

文件：

```text
tests/auth/test_register_login.py
```

运行：

```powershell
uv run python scripts/run_tests.py tests/auth
```

包含 7 条测试：

1. 登录页控件；
2. 记住登录勾选；
3. 错误账号密码；
4. 登录页与注册页跳转；
5. 注册页控件；
6. 两次密码不一致；
7. 注册新账号并登录。

模块会退出当前账号，并在最后创建、登录一个唯一测试账号。需要继续执行消息测试时，
请重新登录已配置模型的账号。
