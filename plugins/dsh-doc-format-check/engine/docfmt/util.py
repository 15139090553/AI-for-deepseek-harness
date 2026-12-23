"""单位换算、中文字号名称与文本工具。"""

from __future__ import annotations

import re

#: 1 厘米 = 360000 EMU
EMU_PER_CM = 360000.0
#: 1 磅 = 12700 EMU
EMU_PER_PT = 12700.0
#: 1 厘米 = 1440/2.54 缇
TWIPS_PER_CM = 1440.0 / 2.54

#: 中文字号 -> 磅值（不含 7 号等罕见字号）。
CN_SIZE_TABLE = [
    (42.0, "初号"),
    (36.0, "小初"),
    (26.0, "一号"),
    (24.0, "小一"),
    (22.0, "二号"),
    (18.0, "小二"),
    (16.0, "三号"),
    (15.0, "小三"),
    (14.0, "四号"),
    (12.0, "小四"),
    (10.5, "五号"),
    (9.0, "小五"),
    (7.5, "六号"),
    (6.5, "小六"),
]

#: 正文常用中文字体，用于「疑似误用」判断时的提示。
COMMON_CJK_FONTS = {"宋体", "黑体", "楷体", "仿宋", "微软雅黑", "等线", "仿宋_GB2312", "宋体-方正超大字符集"}


def emu_to_cm(value) -> float:
    """EMU -> 厘米（保留两位小数）。"""
    try:
        return round(float(value) / EMU_PER_CM, 2)
    except (TypeError, ValueError):
        return 0.0


def emu_to_pt(value) -> float:
    """EMU -> 磅（保留一位小数）。"""
    try:
        return round(float(value) / EMU_PER_PT, 1)
    except (TypeError, ValueError):
        return 0.0


def twips_to_cm(value) -> float:
    """缇（1/20 磅）-> 厘米。"""
    try:
        return round(float(value) / TWIPS_PER_CM, 2)
    except (TypeError, ValueError):
        return 0.0


def half_points_to_pt(value) -> float | None:
    """OOXML 的半磅值 -> 磅值。"""
    if value is None:
        return None
    try:
        return round(float(value) / 2.0, 1)
    except (TypeError, ValueError):
        return None


def size_name(pt: float | None) -> str:
    """磅值 -> 最接近的中文字号名；对不上返回空串。"""
    if not pt:
        return ""
    for value, label in CN_SIZE_TABLE:
        if abs(value - float(pt)) < 0.3:
            return label
    return ""


def fmt_size(pt: float | None) -> str:
    """磅值 -> ``12pt（小四）`` 形式。"""
    if not pt:
        return "未设置"
    label = size_name(pt)
    text = f"{float(pt):g}pt"
    return f"{text}（{label}）" if label else text


def fmt_len_cm(cm_value: float) -> str:
    """厘米 -> ``2.54cm``。"""
    return f"{float(cm_value):g}cm"


def snippet(text: str, limit: int = 30) -> str:
    """截取一段文字做定位提示，保留原样但去掉换行。"""
    flat = re.sub(r"\s+", " ", (text or "")).strip()
    if len(flat) <= limit:
        return flat
    return flat[:limit] + "…"


def is_cjk(ch: str) -> bool:
    """是否为中日韩表意文字或全角标点。"""
    if not ch:
        return False
    code = ord(ch)
    return (
        0x4E00 <= code <= 0x9FFF
        or 0x3400 <= code <= 0x4DBF
        or 0x3000 <= code <= 0x303F
        or 0xFF00 <= code <= 0xFFEF
    )


def has_cjk(text: str) -> bool:
    return any("\u4e00" <= ch <= "\u9fff" for ch in (text or ""))


def number_prefix(text: str) -> str:
    """取标题开头的编号：``1`` ``2.3`` ``第3章`` 之类，取不到返回空串。"""
    flat = (text or "").strip()
    m = re.match(r"^第\s*(\d+)\s*[章节篇部]\s*", flat)
    if m:
        return m.group(1)
    m = re.match(r"^(\d+(?:\.\d+)*)[\s、.．]", flat)
    if m:
        return m.group(1)
    m = re.match(r"^(\d+(?:\.\d+)*)$", flat)
    if m:
        return m.group(1)
    return ""


def caption_number(text: str) -> tuple[str, str, str]:
    """解析图表题注编号。

    返回 ``(类型, 编号串, 去掉编号后的标题)``，类型为 ``figure``/``table``/``''``。
    支持 ``图1``、``图 1-2``、``表 3.1``、``Figure 2``、``Table 4``。
    """
    flat = (text or "").strip()
    if not flat:
        return "", "", ""
    patterns = [
        ("figure", r"^图\s*(\d+(?:\s*[-–—.．]\s*\d+)*)\s*[:：、.]?\s*(.*)$"),
        ("figure", r"^(?:figure|fig\.?)\s*(\d+(?:\s*[-–—.]\s*\d+)*)\s*[:：.]?\s*(.*)$"),
        ("table", r"^表\s*(\d+(?:\s*[-–—.．]\s*\d+)*)\s*[:：、.]?\s*(.*)$"),
        ("table", r"^(?:table|tab\.?)\s*(\d+(?:\s*[-–—.]\s*\d+)*)\s*[:：.]?\s*(.*)$"),
    ]
    for kind, pattern in patterns:
        m = re.match(pattern, flat, re.IGNORECASE)
        if m:
            num = re.sub(r"\s+", "", m.group(1)).replace("–", "-").replace("—", "-").replace(".", "-").replace("．", "-")
            return kind, num, m.group(2).strip()
    return "", "", ""


def norm_num(num: str) -> str:
    """归一化编号，便于比较连续性：``3.1`` 与 ``3-1`` 视为同一值但保留层级。"""
    return re.sub(r"[\s.．–—]", "-", (num or "")).strip("-")
