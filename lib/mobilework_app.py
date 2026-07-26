from __future__ import annotations

import json
import os
import subprocess
import time
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

from playwright.sync_api import Browser, Page, Playwright


DEFAULT_EXE_PATH = Path(r"D:\softWare\mobilework\MobileWork.exe")
DEFAULT_CDP_PORT = 9227
MOBILEWORK_CDP_PORTS = (9223, 9224, 9225, 9226, 9227)
PROJECT_ROOT = Path(__file__).resolve().parent.parent
LOCAL_CONFIG_PATH = PROJECT_ROOT / "mobilework.config.local.json"


@dataclass
class MobileWorkApp:
    browser: Browser
    page: Page
    process: Optional[subprocess.Popen[Any]] = None

    def close(self) -> None:
        try:
            self.browser.close()
        except Exception:
            pass

        if self.process is None or self.process.poll() is not None:
            return

        self.process.terminate()
        try:
            self.process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.process.kill()


def _read_local_config() -> dict[str, Any]:
    if not LOCAL_CONFIG_PATH.exists():
        return {}

    try:
        return json.loads(LOCAL_CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError(f"无法读取 {LOCAL_CONFIG_PATH}：{error}") from error


def _fetch_json(url: str, timeout: float = 2) -> Any:
    with urllib.request.urlopen(url, timeout=timeout) as response:
        if response.status != 200:
            raise RuntimeError(f"CDP 健康检查返回 HTTP {response.status}")
        return json.loads(response.read().decode("utf-8"))


def _wait_for_cdp(
    endpoint: str,
    process: subprocess.Popen[Any],
    timeout_seconds: float,
) -> None:
    deadline = time.monotonic() + timeout_seconds
    last_error: Optional[Exception] = None

    while time.monotonic() < deadline:
        exit_code = process.poll()
        if exit_code is not None:
            raise RuntimeError(
                "Playwright 连接前 MobileWork 已退出"
                f"（退出码 {exit_code}）。请完全关闭已有实例后重试。"
            )

        try:
            _fetch_json(f"{endpoint}/json/version")
            targets = _fetch_json(f"{endpoint}/json/list")
            if any(
                target.get("type") == "page"
                for target in targets
                if isinstance(target, dict)
            ):
                return
            last_error = RuntimeError("CDP 已启动，但主页面 target 尚未创建")
        except Exception as error:
            last_error = error

        time.sleep(0.5)

    raise TimeoutError(
        f"等待 MobileWork CDP 端点 {endpoint} 超时。最后一次错误：{last_error}"
    )


def _find_running_mobilework(preferred_port: int) -> Optional[str]:
    ports = tuple(dict.fromkeys((preferred_port, *MOBILEWORK_CDP_PORTS)))

    for port in ports:
        try:
            version = _fetch_json(f"http://127.0.0.1:{port}/json/version")
        except Exception:
            continue

        if "MobileWork/" in str(version.get("User-Agent", "")):
            return f"http://127.0.0.1:{port}"

    return None


def _find_main_window(browser: Browser, timeout_seconds: float) -> Page:
    deadline = time.monotonic() + timeout_seconds

    while time.monotonic() < deadline:
        for context in browser.contexts:
            for page in context.pages:
                try:
                    if "mobilework" in page.title().lower():
                        return page
                    if page.locator("#root").count() > 0:
                        return page
                except Exception:
                    continue
        time.sleep(0.5)

    raise TimeoutError("已连接 MobileWork，但没有找到主窗口。")


def _resolve_settings() -> tuple[Path, int]:
    config = _read_local_config()
    executable_path = Path(
        os.environ.get("MOBILEWORK_EXE")
        or config.get("executablePath")
        or DEFAULT_EXE_PATH
    ).expanduser()

    try:
        cdp_port = int(
            os.environ.get("MOBILEWORK_CDP_PORT")
            or config.get("cdpPort")
            or DEFAULT_CDP_PORT
        )
    except (TypeError, ValueError) as error:
        raise ValueError("MobileWork CDP 端口必须是整数。") from error

    if not 1 <= cdp_port <= 65_535:
        raise ValueError(f"MobileWork CDP 端口无效：{cdp_port}")
    if not executable_path.is_file():
        raise FileNotFoundError(f"找不到 MobileWork.exe：{executable_path}")

    return executable_path.resolve(), cdp_port


def launch_mobilework(playwright: Playwright) -> MobileWorkApp:
    executable_path, cdp_port = _resolve_settings()

    running_endpoint = _find_running_mobilework(cdp_port)
    if running_endpoint:
        browser = playwright.chromium.connect_over_cdp(running_endpoint)
        page = _find_main_window(browser, timeout_seconds=120)
        page.bring_to_front()
        return MobileWorkApp(browser=browser, page=page)

    endpoint = f"http://127.0.0.1:{cdp_port}"
    process_environment = os.environ.copy()
    process_environment["OPENWORK_ELECTRON_REMOTE_DEBUG_PORT"] = str(cdp_port)
    process = subprocess.Popen(
        [str(executable_path)],
        env=process_environment,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    try:
        _wait_for_cdp(endpoint, process, timeout_seconds=45)
        browser = playwright.chromium.connect_over_cdp(endpoint)
        page = _find_main_window(browser, timeout_seconds=120)
        page.bring_to_front()
        return MobileWorkApp(browser=browser, page=page, process=process)
    except Exception:
        if process.poll() is None:
            process.terminate()
        raise
