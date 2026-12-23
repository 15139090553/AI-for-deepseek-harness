# AI for deepseek harness

（以下为纯AI写作）我为 DeepSeek Harness（DSH）编写的插件合集，共 8 个插件，覆盖公式排版、回答呈现、输入框状态栏、侧边聊天、Windows 桌面通知和 Office 文档格式检查。

## 插件一览

| 插件 | 包名 | 目录 | 功能 |
|---|---|---|---|
| [公式增强](plugins/dsh-math-render/README.md) | `@local/dsh-math-render` | `plugins/dsh-math-render` | 流式 KaTeX 排版、复制 TeX、放大预览、长公式横向滚动 |
| [输入框状态栏](plugins/dsh-composer-statusbar/README.md) | `@local/dsh-composer-statusbar` | `plugins/dsh-composer-statusbar` | 上下文用量进度条，以及模型、缓存命中、估算花费和工作区信息行 |
| [侧边聊天](plugins/dsh-side-chat/README.md) | `@local/dsh-side-chat` | `plugins/dsh-side-chat` | 引用选中正文，在右侧栏独立追问，不打断主对话 |
| [桌面通知](plugins/dsh-desktop-notify/README.md) | `@local/dsh-desktop-notify` | `plugins/dsh-desktop-notify` | 回合结束或出错、等待授权或选择时弹出 Windows 系统通知 |
| [文档格式检查](plugins/dsh-doc-format-check/README.md) | `@local/dsh-doc-format-check` | `plugins/dsh-doc-format-check` | 为 Word、PowerPoint、Excel 提供 `doc_format_check` 和 `doc_format_norms` 工具 |
| [分层讲解](plugins/answer-suite/dsh-answer-guide/README.md) | `@local/dsh-answer-guide` | `plugins/answer-suite/dsh-answer-guide` | 为聊天回答加入“简单题直答、复杂题分层推导”的默认风格 |
| [随答框图](plugins/answer-suite/dsh-block-flow/README.md) | `@local/dsh-block-flow` | `plugins/answer-suite/dsh-block-flow` | 把 `flow` 代码块渲染为可保存的 SVG 流程图，窄屏自动纵排 |
| [随答曲线](plugins/answer-suite/dsh-inline-plot/README.md) | `@local/dsh-inline-plot` | `plugins/answer-suite/dsh-inline-plot` | 把 `plot` 代码块或点列渲染为可保存的 SVG 曲线、波形或离散谱 |

## 安装

这些插件最初用于本地安装，包名保留 `@local` 前缀，未发布到 npm。安装时请指向**包含 `package.json` 的那一层目录**。

```powershell
git clone https://github.com/15139090553/AI-for-deepseek-harness.git
```

1. 打开 DSH 的 **插件（Plugins）→ 添加插件（Add plugin）**。
2. 选择上表中的一个插件目录，例如 `plugins/dsh-math-render` 或 `plugins/answer-suite/dsh-inline-plot`。
3. 每个插件独立安装。**随答框图**和**随答曲线**复用公式增强插件的渲染结果，需要先启用 `plugins/dsh-math-render`。

### 依赖与平台

- **桌面通知**：仅支持 Windows；点击通知依赖 Desktop 版的 `dsh://` 协议。
- **文档格式检查**：需要 Python 以及 `python-docx`、`python-pptx`、`openpyxl`；也可以使用 DSH 自带运行时中的 Python。安装依赖：

  ```powershell
  python -m pip install python-docx python-pptx openpyxl
  ```

- 其余插件不需要额外安装 npm 依赖；公式增强的运行时代码已打包在 `client.js`，其中第三方组件许可见该目录的 [THIRD_PARTY_NOTICES.md](plugins/dsh-math-render/THIRD_PARTY_NOTICES.md)。

## 兼容性

这些插件随 DSH 0.3 系列 API 编写，作者在本机 DSH Desktop 中启用使用。DSH 的客户端槽位、投影和模型接口仍在演进，升级 DSH 后如某个插件未生效，请先查看对应插件的 README；各包清单中的兼容范围以包内 `package.json` 为准。

## 许可

各插件目录保留其原有声明。`dsh-doc-format-check` 的包清单声明 MIT；`dsh-math-render` 打包的 KaTeX 和 markdown-it 遵循各自的 MIT 许可并附有原文。仓库未额外添加覆盖全部插件的统一许可证。
