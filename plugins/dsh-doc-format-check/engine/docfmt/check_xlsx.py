"""Excel 工作簿格式规则。

表格文件的「格式」主要影响是否好读、好打印，所以检查项集中在：
空表、合并单元格滥用、表头样式、数字格式、错误值、列宽、打印设置。
"""

from __future__ import annotations

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

from .util import snippet

ERROR_VALUES = {"#REF!", "#DIV/0!", "#VALUE!", "#NAME?", "#N/A", "#NULL!", "#NUM!", "#GETTING_DATA"}

#: 默认表格规范，可被 norms["xlsx"] 覆盖。
XLSX_DEFAULTS = {
    "max_merged_ranges": 8,
    "header_bold": True,
    "header_center": True,
    "max_columns_for_width_check": 30,
    "default_column_width": 8.43,
    "require_print_setup": False,
}


def _spec(norms) -> dict:
    merged = dict(XLSX_DEFAULTS)
    merged.update((norms or {}).get("xlsx") or {})
    return merged


def check(path, norms, report):
    """跑完所有工作簿规则。"""
    from .norms import is_disabled

    wb = load_workbook(path, data_only=False)
    spec = _spec(norms)
    report.stats.update({"sheets": len(wb.sheetnames), "sheetNames": list(wb.sheetnames)})

    rules = [
        ("XLSX.SHEET.EMPTY", lambda: _rule_empty(wb, report)),
        ("XLSX.MERGE.TOO_MANY", lambda: _rule_merged(wb, spec, report)),
        ("XLSX.HEADER.STYLE", lambda: _rule_header(wb, spec, report)),
        ("XLSX.ERROR.VALUE", lambda: _rule_errors(wb, report)),
        ("XLSX.NUMBER.FORMAT", lambda: _rule_number_format(wb, report)),
        ("XLSX.COLUMN.WIDTH", lambda: _rule_column_width(wb, spec, report)),
        ("XLSX.PRINT.SETUP", lambda: _rule_print(wb, spec, report)),
    ]
    for rule_id, fn in rules:
        if is_disabled(norms, rule_id):
            continue
        report.mark_rule(rule_id)
        try:
            fn()
        except Exception as exc:
            report.rule_failed(rule_id, exc)
    wb.close()
    return wb


def _rule_empty(wb, report):
    for ws in wb.worksheets:
        has_value = False
        for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row or 1, 200)):
            for cell in row:
                if cell.value not in (None, ""):
                    has_value = True
                    break
            if has_value:
                break
        if not has_value:
            report.add(
                "XLSX.SHEET.EMPTY",
                "warning",
                f"工作表「{ws.title}」没有数据",
                location=f"工作表 {ws.title}",
                expected="删除空表或补上数据",
                actual="全表为空",
                fix="右键工作表标签删除，或说明该表用途",
            )


def _rule_merged(wb, spec, report):
    limit = spec.get("max_merged_ranges", 8)
    for ws in wb.worksheets:
        ranges = list(ws.merged_cells.ranges)
        if len(ranges) <= limit:
            continue
        sample = "、".join(str(r) for r in ranges[:4])
        report.add(
            "XLSX.MERGE.TOO_MANY",
            "hint",
            f"工作表「{ws.title}」有 {len(ranges)} 处合并单元格（阈值 {limit}）",
            location=f"工作表 {ws.title} · {sample}",
            expected=f"合并单元格不超过 {limit} 处",
            actual=f"{len(ranges)} 处合并",
            fix="合并单元格会破坏排序、筛选和复制；用「跨列居中」代替横向合并",
        )


def _rule_header(wb, spec, report):
    for ws in wb.worksheets:
        header_row = _first_data_row(ws)
        if header_row is None:
            continue
        name = get_column_letter
        problems = []
        for cell in ws[header_row]:
            if cell.value in (None, ""):
                continue
            if spec.get("header_bold"):
                bold = cell.font.bold if cell.font is not None else False
                if not bold:
                    problems.append(f"未加粗（{name(cell.column)}{header_row}）")
                    break
        if problems:
            report.add(
                "XLSX.HEADER.STYLE",
                "hint",
                f"工作表「{ws.title}」表头未加粗",
                location=f"工作表 {ws.title} · 第 {header_row} 行",
                expected="表头加粗并居中",
                actual="普通字体",
                fix="选中表头行加粗；套用「表样式」可一步到位",
            )
        if spec.get("header_center"):
            for cell in ws[header_row]:
                if cell.value in (None, ""):
                    continue
                align = cell.alignment
                if align is None or align.horizontal not in ("center", "centerContinuous"):
                    report.add(
                        "XLSX.HEADER.STYLE",
                        "hint",
                        f"工作表「{ws.title}」表头未水平居中",
                        location=f"工作表 {ws.title} · {name(cell.column)}{header_row}「{snippet(str(cell.value), 12)}」",
                        expected="表头居中",
                        actual=f"当前 {align.horizontal if align and align.horizontal else '默认'}",
                        fix="表头行设置水平居中",
                    )
                    break


def _rule_errors(wb, report):
    for ws in wb.worksheets:
        hits = []
        for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row or 1, 500)):
            for cell in row:
                value = cell.value
                if isinstance(value, str) and value.strip().upper() in ERROR_VALUES:
                    hits.append(f"{cell.coordinate}={value}")
        for hit in hits[:10]:
            coord, value = hit.split("=", 1)
            report.add(
                "XLSX.ERROR.VALUE",
                "error",
                f"工作表「{ws.title}」存在错误值 {value}",
                location=f"工作表 {ws.title} · {coord}",
                expected="公式结果正常",
                actual=value,
                fix="检查被引用的单元格是否被删除或分母为 0",
            )


def _rule_number_format(wb, report):
    for ws in wb.worksheets:
        general_numeric = 0
        decimals = 0
        for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row or 1, 300)):
            for cell in row:
                value = cell.value
                if isinstance(value, bool) or not isinstance(value, (int, float)):
                    continue
                if str(cell.number_format or "General") == "General":
                    general_numeric += 1
                    if isinstance(value, float) and value != int(value):
                        decimals += 1
        if decimals >= 5:
            report.add(
                "XLSX.NUMBER.FORMAT",
                "hint",
                f"工作表「{ws.title}」有 {decimals} 个带小数的数字仍是「常规」格式",
                location=f"工作表 {ws.title}",
                expected="设置有效位数（如 0.00）",
                actual="常规格式",
                fix="选中数据列 → 设置单元格格式 → 数值 → 指定小数位",
            )
        elif general_numeric >= 50:
            report.add(
                "XLSX.NUMBER.FORMAT",
                "hint",
                f"工作表「{ws.title}」有 {general_numeric} 个数字使用「常规」格式",
                location=f"工作表 {ws.title}",
                expected="按数据含义设置数字格式",
                actual="常规格式",
                fix="数值/百分比/日期分别设置格式，避免显示成科学计数法",
            )


def _rule_column_width(wb, spec, report):
    default = spec.get("default_column_width", 8.43)
    max_cols = spec.get("max_columns_for_width_check", 30)
    for ws in wb.worksheets:
        narrow = 0
        sample = ""
        for col_idx in range(1, min(ws.max_column or 1, max_cols) + 1):
            letter = get_column_letter(col_idx)
            dim = ws.column_dimensions.get(letter)
            width = dim.width if dim is not None and dim.width else default
            for row_idx in range(1, min(ws.max_row or 1, 200) + 1):
                cell = ws.cell(row=row_idx, column=col_idx)
                value = cell.value
                if value is None:
                    continue
                text = str(value)
                if len(text) > width * 1.6 and len(text) > 8:
                    narrow += 1
                    if not sample:
                        sample = f"{letter}{row_idx}"
                    break
        if narrow:
            report.add(
                "XLSX.COLUMN.WIDTH",
                "hint",
                f"工作表「{ws.title}」有 {narrow} 列内容宽度明显超过列宽",
                location=f"工作表 {ws.title} · 例 {sample}",
                expected="列宽适应内容（或开启自动换行）",
                actual="内容被截断/溢出",
                fix="双击列边界自适应列宽，或对长文本列开启自动换行",
            )


def _rule_print(wb, spec, report):
    if not spec.get("require_print_setup"):
        return
    for ws in wb.worksheets:
        if not ws.print_area:
            report.add(
                "XLSX.PRINT.SETUP",
                "hint",
                f"工作表「{ws.title}」未设置打印区域",
                location=f"工作表 {ws.title}",
                expected="设置打印区域与页面方向",
                actual="未设置",
                fix="页面布局 → 打印区域 → 设置打印区域",
            )


def _first_data_row(ws) -> int | None:
    """找到第一行有内容的行号（视为表头行）。"""
    for row_idx in range(1, min(ws.max_row or 1, 50) + 1):
        for cell in ws[row_idx]:
            if cell.value not in (None, ""):
                return row_idx
    return None
