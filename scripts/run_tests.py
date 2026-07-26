from __future__ import annotations

import os
import sys
from datetime import datetime, timezone
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent


def infer_run_name(arguments: list[str]) -> str:
    command = " ".join(arguments).replace("\\", "/")
    if "tests/smoke/test_message.py" in command:
        return "message"
    if "tests/smoke" in command:
        return "smoke"
    if "tests/workspace-conversation" in command:
        return "workspace-conversation"
    if "tests/auth" in command:
        return "auth"
    return "all"


def main() -> int:
    run_id = os.environ.get("MOBILEWORK_RUN_ID")
    if not run_id:
        timestamp = datetime.now(timezone.utc).strftime(
            "%Y%m%d-%H%M%S-%f"
        )[:-3]
        run_id = f"{timestamp}-{infer_run_name(sys.argv[1:])}"
        os.environ["MOBILEWORK_RUN_ID"] = run_id

    report_path = PROJECT_ROOT / "playwright-report" / run_id / "index.html"
    report_path.parent.mkdir(parents=True, exist_ok=True)

    import pytest

    arguments = [
        *sys.argv[1:],
        f"--html={report_path}",
        "--self-contained-html",
    ]
    return pytest.main(arguments)


if __name__ == "__main__":
    raise SystemExit(main())
