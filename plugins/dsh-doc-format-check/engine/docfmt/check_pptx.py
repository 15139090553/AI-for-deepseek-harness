"""PowerPoint 演示文稿格式规则。

演示稿的「格式合理」和 Word 不是一套标准，这里只查跨机器最稳的几项：
画布比例、每页标题、正文字号下限、中文字体是否显式设置、空占位符残留。
"""

from __future__ import annotations

from pptx import Presentation
from pptx.oxml.ns import qn

from .util import fmt_size, snippet

#: 默认演示稿规范，可被 norms["pptx"] 覆盖。
PPTX_DEFAULTS = {
    "slide_width_cm": 33.87,
    "slide_height_cm": 19.05,
    "size_tolerance_cm": 0.3,
    "title_min_pt": 24.0,
    "body_min_pt": 16.0,
    "cjk_font": "微软雅黑",
    "check_cjk_font": True,
}


def _spec(norms) -> dict:
    merged = dict(PPTX_DEFAULTS)
    merged.update((norms or {}).get("pptx") or {})
    return merged


def _cjk_typeface(run) -> str | None:
    """run 的中文字体（a:ea typeface）；未设置返回 None。"""
    try:
        rpr = run.font._rPr
    except Exception:
        return None
    if rpr is None:
        return None
    ea = rpr.find(qn("a:ea"))
    if ea is None:
        return None
    return ea.get("typeface") or None


def _iter_text_runs(prs):
    """遍历所有文本框里的 (页号, run, 段落, 形状名)。"""
    for slide_no, slide in enumerate(prs.slides, start=1):
        for shape in slide.shapes:
            if not getattr(shape, "has_text_frame", False):
                continue
            for paragraph in shape.text_frame.paragraphs:
                for run in paragraph.runs:
                    if not (run.text or "").strip():
                        continue
                    yield slide_no, run, paragraph, getattr(shape, "name", "")


def check(path, norms, report) -> Presentation:
    """跑完所有演示稿规则。"""
    from .norms import is_disabled

    prs = Presentation(path)
    spec = _spec(norms)
    report.stats.update(
        {
            "slides": len(prs.slides),
            "slideWidthCm": round(prs.slide_width / 360000.0, 2),
            "slideHeightCm": round(prs.slide_height / 360000.0, 2),
            "textShapes": sum(
                1
                for slide in prs.slides
                for shape in slide.shapes
                if getattr(shape, "has_text_frame", False)
            ),
        }
    )

    rules = [
        ("PPTX.PAGE.SIZE", lambda: _rule_size(prs, spec, report)),
        ("PPTX.SLIDE.TITLE", lambda: _rule_title(prs, report)),
        ("PPTX.SHAPE.EMPTY_PLACEHOLDER", lambda: _rule_empty_placeholder(prs, report)),
        ("PPTX.TEXT.FONT_SIZE", lambda: _rule_font_size(prs, spec, report)),
        ("PPTX.TEXT.CJK_FONT", lambda: _rule_cjk_font(prs, spec, report)),
    ]
    for rule_id, fn in rules:
        if is_disabled(norms, rule_id):
            continue
        report.mark_rule(rule_id)
        try:
            fn()
        except Exception as exc:
            report.rule_failed(rule_id, exc)
    return prs


def _rule_size(prs, spec, report):
    width_cm = prs.slide_width / 360000.0
    height_cm = prs.slide_height / 360000.0
    tol = spec.get("size_tolerance_cm", 0.3)
    ok = abs(width_cm - spec["slide_width_cm"]) <= tol and abs(height_cm - spec["slide_height_cm"]) <= tol
    if not ok:
        ratio = (prs.slide_width / prs.slide_height) if prs.slide_height else 0
        report.add(
            "PPTX.PAGE.SIZE",
            "warning",
            f"幻灯片比例为 {ratio:.2f}，不是规范的 16:9",
            location="演示文稿画布",
            expected=f"{spec['slide_width_cm']:g}×{spec['slide_height_cm']:g}cm（16:9）",
            actual=f"{width_cm:g}×{height_cm:g}cm（{ratio:.2f}）",
            fix="设计 → 幻灯片大小 → 宽屏 16:9",
        )


def _rule_title(prs, report):
    for slide_no, slide in enumerate(prs.slides, start=1):
        title = None
        try:
            title = slide.shapes.title
        except Exception:
            title = None
        text = (title.text or "").strip() if title is not None else ""
        if not text:
            report.add(
                "PPTX.SLIDE.TITLE",
                "warning",
                f"第 {slide_no} 页没有标题",
                location=f"第 {slide_no} 页",
                expected="每页有标题占位符并填写标题",
                actual="标题为空或该版式无标题占位符",
                fix="改用带标题的版式；纯图片页也建议加一行标题",
                anchor={"slide": slide_no},
            )


def _rule_empty_placeholder(prs, report):
    for slide_no, slide in enumerate(prs.slides, start=1):
        leftovers = []
        for shape in slide.shapes:
            if not getattr(shape, "is_placeholder", False):
                continue
            if not getattr(shape, "has_text_frame", False):
                continue
            if not (shape.text_frame.text or "").strip():
                leftovers.append(getattr(shape, "name", "占位符"))
        if leftovers:
            report.add(
                "PPTX.SHAPE.EMPTY_PLACEHOLDER",
                "hint",
                f"第 {slide_no} 页有 {len(leftovers)} 个空占位符",
                location=f"第 {slide_no} 页 · {snippet('、'.join(leftovers), 20)}",
                expected="删除未使用的占位符",
                actual="、".join(leftovers[:3]),
                fix="选中空占位符删除，避免编辑时误触出现提示文字",
                anchor={"slide": slide_no},
            )


def _rule_font_size(prs, spec, report):
    min_pt = spec.get("body_min_pt", 16.0)
    small: dict[str, list[str]] = {}
    unset: list[str] = []
    for slide_no, run, _paragraph, shape_name in _iter_text_runs(prs):
        size = run.font.size
        if size is None:
            unset.append(f"第 {slide_no} 页 · {snippet(run.text, 12)}")
            continue
        pt = size.pt
        if pt < min_pt:
            small.setdefault(fmt_size(pt), []).append(f"第 {slide_no} 页 · {snippet(run.text, 12)}")
    for actual, locs in small.items():
        report.add(
            "PPTX.TEXT.FONT_SIZE",
            "warning",
            f"正文字号 {actual} 小于规范下限 {min_pt:g}pt（{len(locs)} 处）",
            location="；".join(locs[:3]) + (f" 等 {len(locs)} 处" if len(locs) > 3 else ""),
            expected=f"正文不小于 {min_pt:g}pt",
            actual=actual,
            fix="调大字号；投屏场合建议正文 ≥ 18pt",
        )
    if unset:
        report.add(
            "PPTX.TEXT.FONT_SIZE",
            "hint",
            f"有 {len(unset)} 处文字未显式设置字号（随母版变化）",
            location="；".join(unset[:3]) + (f" 等 {len(unset)} 处" if len(unset) > 3 else ""),
            expected="显式设置字号",
            actual="未设置",
            fix="在母版或每页正文里写死字号，避免换模板后失控",
        )


def _rule_cjk_font(prs, spec, report):
    if not spec.get("check_cjk_font"):
        return
    want = spec.get("cjk_font")
    wrong: dict[str, list[str]] = {}
    unset: list[str] = []
    for slide_no, run, _paragraph, _shape_name in _iter_text_runs(prs):
        text = run.text or ""
        if not any("\u4e00" <= ch <= "\u9fff" for ch in text):
            continue
        face = _cjk_typeface(run)
        loc = f"第 {slide_no} 页 · {snippet(text, 12)}"
        if not face:
            unset.append(loc)
        elif face != want:
            wrong.setdefault(face, []).append(loc)
    for actual, locs in wrong.items():
        report.add(
            "PPTX.TEXT.CJK_FONT",
            "warning",
            f"中文字体为 {actual}，与规范 {want} 不一致（{len(locs)} 处）",
            location="；".join(locs[:3]) + (f" 等 {len(locs)} 处" if len(locs) > 3 else ""),
            expected=want,
            actual=actual,
            fix=f"选中文字把中文（东亚）字体设为 {want}；最好改母版",
        )
    if unset:
        report.add(
            "PPTX.TEXT.CJK_FONT",
            "hint",
            f"有 {len(unset)} 处中文没有显式设置东亚字体",
            location="；".join(unset[:3]) + (f" 等 {len(unset)} 处" if len(unset) > 3 else ""),
            expected=want,
            actual="未显式设置（随主题）",
            fix="在母版里把正文东亚字体设为微软雅黑，连带所有页统一",
        )
