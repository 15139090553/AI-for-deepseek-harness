# 输入框状态栏（@local/dsh-composer-statusbar）

在 DSH 输入框下方加入一条上下文用量进度条和一行等宽信息：模型、推理档位、缓存命中率、估算花费和工作区。内置的用量与花费药丸会被隐藏，避免重复显示。

## 功能

- 进度条读取 DSH 的 `contextPressure` 投影，显示已用上下文、窗口大小和百分比。
- 缓存命中率根据 `tokenUsage` 中的未命中输入、缓存读取和缓存写入计算。
- 花费由 Host 侧的 `composerCost` 投影计算：对每条带 `usage` 的 `assistant/message`，按消息计费时刻和所用模型的价目逐条计价，并按消息 ID 去重。峰段按峰价，谷段按峰价乘 `peakRate`；悬停费用可查看峰段、谷段和 token 拆分。
- 投影输出 `{ totals, last, estimation }`，不改变模型请求或会话内容；费用只是估算，不是官方账单。

### 默认计费规则

- 默认时区：北京时间（UTC+8）。
- 默认峰段：周一至周五 09:00–12:00、14:00–18:00；周末按谷段。
- 默认谷段系数：`0.5`。
- 默认价目见下表（元 / 百万 token，峰价）。

| 模型 | 缓存命中 | 缓存未命中 | 输出 |
|---|---:|---:|---:|
| `deepseek-flash` | 0.04 | 2 | 8 |
| `deepseek-v4-flash` | 0.04 | 2 | 8 |
| `deepseek-v4-flash-vision-exp` | 0.04 | 2 | 8 |
| `deepseek-v4-pro` | 0.3 | 9 | 27 |

价目内置在源码中，可能随官方价格变化而过时；未配置价格的模型按 0 估算，并在 Host 日志中告警一次。

## 配置

插件行的 `config` 全部可选。例如在 profile 的 patch 中覆盖 `composer-statusbar` 行：

```yaml
- id: composer-statusbar
  config:
    peakMode: auto              # auto | peak | off-peak
    peakRate: 0.5               # 谷段倍率，0 < peakRate <= 1
    peakWindows: [[9, 12], [14, 18]]
    defaultModel: deepseek-flash
    prices:
      deepseek-flash:
        cacheHit: 0.04
        cacheMiss: 2
        output: 8
```

| 键 | 默认 | 说明 |
|---|---|---|
| `prices` | 上表 | 按模型覆盖 `cacheHit`、`cacheMiss`、`output`，单位为元 / 百万 token |
| `peakMode` | `auto` | `auto` 按时间段；`peak` 始终按峰价；`off-peak` 始终按谷价 |
| `peakWindows` | `[[9, 12], [14, 18]]` | 北京时间的工作时段，周末始终为谷段 |
| `peakRate` | `0.5` | 谷段计价倍率 |
| `defaultModel` | `deepseek-flash` | 消息未提供模型名时使用 |

## 安装

在 DSH 插件页添加本目录（包含 `package.json` 的 `dsh-composer-statusbar` 目录）。Host 侧投影变更后通常需要重新启用插件或重启 DSH。
