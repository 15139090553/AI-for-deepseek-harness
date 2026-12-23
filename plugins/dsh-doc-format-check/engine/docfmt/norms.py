"""内置文档规范（规范档）定义与规范说明渲染。

规范是一个纯字典，所有规则只读这里；换学校 / 期刊要求时改这一个文件，
或用 ``--template 样张.docx`` 从已排好的文档里提取。
"""

from __future__ import annotations

import copy

BODY_PT = 12.0  # 小四
CAPTION_PT = 10.5  # 五号

BASE_CN_REPORT = {
    "profile": "chinese-report",
    "label": "中文学术 / 实验报告（默认）",
    "page": {
        "paper": "A4",
        "width_cm": 21.0,
        "height_cm": 29.7,
        "margins_cm": {"top": 2.54, "bottom": 2.54, "left": 3.18, "right": 3.18},
        "tolerance_cm": 0.15,
        "page_number_required": True,
        "consistent_across_sections": True,
    },
    "body": {
        "east_asia": "宋体",
        "ascii": "Times New Roman",
        "size_pt": BODY_PT,
        "line_spacing": {"mode": "multiple", "value": 1.5, "tolerance": 0.08},
        "first_line_indent_chars": 2,
        "space_before_pt": 0.0,
        "space_after_pt": 0.0,
        "alignment": "justify",
        "min_chars_for_body_sample": 8,
    },
    "headings": {
        "1": {
            "east_asia": "黑体",
            "ascii": "Times New Roman",
            "size_pt": 16.0,
            "bold": True,
            "alignment": "left",
            "space_before_pt": 12.0,
            "space_after_pt": 6.0,
        },
        "2": {
            "east_asia": "黑体",
            "ascii": "Times New Roman",
            "size_pt": 14.0,
            "bold": True,
            "alignment": "left",
            "space_before_pt": 6.0,
            "space_after_pt": 3.0,
        },
        "3": {
            "east_asia": "黑体",
            "ascii": "Times New Roman",
            "size_pt": 12.0,
            "bold": True,
            "alignment": "left",
            "space_before_pt": 3.0,
            "space_after_pt": 0.0,
        },
        "no_level_skip": True,
        "numbering_required": True,
    },
    "caption": {
        "figure": {
            "east_asia": "宋体",
            "ascii": "Times New Roman",
            "size_pt": CAPTION_PT,
            "alignment": "center",
            "position": "below",
            "numbering": "chapter",
            "no_trailing_period": True,
        },
        "table": {
            "east_asia": "宋体",
            "ascii": "Times New Roman",
            "size_pt": CAPTION_PT,
            "alignment": "center",
            "position": "above",
            "numbering": "chapter",
            "no_trailing_period": True,
        },
        "require_caption": True,
        "require_reference": True,
    },
    "table": {
        "three_line": True,
        "header_bold": True,
        "header_align": "center",
        "repeat_header": True,
    },
    "misc": {
        "max_consecutive_empty_paragraphs": 0,
        "halfwidth_punct_in_cjk": True,
        "max_spaces": 1,
        "fullwidth_space_at_line_start": True,
        "disable": [],
    },
}

MINIMAL = {
    "profile": "minimal",
    "label": "结构检查（不校验字体字号）",
    "page": {
        "paper": "A4",
        "width_cm": 21.0,
        "height_cm": 29.7,
        "margins_cm": None,
        "tolerance_cm": 0.15,
        "page_number_required": False,
        "consistent_across_sections": True,
    },
    "body": {
        "east_asia": None,
        "ascii": None,
        "size_pt": None,
        "line_spacing": None,
        "first_line_indent_chars": None,
        "space_before_pt": None,
        "space_after_pt": None,
        "alignment": None,
        "min_chars_for_body_sample": 8,
    },
    "headings": {
        "1": None,
        "2": None,
        "3": None,
        "no_level_skip": True,
        "numbering_required": True,
    },
    "caption": {
        "figure": {
            "east_asia": None,
            "ascii": None,
            "size_pt": None,
            "alignment": None,
            "position": "below",
            "numbering": "chapter",
            "no_trailing_period": True,
        },
        "table": {
            "east_asia": None,
            "ascii": None,
            "size_pt": None,
            "alignment": None,
            "position": "above",
            "numbering": "chapter",
            "no_trailing_period": True,
        },
        "require_caption": True,
        "require_reference": True,
    },
    "table": {"three_line": False, "header_bold": False, "header_align": None, "repeat_header": False},
    "misc": {
        "max_consecutive_empty_paragraphs": 0,
        "halfwidth_punct_in_cjk": True,
        "max_spaces": 1,
        "fullwidth_space_at_line_start": True,
        "disable": [],
    },
}

PROFILES = {
    "chinese-report": BASE_CN_REPORT,
    "minimal": MINIMAL,
}

DEFAULT_PROFILE = "chinese-report"


def list_profiles() -> list[dict]:
    """列出可用规范档。"""
    return [{"id": key, "label": value["label"]} for key, value in PROFILES.items()]


def get_norms(profile: str = DEFAULT_PROFILE) -> dict:
    """取一份规范深拷贝，供检查过程读写。"""
    if profile not in PROFILES:
        raise ValueError(f"未知规范档：{profile}（可用：{', '.join(PROFILES)}）")
    return copy.deepcopy(PROFILES[profile])


def merge_norms(base: dict, override: dict) -> dict:
    """递归合并规范；override 中的 None 表示「该项不检查」。"""
    out = copy.deepcopy(base)
    for key, value in (override or {}).items():
        if isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = merge_norms(out[key], value)
        else:
            out[key] = copy.deepcopy(value)
    return out


def is_disabled(norms: dict, rule: str) -> bool:
    """规则是否被规范显式关闭。"""
    disabled = (norms.get("misc") or {}).get("disable") or []
    return rule in disabled


def norms_sheet(norms: dict) -> str:
    """把规范渲染成给人/模型看的清单。"""
    lines: list[str] = []
    lines.append(f"规范档：{norms.get('label')}（{norms.get('profile')}）")

    page = norms.get("page") or {}
    margins = page.get("margins_cm") or {}
    if page.get("paper"):
        lines.append(
            f"\n【页面】{page.get('paper')} {page.get('width_cm'):g}×{page.get('height_cm'):g}cm，"
            f"页码{'必须' if page.get('page_number_required') else '不要求'}"
        )
    if margins:
        lines.append(
            "  页边距：上 {top:g} / 下 {bottom:g} / 左 {left:g} / 右 {right:g} cm".format(**margins)
        )

    body = norms.get("body") or {}
    if body.get("east_asia") or body.get("size_pt"):
        ls = body.get("line_spacing") or {}
        ls_text = "未限制"
        if ls.get("mode") == "multiple":
            ls_text = f"{ls.get('value'):g} 倍行距"
        elif ls.get("mode") == "exact":
            ls_text = f"固定值 {ls.get('value'):g} 磅"
        lines.append(
            f"\n【正文】中文 {body.get('east_asia') or '不限'} / 西文 {body.get('ascii') or '不限'}，"
            f"{body.get('size_pt') or '不限'} 磅，{ls_text}，"
            f"首行缩进 {body.get('first_line_indent_chars') if body.get('first_line_indent_chars') is not None else '不限'} 字符"
        )

    headings = norms.get("headings") or {}
    head_lines = []
    for level in ("1", "2", "3"):
        spec = headings.get(level)
        if isinstance(spec, dict) and (spec.get("east_asia") or spec.get("size_pt")):
            cn = spec.get("east_asia") or "不限"
            head_lines.append(f"  {level} 级：{cn} {spec.get('size_pt') or '不限'} 磅")
    if head_lines:
        lines.append("\n【标题】")
        lines.extend(head_lines)
    if headings.get("no_level_skip"):
        lines.append("  禁止跳级（如 1 级直接到 3 级）")
    if headings.get("numbering_required"):
        lines.append("  标题需带连续编号")

    caption = norms.get("caption") or {}
    cap_lines = []
    for kind, label in (("figure", "图"), ("table", "表")):
        spec = caption.get(kind) or {}
        if not isinstance(spec, dict):
            continue
        pos = "图下" if spec.get("position") == "below" else "表上"
        cap_lines.append(
            f"  {label}题：{spec.get('size_pt') or '不限'} 磅，"
            f"{'居中' if spec.get('alignment') == 'center' else '不限对齐'}，位于{pos}，"
            f"编号形式 {'章-序' if spec.get('numbering') == 'chapter' else '连续'}"
        )
    if cap_lines:
        lines.append("\n【图表题注】")
        lines.extend(cap_lines)
    if caption.get("require_reference"):
        lines.append("  正文必须引用图/表编号")

    table = norms.get("table") or {}
    if table.get("three_line"):
        lines.append("\n【表格】三线表（无竖线，仅顶/底线与表头下横线），表头加粗居中")
    elif table.get("header_bold"):
        lines.append("\n【表格】表头加粗")

    misc = norms.get("misc") or {}
    lines.append(
        f"\n【其它】连续空段落 ≤ {misc.get('max_consecutive_empty_paragraphs', 0)}，"
        f"中文语境禁用半角标点，行内连续空格 ≤ {misc.get('max_spaces', 1)}"
    )
    disabled = misc.get("disable") or []
    if disabled:
        lines.append("\n【已关闭规则】" + "、".join(disabled))
    return "\n".join(lines)
