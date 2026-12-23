#!/usr/bin/env python3
"""docfmt 命令行入口。

用法：
    python docfmt_check.py 报告.docx
    python docfmt_check.py 报告.docx --json --out result.json
    python docfmt_check.py 报告.docx --profile minimal
    python docfmt_check.py 报告.docx --template 学校样张.docx
    python docfmt_check.py --list-profiles
    python docfmt_check.py --norms --profile chinese-report

退出码：0 = 通过；2 = 发现达到阈值的格式问题；1 = 运行失败。
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import traceback

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

try:  # 控制台统一 UTF-8，避免 Windows GBK 编码报错
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

from docfmt import __version__  # noqa: E402
from docfmt.model import Report, SEVERITY_ORDER  # noqa: E402
from docfmt.norms import (  # noqa: E402
    DEFAULT_PROFILE,
    PROFILES,
    get_norms,
    list_profiles,
    merge_norms,
    norms_sheet,
)
from docfmt.report import render  # noqa: E402

KIND_BY_EXT = {
    ".docx": "docx",
    ".docm": "docx",
    ".pptx": "pptx",
    ".pptm": "pptx",
    ".xlsx": "xlsx",
    ".xlsm": "xlsx",
}


def kind_of(path: str) -> str:
    ext = os.path.splitext(path)[1].lower()
    if ext not in KIND_BY_EXT:
        raise ValueError(
            f"不支持的文件类型 {ext or '(无扩展名)'}；支持 .docx/.docm/.pptx/.pptm/.xlsx/.xlsm"
        )
    return KIND_BY_EXT[ext]


def run_check(path: str, profile: str, template: str | None, cap: int, min_severity: str) -> Report:
    """执行一次完整检查并返回报告。"""
    kind = kind_of(path)
    norms = get_norms(profile)
    template_meta = None

    if template:
        from docfmt.template import extract_from_docx

        override, template_meta = extract_from_docx(template)
        norms = merge_norms(norms, override)
        norms["label"] = f"{norms.get('label')}（按模板 {os.path.basename(template)} 校正）"
        norms["template"] = {"path": template, "meta": template_meta}

    report = Report(path, kind, profile, norms, per_rule_cap=cap)

    if kind == "docx":
        from docfmt.check_docx import check

        check(path, norms, report)
    elif kind == "pptx":
        from docfmt.check_pptx import check

        check(path, norms, report)
    else:
        from docfmt.check_xlsx import check

        check(path, norms, report)

    report.norms = norms
    if min_severity != "hint":
        threshold = SEVERITY_ORDER[min_severity]
        report.issues = [i for i in report.issues if SEVERITY_ORDER.get(i.severity, 9) <= threshold]
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="docfmt_check",
        description="检查 Word / PowerPoint / Excel 文档的格式是否符合规范，并给出可执行的修改建议。",
    )
    parser.add_argument("path", nargs="?", help="待检查的文件（.docx/.pptx/.xlsx）")
    parser.add_argument("--profile", default=DEFAULT_PROFILE, choices=sorted(PROFILES), help="使用的规范档")
    parser.add_argument("--template", help="以这份 docx 样张为基准提取规范")
    parser.add_argument("--json", action="store_true", help="输出 JSON（含结构化 issue 列表）")
    parser.add_argument("--out", help="把 JSON 结果写到文件")
    parser.add_argument("--max-issues-per-rule", type=int, default=20, help="单条规则最多报几条（默认 20）")
    parser.add_argument(
        "--min-severity",
        default="hint",
        choices=["hint", "warning", "error"],
        help="只输出不低于该级别的问题（默认 hint = 全输出）",
    )
    parser.add_argument("--max-display", type=int, default=60, help="文本报告最多显示几条（默认 60）")
    parser.add_argument("--fail-on", default="error", choices=["error", "warning", "never"], help="达到该级别时退出码为 2")
    parser.add_argument("--norms", action="store_true", help="打印当前规范并退出")
    parser.add_argument("--list-profiles", action="store_true", help="列出可用规范档")
    parser.add_argument("--version", action="version", version=f"docfmt {__version__}")
    args = parser.parse_args(argv)

    if args.list_profiles:
        for item in list_profiles():
            print(f"{item['id']}\t{item['label']}")
        return 0

    if args.norms:
        norms = get_norms(args.profile)
        if args.template:
            from docfmt.template import describe_override, extract_from_docx

            override, meta = extract_from_docx(args.template)
            norms = merge_norms(norms, override)
            print(describe_override(override))
            print()
            for note in meta.get("notes", []):
                print(f"注：{note}")
            print()
        if args.json:
            print(json.dumps(norms, ensure_ascii=False, indent=2))
        else:
            print(norms_sheet(norms))
        return 0

    if not args.path:
        parser.error("需要提供待检查文件路径，或使用 --list-profiles / --norms")

    if not os.path.isfile(args.path):
        message = f"文件不存在：{args.path}"
        if args.json:
            print(json.dumps({"ok": False, "error": message}, ensure_ascii=False, indent=2))
        else:
            print(message, file=sys.stderr)
        return 1

    try:
        report = run_check(
            args.path,
            args.profile,
            args.template,
            max(1, args.max_issues_per_rule),
            args.min_severity,
        )
    except Exception as exc:
        if args.json:
            print(
                json.dumps(
                    {"ok": False, "error": f"{type(exc).__name__}: {exc}", "traceback": traceback.format_exc()},
                    ensure_ascii=False,
                    indent=2,
                )
            )
        else:
            print(f"检查失败：{type(exc).__name__}: {exc}", file=sys.stderr)
            traceback.print_exc()
        return 1

    text = render(report, max_issues=args.max_display)
    payload = report.to_dict()
    payload["ok"] = True
    payload["version"] = __version__
    payload["text"] = text

    if args.out:
        with open(args.out, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2)

    if args.json:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    else:
        print(text)

    summary = payload["summary"]
    if args.fail_on == "error" and summary["errors"] > 0:
        return 2
    if args.fail_on == "warning" and (summary["errors"] > 0 or summary["warnings"] > 0):
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
