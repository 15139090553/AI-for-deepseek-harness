# 桌面通知（DSH 插件）

把三种「该你出手了」的时刻变成 Windows 系统通知，不用一直盯着 DSH 窗口：

| 时机 | 检测点（会话日志） | 通知内容 |
|---|---|---|
| 这一轮回答结束 | `turn/end`（completed / max-tokens） | 会话标题 + 「任务完成」+ 最后一条回复的前 120 字 |
| 回合出错 | `turn/end`（error） | 会话标题 + 「任务出错」+ 错误信息 |
| 工具调用需要你授权 | `approval/asked`（600ms 内没有 `approval/decided` 才算真在等你） | 会话标题 + 「需要授权：工具名」+ 授权理由 |
| 智能体停下来问你 | `tool/call` 且工具名是 `ask_user_question` | 会话标题 + 「需要你的选择」/「计划待确认」+ 问题原文 |

- 通知归属于 **DeepSeek Harness** 这个应用身份（AppUserModelId `com.deepseek.dsh`），所以它会出现在系统**通知中心**里、排在 DeepSeek Harness 名下，和 ChatGPT 桌面端那种形式一致。
- 点通知会通过已注册的 `dsh://open` 协议把 DSH 窗口唤回前台。
- **默认 DSH 窗口在前台时不弹**（`skipWhenFocused: true`）：盯着屏幕时不打扰，切去干别的才提醒。
- 子智能体（subagent）的回合不通知，避免刷屏；只通知你自己看得见的会话。

## 为什么监听会话日志而不是 `approval/request` / `user-questions/request`

这两个 waterfall 事件会被**第一个应答者**认领（桌面端 Web 客户端自己的桥接器），排在后面的观察者可能根本不会被调用；而排在前面的观察者又必须正确调用 `next()` 才能不破坏审批/提问流程。会话日志是这三件事的耐久事实来源，只读它不会改变任何决策，所以检测改在 `session/event` 上：

- `approval/asked` → `approval/decided` 之间就是「真的在等你」：审批策略为 `never` 自动拒绝时，两者相隔几毫秒，通知会被取消。
- `tool/call`（`ask_user_question`）在工具真正阻塞之前提交，此时弹通知正好。

## 配置

插件行的 `config` 全部可省略，省略即用默认值。在你的 profile patch 里按行 id 覆盖即可：

```yaml
- id: desktop-notify
  config:
    skipWhenFocused: false     # 盯着 DSH 时也弹
    silent: true               # 静音
```

| 键 | 默认 | 说明 |
|---|---|---|
| `enabled` | `true` | 总开关；`false` 等于什么都不发（也可以直接禁用插件） |
| `notifyOnTurnComplete` | `true` | 回合正常结束（含输出达上限）时通知 |
| `notifyOnTurnError` | `true` | 回合出错时通知 |
| `notifyOnApproval` | `true` | 需要授权时通知 |
| `notifyOnQuestion` | `true` | 需要你选择 / 计划待确认时通知 |
| `includeReplyExcerpt` | `true` | 完成通知里附带最后一条回复的摘要 |
| `skipWhenFocused` | **`true`** | DSH 窗口在前台时不弹 |
| `silent` | `false` | 不播放提示音 |
| `keepOnScreen` | `true` | 授权/提问类通知用 `reminder` 场景，停留到你处理（普通通知几秒后自动收起） |
| `openOnClick` | `true` | 点击通知唤起 DSH 窗口 |
| `aumid` | `com.deepseek.dsh` | 通知归属的应用标识；换了安装包/身份才需要改 |
| `locale` | `auto` | 通知文案语言：`auto` / `zh` / `en` |
| `logFile` | 空 | 填绝对路径可记录每次发送尝试（排障用，平时留空） |

## 实现位置

- `index.js`（Host 半）：只监听 `session/event` 的 `turn/end`、`approval/asked`/`approval/decided`、`tool/call`，决定说什么。不注册任何 waterfall，不影响审批与提问。
- `notify.ps1`（Windows 发射器）：由 Host `spawn` 一个隐藏的 `powershell.exe`，用 WinRT `ToastNotificationManager` 发 `ToastGeneric` 通知。文本全部走环境变量，不拼命令行，所以中英文、引号、换行都安全。前台跳过判断也在该脚本里（`user32!GetForegroundWindow`）。
- 每条通知是独立短进程，失败只写一行 `console.warn`，不会影响会话回合。

## 已知限制

- 只在 **Windows** 上发通知；其它平台找不到 `powershell.exe` 时会静默失败并告警。
- 通知能不能「横幅弹出」取决于系统设置：**专注助手 / 勿扰模式**打开或允许横幅被关掉时，只会进通知中心。若一直看不到横幅，去「设置 → 系统 → 通知」确认「DeepSeek Harness」的通知与横幅开关。
- 点击通知依赖 Desktop 版注册的 `dsh://` 协议；`dsh web` 纯浏览器用法下点击无效果（通知中心条目本身仍在）。
- 每次发送要起一个 `powershell.exe`（约 0.3–1 秒），所以通知会比回答晚一点点出现。
