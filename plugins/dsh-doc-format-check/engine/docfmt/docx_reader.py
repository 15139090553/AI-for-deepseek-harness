"""Word 文档读取层：把 python-docx 的零散属性整理成规则可直接用的结构。

重点解决 python-docx 不直接提供的能力：
1. 文档顺序遍历（段落与表格按正文出现顺序混排）；
2. 字体 / 字号 / 行距 / 缩进的「有效值」解析（直接格式 → 样式链 → 文档默认值）；
3. 标题层级识别（样式 id、样式名、大纲级别三条路都看）；
4. 表格边框、表头重复、页眉页脚域等原始 XML 属性。
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from docx import Document
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph

from .util import caption_number, has_cjk, snippet


# ---------------------------------------------------------------- 基础解析


def _val(el):
    """取 OOXML 元素的 w:val 属性。"""
    if el is None:
        return None
    return el.get(qn("w:val"))


def _on_off(el) -> bool | None:
    """解析开关型元素：元素存在即开，w:val=0/false/off 为关。"""
    if el is None:
        return None
    raw = el.get(qn("w:val"))
    if raw is None:
        return True
    return str(raw).lower() not in ("0", "false", "off", "none")


def read_rpr(rpr) -> dict:
    """读取一处 rPr 的字体信息（未出现的键不返回，便于按优先级合并）。"""
    out: dict = {}
    if rpr is None:
        return out
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is not None:
        east = rfonts.get(qn("w:eastAsia"))
        if east:
            out["east_asia"] = east
        ascii_font = rfonts.get(qn("w:ascii"))
        if ascii_font:
            out["ascii"] = ascii_font
        east_theme = rfonts.get(qn("w:eastAsiaTheme"))
        if east_theme:
            out["east_asia_theme"] = east_theme
        ascii_theme = rfonts.get(qn("w:asciiTheme"))
        if ascii_theme:
            out["ascii_theme"] = ascii_theme
    sz = rpr.find(qn("w:sz"))
    if sz is not None:
        raw = sz.get(qn("w:val"))
        if raw:
            try:
                out["size_pt"] = float(raw) / 2.0
            except ValueError:
                pass
    bold = _on_off(rpr.find(qn("w:b")))
    if bold is not None:
        out["bold"] = bold
    return out


def read_ppr(ppr) -> dict:
    """读取一处 pPr 的段落信息。"""
    out: dict = {}
    if ppr is None:
        return out
    jc = _val(ppr.find(qn("w:jc")))
    if jc:
        out["alignment"] = jc
    spacing = ppr.find(qn("w:spacing"))
    if spacing is not None:
        for key, attr in (
            ("line", "w:line"),
            ("lineRule", "w:lineRule"),
            ("before", "w:before"),
            ("after", "w:after"),
        ):
            raw = spacing.get(qn(attr))
            if raw is not None:
                out[key] = raw
    ind = ppr.find(qn("w:ind"))
    if ind is not None:
        for key, attr in (
            ("firstLine", "w:firstLine"),
            ("firstLineChars", "w:firstLineChars"),
            ("left", "w:left"),
            ("leftChars", "w:leftChars"),
        ):
            raw = ind.get(qn(attr))
            if raw is not None:
                out[key] = raw
    outline = _val(ppr.find(qn("w:outlineLvl")))
    if outline is not None:
        try:
            out["outline_lvl"] = int(outline)
        except ValueError:
            pass
    return out


ALIGN_LABEL = {
    "left": "左对齐",
    "center": "居中",
    "right": "右对齐",
    "both": "两端对齐",
    "distribute": "分散对齐",
    "justify": "两端对齐",
    "start": "左对齐",
    "end": "右对齐",
}


def align_label(value: str | None) -> str:
    if not value:
        return "未设置"
    return ALIGN_LABEL.get(str(value), str(value))


def normalize_align(value: str | None) -> str | None:
    """把 left/start、both/justify 归一，便于比较。"""
    if value in ("start",):
        return "left"
    if value in ("end",):
        return "right"
    if value in ("both",):
        return "justify"
    return value


# ---------------------------------------------------------------- 文档上下文


@dataclass
class Block:
    """正文中的一个顺序块：段落或表格。"""

    kind: str  # "p" | "tbl"
    block_index: int
    para_index: int  # 段落序号（仅 kind=="p" 有效，1 起）
    table_index: int  # 表格序号（仅 kind=="tbl" 有效，1 起）
    paragraph: Paragraph | None = None
    table: Table | None = None
    text: str = ""
    has_drawing: bool = False
    heading_level: int = 0
    caption_kind: str = ""
    caption_num: str = ""


class DocContext:
    """Word 文档的读取结果，规则函数只依赖它。"""

    def __init__(self, path):
        self.path = str(path)
        self.doc = Document(self.path)
        # 注意：不能用 id(style)/id(element) 做缓存键——lxml 代理对象会被回收，
        # id 复用会读到别的样式的值。样式一律用 styleId 字符串做键。
        self._style_rpr_cache: dict[str, dict] = {}
        self._style_ppr_cache: dict[str, dict] = {}
        self.defaults_rpr = self._doc_default_rpr()
        self.defaults_ppr = self._doc_default_ppr()
        self.blocks: list[Block] = []
        self.paragraphs: list[Block] = []
        self.tables: list[Block] = []
        self._build_blocks()

    # -- 文档级默认值 ------------------------------------------------
    def _doc_default_rpr(self) -> dict:
        try:
            styles_el = self.doc.styles.element
            defaults = styles_el.find(qn("w:docDefaults"))
            if defaults is None:
                return {}
            rpr_default = defaults.find(qn("w:rPrDefault"))
            if rpr_default is None:
                return {}
            return read_rpr(rpr_default.find(qn("w:rPr")))
        except Exception:
            return {}

    def _doc_default_ppr(self) -> dict:
        try:
            styles_el = self.doc.styles.element
            defaults = styles_el.find(qn("w:docDefaults"))
            if defaults is None:
                return {}
            ppr_default = defaults.find(qn("w:pPrDefault"))
            if ppr_default is None:
                return {}
            return read_ppr(ppr_default.find(qn("w:pPr")))
        except Exception:
            return {}

    # -- 样式链解析 --------------------------------------------------
    def _style_chain(self, style) -> list:
        chain = []
        seen = set()
        cur = style
        while cur is not None and id(cur) not in seen:
            seen.add(id(cur))
            chain.append(cur)
            try:
                cur = cur.base_style
            except Exception:
                cur = None
        chain.reverse()
        return chain

    def style_rpr(self, style) -> dict:
        """样式链合并后的字体属性。"""
        if style is None:
            return {}
        key = getattr(style, "style_id", None) or ""
        if key:
            cached = self._style_rpr_cache.get(key)
            if cached is not None:
                return cached
        merged = dict(self.defaults_rpr)
        for item in self._style_chain(style):
            try:
                merged.update(read_rpr(item.element.rPr))
            except Exception:
                continue
        if key:
            self._style_rpr_cache[key] = merged
        return merged

    def style_ppr(self, style) -> dict:
        """样式链合并后的段落属性。"""
        if style is None:
            return dict(self.defaults_ppr)
        key = getattr(style, "style_id", None) or ""
        if key:
            cached = self._style_ppr_cache.get(key)
            if cached is not None:
                return cached
        merged = dict(self.defaults_ppr)
        for item in self._style_chain(style):
            try:
                merged.update(read_ppr(item.element.pPr))
            except Exception:
                continue
        if key:
            self._style_ppr_cache[key] = merged
        return merged

    def run_rpr(self, paragraph: Paragraph, run) -> dict:
        """一个文本 run 的有效字体：run 直接格式 > 字符样式 > 段落样式。"""
        merged = dict(self.style_rpr(getattr(paragraph, "style", None)))
        try:
            char_style = run.style
            if char_style is not None and getattr(char_style, "style_id", "") != "DefaultParagraphFont":
                merged.update(self.style_rpr(char_style))
        except Exception:
            pass
        merged.update(read_rpr(run._element.rPr))
        return merged

    def para_ppr(self, paragraph: Paragraph) -> dict:
        """一段的有效段落属性：段落直接格式 > 段落样式链 > 文档默认值。"""
        merged = dict(self.style_ppr(getattr(paragraph, "style", None)))
        merged.update(read_ppr(paragraph._p.pPr))
        return merged

    # -- 顺序遍历 ----------------------------------------------------
    def _build_blocks(self) -> None:
        para_no = 0
        table_no = 0
        block_no = 0
        body = self.doc.element.body
        for child in body.iterchildren():
            tag = child.tag
            if tag == qn("w:p"):
                para_no += 1
                block_no += 1
                paragraph = Paragraph(child, self.doc)
                text = paragraph.text or ""
                block = Block(
                    kind="p",
                    block_index=block_no,
                    para_index=para_no,
                    table_index=0,
                    paragraph=paragraph,
                    text=text,
                    has_drawing=_has_drawing(child),
                    heading_level=heading_level(self, paragraph),
                )
                kind, num, _title = caption_number(text)
                if kind and len(text.strip()) <= 120:
                    block.caption_kind = kind
                    block.caption_num = num
                self.blocks.append(block)
                self.paragraphs.append(block)
            elif tag == qn("w:tbl"):
                table_no += 1
                block_no += 1
                table = Table(child, self.doc)
                block = Block(
                    kind="tbl",
                    block_index=block_no,
                    para_index=0,
                    table_index=table_no,
                    table=table,
                )
                self.blocks.append(block)
                self.tables.append(block)
            # sectPr 等节点忽略

    # -- 便捷查询 ----------------------------------------------------
    def body_paragraphs(self, min_chars: int = 8) -> list[Block]:
        """正文段落：非标题、非题注、非图表块、有足够中文内容。"""
        out = []
        for block in self.paragraphs:
            if block.heading_level:
                continue
            if block.caption_kind:
                continue
            if block.has_drawing:
                continue
            text = block.text.strip()
            if len(text) < min_chars:
                continue
            if not has_cjk(text) and len(text) < 20:
                continue
            out.append(block)
        return out

    def heading_blocks(self) -> list[Block]:
        return [b for b in self.paragraphs if b.heading_level]

    def caption_blocks(self) -> list[Block]:
        return [b for b in self.paragraphs if b.caption_kind]


def _has_drawing(el) -> bool:
    for tag in ("w:drawing", "w:pict", "w:object"):
        if el.find(".//" + qn(tag)) is not None:
            return True
    return False


HEADING_NAME_RE = re.compile(r"^(?:heading|标题)\s*([1-9])$", re.IGNORECASE)
HEADING_ID_RE = re.compile(r"^(?:heading|标题)([1-9])$", re.IGNORECASE)


def heading_level(ctx: DocContext, paragraph: Paragraph) -> int:
    """识别标题层级；0 表示不是标题。"""
    # 1) 段落直接大纲级别最权威
    direct = read_ppr(paragraph._p.pPr).get("outline_lvl")
    if direct is not None:
        return min(int(direct) + 1, 9)
    # 2) 样式链上的大纲级别 / 样式名
    style = getattr(paragraph, "style", None)
    for item in ctx._style_chain(style) if style is not None else []:
        try:
            lvl = read_ppr(item.element.pPr).get("outline_lvl")
        except Exception:
            lvl = None
        if lvl is not None:
            return min(int(lvl) + 1, 9)
        sid = getattr(item, "style_id", "") or ""
        name = (getattr(item, "name", "") or "").strip()
        for candidate in (sid, name):
            m = HEADING_ID_RE.match(candidate) or HEADING_NAME_RE.match(candidate)
            if m:
                return int(m.group(1))
    return 0


# ---------------------------------------------------------------- 表格属性


def _borders_from_tbl_pr(tbl_pr) -> dict:
    """从一处 tblPr 读取表格边框：{边: 是否可见}。"""
    out: dict[str, bool] = {}
    if tbl_pr is None:
        return out
    borders = tbl_pr.find(qn("w:tblBorders"))
    if borders is None:
        return out
    for side in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = borders.find(qn("w:" + side))
        if el is None:
            continue
        val = (_val(el) or "single").lower()
        sz = el.get(qn("w:sz"))
        try:
            width = int(sz) if sz is not None else 4
        except ValueError:
            width = 4
        out[side] = val not in ("none", "nil") and width > 0
    return out


def table_border_map(table: Table) -> dict:
    """表格有效边框：表格样式链 → 表格自身直接格式（后者覆盖前者）。

    很多表格的边框来自「Table Grid」这类表格样式，只看 tblPr 会漏判。
    """
    out: dict[str, bool] = {}
    style = getattr(table, "style", None)
    chain = []
    seen = set()
    cur = style
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        chain.append(cur)
        try:
            cur = cur.base_style
        except Exception:
            cur = None
    for item in reversed(chain):
        try:
            # CT_Style 没有 tblPr 访问器，只能按标签找
            style_tbl_pr = item.element.find(qn("w:tblPr"))
        except Exception:
            style_tbl_pr = None
        if style_tbl_pr is not None:
            out.update(_borders_from_tbl_pr(style_tbl_pr))
    out.update(_borders_from_tbl_pr(table._tbl.tblPr))
    return out


def cell_vertical_borders(table: Table) -> bool:
    """单元格级竖线：任一单元格左右边框可见即认为有竖线。"""
    for row in table.rows:
        for cell in row.cells:
            tc_pr = cell._tc.tcPr
            if tc_pr is None:
                continue
            borders = tc_pr.find(qn("w:tcBorders"))
            if borders is None:
                continue
            for side in ("left", "right"):
                el = borders.find(qn("w:" + side))
                if el is None:
                    continue
                val = (_val(el) or "single").lower()
                sz = el.get(qn("w:sz"))
                try:
                    width = int(sz) if sz is not None else 4
                except ValueError:
                    width = 4
                if val not in ("none", "nil") and width > 0:
                    return True
    return False


def row_repeats_header(row) -> bool:
    """该行是否设置为跨页重复的表头行。"""
    tr_pr = row._tr.trPr
    if tr_pr is None:
        return False
    return _on_off(tr_pr.find(qn("w:tblHeader"))) is True


def cell_text(cell) -> str:
    return (cell.text or "").strip()


# ---------------------------------------------------------------- 页面与页脚


def page_number_present(doc) -> tuple[bool, str]:
    """任一页脚/页眉含 PAGE 域即视为有页码。返回 (是否有, 说明)。"""
    for sect in doc.sections:
        for part in (sect.footer, sect.header, sect.even_page_footer, sect.even_page_header):
            try:
                if part is None or part.is_linked_to_previous:
                    continue
                element = part._element
            except Exception:
                continue
            if _has_page_field(element):
                return True, "页脚/页眉中存在页码域"
    return False, "所有节的页脚/页眉均未找到 PAGE 页码域"


def _has_page_field(element) -> bool:
    for instr in element.iter(qn("w:instrText")):
        if instr.text and "PAGE" in instr.text.upper():
            return True
    for simple in element.iter(qn("w:fldSimple")):
        instr = simple.get(qn("w:instr")) or ""
        if "PAGE" in instr.upper():
            return True
    return False


def section_info(doc) -> list[dict]:
    """每个节的纸张与页边距（厘米）。"""
    out = []
    for idx, sect in enumerate(doc.sections, start=1):
        from .util import emu_to_cm

        out.append(
            {
                "index": idx,
                "width_cm": emu_to_cm(sect.page_width) if sect.page_width else 0.0,
                "height_cm": emu_to_cm(sect.page_height) if sect.page_height else 0.0,
                "top_cm": emu_to_cm(sect.top_margin) if sect.top_margin else 0.0,
                "bottom_cm": emu_to_cm(sect.bottom_margin) if sect.bottom_margin else 0.0,
                "left_cm": emu_to_cm(sect.left_margin) if sect.left_margin else 0.0,
                "right_cm": emu_to_cm(sect.right_margin) if sect.right_margin else 0.0,
            }
        )
    return out


def describe_para(block: Block) -> str:
    """一段的人类可读定位：``第 12 段「实验结果表明…」``。"""
    text = snippet(block.text or "", 24)
    return f"第 {block.para_index} 段「{text}」" if text else f"第 {block.para_index} 段（空）"
