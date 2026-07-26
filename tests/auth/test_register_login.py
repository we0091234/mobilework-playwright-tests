from __future__ import annotations

import random
import re
import time
from typing import TYPE_CHECKING

from playwright.sync_api import Page, TimeoutError as PlaywrightTimeoutError, expect

if TYPE_CHECKING:
    from conftest import Artifacts


def logout_if_needed(page: Page) -> None:
    page.wait_for_load_state("domcontentloaded")
    if re.search(r"#/(?:login|register)$", page.url):
        return

    account_triggers = (
        page.get_by_role("button", name="账号", exact=True),
        page.locator('button[title^="账号"]'),
        page.locator(
            '[data-sidebar="sidebar"] button:has(img[alt])'
        ).last,
        page.locator("button:has(img[alt])").last,
    )

    for trigger in account_triggers:
        if trigger.is_visible():
            trigger.click()
            break
    else:
        raise AssertionError(
            "客户端已登录，但未找到账号菜单入口，无法执行退出登录。"
        )

    logout_action = page.get_by_text("退出登录", exact=True).last
    expect(
        logout_action,
        "账号菜单中没有显示“退出登录”。",
    ).to_be_visible()
    logout_action.click()

    confirm_logout = page.get_by_role(
        "button",
        name="确认登出",
        exact=True,
    )
    try:
        confirm_logout.wait_for(state="visible", timeout=2_000)
        confirm_logout.click()
    except PlaywrightTimeoutError:
        pass

    expect(
        page,
        "退出登录后没有返回登录页面。",
    ).to_have_url(re.compile(r"#/login$"), timeout=30_000)


def open_login_page(page: Page) -> None:
    if page.url.endswith("#/register"):
        page.get_by_role("link", name="立即登录", exact=True).click()
    expect(page).to_have_url(re.compile(r"#/login$"))


def open_register_page(page: Page) -> None:
    if page.url.endswith("#/login"):
        page.get_by_role("link", name="立即注册", exact=True).click()
    expect(page).to_have_url(re.compile(r"#/register$"))


def test_登录页显示完整的登录控件(
    page: Page,
    artifacts: Artifacts,
) -> None:
    logout_if_needed(page)
    open_login_page(page)

    expect(page.get_by_placeholder("请输入用户名")).to_be_visible()
    expect(page.get_by_placeholder("请输入密码")).to_have_attribute(
        "type",
        "password",
    )
    expect(page.get_by_text("记住登录", exact=True)).to_be_visible()
    expect(
        page.get_by_role("button", name=re.compile(r"登\s*录"))
    ).to_be_enabled()
    expect(
        page.get_by_role("link", name="立即注册", exact=True)
    ).to_be_visible()

    artifacts.screenshot("登录页完整控件")


def test_记住登录选项可以勾选和取消(page: Page) -> None:
    logout_if_needed(page)
    open_login_page(page)

    remember_login = page.get_by_role("checkbox")
    was_checked = remember_login.is_checked()

    if was_checked:
        remember_login.uncheck()
        expect(remember_login).not_to_be_checked()
        remember_login.check()
        expect(remember_login).to_be_checked()
    else:
        remember_login.check()
        expect(remember_login).to_be_checked()
        remember_login.uncheck()
        expect(remember_login).not_to_be_checked()


def test_错误账号密码不能登录(page: Page) -> None:
    logout_if_needed(page)
    open_login_page(page)

    page.get_by_placeholder("请输入用户名").fill(
        f"playwright_not_exists_{time.time_ns()}"
    )
    page.get_by_placeholder("请输入密码").fill("invalid-password")
    page.get_by_role(
        "button",
        name=re.compile(r"登\s*录"),
    ).click()

    expect(page.get_by_text("账号不存在", exact=True)).to_be_visible()
    expect(page).to_have_url(re.compile(r"#/login$"))


def test_可以从登录页进入注册页并返回(page: Page) -> None:
    logout_if_needed(page)
    open_login_page(page)

    page.get_by_role("link", name="立即注册", exact=True).click()
    expect(page).to_have_url(re.compile(r"#/register$"))
    expect(page.get_by_text("注册账号", exact=True)).to_be_visible()

    page.get_by_role("link", name="立即登录", exact=True).click()
    expect(page).to_have_url(re.compile(r"#/login$"))


def test_注册页显示完整的注册控件(
    page: Page,
    artifacts: Artifacts,
) -> None:
    logout_if_needed(page)
    open_register_page(page)

    expect(page.get_by_placeholder("请输入用户名")).to_be_visible()
    expect(page.get_by_placeholder("请输入显示名称")).to_be_visible()
    expect(
        page.get_by_placeholder("请输入密码（至少6位）")
    ).to_have_attribute("type", "password")
    expect(page.get_by_placeholder("请再次输入密码")).to_have_attribute(
        "type",
        "password",
    )
    expect(
        page.get_by_role("button", name=re.compile(r"注\s*册"))
    ).to_be_enabled()
    expect(
        page.get_by_role("link", name="立即登录", exact=True)
    ).to_be_visible()

    artifacts.screenshot("注册页完整控件")


def test_注册时两次密码不一致会提示错误(page: Page) -> None:
    logout_if_needed(page)
    open_register_page(page)

    page.get_by_placeholder("请输入用户名").fill(
        f"pw_invalid_{time.time_ns()}"
    )
    page.get_by_placeholder("请输入密码（至少6位）").fill("abcdef")
    page.get_by_placeholder("请再次输入密码").fill("abcdefg")
    page.get_by_role(
        "button",
        name=re.compile(r"注\s*册"),
    ).click()

    expect(
        page.get_by_text("两次输入的密码不一致", exact=True).first
    ).to_be_visible()
    expect(page).to_have_url(re.compile(r"#/register$"))


def test_注册成功后可以使用新账号登录(
    page: Page,
    artifacts: Artifacts,
) -> None:
    unique_suffix = f"{time.time_ns()}{random.randrange(10_000)}"
    username = f"pw_auto_{unique_suffix}"
    display_name = f"自动化测试_{unique_suffix}"
    password = f"Pw{unique_suffix}Aa"

    logout_if_needed(page)
    open_register_page(page)

    page.get_by_placeholder("请输入用户名").fill(username)
    page.get_by_placeholder("请输入显示名称").fill(display_name)
    page.get_by_placeholder("请输入密码（至少6位）").fill(password)
    page.get_by_placeholder("请再次输入密码").fill(password)
    page.get_by_role(
        "button",
        name=re.compile(r"注\s*册"),
    ).click()

    expect(
        page,
        "注册成功后没有返回登录页面。",
    ).to_have_url(re.compile(r"#/login$"), timeout=30_000)
    expect(
        page.get_by_text("注册成功，请登录", exact=True),
        "返回登录页后没有显示注册成功提示。",
    ).to_be_visible()
    artifacts.screenshot("注册成功")

    page.get_by_placeholder("请输入用户名").fill(username)
    page.get_by_placeholder("请输入密码").fill(password)
    remember_login = page.get_by_role("checkbox")
    if not remember_login.is_checked():
        remember_login.check()
    page.get_by_role(
        "button",
        name=re.compile(r"登\s*录"),
    ).click()

    expect(
        page,
        "使用刚注册的账号登录后没有进入工作区。",
    ).to_have_url(
        re.compile(r"#/workspace/[^/]+(?:/|$)"),
        timeout=30_000,
    )
    expect(
        page.get_by_role(
            "button",
            name="新建任务",
            exact=True,
        ).first,
        "登录成功后没有显示工作区的“新建任务”按钮。",
    ).to_be_visible()
    artifacts.screenshot("登录成功")
