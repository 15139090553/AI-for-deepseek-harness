"""问题条目与检查报告的数据模型。

设计约束：全部为纯数据，`to_dict()` 直接可 JSON 序列化，供插件宿主解析。
"""

from __future__ import annotations

from dataclasses import dataclass, field

#: 严重级别的排序权重：数字越小越严重。
SEVERITY_ORDER = {"error": 0, "warning": 1, "hint": 2}
SEVERITY_LABEL = {"error": "错误", "warning": "警告", "hint": "建议"}


@dataclass
class Issue:
    """一条格式问题。

    rule     规则编号，如 ``DOCX.FONT.BODY_EAST_ASIA``
    severity error / warning / hint
    message  一句话说明「哪里不对」
    location 人类可读位置，如「第 12 段」「表格 2 · 第 1 行」
    expected 期望值（可直接拿去改）
    actual   实际值
    fix      改法建议（给模型看，要能直接执行）
    anchor   机器可读定位（段落序号、表格序号、单元格等）
    """

    rule: str
    severity: str
    message: str
    location: str = ""
    expected: str = ""
    actual: str = ""
    fix: str = ""
    anchor: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        out = {
            "rule": self.rule,
            "severity": self.severity,
            "severityLabel": SEVERITY_LABEL.get(self.severity, self.severity),
            "message": self.message,
            "location": self.location,
        }
        if self.expected:
            out["expected"] = self.expected
        if self.actual:
            out["actual"] = self.actual
        if self.fix:
            out["fix"] = self.fix
        if self.anchor:
            out["anchor"] = self.anchor
        return out


class Report:
    """一次检查的完整结果。"""

    def __init__(self, path, kind, profile, norms, per_rule_cap: int = 20):
        self.path = str(path)
        self.kind = kind
        self.profile = profile
        self.norms = norms
        self.per_rule_cap = per_rule_cap
        self.issues: list[Issue] = []
        self.rules_run: list[str] = []
        self.rule_errors: list[dict] = []
        self.stats: dict = {}
        self._counts: dict[str, int] = {}

    # ---- 写入 ---------------------------------------------------------
    def mark_rule(self, rule: str) -> None:
        """声明一条规则已执行（即使没有发现问题）。"""
        if rule not in self.rules_run:
            self.rules_run.append(rule)

    def add(
        self,
        rule: str,
        severity: str,
        message: str,
        *,
        location: str = "",
        expected: str = "",
        actual: str = "",
        fix: str = "",
        anchor: dict | None = None,
    ) -> bool:
        """追加一个问题；超过单规则上限时只计数不再追加。"""
        self.mark_rule(rule)
        n = self._counts.get(rule, 0)
        self._counts[rule] = n + 1
        if n >= self.per_rule_cap:
            return False
        self.issues.append(
            Issue(
                rule=rule,
                severity=severity,
                message=message,
                location=location,
                expected=expected,
                actual=actual,
                fix=fix,
                anchor=anchor or {},
            )
        )
        return True

    def rule_failed(self, rule: str, exc: BaseException) -> None:
        """记录一条规则自身执行失败（不影响其它规则）。"""
        self.mark_rule(rule)
        self.rule_errors.append({"rule": rule, "error": f"{type(exc).__name__}: {exc}"})

    # ---- 汇总 ---------------------------------------------------------
    def sorted_issues(self) -> list[Issue]:
        return sorted(
            self.issues,
            key=lambda i: (SEVERITY_ORDER.get(i.severity, 9), i.rule, i.location),
        )

    def counts(self) -> dict:
        c = {"error": 0, "warning": 0, "hint": 0}
        for i in self.issues:
            c[i.severity] = c.get(i.severity, 0) + 1
        return c

    def summary(self) -> dict:
        c = self.counts()
        total = sum(c.values())
        score = max(0, 100 - c["error"] * 8 - c["warning"] * 3 - c["hint"] * 1)
        return {
            "errors": c["error"],
            "warnings": c["warning"],
            "hints": c["hint"],
            "total": total,
            "score": score,
            "verdict": "pass" if c["error"] == 0 else "needs-fix",
            "rulesRun": len(self.rules_run),
            "ruleErrors": len(self.rule_errors),
        }

    def to_dict(self) -> dict:
        hidden = {r: n - self.per_rule_cap for r, n in self._counts.items() if n > self.per_rule_cap}
        return {
            "file": self.path,
            "kind": self.kind,
            "profile": self.profile,
            "summary": self.summary(),
            "issues": [i.to_dict() for i in self.sorted_issues()],
            "suppressed": hidden,
            "rulesRun": self.rules_run,
            "ruleErrors": self.rule_errors,
            "stats": self.stats,
            "norms": self.norms,
        }
