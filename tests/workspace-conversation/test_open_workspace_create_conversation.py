from __future__ import annotations

import re
from typing import TYPE_CHECKING

import pytest
from playwright.sync_api import Page, expect

if TYPE_CHECKING:
    from conftest import Artifacts


def test_打开当前工作区并建立新对话(
    page: Page,
    artifacts: Artifacts,
) -> None:
    if not re.search(r"#/workspace/[^/]+(?:/|$)", page.url):
        pytest.skip("当前客户端尚未登录或未进入工作区，本用例需要先完成登录。")

    page.get_by_role(
        "button",
        name="新建任务",
        exact=True,
    ).first.click()

    page.wait_for_url(
        re.compile(r"#/workspace/[^/]+/session$"),
        timeout=120_000,
    )
    expect(
        page.get_by_text("MobileWork，我帮你", exact=True).first,
        "新对话欢迎页面没有显示。",
    ).to_be_visible()

    composer = page.locator(
        '[contenteditable="true"]'
        '[aria-placeholder*="今天帮你做些什么"], '
        '[contenteditable="true"]'
        '[aria-placeholder*="What can I help you with"]'
    ).last
    expect(
        composer,
        "新对话页面没有显示消息输入框。",
    ).to_be_visible()
    expect(
        page.locator(
            '[data-message-role="user"], '
            '[data-message-role="assistant"]'
        ),
        "新对话页面不应包含旧对话消息。",
    ).to_have_count(0)

    artifacts.screenshot("open-workspace-create-conversation")
