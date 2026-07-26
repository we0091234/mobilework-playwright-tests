from __future__ import annotations

import base64
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import pytest
import pytest_html
from playwright.sync_api import Page, Playwright, sync_playwright

from lib.mobilework_app import MobileWorkApp, launch_mobilework


PROJECT_ROOT = Path(__file__).resolve().parent
RUN_ID = os.environ.get("MOBILEWORK_RUN_ID")
if not RUN_ID:
    RUN_ID = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f")[:-3] + "-all"
RESULTS_ROOT = PROJECT_ROOT / "test-results" / RUN_ID


def _safe_name(value: str) -> str:
    sanitized = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "-", value)
    return sanitized.strip(" .-")[:160] or "test"


class Artifacts:
    def __init__(self, page: Page, node_id: str) -> None:
        self.page = page
        self.output_dir = RESULTS_ROOT / _safe_name(node_id)
        self.output_dir.mkdir(parents=True, exist_ok=True)
        self.attachments: list[tuple[str, Path, str]] = []
        self.finalized = False

    def screenshot(self, name: str) -> Path:
        path = self.output_dir / f"{_safe_name(name)}.png"
        self.page.screenshot(path=str(path), full_page=True)
        self.attachments.append((name, path, "image/png"))
        return path

    def attach_text(self, name: str, content: str) -> Path:
        path = self.output_dir / f"{_safe_name(name)}.txt"
        path.write_text(content, encoding="utf-8")
        self.attachments.append((name, path, "text/plain"))
        return path

    def capture_failure(self, details: str) -> None:
        try:
            self.screenshot("test-failed-1")
        except Exception:
            pass

        try:
            body_text = self.page.locator("body").inner_text(timeout=2_000)
        except Exception:
            body_text = "(无法读取页面文本)"

        context_path = self.output_dir / "error-context.md"
        context_path.write_text(
            "# Test failure context\n\n"
            f"- URL: `{self.page.url}`\n\n"
            "## Error\n\n"
            f"```text\n{details}\n```\n\n"
            "## Visible page text\n\n"
            f"```text\n{body_text}\n```\n",
            encoding="utf-8",
        )
        self.attachments.append(
            ("error-context.md", context_path, "text/markdown")
        )

    def finish_trace(self, failed: bool) -> None:
        if self.finalized:
            return
        self.finalized = True

        if failed:
            trace_path = self.output_dir / "trace.zip"
            self.page.context.tracing.stop(path=str(trace_path))
            self.attachments.append(("trace.zip", trace_path, "application/zip"))
        else:
            self.page.context.tracing.stop()


def _wait_for_mobilework_ready(page: Page, timeout_seconds: float = 120) -> None:
    deadline = time.monotonic() + timeout_seconds

    while time.monotonic() < deadline:
        try:
            body_text = page.locator("body").inner_text(timeout=2_000)
            startup_visible = (
                "正在准备 MobileWork" in body_text
                or "正在启动 MobileWork" in body_text
            )
            auth_ready = bool(re.search(r"#/(?:login|register)$", page.url)) and (
                page.get_by_placeholder("请输入用户名").is_visible()
            )
            main_page_ready = page.locator(
                '[data-sidebar="sidebar"]'
            ).is_visible()

            if body_text and not startup_visible and (auth_ready or main_page_ready):
                return
        except Exception:
            pass

        time.sleep(0.5)

    raise TimeoutError(
        "MobileWork 在规定时间内没有完成启动，未进入登录、注册或主页面。"
    )


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item: pytest.Item, call: pytest.CallInfo):
    outcome = yield
    report = outcome.get_result()
    setattr(item, f"rep_{report.when}", report)

    if report.when != "call":
        return

    artifacts: Optional[Artifacts] = getattr(
        item, "_mobilework_artifacts", None
    )
    if artifacts is None:
        return

    if report.failed:
        artifacts.capture_failure(report.longreprtext)
    artifacts.finish_trace(report.failed)

    extras = list(getattr(report, "extras", []))
    for name, path, content_type in artifacts.attachments:
        if content_type == "image/png":
            image_data = base64.b64encode(path.read_bytes()).decode("ascii")
            extras.append(
                pytest_html.extras.image(
                    image_data,
                    name=name,
                )
            )
        elif content_type.startswith("text/"):
            extras.append(
                pytest_html.extras.text(
                    path.read_text(encoding="utf-8"),
                    name=name,
                )
            )
    report.extras = extras


@pytest.fixture(scope="session")
def playwright_engine() -> Playwright:
    with sync_playwright() as playwright:
        yield playwright


@pytest.fixture(scope="session")
def mobilework(playwright_engine: Playwright) -> MobileWorkApp:
    app = launch_mobilework(playwright_engine)
    try:
        yield app
    finally:
        app.close()


@pytest.fixture
def page(mobilework: MobileWorkApp, request: pytest.FixtureRequest) -> Page:
    current_page = mobilework.page
    current_page.set_default_timeout(120_000)
    current_page.set_default_navigation_timeout(120_000)
    artifacts = Artifacts(current_page, request.node.nodeid)
    request.node._mobilework_artifacts = artifacts
    current_page.context.tracing.start(
        screenshots=True,
        snapshots=True,
        sources=True,
    )

    try:
        _wait_for_mobilework_ready(current_page)
        yield current_page
    except Exception as error:
        if not artifacts.finalized:
            artifacts.capture_failure(str(error))
            artifacts.finish_trace(True)
        raise
    finally:
        if not artifacts.finalized:
            report = getattr(request.node, "rep_call", None)
            artifacts.finish_trace(bool(report and report.failed))


@pytest.fixture
def artifacts(page: Page, request: pytest.FixtureRequest) -> Artifacts:
    del page
    return request.node._mobilework_artifacts
