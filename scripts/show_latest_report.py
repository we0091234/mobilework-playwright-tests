from __future__ import annotations

import sys
import webbrowser
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parent.parent
REPORTS_ROOT = PROJECT_ROOT / "playwright-report"


def find_latest_report() -> Path:
    if not REPORTS_ROOT.exists():
        raise FileNotFoundError("还没有 HTML 报告，请先运行测试。")

    report_files = sorted(
        REPORTS_ROOT.glob("*/index.html"),
        key=lambda path: path.parent.name,
        reverse=True,
    )
    if not report_files:
        raise FileNotFoundError("没有找到有效的 HTML 报告，请先运行测试。")
    return report_files[0]


def main() -> int:
    report = find_latest_report()
    print(report)

    if "--path-only" not in sys.argv:
        webbrowser.open(report.as_uri())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
