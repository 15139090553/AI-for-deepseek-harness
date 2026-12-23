# 文档格式检查（@local/dsh-doc-format-check）

DSH 插件：注册 `doc_format_check` / `doc_format_norms` 两个工具，检查 Word / PowerPoint / Excel 的格式规范，并按规则给出可执行的修改建议。

## 安装

在 DSH 插件页添加本目录（包含 `package.json` 的 `dsh-doc-format-check` 目录）。插件管理器会把包内的 `cordis.patch.yml` 作为 bundle patch 层应用，自动插入 `doc-format-check` 行，不需要手工改 profile 的 patch。

Python 解释器需要能导入 `docx`、`pptx` 和 `openpyxl`：

```powershell
python -m pip install python-docx python-pptx openpyxl
```

## 包结构与功能

| 文件 | 作用 |
|---|---|
| `index.js` | Host 半身：解析 Python、spawn 引擎、注册两个工具；零 `@deepseek-ai/*` 依赖 |
| `cordis.patch.yml` | bundle patch：插入 `doc-format-check` 行 |
| `engine/docfmt_check.py` | CLI 与引擎入口 |
| `engine/docfmt/` | 规则引擎（纯 Python，可独立使用） |

### 工具契约

#### `doc_format_check`

| 参数 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `path` | string | 是 | 待检查文件（`.docx/.docm/.pptx/.pptm/.xlsx/.xlsm`） |
| `profile` | `chinese-report` \| `minimal` | 否 | 规范档，默认 `chinese-report` |
| `template` | string | 否 | 以该 docx 为基准提取规范 |
| `min_severity` | `hint` \| `warning` \| `error` | 否 | 输出下限，默认 `hint` |
| `max_display` | number | 否 | 文本报告条数上限，默认 60 |
| `include_json` | boolean | 否 | 附带完整 `issues` 结构化 JSON，默认 `false` |

返回 `{ ok, verdict, errors, warnings, hints, text, json? }`：

- `verdict`：`pass`（无错误）或 `needs-fix`。
- `text`：可直接阅读的报告，含每条问题的位置、期望、实际和改法。
- `json`：仅 `include_json: true` 时返回，结构为 `{file, kind, profile, summary, issues, suppressed, ruleErrors, stats}`。

#### `doc_format_norms`

参数为 `profile`、`template`，返回 `{ ok, text }`，其中 `text` 是规范化说明。

## 配置

插件行的 `config` 均可选，例如：

```yaml
- id: doc-format-check
  config:
    pythonPath: 'C:/Python312/python.exe'   # 可选：显式指定解释器
    timeoutMs: 90000                        # 可选：单次检查超时
    defaultProfile: 'chinese-report'        # 可选：默认规范档
```

Python 解析顺序：`config.pythonPath` → `DSH_DOCFMT_PYTHON` → `~/.dsh/dsh-runtimes/*/dependencies/python/python.exe` → `python` / `python3` / `py`。每个候选解释器都会先尝试 `import docx, pptx, openpyxl`，解析结果在进程内缓存。

## 引擎 CLI

```powershell
python engine/docfmt_check.py <file> [--profile P] [--template T] [--json] [--out F]
                                    [--min-severity hint|warning|error]
                                    [--max-issues-per-rule N] [--max-display N]
                                    [--fail-on error|warning|never]
                                    [--norms] [--list-profiles]
```

退出码：`0` 通过；`2` 达到 `--fail-on` 阈值；`1` 运行失败。JSON 结构见 `engine/docfmt/model.py::Report.to_dict`。

## 加一条新规则

1. 在 `engine/docfmt/check_docx.py` 写函数 `def rule_xxx(ctx, norms, report): ...`。
2. 加进文件末尾的 `RULES` 表：`("DOCX.XXX.YYY", rule_xxx)`。
3. 优先级从 `norms.py` 读取，不在函数里写死。
4. 用 `report.add(rule_id, severity, message, location=..., expected=..., actual=..., fix=...)` 报告问题。同一实际值的问题请合并成一条（参考 `_group_emit`），避免逐段刷屏。

同类规则的编号约定：`DOCX.<分组>.<规则>`，分组使用 `PAGE / FONT / PARA / HEADING / CAPTION / TABLE / MISC`。
