# 如何编写 MobileWork Python 测试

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

例如模型设置测试放在 `tests/settings/test_model.py`。文件名使用小写英文和下划线，
并以 `test_` 开头。

## 2. 使用公共 fixture

可直接复制的模板：

```python
from playwright.sync_api import Page, expect


def test_打开设置页面后显示模型设置(page: Page) -> None:
    page.get_by_role("button", name="设置").click()
    expect(
        page.get_by_text("模型设置", exact=True),
        "设置页面没有显示模型设置入口。",
    ).to_be_visible()
```

注意：

- pytest 会自动从根目录 `conftest.py` 注入 `page`；
- 不要在测试中自行启动 EXE 或连接调试端口；
- 不要使用异步 API；本项目统一使用 `playwright.sync_api`；
- MobileWork 是单实例应用，保持串行执行。

## 3. 操作后必须断言

```python
page.get_by_role("button", name="新建任务").click()
page.get_by_placeholder("请输入用户名").fill("test-user")
page.get_by_role("checkbox").check()

expect(page.get_by_text("保存成功")).to_be_visible()
expect(page).to_have_url(re.compile(r"#/settings"))
expect(page.get_by_role("button", name="保存")).to_be_enabled()
```

不能只点击而不检查结果。

## 4. 元素定位顺序

优先使用用户可以感知的属性：

```python
page.get_by_role("button", name="新建任务")
page.get_by_label("用户名")
page.get_by_placeholder("请输入用户名")
page.get_by_text("保存成功", exact=True)
```

页面提供稳定测试属性时使用：

```python
page.locator('[data-testid="model-picker"]')
```

尽量不要依赖样式类。存在多个同名元素时先缩小范围，确认语义后再使用 `.first` 或
`.last`。

## 5. 等待状态

优先使用 Playwright 自动等待：

```python
expect(page.get_by_text("保存成功")).to_be_visible()
expect(page).to_have_url(re.compile(r"#/settings"))
page.wait_for_url(re.compile(r"#/settings"))
```

不要使用固定休眠：

```python
# 不推荐
time.sleep(5)
```

公共 fixture 已负责等待 MobileWork 的启动流程完成。

## 6. 使用唯一测试数据

```python
import time

unique_id = time.time_ns()
username = f"pw_auto_{unique_id}"
conversation_name = f"自动化对话_{unique_id}"
```

可以清理的数据应在测试结束后清理；无法自动清理时，需要在 PR 中说明副作用。

## 7. 跳过和失败

环境前置条件不满足时可以跳过：

```python
if page.url.endswith("#/login"):
    pytest.skip("本用例需要先登录。")
```

用户操作已经执行但产品返回错误时，应让用例失败：

```python
raise AssertionError(f"模型执行失败：{error_text}")
```

不要捕获断言后静默忽略。

## 8. 截图和附件

失败截图、错误上下文和 trace 已自动处理。成功结果需要作为证据时：

```python
def test_示例(page: Page, artifacts) -> None:
    page.get_by_role("button", name="保存").click()
    expect(page.get_by_text("保存成功")).to_be_visible()
    artifacts.screenshot("save-success")
```

文本错误可以保存为附件：

```python
artifacts.attach_text("execution-error", error_text)
```

必须通过 `artifacts` 保存，避免不同测试覆盖同一个文件。

## 9. 运行新测试

```powershell
# 检查测试发现
uv run python scripts/run_tests.py --collect-only

# 单个文件
uv run python scripts/run_tests.py tests/settings/test_model.py

# 整个模块
uv run python scripts/run_tests.py tests/settings

# 名称过滤
uv run python scripts/run_tests.py tests/settings -k "模型设置"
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
- 没有启用并行执行。
