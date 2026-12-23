"""从一份「已排好的样张」docx 里提取规范，作为检查基准。

用途：学校/期刊模板各不一样，与其手改 norms.py，不如把合格样张的
字体、字号、行距、缩进、页边距、标题样式直接量出来。
提取不到的项目保持基础规范的默认值。
"""

from __future__ import annotations

from collections import Counter

from .docx_reader import (
    DocContext,
    align_label,
    cell_vertical_borders,
    normalize_align,
    section_info,
    table_border_map,
)
from .util import caption_number


def _dominant(values):
    """取出现次数最多的值（忽略 None/空）。"""
    counter = Counter(v for v in values if v not in (None, ""))
    if not counter:
        return None
    return counter.most_common(1)[0][0]


def _para_props(ctx, paragraph):
    """一段的主导字体属性（按字符数加权）。"""
    counts: Counter = Counter()
    props_by_key: dict[tuple, dict] = {}
    for run in paragraph.runs:
        text = run.text or ""
        if not text.strip():
            continue
        props = ctx.run_rpr(paragraph, run)
        key = (props.get("east_asia"), props.get("ascii"), props.get("size_pt"), props.get("bold"))
        counts[key] += len(text)
        props_by_key[key] = props
    if not counts:
        return {}
    best = counts.most_common(1)[0][0]
    return props_by_key[best]


def _line_multiple(ppr):
    """行距 -> 倍数或固定磅值。"""
    line = ppr.get("line")
    if line is None:
        return None
    try:
        raw = float(line)
    except (TypeError, ValueError):
        return None
    rule = ppr.get("lineRule") or "auto"
    if rule == "auto":
        return round(raw / 240.0, 2)
    return ("exact", round(raw / 20.0, 1))


def _indent_chars(ppr, size_pt):
    chars = ppr.get("firstLineChars")
    if chars is not None:
        try:
            return round(float(chars) / 100.0, 2)
        except ValueError:
            return None
    twips = ppr.get("firstLine")
    if twips is None:
        return None
    try:
        value = float(twips)
    except ValueError:
        return None
    if value <= 0:
        return 0.0
    return round(value / 20.0 / (size_pt or 12.0), 2)


def extract_from_docx(path: str, min_chars: int = 10) -> tuple[dict, dict]:
    """提取规范覆盖项。返回 ``(override, meta)``。"""
    ctx = DocContext(path)
    override: dict = {}
    meta: dict = {"samples": {}, "notes": []}

    # ---- 页面
    infos = section_info(ctx.doc)
    if infos:
        info = infos[0]
        override["page"] = {
            "width_cm": info["width_cm"],
            "height_cm": info["height_cm"],
            "margins_cm": {
                "top": info["top_cm"],
                "bottom": info["bottom_cm"],
                "left": info["left_cm"],
                "right": info["right_cm"],
            },
        }
        meta["samples"]["sections"] = len(infos)
        if len(infos) > 1:
            variants = {tuple(i[k] for k in ("width_cm", "height_cm", "top_cm", "left_cm")) for i in infos}
            if len(variants) > 1:
                meta["notes"].append(f"样张有 {len(infos)} 个节且页面设置不一致，只取了第 1 节")

    # ---- 正文
    body_blocks = ctx.body_paragraphs(min_chars)
    meta["samples"]["bodyParagraphs"] = len(body_blocks)
    if body_blocks:
        fonts, ascii_fonts, sizes, multiples, indents, aligns = [], [], [], [], [], []
        for block in body_blocks:
            props = _para_props(ctx, block.paragraph)
            ppr = ctx.para_ppr(block.paragraph)
            if props.get("east_asia"):
                fonts.append(props["east_asia"])
            if props.get("ascii"):
                ascii_fonts.append(props["ascii"])
            if props.get("size_pt"):
                sizes.append(props["size_pt"])
            multiple = _line_multiple(ppr)
            if isinstance(multiple, float):
                multiples.append(multiple)
            size = props.get("size_pt") or 12.0
            indent = _indent_chars(ppr, size)
            if indent is not None:
                indents.append(indent)
            aligns.append(normalize_align(ppr.get("alignment")))
        body: dict = {}
        east = _dominant(fonts)
        ascii_font = _dominant(ascii_fonts)
        size = _dominant(sizes)
        multiple = _dominant(multiples)
        indent = _dominant(indents)
        align = _dominant(aligns)
        if east:
            body["east_asia"] = east
        if ascii_font:
            body["ascii"] = ascii_font
        if size:
            body["size_pt"] = size
        if multiple:
            body["line_spacing"] = {"mode": "multiple", "value": multiple, "tolerance": 0.08}
        if indent is not None:
            body["first_line_indent_chars"] = indent
        if align:
            body["alignment"] = align
        if body:
            override["body"] = body
    else:
        meta["notes"].append("样张里没找到足够长的正文段落，正文规范沿用默认值")

    # ---- 标题
    heading_override: dict = {}
    for level in (1, 2, 3):
        blocks = [b for b in ctx.heading_blocks() if b.heading_level == level]
        if not blocks:
            continue
        fonts, sizes, bolds = [], [], []
        for block in blocks:
            props = _para_props(ctx, block.paragraph)
            if props.get("east_asia"):
                fonts.append(props["east_asia"])
            if props.get("size_pt"):
                sizes.append(props["size_pt"])
            if "bold" in props:
                bolds.append(props["bold"])
        spec: dict = {}
        if fonts:
            spec["east_asia"] = _dominant(fonts)
        if sizes:
            spec["size_pt"] = _dominant(sizes)
        if bolds:
            spec["bold"] = _dominant(bolds)
        if spec:
            heading_override[str(level)] = spec
        meta["samples"][f"heading{level}"] = len(blocks)
    if heading_override:
        override["headings"] = heading_override
    else:
        meta["notes"].append("样张未使用标题样式，标题规范沿用默认值")

    # ---- 题注
    caption_override: dict = {}
    for kind in ("figure", "table"):
        blocks = [b for b in ctx.caption_blocks() if b.caption_kind == kind]
        if not blocks:
            continue
        sizes, aligns = [], []
        for block in blocks:
            props = _para_props(ctx, block.paragraph)
            if props.get("size_pt"):
                sizes.append(props["size_pt"])
            aligns.append(normalize_align(ctx.para_ppr(block.paragraph).get("alignment")))
        spec = {}
        if sizes:
            spec["size_pt"] = _dominant(sizes)
        align = _dominant(aligns)
        if align:
            spec["alignment"] = align
        if spec:
            caption_override[kind] = spec
        meta["samples"][f"caption_{kind}"] = len(blocks)
    if caption_override:
        override["caption"] = caption_override

    # ---- 表格
    if ctx.tables:
        three_line_votes = []
        for block in ctx.tables:
            borders = table_border_map(block.table)
            vertical = bool(borders.get("insideV") or borders.get("left") or borders.get("right"))
            if not vertical:
                vertical = cell_vertical_borders(block.table)
            three_line_votes.append(not vertical)
        override["table"] = {"three_line": all(three_line_votes)}
        meta["samples"]["tables"] = len(ctx.tables)

    meta["notes"].append(
        "抽取自样张的规范只覆盖样张里实际出现的元素；样张没有的元素沿用基础规范"
    )
    return override, meta


def describe_override(override: dict) -> str:
    """把提取结果渲染成几行说明。"""
    lines = []
    body = override.get("body") or {}
    if body:
        bits = []
        if body.get("east_asia"):
            bits.append(f"中文 {body['east_asia']}")
        if body.get("ascii"):
            bits.append(f"西文 {body['ascii']}")
        if body.get("size_pt"):
            bits.append(f"{body['size_pt']:g} 磅")
        ls = body.get("line_spacing") or {}
        if ls.get("value"):
            bits.append(f"{ls['value']:g} 倍行距")
        if body.get("first_line_indent_chars") is not None:
            bits.append(f"首行缩进 {body['first_line_indent_chars']:g} 字符")
        if bits:
            lines.append("正文：" + "、".join(bits))
    page = override.get("page") or {}
    if page.get("width_cm"):
        lines.append(f"页面：{page['width_cm']:g}×{page['height_cm']:g}cm")
    margins = page.get("margins_cm") or {}
    if margins:
        lines.append(
            "页边距：上 {top:g} 下 {bottom:g} 左 {left:g} 右 {right:g} cm".format(**margins)
        )
    headings = override.get("headings") or {}
    for level in ("1", "2", "3"):
        spec = headings.get(level) or {}
        if spec:
            lines.append(
                f"{level} 级标题：{spec.get('east_asia') or '继承'} {spec.get('size_pt') or '继承'} 磅"
            )
    caption = override.get("caption") or {}
    for kind, label in (("figure", "图题"), ("table", "表题")):
        spec = caption.get(kind) or {}
        if spec:
            align = align_label(spec.get("alignment")) if spec.get("alignment") else "继承对齐"
            lines.append(f"{label}：{spec.get('size_pt') or '继承'} 磅、{align}")
    return "\n".join(lines)
