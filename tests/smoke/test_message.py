from __future__ import annotations

import re
import time
from typing import TYPE_CHECKING

import pytest
from playwright.sync_api import Page, expect

if TYPE_CHECKING:
    from conftest import Artifacts


def execution_error_texts(page: Page) -> tuple[str, ...]:
    texts = page.locator(
        "p.whitespace-pre-wrap.text-destructive, "
        '[data-testid="agent-error"], [data-status="error"]'
    ).all_inner_texts()
    return tuple(text.strip() for text in texts if text.strip())


def wait_for_assistant_or_error(
    page: Page,
    marker: str,
    errors_before: tuple[str, ...],
    timeout_seconds: float = 120,
) -> tuple[str, str]:
    matching_assistant = page.locator(
        '[data-message-role="assistant"]'
    ).filter(has_text=marker).last
    deadline = time.monotonic() + timeout_seconds

    while time.monotonic() < deadline:
        if matching_assistant.is_visible():
            return "assistant", ""

        current_errors = execution_error_texts(page)
        if current_errors != errors_before and current_errors:
            return "error", current_errors[-1]
        time.sleep(0.5)

    raise AssertionError(
        "消息已经发出，但既没有收到助手回复，也没有出现可识别的执行错误。"
    )


def test_打开_MobileWork_发送消息并收到回复(
    page: Page,
    artifacts: Artifacts,
) -> None:
    if re.search(r"#/(?:login|register)$", page.url):
        pytest.skip("当前客户端尚未登录，消息测试需要先完成登录和模型配置。")

    composer = page.locator(
        '[contenteditable="true"]'
        '[aria-placeholder*="今天帮你做些什么"], '
        '[contenteditable="true"]'
        '[aria-placeholder*="What can I help you with"]'
    ).last
    expect(
        composer,
        "未找到消息输入框。请先在 MobileWork 中完成登录、模型配置并进入一个会话。",
    ).to_be_visible(timeout=60_000)

    assistant_messages = page.locator('[data-message-role="assistant"]')
    errors_before = execution_error_texts(page)

    marker = f"PLAYWRIGHT_OK_{time.time_ns()}"
    prompt = (
        "这是一个自动化测试。请只回复下面这行文本，不要添加其他内容：\n"
        f"{marker}"
    )

    composer.fill(prompt)
    page.get_by_role(
        "button",
        name=re.compile(r"运行任务|Run task"),
    ).click()

    state, error_text = wait_for_assistant_or_error(
        page,
        marker,
        errors_before,
    )
    if state == "error" or error_text:
        artifacts.attach_text("mobilework-execution-error", error_text)
        raise AssertionError(
            f"MobileWork 模型或 Agent 执行失败：\n{error_text}"
        )

    matching_assistant = assistant_messages.filter(has_text=marker).last
    expect(
        matching_assistant,
        "收到了助手消息，但回复内容与本次自动化测试不匹配。",
    ).to_contain_text(marker)
    artifacts.screenshot("message-success")
