# 测试协作与 PR 规范

## 任务划分

- 按功能模块或测试场景分配任务，不按开发人员姓名划分目录；
- 一个 PR 处理一个场景或一组紧密相关的场景；
- 公共启动、连接和产物逻辑由 `conftest.py` 与 `lib/mobilework_app.py` 统一维护；
- 测试人员主要修改 `tests/<模块>/test_*.py`。

## 创建分支

```powershell
git switch python-playwright
git pull
git switch -c test/settings-model
```

分支名建议：

```text
test/<模块>-<场景>
```

## 提交前验证

先运行自己负责的文件或模块：

```powershell
uv run python scripts/run_tests.py tests/settings
```

确认测试能被发现：

```powershell
uv run python scripts/run_tests.py --collect-only
```

条件允许时执行回归。注意 auth 模块会改变当前登录账号，不要在未准备测试账号和
测试后端时随意混入全量测试。

## PR 描述

PR 至少包括：

- 测试目标；
- 前置条件；
- 新增或修改的测试文件；
- 实际执行命令；
- 通过、失败、跳过数量；
- 成功截图或失败证据；
- 创建账号、会话、文件等数据副作用；
- 当前已知限制。

## Review 要点

- 测试是否可以单独运行；
- 是否使用公共 fixture；
- 定位方式是否稳定；
- 是否在关键操作后断言；
- 是否错误地捕获并忽略失败；
- 是否包含敏感账号、密码或 Token；
- 是否保持串行执行；
- 是否说明测试数据清理策略。
