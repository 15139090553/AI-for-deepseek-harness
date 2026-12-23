"""Word 文档格式规则。

每条规则是一个函数 ``(ctx, norms, report) -> None``，由 ``RULES`` 表按顺序调度。
同类问题按「实际值」聚合后一次性报出（附前几处位置），避免一份文档刷出几十条。

规则编号约定：``DOCX.<分组>.<规则>``；规范里 ``misc.disable`` 可按编号关闭。
"""

from __future__ import annotations

import re

from docx.oxml.ns import qn

from .docx_reader import (
    DocContext,
    align_label,
    cell_text,
    cell_vertical_borders,
    describe_para,
    normalize_align,
    page_number_present,
    row_repeats_header,
    section_info,
    table_border_map,
)
from .util import fmt_size, has_cjk, number_prefix, snippet


# ---------------------------------------------------------------- 小工具


def _dom(paragraph):
    """返回 (主导字体字典, 各字体出现次数)；忽略纯空白 run。"""
    counts: dict[tuple, int] = {}
    props_by_key: dict[tuple, dict] = {}
    for run in paragraph.runs:
        text = run.text or ""
        if not text.strip():
            continue
        props = _current_run_rpr(paragraph, run)
        key = (
            props.get("east_asia") or "",
            props.get("ascii") or "",
            props.get("size_pt"),
        )
        counts[key] = counts.get(key, 0) + len(text)
        props_by_key[key] = props
    if not counts:
        return {}, {}
    best = max(counts, key=lambda k: counts[k])
    return props_by_key[best], counts


#: 当前正在检查的 DocContext（避免把 ctx 穿进每个 helper）。
_CURRENT: dict = {"ctx": None}


def _current_run_rpr(paragraph, run):
    return _CURRENT["ctx"].run_rpr(paragraph, run)


def _group_emit(report, rule, severity, offenders, *, expected, fix, subject, cap_locs=3):
    """把 {实际值: [位置...]} 聚合后逐组报告。"""
    for actual, locs in offenders.items():
        head = "；".join(locs[:cap_locs])
        more = f" 等 {len(locs)} 处" if len(locs) > cap_locs else ""
        report.add(
            rule,
            severity,
            f"{subject}：{len(locs)} 处不符合规范（实际：{actual}）",
            location=head + more,
            expected=expected,
            actual=actual,
            fix=fix,
        )


def _line_spacing(ppr) -> tuple[str, float | None, str]:
    """解析行距：返回 (模式, 数值, 描述)。模式取 multiple/exact/atLeast/none。"""
    line = ppr.get("line")
    rule = ppr.get("lineRule") or ("auto" if line is not None else None)
    if line is None:
        return "none", None, "未设置（默认单倍）"
    try:
        raw = float(line)
    except (TypeError, ValueError):
        return "unknown", None, str(line)
    if rule == "auto":
        multiple = raw / 240.0
        return "multiple", multiple, f"{multiple:.2f} 倍行距"
    pt = raw / 20.0
    if rule == "atLeast":
        return "atLeast", pt, f"最小值 {pt:g} 磅"
    return "exact", pt, f"固定值 {pt:g} 磅"


def _indent_chars(ppr, size_pt) -> tuple[float | None, str]:
    """首行缩进（字符数）与其描述。"""
    chars = ppr.get("firstLineChars")
    if chars is not None:
        try:
            return float(chars) / 100.0, f"{float(chars) / 100.0:g} 字符"
        except ValueError:
            pass
    twips = ppr.get("firstLine")
    if twips is not None:
        try:
            value = float(twips)
            if value <= 0:
                return 0.0, "无首行缩进"
            base = size_pt or 12.0
            return value / 20.0 / base, f"{value / 20.0:g} 磅"
        except ValueError:
            pass
    return None, "未设置"


def _expected_line(norms) -> tuple[str, str]:
    """规范里的行距期望：(描述, 判定函数不可用的说明)。"""
    ls = (norms.get("body") or {}).get("line_spacing") or {}
    if not ls:
        return "", ""
    if ls.get("mode") == "multiple":
        return f"{ls.get('value'):g} 倍行距", "multiple"
    if ls.get("mode") == "exact":
        return f"固定值 {ls.get('value'):g} 磅", "exact"
    return "", ""


def _close(a: float, b: float, tol: float) -> bool:
    return abs(float(a) - float(b)) <= tol


# ---------------------------------------------------------------- 页面规则


def rule_page_size(ctx, norms, report):
    spec = (norms.get("page") or {})
    want_w = spec.get("width_cm")
    want_h = spec.get("height_cm")
    if not want_w:
        return
    tol = spec.get("tolerance_cm", 0.15)
    for info in section_info(ctx.doc):
        got = (info["width_cm"], info["height_cm"])
        # 允许横向纸张（宽高互换）
        ok = (_close(got[0], want_w, tol) and _close(got[1], want_h, tol)) or (
            _close(got[0], want_h, tol) and _close(got[1], want_w, tol)
        )
        if not ok:
            report.add(
                "DOCX.PAGE.SIZE",
                "error",
                f"第 {info['index']} 节纸张尺寸不是 {spec.get('paper')}",
                location=f"第 {info['index']} 节",
                expected=f"{want_w:g}×{want_h:g}cm",
                actual=f"{got[0]:g}×{got[1]:g}cm",
                fix="页面布局 → 纸张大小改为 A4（21×29.7cm）",
            )


def rule_page_margin(ctx, norms, report):
    spec = (norms.get("page") or {})
    want = spec.get("margins_cm")
    if not want:
        return
    tol = spec.get("tolerance_cm", 0.15)
    mapping = (("top", "top_cm", "上"), ("bottom", "bottom_cm", "下"), ("left", "left_cm", "左"), ("right", "right_cm", "右"))
    for info in section_info(ctx.doc):
        for key, actual_key, label in mapping:
            expected = want.get(key)
            if expected is None:
                continue
            if not _close(info[actual_key], expected, tol):
                report.add(
                    "DOCX.PAGE.MARGIN",
                    "warning",
                    f"第 {info['index']} 节{label}边距与规范不一致",
                    location=f"第 {info['index']} 节",
                    expected=f"{expected:g}cm",
                    actual=f"{info[actual_key]:g}cm",
                    fix=f"页面布局 → 页边距{label}设为 {expected:g}cm",
                )


def rule_section_consistency(ctx, norms, report):
    if not (norms.get("page") or {}).get("consistent_across_sections"):
        return
    infos = section_info(ctx.doc)
    if len(infos) < 2:
        return
    first = infos[0]
    for info in infos[1:]:
        diffs = [k for k in ("width_cm", "height_cm", "top_cm", "bottom_cm", "left_cm", "right_cm") if not _close(info[k], first[k], 0.2)]
        if diffs:
            report.add(
                "DOCX.PAGE.SECTION_INCONSISTENT",
                "error",
                f"第 {info['index']} 节的页面设置与第 1 节不一致",
                location=f"第 {info['index']} 节",
                expected="与第 1 节一致",
                actual="、".join(diffs),
                fix="检查是否分节后改过纸张或页边距；统一各节页面设置",
            )


def rule_page_number(ctx, norms, report):
    if not (norms.get("page") or {}).get("page_number_required"):
        return
    present, detail = page_number_present(ctx.doc)
    if not present:
        report.add(
            "DOCX.PAGE.PAGE_NUMBER",
            "warning",
            "文档没有页码",
            location="页脚",
            expected="页脚含自动页码（PAGE 域）",
            actual="未找到页码域",
            fix="插入 → 页码 → 页面底端居中；不要手打数字",
        )


# ---------------------------------------------------------------- 正文规则


def rule_body_font(ctx, norms, report):
    body = norms.get("body") or {}
    want_east = body.get("east_asia")
    want_ascii = body.get("ascii")
    if not want_east and not want_ascii:
        return
    min_chars = body.get("min_chars_for_body_sample", 8)
    paragraphs = ctx.body_paragraphs(min_chars)
    report.stats["bodyParagraphs"] = len(paragraphs)

    unset: list[str] = []
    wrong_east: dict[str, list[str]] = {}
    wrong_ascii: dict[str, list[str]] = {}

    for block in paragraphs:
        props, _counts = _dom(block.paragraph)
        if not props:
            continue
        east = props.get("east_asia")
        ascii_font = props.get("ascii")
        loc = describe_para(block)
        if want_east:
            if not east:
                unset.append(loc)
            elif east != want_east:
                wrong_east.setdefault(east, []).append(loc)
        if want_ascii and ascii_font and ascii_font != want_ascii:
            wrong_ascii.setdefault(ascii_font, []).append(loc)

    if wrong_east:
        _group_emit(
            report,
            "DOCX.FONT.BODY_EAST_ASIA",
            "error",
            wrong_east,
            expected=f"中文字体 {want_east}",
            fix=f"选中这些段落（或直接改「正文」样式）→ 字体对话框 → 中文字体设为 {want_east}",
            subject="正文字体不符合规范",
        )
    if unset:
        report.add(
            "DOCX.FONT.BODY_EAST_ASIA",
            "warning",
            f"有 {len(unset)} 处正文段落未显式设置中文字体，实际效果随主题字体变化",
            location="；".join(unset[:3]) + (f" 等 {len(unset)} 处" if len(unset) > 3 else ""),
            expected=f"中文字体 {want_east}",
            actual="未显式设置（继承主题）",
            fix=f"把「正文」样式的中文字体显式设为 {want_east}，避免换机器后字体漂移",
        )
    if wrong_ascii:
        _group_emit(
            report,
            "DOCX.FONT.BODY_ASCII",
            "warning",
            wrong_ascii,
            expected=f"西文字体 {want_ascii}",
            fix=f"同样位置把西文字体设为 {want_ascii}（数字与英文才受此项影响）",
            subject="西文字体不符合规范",
        )


def rule_body_size(ctx, norms, report):
    body = norms.get("body") or {}
    want = body.get("size_pt")
    if not want:
        return
    min_chars = body.get("min_chars_for_body_sample", 8)
    offenders: dict[str, list[str]] = {}
    unset: list[str] = []
    for block in ctx.body_paragraphs(min_chars):
        props, _counts = _dom(block.paragraph)
        if not props:
            continue
        size = props.get("size_pt")
        if size is None:
            unset.append(describe_para(block))
        elif not _close(size, want, 0.4):
            offenders.setdefault(fmt_size(size), []).append(describe_para(block))
    if offenders:
        _group_emit(
            report,
            "DOCX.FONT.BODY_SIZE",
            "error",
            offenders,
            expected=fmt_size(want),
            fix=f"把这些段落字号改为 {fmt_size(want)}（优先改样式而不是逐段刷）",
            subject="正文字号不符合规范",
        )
    if unset:
        report.add(
            "DOCX.FONT.BODY_SIZE",
            "warning",
            f"有 {len(unset)} 处正文段落字号未显式设置",
            location="；".join(unset[:3]) + (f" 等 {len(unset)} 处" if len(unset) > 3 else ""),
            expected=fmt_size(want),
            actual="未显式设置（继承）",
            fix="在「正文」样式里显式写死字号",
        )


def rule_body_mixed(ctx, norms, report):
    body = norms.get("body") or {}
    min_chars = body.get("min_chars_for_body_sample", 8)
    for block in ctx.body_paragraphs(min_chars):
        props, counts = _dom(block.paragraph)
        if len(counts) < 2:
            continue
        total = sum(counts.values())
        meaningful = [
            (key, n)
            for key, n in counts.items()
            if n / total >= 0.1 and (key[0] or key[2])
        ]
        if len(meaningful) < 2:
            continue
        detail = "、".join(f"{k[0] or '主题'}/{fmt_size(k[2]) if k[2] else '继承'}" for k, _n in meaningful[:3])
        report.add(
            "DOCX.FONT.BODY_MIXED",
            "warning",
            f"同一段落内出现 {len(meaningful)} 种字体或字号",
            location=describe_para(block),
            expected="全段统一",
            actual=detail,
            fix="选中整段统一字体字号；混排多由复制粘贴带入",
        )


def rule_line_spacing(ctx, norms, report):
    want_text, want_mode = _expected_line(norms)
    if not want_mode:
        return
    body = norms.get("body") or {}
    want_value = (body.get("line_spacing") or {}).get("value")
    tol = (body.get("line_spacing") or {}).get("tolerance", 0.08)
    min_chars = body.get("min_chars_for_body_sample", 8)

    offenders: dict[str, list[str]] = {}
    for block in ctx.body_paragraphs(min_chars):
        ppr = ctx.para_ppr(block.paragraph)
        mode, value, desc = _line_spacing(ppr)
        if mode == "none":
            offenders.setdefault(desc, []).append(describe_para(block))
            continue
        if want_mode == "multiple":
            if mode == "multiple" and _close(value, want_value, tol):
                continue
            if mode in ("exact", "atLeast") and value is not None and 21.0 <= value <= 26.0:
                # 固定值 22~26 磅在视觉上等效 1.5 倍，只做提示
                report.add(
                    "DOCX.PARA.LINE_SPACING",
                    "hint",
                    "行距用了固定磅值而非倍数行距",
                    location=describe_para(block),
                    expected=want_text,
                    actual=desc,
                    fix="改为 1.5 倍行距，避免字号变化后行距失衡",
                )
                continue
            offenders.setdefault(desc, []).append(describe_para(block))
    if offenders:
        _group_emit(
            report,
            "DOCX.PARA.LINE_SPACING",
            "error",
            offenders,
            expected=want_text,
            fix="全选正文 → 段落 → 行距设为 1.5 倍（同时把段前段后设为 0）",
            subject="正文行距不符合规范",
        )


def rule_first_line_indent(ctx, norms, report):
    body = norms.get("body") or {}
    want = body.get("first_line_indent_chars")
    if want is None:
        return
    min_chars = body.get("min_chars_for_body_sample", 8)
    offenders: dict[str, list[str]] = {}
    for block in ctx.body_paragraphs(min_chars):
        ppr = ctx.para_ppr(block.paragraph)
        props, _c = _dom(block.paragraph)
        chars, desc = _indent_chars(ppr, props.get("size_pt"))
        if chars is None:
            offenders.setdefault(desc, []).append(describe_para(block))
        elif not _close(chars, want, 0.25):
            offenders.setdefault(desc, []).append(describe_para(block))
    if offenders:
        _group_emit(
            report,
            "DOCX.PARA.FIRST_LINE_INDENT",
            "warning",
            offenders,
            expected=f"首行缩进 {want:g} 字符",
            fix="段落 → 缩进 → 特殊格式「首行缩进」2 字符（不要用空格顶）",
            subject="正文首行缩进不符合规范",
        )


def rule_alignment(ctx, norms, report):
    body = norms.get("body") or {}
    want = body.get("alignment")
    if not want:
        return
    min_chars = body.get("min_chars_for_body_sample", 8)
    offenders: dict[str, list[str]] = {}
    for block in ctx.body_paragraphs(min_chars):
        ppr = ctx.para_ppr(block.paragraph)
        actual = normalize_align(ppr.get("alignment"))
        if actual in (want, "left" if want == "justify" else want):
            continue
        offenders.setdefault(align_label(actual), []).append(describe_para(block))
    if offenders:
        _group_emit(
            report,
            "DOCX.PARA.ALIGNMENT",
            "hint",
            offenders,
            expected=align_label(want),
            fix="段落 → 对齐方式改为两端对齐（中文正文常规做法）",
            subject="正文对齐方式不符合规范",
        )


def rule_para_spacing(ctx, norms, report):
    body = norms.get("body") or {}
    want_before = body.get("space_before_pt")
    if want_before is None:
        return
    min_chars = body.get("min_chars_for_body_sample", 8)
    hits: list[str] = []
    for block in ctx.body_paragraphs(min_chars):
        ppr = ctx.para_ppr(block.paragraph)
        for key in ("before", "after"):
            raw = ppr.get(key)
            if raw is None:
                continue
            try:
                pt = float(raw) / 20.0
            except ValueError:
                continue
            if pt > 6.0:
                hits.append(describe_para(block))
                break
    if hits:
        report.add(
            "DOCX.PARA.SPACE",
            "hint",
            f"有 {len(hits)} 处正文段落设置了较大的段前/段后间距",
            location="；".join(hits[:3]) + (f" 等 {len(hits)} 处" if len(hits) > 3 else ""),
            expected="段前段后 0 磅",
            actual="> 6 磅",
            fix="正文段落段前段后设为 0，靠行距和首行缩进区分层次",
        )


# ---------------------------------------------------------------- 标题规则


def rule_heading_level_skip(ctx, norms, report):
    if not (norms.get("headings") or {}).get("no_level_skip"):
        return
    previous = 0
    for block in ctx.heading_blocks():
        level = block.heading_level
        if previous and level > previous + 1:
            report.add(
                "DOCX.HEADING.LEVEL_SKIP",
                "error",
                f"标题层级跳级：从 {previous} 级直接到 {level} 级",
                location=describe_para(block),
                expected=f"{previous + 1} 级标题",
                actual=f"{level} 级标题",
                fix="补上中间层级的标题，或把这级标题改成上一级样式",
            )
        previous = level


def _has_auto_numbering(paragraph) -> bool:
    """段落是否挂接了自动编号（多级列表）。自动编号不在文本里，不能按文本判断。"""
    ppr = paragraph._p.pPr
    if ppr is None:
        return False
    num_pr = ppr.find(qn("w:numPr"))
    if num_pr is not None:
        return True
    return False


def rule_heading_numbering(ctx, norms, report):
    if not (norms.get("headings") or {}).get("numbering_required"):
        return
    last: dict[int, int] = {}
    missing: list[str] = []
    auto = 0
    for block in ctx.heading_blocks():
        if _has_auto_numbering(block.paragraph):
            auto += 1
            continue
        level = min(block.heading_level, 3)
        prefix = number_prefix(block.text)
        if not prefix:
            missing.append(describe_para(block))
            continue
        parts = [int(p) for p in re.findall(r"\d+", prefix)]
        if not parts:
            continue
        actual = parts[-1]
        # 出现更浅的标题时，清理更深层级的连续性记录（换章后序号重新开始）
        for deeper in (1, 2, 3):
            if deeper > level:
                last.pop(deeper, None)
        previous = last.get(level)
        if previous is not None and actual != previous + 1:
            report.add(
                "DOCX.HEADING.NUMBERING",
                "warning",
                f"{level} 级标题编号不连续",
                location=describe_para(block),
                expected=f"编号末位应为 {previous + 1}",
                actual=prefix,
                fix="用多级列表自动编号，或手工补齐/重排编号",
            )
        last[level] = actual
    if auto:
        report.stats["headingsAutoNumbered"] = auto
    if missing:
        report.add(
            "DOCX.HEADING.NUMBERING",
            "warning",
            f"有 {len(missing)} 个标题没有编号",
            location="；".join(missing[:3]) + (f" 等 {len(missing)} 处" if len(missing) > 3 else ""),
            expected="标题带连续编号（如 1 / 1.1 / 1.1.1）",
            actual="无编号",
            fix="改用带编号的标题样式，或手工加编号并保证连续",
        )


def rule_heading_format(ctx, norms, report):
    headings = norms.get("headings") or {}
    offenders: dict[str, list[str]] = {}
    for block in ctx.heading_blocks():
        spec = headings.get(str(block.heading_level))
        if not isinstance(spec, dict):
            continue
        props, _c = _dom(block.paragraph)
        if not props:
            continue
        problems = []
        want_east = spec.get("east_asia")
        if want_east and props.get("east_asia") and props["east_asia"] != want_east:
            problems.append(f"字体 {props['east_asia']}")
        want_size = spec.get("size_pt")
        if want_size and props.get("size_pt") and not _close(props["size_pt"], want_size, 0.4):
            problems.append(f"字号 {fmt_size(props['size_pt'])}")
        if spec.get("bold") and props.get("bold") is False:
            problems.append("未加粗")
        if problems:
            key = f"{block.heading_level} 级：{'、'.join(problems)}"
            offenders.setdefault(key, []).append(describe_para(block))
    if offenders:
        expected = "；".join(
            f"{lvl} 级 {spec.get('east_asia')} {fmt_size(spec.get('size_pt'))}"
            for lvl, spec in headings.items()
            if isinstance(spec, dict) and spec.get("east_asia")
        )
        _group_emit(
            report,
            "DOCX.HEADING.FORMAT",
            "warning",
            offenders,
            expected=expected or "按规范层级样式",
            fix="修改「标题 1/2/3」样式本身，让所有同级标题自动统一",
            subject="标题格式与规范不一致",
        )


def rule_fake_heading(ctx, norms, report):
    """手工加粗放大冒充标题：文档结构里不是标题，导航窗格和目录都会漏。"""
    hits: list[str] = []
    for block in ctx.paragraphs:
        if block.heading_level or block.caption_kind or not block.text.strip():
            continue
        if len(block.text.strip()) > 40:
            continue
        props, _c = _dom(block.paragraph)
        if not props:
            continue
        size = props.get("size_pt") or 0
        if props.get("bold") and size >= 13.5 and not block.text.strip().endswith(("。", "；", "，")):
            hits.append(describe_para(block))
    if hits:
        report.add(
            "DOCX.HEADING.FAKE",
            "hint",
            f"有 {len(hits)} 处疑似用「加粗+放大」手工排版，而不是标题样式",
            location="；".join(hits[:3]) + (f" 等 {len(hits)} 处" if len(hits) > 3 else ""),
            expected="使用「标题 1/2/3」样式",
            actual="手工加粗放大",
            fix="改用标题样式，否则无法生成目录、导航窗格也看不到",
        )


# ---------------------------------------------------------------- 图表题注规则


def _neighbor(blocks, index, step, max_steps=2, want_empty_ok=True):
    """在 blocks 中向 step 方向找 max_steps 个块内的第一个非空块。"""
    j = index + step
    steps = 0
    while 0 <= j < len(blocks) and steps < max_steps:
        block = blocks[j]
        if block.kind == "p" and not (block.text or "").strip() and not block.has_drawing:
            j += step
            steps += 1
            continue
        return block
    return None


def rule_caption_missing(ctx, norms, report):
    if not (norms.get("caption") or {}).get("require_caption"):
        return
    blocks = ctx.blocks
    for pos, block in enumerate(blocks):
        if block.kind == "p" and block.has_drawing:
            nxt = _neighbor(blocks, pos, +1)
            if not (nxt is not None and nxt.caption_kind == "figure"):
                report.add(
                    "DOCX.CAPTION.MISSING_FIGURE",
                    "error",
                    f"第 {block.para_index} 段的图片没有图题",
                    location=f"第 {block.para_index} 段（图片）",
                    expected="图片下方紧跟「图 X-Y 说明」",
                    actual="未找到图题",
                    fix="在图片下方补一行居中题注（编号按所在章节，如 图 1-1 说明）",
                    anchor={"paragraph": block.para_index},
                )
        elif block.kind == "tbl":
            prev = _neighbor(blocks, pos, -1)
            if not (prev is not None and prev.caption_kind == "table"):
                report.add(
                    "DOCX.CAPTION.MISSING_TABLE",
                    "error",
                    f"表格 {block.table_index} 没有表题",
                    location=f"表格 {block.table_index}（第 {block.block_index} 块）",
                    expected="表格上方紧跟「表 X-Y 说明」",
                    actual="未找到表题",
                    fix="在表格上方补一行居中题注：表 X-Y 说明",
                    anchor={"table": block.table_index},
                )


def rule_caption_position(ctx, norms, report):
    cap = norms.get("caption") or {}
    fig_spec = cap.get("figure") or {}
    tbl_spec = cap.get("table") or {}
    blocks = ctx.blocks
    for pos, block in enumerate(blocks):
        if not block.caption_kind:
            continue
        prev = _neighbor(blocks, pos, -1)
        nxt = _neighbor(blocks, pos, +1)
        if block.caption_kind == "figure" and fig_spec.get("position") == "below":
            prev_is_pic = prev is not None and prev.kind == "p" and prev.has_drawing
            if not prev_is_pic and nxt is not None and nxt.kind == "p" and nxt.has_drawing:
                report.add(
                    "DOCX.CAPTION.POSITION",
                    "error",
                    "图题放在了图片上方",
                    location=describe_para(block),
                    expected="图题位于图片下方",
                    actual="题注在图片之前",
                    fix="把该题注移到图片紧下方",
                )
        elif block.caption_kind == "table" and tbl_spec.get("position") == "above":
            next_is_table = nxt is not None and nxt.kind == "tbl"
            if not next_is_table and prev is not None and prev.kind == "tbl":
                report.add(
                    "DOCX.CAPTION.POSITION",
                    "error",
                    "表题放在了表格下方",
                    location=describe_para(block),
                    expected="表题位于表格上方",
                    actual="题注在表格之后",
                    fix="把该题注移到表格紧上方",
                )


def rule_caption_format(ctx, norms, report):
    cap = norms.get("caption") or {}
    offenders: dict[str, list[str]] = {}
    for block in ctx.caption_blocks():
        spec = cap.get(block.caption_kind)
        if not isinstance(spec, dict):
            continue
        props, _c = _dom(block.paragraph)
        ppr = ctx.para_ppr(block.paragraph)
        actual_align = normalize_align(ppr.get("alignment"))
        want_align = spec.get("alignment")
        key_parts = []
        if props.get("size_pt") and spec.get("size_pt") and not _close(props["size_pt"], spec["size_pt"], 0.4):
            key_parts.append(f"字号 {fmt_size(props['size_pt'])}")
        if want_align and actual_align and actual_align != want_align:
            key_parts.append(align_label(actual_align))
        if key_parts:
            label = "图题" if block.caption_kind == "figure" else "表题"
            offenders.setdefault(f"{label} {'、'.join(key_parts)}", []).append(describe_para(block))
    if offenders:
        _group_emit(
            report,
            "DOCX.CAPTION.FORMAT",
            "warning",
            offenders,
            expected="图/表题：五号宋体、居中对齐",
            fix="选中题注行设为五号宋体居中；最好建一个「题注」样式统一管",
            subject="图表题注格式不符合规范",
        )


def rule_caption_numbering(ctx, norms, report):
    cap = norms.get("caption") or {}
    seq: dict[str, list] = {"figure": [], "table": []}
    for block in ctx.caption_blocks():
        seq[block.caption_kind].append(block)

    for kind, items in seq.items():
        if not items:
            continue
        label = "图" if kind == "figure" else "表"
        counters: dict[str, int] = {}
        for block in items:
            raw = block.caption_num or ""
            parts = [p for p in re.split(r"[-\s.．]+", raw) if p]
            if not parts:
                continue
            chapter = "-".join(parts[:-1]) if len(parts) > 1 else ""
            try:
                actual = int(parts[-1])
            except ValueError:
                continue
            expected = counters.get(chapter, 0) + 1
            if actual != expected:
                report.add(
                    "DOCX.CAPTION.NUMBERING",
                    "warning",
                    f"{label}题编号不连续",
                    location=describe_para(block),
                    expected=f"{label} {chapter + '-' if chapter else ''}{expected}",
                    actual=f"{label} {raw}",
                    fix="用「插入题注」自动编号，或手工改成连续编号",
                )
                counters[chapter] = actual
            else:
                counters[chapter] = actual

    # 正文是否引用了每一条题注
    if (cap.get("require_reference") or False) and (norms.get("caption") or {}).get("require_reference"):
        all_text = "\n".join(b.text for b in ctx.paragraphs)
        for kind, items in seq.items():
            label = "图" if kind == "figure" else "表"
            for block in items:
                num = block.caption_num
                if not num:
                    continue
                parts = [p for p in re.split(r"-+", num) if p]
                pattern = r"\s*[\-–—.．]?\s*".join(re.escape(p) for p in parts)
                body_text = all_text.replace(block.text, "", 1)
                if not re.search(rf"{label}\s*{pattern}", body_text):
                    report.add(
                        "DOCX.CAPTION.UNREFERENCED",
                        "hint",
                        f"{label} {num} 在正文中没有被引用",
                        location=describe_para(block),
                        expected=f"正文出现「如{label}{num}所示」",
                        actual="未见引用",
                        fix="在正文对应位置补一句引用，或在图/表前后加引导句",
                    )


def rule_caption_trailing_period(ctx, norms, report):
    cap = norms.get("caption") or {}
    hits = []
    for block in ctx.caption_blocks():
        spec = cap.get(block.caption_kind)
        if not isinstance(spec, dict) or not spec.get("no_trailing_period"):
            continue
        if block.text.strip().endswith(("。", ".")):
            hits.append(describe_para(block))
    if hits:
        report.add(
            "DOCX.CAPTION.TRAILING_PERIOD",
            "hint",
            f"有 {len(hits)} 条题注以句号结尾",
            location="；".join(hits[:3]) + (f" 等 {len(hits)} 处" if len(hits) > 3 else ""),
            expected="题注末尾不加句号",
            actual="以句号结尾",
            fix="删掉题注末尾的句号",
        )


# ---------------------------------------------------------------- 表格规则


def rule_three_line_table(ctx, norms, report):
    spec = norms.get("table") or {}
    if not spec.get("three_line"):
        return
    for block in ctx.tables:
        table = block.table
        borders = table_border_map(table)
        has_vertical = bool(borders.get("insideV") or borders.get("left") or borders.get("right"))
        if not has_vertical:
            has_vertical = cell_vertical_borders(table)
        if has_vertical:
            report.add(
                "DOCX.TABLE.THREE_LINE",
                "warning",
                f"表格 {block.table_index} 带竖线，不是三线表",
                location=f"表格 {block.table_index}",
                expected="三线表：仅顶线、表头下横线、底线，无竖线",
                actual="存在竖线边框",
                fix="表格属性 → 边框和底纹 → 清除左右与内部竖线；保留顶/底线并加粗",
                anchor={"table": block.table_index},
            )
        elif not borders:
            report.add(
                "DOCX.TABLE.THREE_LINE",
                "hint",
                f"表格 {block.table_index} 未显式设置边框，无法确认是否为三线表",
                location=f"表格 {block.table_index}",
                expected="三线表：顶部、表头下、底部三条横线",
                actual="表格级无边框设置（可能来自表格样式）",
                fix="打开表格属性确认边框：保留顶线、表头下线、底线，去掉其余线条",
                anchor={"table": block.table_index},
            )


def rule_table_header(ctx, norms, report):
    spec = norms.get("table") or {}
    want_bold = spec.get("header_bold")
    want_align = spec.get("header_align")
    for block in ctx.tables:
        table = block.table
        if not table.rows:
            continue
        first_row = table.rows[0]
        bold_all = True
        align_bad = []
        for cell in first_row.cells:
            if not cell_text(cell):
                continue
            if want_bold and not _cell_bold(cell):
                bold_all = False
            if want_align:
                tc_pr = cell._tc.tcPr
                jc = tc_pr.find(qn("w:jc")) if tc_pr is not None else None
                actual = normalize_align(jc.get(qn("w:val")) if jc is not None else None)
                if actual and actual != want_align:
                    align_bad.append(cell_text(cell))
        if want_bold and not bold_all:
            report.add(
                "DOCX.TABLE.HEADER_BOLD",
                "hint",
                f"表格 {block.table_index} 的表头行未加粗",
                location=f"表格 {block.table_index} · 第 1 行",
                expected="表头加粗",
                actual="存在未加粗的表头单元格",
                fix="选中表头行加粗（或改表格样式）",
                anchor={"table": block.table_index},
            )
        if align_bad:
            report.add(
                "DOCX.TABLE.HEADER_ALIGN",
                "hint",
                f"表格 {block.table_index} 表头单元格未居中",
                location=f"表格 {block.table_index} · 表头「{snippet(align_bad[0], 12)}」",
                expected=align_label(want_align),
                actual="非居中",
                fix="表头行设置为水平居中",
                anchor={"table": block.table_index},
            )
        if spec.get("repeat_header") and len(table.rows) > 8 and not row_repeats_header(first_row):
            report.add(
                "DOCX.TABLE.REPEAT_HEADER",
                "hint",
                f"表格 {block.table_index} 跨页但未设置标题行重复",
                location=f"表格 {block.table_index}（{len(table.rows)} 行）",
                expected="首行勾选「在各页顶端以标题行形式重复出现」",
                actual="未设置",
                fix="选中首行 → 表格属性 → 行 → 勾选重复标题行",
                anchor={"table": block.table_index},
            )


def _cell_bold(cell) -> bool:
    for paragraph in cell.paragraphs:
        for run in paragraph.runs:
            if not (run.text or "").strip():
                continue
            props = _current_run_rpr(paragraph, run)
            if props.get("bold") is not True:
                return False
    return True


# ---------------------------------------------------------------- 排版杂项


def rule_empty_paragraphs(ctx, norms, report):
    limit = (norms.get("misc") or {}).get("max_consecutive_empty_paragraphs", 0)
    run_start = None
    run_len = 0
    runs: list[tuple[int, int]] = []

    def flush():
        nonlocal run_start, run_len
        if run_start is not None and run_len > limit:
            runs.append((run_start, run_len))
        run_start = None
        run_len = 0

    for block in ctx.paragraphs:
        is_empty = not (block.text or "").strip() and not block.has_drawing
        if is_empty:
            if run_start is None:
                run_start = block.para_index
            run_len += 1
        else:
            flush()
    flush()

    for start, length in runs:
        report.add(
            "DOCX.MISC.EMPTY_PARAGRAPHS",
            "warning",
            f"第 {start} 段起连续 {length} 个空段落",
            location=f"第 {start} 段起，共 {length} 个空行",
            expected=f"连续空段落不超过 {limit} 个",
            actual=f"{length} 个连续空段落",
            fix="删除空段落，改用段前/段后间距或分页符控制版式",
        )


HALF_PUNCT_AFTER = re.compile(r"([\u4e00-\u9fff])\s*[,;:?!]")
HALF_PUNCT_BEFORE = re.compile(r"[,;:?!]\s*([\u4e00-\u9fff])")
HALF_PERIOD = re.compile(r"[\u4e00-\u9fff]\s*\.(?:\s|$)")


def rule_halfwidth_punct(ctx, norms, report):
    if not (norms.get("misc") or {}).get("halfwidth_punct_in_cjk"):
        return
    hits: list[str] = []
    for block in ctx.paragraphs:
        text = block.text or ""
        if not has_cjk(text):
            continue
        if HALF_PUNCT_AFTER.search(text) or HALF_PUNCT_BEFORE.search(text) or HALF_PERIOD.search(text):
            hits.append(describe_para(block))
    if hits:
        report.add(
            "DOCX.MISC.HALFWIDTH_PUNCT",
            "hint",
            f"有 {len(hits)} 处中文语句里用了半角标点",
            location="；".join(hits[:3]) + (f" 等 {len(hits)} 处" if len(hits) > 3 else ""),
            expected="中文语境使用全角标点，。；：？！",
            actual="出现半角 , ; : ? ! .",
            fix="把这些半角标点替换为对应全角标点",
        )


def rule_spaces(ctx, norms, report):
    limit = (norms.get("misc") or {}).get("max_spaces", 1)
    hits: list[str] = []
    for block in ctx.paragraphs:
        text = block.text or ""
        if re.search(r" {" + str(limit + 1) + r",}", text):
            hits.append(describe_para(block))
    if hits:
        report.add(
            "DOCX.MISC.SPACES",
            "hint",
            f"有 {len(hits)} 处段落含连续多个空格",
            location="；".join(hits[:3]) + (f" 等 {len(hits)} 处" if len(hits) > 3 else ""),
            expected="行内空格不超过 1 个",
            actual="连续 2 个以上空格",
            fix="用制表位或缩进代替连续空格；首行缩进不要用空格顶",
        )


def rule_fullwidth_space(ctx, norms, report):
    if not (norms.get("misc") or {}).get("fullwidth_space_at_line_start"):
        return
    hits: list[str] = []
    for block in ctx.paragraphs:
        text = block.text or ""
        if text.startswith(("\u3000", " ", "\t")):
            hits.append(describe_para(block))
    if hits:
        report.add(
            "DOCX.MISC.FULLWIDTH_SPACE",
            "hint",
            f"有 {len(hits)} 处段落以空格/全角空格开头",
            location="；".join(hits[:3]) + (f" 等 {len(hits)} 处" if len(hits) > 3 else ""),
            expected="用「首行缩进 2 字符」而不是空格",
            actual="行首为空格",
            fix="删掉行首空格，改用段落首行缩进",
        )


# ---------------------------------------------------------------- 调度表

RULES = [
    ("DOCX.PAGE.SIZE", rule_page_size),
    ("DOCX.PAGE.MARGIN", rule_page_margin),
    ("DOCX.PAGE.SECTION_INCONSISTENT", rule_section_consistency),
    ("DOCX.PAGE.PAGE_NUMBER", rule_page_number),
    ("DOCX.FONT.BODY_EAST_ASIA", rule_body_font),
    ("DOCX.FONT.BODY_SIZE", rule_body_size),
    ("DOCX.FONT.BODY_MIXED", rule_body_mixed),
    ("DOCX.PARA.LINE_SPACING", rule_line_spacing),
    ("DOCX.PARA.FIRST_LINE_INDENT", rule_first_line_indent),
    ("DOCX.PARA.ALIGNMENT", rule_alignment),
    ("DOCX.PARA.SPACE", rule_para_spacing),
    ("DOCX.HEADING.LEVEL_SKIP", rule_heading_level_skip),
    ("DOCX.HEADING.NUMBERING", rule_heading_numbering),
    ("DOCX.HEADING.FORMAT", rule_heading_format),
    ("DOCX.HEADING.FAKE", rule_fake_heading),
    ("DOCX.CAPTION.MISSING_FIGURE", rule_caption_missing),
    ("DOCX.CAPTION.POSITION", rule_caption_position),
    ("DOCX.CAPTION.FORMAT", rule_caption_format),
    ("DOCX.CAPTION.NUMBERING", rule_caption_numbering),
    ("DOCX.CAPTION.TRAILING_PERIOD", rule_caption_trailing_period),
    ("DOCX.TABLE.THREE_LINE", rule_three_line_table),
    ("DOCX.TABLE.HEADER_BOLD", rule_table_header),
    ("DOCX.MISC.EMPTY_PARAGRAPHS", rule_empty_paragraphs),
    ("DOCX.MISC.HALFWIDTH_PUNCT", rule_halfwidth_punct),
    ("DOCX.MISC.SPACES", rule_spaces),
    ("DOCX.MISC.FULLWIDTH_SPACE", rule_fullwidth_space),
]


def check(path, norms, report) -> DocContext:
    """跑完所有 Word 规则，返回读取上下文（供 CLI 取统计）。"""
    from .norms import is_disabled

    ctx = DocContext(path)
    _CURRENT["ctx"] = ctx
    report.stats.update(
        {
            "paragraphs": len(ctx.paragraphs),
            "tables": len(ctx.tables),
            "drawings": sum(1 for b in ctx.paragraphs if b.has_drawing),
            "headings": len(ctx.heading_blocks()),
            "captions": len(ctx.caption_blocks()),
            "characters": sum(len(b.text or "") for b in ctx.paragraphs),
        }
    )
    for rule_id, fn in RULES:
        if is_disabled(norms, rule_id):
            continue
        report.mark_rule(rule_id)
        try:
            fn(ctx, norms, report)
        except Exception as exc:  # 单条规则失败不影响其它规则
            report.rule_failed(rule_id, exc)
    return ctx
