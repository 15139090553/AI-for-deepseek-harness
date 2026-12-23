"""把检查结果渲染成给人（和给模型）看的文本报告。"""

from __future__ import annotations

from .model import SEVERITY_LABEL, SEVERITY_ORDER

SEVERITY_ICON = {"error": "✗", "warning": "!", "hint": "·"}


def render(report, *, max_issues: int = 60, show_ok_rules: bool = False) -> str:
    """渲染文本报告。``report`` 为 :class:`docfmt.model.Report`。"""
    summary = report.summary()
    lines: list[str] = []
    lines.append(f"文档格式检查：{report.path}")
    label = (report.norms or {}).get("label") or report.profile
    lines.append(f"规范档：{label}　类型：{report.kind}")
    verdict = (
        "通过（没有硬性错误）"
        if summary["verdict"] == "pass"
        else "存在问题，需要修改"
    )
    lines.append(
        f"结论：{verdict}　——　错误 {summary['errors']} · 警告 {summary['warnings']} · "
        f"建议 {summary['hints']}（共 {summary['total']} 条，得分 {summary['score']}/100，"
        f"执行规则 {summary['rulesRun']} 条）"
    )

    stats = report.stats or {}
    stat_bits = []
    for key, label_text in (
        ("paragraphs", "段落"),
        ("tables", "表格"),
        ("drawings", "图片"),
        ("headings", "标题"),
        ("captions", "题注"),
        ("slides", "幻灯片"),
        ("sheets", "工作表"),
    ):
        if stats.get(key):
            stat_bits.append(f"{label_text} {stats[key]}")
    if stat_bits:
        lines.append("文档概况：" + "、".join(stat_bits))

    if report.rule_errors:
        lines.append("")
        lines.append("⚠ 以下规则执行失败（结果可能不完整）：")
        for item in report.rule_errors:
            lines.append(f"  - {item['rule']}: {item['error']}")

    issues = report.sorted_issues()
    if not issues:
        lines.append("")
        lines.append("未发现格式问题。")
        if show_ok_rules:
            lines.append("已检查规则：" + "、".join(report.rules_run))
        return "\n".join(lines)

    # 按「规则 + 严重级别」聚合，避免同一规则混着不同级别时统计对不上
    grouped: dict[tuple[str, str], list] = {}
    for issue in issues:
        grouped.setdefault((issue.rule, issue.severity), []).append(issue)

    order = sorted(
        grouped,
        key=lambda k: (SEVERITY_ORDER.get(k[1], 9), k[0]),
    )
    printed = 0
    total = len(issues)
    for severity in ("error", "warning", "hint"):
        keys = [k for k in order if k[1] == severity]
        if not keys:
            continue
        lines.append("")
        lines.append(f"—— {SEVERITY_LABEL[severity]}（{sum(len(grouped[k]) for k in keys)} 条）——")
        for rule, _sev in keys:
            items = grouped[(rule, _sev)]
            lines.append(f"  [{SEVERITY_LABEL[severity]}] {rule}")
            for issue in items:
                if printed >= max_issues:
                    break
                printed += 1
                lines.append(f"     • {issue.message}")
                if issue.location:
                    lines.append(f"       位置：{issue.location}")
                if issue.expected:
                    lines.append(f"       期望：{issue.expected}")
                if issue.actual:
                    lines.append(f"       实际：{issue.actual}")
                if issue.fix:
                    lines.append(f"       改法：{issue.fix}")
            if printed >= max_issues:
                lines.append(f"     …… 还有 {total - printed} 条未显示")
                break
        if printed >= max_issues:
            break

    suppressed = {r: n for r, n in (report.__dict__.get("_counts") or {}).items() if n > report.per_rule_cap}
    if suppressed:
        lines.append("")
        lines.append("（部分规则命中过多，只列出前若干条，完整统计见 JSON 的 suppressed 字段）")

    lines.append("")
    lines.append("下一步：按上面每条的「改法」修改文档，然后重新运行检查确认归零。")
    return "\n".join(lines)
