# 常见问题排查

## 首次安装时提示重建 node_modules

pnpm 可能提示：

```text
The modules directory ... will be removed and reinstalled from scratch.
Verifying lockfile against supply-chain policies...
```

这是依赖目录与当前 pnpm 配置不一致时的正常重装和安全检查，按提示继续即可。

## 找不到 MobileWork.exe

确认 `mobilework.config.local.json` 中的路径存在：

```json
{
  "executablePath": "D:\\softWare\\mobilework\\MobileWork.exe",
  "cdpPort": 9227
}
```

也可以临时使用环境变量：

```powershell
$env:MOBILEWORK_EXE = "实际的\MobileWork.exe"
pnpm test:message
```

环境变量优先级高于本地配置。

## 找不到消息输入框

确认：

- 已经完成登录；
- 已进入可以发送消息的工作区或会话；
- 页面加载没有卡在错误或登录状态。

## 第二个 MobileWork 进程立即退出

MobileWork 是单实例应用。启动器会优先连接已运行实例。如果连接不到，请完全退出
MobileWork 后重试。

## 消息发送后没有回复

先在客户端手工发送消息，检查：

- 账号是否配置模型；
- API Key 是否有效；
- 网络和模型服务是否正常；
- 模型账户余额是否充足。

`402 Payment Required` 表示模型账户余额不足，不是 Playwright 连接失败。

## 调试端口被占用

修改本地配置：

```json
{
  "executablePath": "D:\\softWare\\mobilework\\MobileWork.exe",
  "cdpPort": 9333
}
```

或临时设置：

```powershell
$env:MOBILEWORK_CDP_PORT = "9333"
pnpm test
```

## 查看失败证据

打开最新 HTML 报告：

```powershell
pnpm show-report
```

打开指定 trace：

```powershell
pnpm exec playwright show-trace "test-results\运行目录\测试目录\trace.zip"
```

## 保存模型时提示 secret-vault: DEK unavailable

错误示例：

```text
已保存，但尚未生效
secret-vault: DEK unavailable, refusing to store plaintext
```

这表示 MobileWork 无法解密当前用户目录中的本地加密主密钥，与模型 Base URL 和
模型 ID 无关。单纯卸载重装通常无效，因为密钥位于安装目录之外：

```text
C:\Users\当前用户名\.mobilework\vault-key-sm4
```

如果是首次使用，尚未保存模型、MCP、GitLab 等凭据，可以重置密钥。操作前必须
完全退出安装版和源码版 MobileWork，并确认没有 `MobileWork.exe` 进程。

只有安装版时，先改名备份：

```powershell
$vault = "$env:USERPROFILE\.mobilework\vault-key-sm4"
Rename-Item -LiteralPath $vault -NewName "vault-key-sm4.bak"
```

重新启动后客户端会生成新密钥。随后需要重新填写模型、MCP、GitLab 等功能使用的
API Key 或 Token。确认恢复后可以删除备份：

```powershell
Remove-Item -LiteralPath "$env:USERPROFILE\.mobilework\vault-key-sm4.bak"
```

拥有 MobileWork 源码时也可以在源码根目录执行：

```powershell
pnpm --filter @mobilework/desktop vault:reset -- --yes
```

不要删除整个 `.mobilework` 文件夹，否则可能同时丢失账号、会话、工作空间和其他
本地数据。重置后，旧密钥加密的凭据必须重新填写。
