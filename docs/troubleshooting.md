# 常见问题排查

## uv 安装或同步失败

确认 uv 可用：

```powershell
uv --version
uv sync
```

uv 会按 `.python-version` 自动安装 Python 3.13，并在项目中创建 `.venv`。通常
不需要手工激活虚拟环境；直接通过 `uv run` 执行：

```powershell
uv run python --version
uv run python scripts/run_tests.py --collect-only
```

## 找不到 MobileWork.exe

确认 `mobilework.config.local.json` 中的路径存在。也可以临时使用环境变量：

```powershell
$env:MOBILEWORK_EXE = "实际的\MobileWork.exe"
uv run python scripts/run_tests.py tests/smoke/test_message.py
```

环境变量优先级高于本地配置。

## 客户端尚未启动完成

公共 fixture 会等待启动页消失，并确认登录、注册或主页面可操作。如果超过 120 秒，
测试会失败并保存启动页面截图、错误上下文和 trace。不要在测试中添加固定休眠。

## 找不到消息输入框

确认：

- 已经完成登录；
- 已进入可以发送消息的工作区或会话；
- 页面加载没有卡在错误或登录状态。

## 第二个 MobileWork 进程立即退出

MobileWork 是单实例应用。启动器会优先连接已运行实例。如果连接不到，请完全退出
MobileWork 后重试。

## 消息发送后没有回复

先在客户端手工发送消息，检查账号是否配置模型、API Key 是否有效、网络是否正常及
模型账户余额是否充足。`402 Payment Required` 表示模型账户余额不足，不是
Playwright 连接失败。

## 调试端口被占用

修改本地配置中的 `cdpPort`，或临时设置：

```powershell
$env:MOBILEWORK_CDP_PORT = "9333"
uv run python scripts/run_tests.py
```

## 查看失败证据

```powershell
# 最新 HTML 报告
uv run python scripts/show_latest_report.py

# 指定 trace
uv run playwright show-trace "test-results\运行目录\测试目录\trace.zip"
```

## 保存模型时提示 secret-vault: DEK unavailable

这表示 MobileWork 无法解密用户目录中的本地加密主密钥，与 Python 或 Playwright
无关。只有在确认没有需要保留的旧加密凭据，并完全退出 MobileWork 后，才可以把
下面文件改名备份：

```powershell
$vault = "$env:USERPROFILE\.mobilework\vault-key-sm4"
Rename-Item -LiteralPath $vault -NewName "vault-key-sm4.bak"
```

重新启动后需要重新填写模型、MCP、GitLab 等功能使用的 API Key 或 Token。不要
删除整个 `.mobilework` 文件夹。
