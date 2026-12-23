/**
 * 文档格式检查插件 · 宿主半身。
 *
 * 插件本身不含任何排版判断逻辑：它只做三件事——
 *   1. 找到一台装了 python-docx / python-pptx / openpyxl 的 Python；
 *   2. 调 `engine/docfmt_check.py` 跑规则引擎；
 *   3. 把结构化结果通过 `ctx.tools.register()` 暴露成模型可调用的工具。
 *
 * 这样规则引擎可以脱离 DSH 单独用 CLI 跑、单独测，插件层保持极薄。
 *
 * 注册的工具：
 *   doc_format_check  检查一份 docx/pptx/xlsx，返回问题清单与改法
 *   doc_format_norms  打印当前规范要求（模型改格式前先看它）
 *
 * @module @local/dsh-doc-format-check
 */

import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** 插件显示名。 */
export const name = 'doc-format-check'

/** 只依赖工具注册表。 */
export const inject = ['tools']

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ENGINE = path.join(HERE, 'engine', 'docfmt_check.py')

const PROFILES = ['chinese-report', 'minimal']
const SEVERITIES = ['hint', 'warning', 'error']

const DEFAULT_TIMEOUT_MS = 90_000
/** 探测 Python 依赖时的超时，避免卡住宿主。 */
const PROBE_TIMEOUT_MS = 20_000

// --------------------------------------------------------------- 进程工具

/**
 * 跑一个子进程并收集输出。
 * @param {string} exe 可执行文件
 * @param {string[]} argv 参数
 * @param {{timeoutMs?: number, signal?: AbortSignal}} options
 * @returns {Promise<{code: number|null, stdout: string, stderr: string, timedOut: boolean}>}
 */
function runProcess(exe, argv, options = {}) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  return new Promise((resolve, reject) => {
    let child
    try {
      child = spawn(exe, argv, {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
      })
    } catch (error) {
      reject(error)
      return
    }

    const out = []
    const err = []
    let settled = false
    let timedOut = false

    const timer = setTimeout(() => {
      timedOut = true
      try {
        child.kill()
      } catch {
        /* 子进程可能已退出 */
      }
    }, timeoutMs)

    const onAbort = () => {
      try {
        child.kill()
      } catch {
        /* ignore */
      }
    }
    if (options.signal) {
      if (options.signal.aborted) onAbort()
      else options.signal.addEventListener('abort', onAbort, { once: true })
    }

    child.stdout?.on('data', (chunk) => out.push(chunk))
    child.stderr?.on('data', (chunk) => err.push(chunk))

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      options.signal?.removeEventListener?.('abort', onAbort)
      resolve(result)
    }

    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      options.signal?.removeEventListener?.('abort', onAbort)
      reject(error)
    })

    child.on('close', (code) => {
      finish({
        code,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        timedOut,
      })
    })
  })
}

// --------------------------------------------------------------- Python 解析

/** 已解析成功的解释器路径（进程内缓存）。 */
let cachedPython = null
/** 正在解析中的 Promise，避免并发重复探测。 */
let pendingPython = null

function safeReaddir(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

/**
 * 按优先级列出可能的 Python 解释器。
 * @param {{pythonPath?: string}} config 插件配置
 * @returns {string[]}
 */
function pythonCandidates(config = {}) {
  const list = []
  if (config.pythonPath) list.push(config.pythonPath)
  if (process.env.DSH_DOCFMT_PYTHON) list.push(process.env.DSH_DOCFMT_PYTHON)

  // DSH 自带运行时：已经带好 python-docx / python-pptx / openpyxl，最稳
  const home = process.env.USERPROFILE || process.env.HOME || homedir()
  const runtimesRoot = path.join(home, '.dsh', 'dsh-runtimes')
  for (const entry of safeReaddir(runtimesRoot)) {
    if (!entry.isDirectory()) continue
    for (const rel of [
      ['dependencies', 'python', 'python.exe'],
      ['dependencies', 'python', 'bin', 'python3'],
    ]) {
      const candidate = path.join(runtimesRoot, entry.name, ...rel)
      if (existsSync(candidate)) list.push(candidate)
    }
  }

  list.push('python', 'python3', 'py')
  return [...new Set(list)]
}

/**
 * 解析一台能 import docx/pptx/openpyxl 的 Python。
 * @param {{pythonPath?: string}} config
 * @returns {Promise<string>}
 */
async function resolvePython(config = {}) {
  if (cachedPython) return cachedPython
  if (pendingPython) return pendingPython

  pendingPython = (async () => {
    const tried = []
    for (const candidate of pythonCandidates(config)) {
      tried.push(candidate)
      try {
        const result = await runProcess(
          candidate,
          ['-c', 'import docx, pptx, openpyxl'],
          { timeoutMs: PROBE_TIMEOUT_MS },
        )
        if (result.code === 0) {
          cachedPython = candidate
          return candidate
        }
      } catch {
        continue
      }
    }
    throw new Error(
      'doc_format_check 找不到可用的 Python（需要能 import docx、pptx、openpyxl）。\n' +
        `已尝试：${tried.join('、')}\n` +
        '可在插件配置里设置 pythonPath，或设置环境变量 DSH_DOCFMT_PYTHON。',
    )
  })()

  try {
    return await pendingPython
  } finally {
    pendingPython = null
  }
}

// --------------------------------------------------------------- 路径与调用

/**
 * 把模型给的文件路径变成一个可用的绝对路径。
 * @param {string} input
 * @returns {string}
 */
function resolveInputPath(input) {
  if (!input || typeof input !== 'string') throw new Error('path 必须是非空字符串')
  const expanded = input.replace(/^~(?=$|[\\/])/, homedir())
  if (path.isAbsolute(expanded)) {
    if (!existsSync(expanded)) throw new Error(`文件不存在：${expanded}`)
    return expanded
  }
  const fromCwd = path.resolve(process.cwd(), expanded)
  if (existsSync(fromCwd)) return fromCwd
  throw new Error(
    `文件不存在：${expanded}\n（相对路径会按 ${process.cwd()} 解析，建议直接传绝对路径）`,
  )
}

/**
 * 调引擎并解析 JSON。
 * @param {object} args 工具参数
 * @param {object} config 插件配置
 * @param {{signal?: AbortSignal}} exec 执行上下文
 * @returns {Promise<object>} 引擎返回的 payload
 */
async function callEngine(args, config, exec) {
  const file = resolveInputPath(args.path)
  const python = await resolvePython(config)
  const profile = args.profile || config.defaultProfile || 'chinese-report'
  const minSeverity = args.min_severity || 'hint'
  const maxDisplay = Number.isFinite(args.max_display) ? Math.max(1, Math.trunc(args.max_display)) : 60

  const argv = [
    ENGINE,
    file,
    '--json',
    '--profile',
    profile,
    '--min-severity',
    minSeverity,
    '--max-display',
    String(maxDisplay),
  ]
  if (args.template) argv.push('--template', resolveInputPath(args.template))

  const result = await runProcess(python, argv, {
    timeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    signal: exec?.signal,
  })

  if (result.timedOut) {
    throw new Error(`检查超时（${config.timeoutMs ?? DEFAULT_TIMEOUT_MS}ms）：${file}`)
  }

  const stdout = result.stdout.trim()
  if (!stdout) {
    throw new Error(
      `docfmt 没有输出内容（退出码 ${result.code}）。\n${result.stderr.trim() || '（无 stderr）'}`,
    )
  }

  let payload
  try {
    payload = JSON.parse(stdout)
  } catch {
    throw new Error(
      `docfmt 输出无法解析为 JSON（退出码 ${result.code}）。\n` +
        `标准输出前 400 字：${stdout.slice(0, 400)}\n` +
        `标准错误：${result.stderr.slice(0, 400)}`,
    )
  }

  if (payload.ok === false) {
    throw new Error(payload.error || 'docfmt 报告失败但没有给出原因')
  }
  return payload
}

// --------------------------------------------------------------- 工具注册

const CHECK_DESCRIPTION = [
  '检查 Word(.docx) / PowerPoint(.pptx) / Excel(.xlsx) 文档的格式是否符合规范，',
  '返回「哪一段、哪条规则、期望什么、实际什么、怎么改」的可执行清单。',
  '',
  '典型用法：生成或改写文档之后立刻调用一次；按返回的 issues 改完再调用一次，',
  '直到 summary.errors 归零。不要凭感觉判断排版对不对，用这个工具拿证据。',
  '',
  '检查范围（docx）：纸张/页边距/页码、正文中文字体与西文字体、字号、行距、首行缩进、',
  '对齐、标题层级跳级与编号连续性、手工加粗冒充标题、图表题注缺失/错位/编号不连续/未被正文引用、',
  '三线表、表头加粗与标题行重复、连续空段落、中文里的半角标点、连续空格、行首空格。',
  'pptx：画布比例、每页标题、正文字号下限、中文字体、空占位符。',
  'xlsx：空表、合并单元格、表头样式、错误值(#REF! 等)、数字格式、列宽、打印区域。',
  '',
  '参数 path 传绝对路径最稳；相对路径按 DSH 进程工作目录解析。',
].join('\n')

const NORMS_DESCRIPTION = [
  '打印当前生效的文档格式规范（字体、字号、行距、页边距、标题层级、题注与表格要求）。',
  '在动手改文档之前先调它，避免改错方向；也可以用 template 参数看某份样张提取出的规范。',
].join('\n')

/**
 * 插件入口。
 * @param {any} ctx cordis 上下文（带 tools 服务）
 * @param {any} config 插件配置
 */
export function apply(ctx, config = {}) {
  const settings = {
    pythonPath: config.pythonPath,
    timeoutMs: config.timeoutMs,
    defaultProfile: config.defaultProfile,
  }

  ctx.tools.register({
    name: 'doc_format_check',
    description: CHECK_DESCRIPTION,
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: '待检查的文件路径（.docx/.pptx/.xlsx），绝对路径最稳',
        },
        profile: {
          type: 'string',
          enum: PROFILES,
          description: '规范档：chinese-report（中文学术/实验报告，默认）或 minimal（只查结构）',
        },
        template: {
          type: 'string',
          description: '可选：以这份已排好的 docx 样张为基准，自动提取字体/行距/页边距等要求',
        },
        min_severity: {
          type: 'string',
          enum: SEVERITIES,
          description: '只返回不低于该级别的问题，默认 hint（全部返回）',
        },
        max_display: {
          type: 'number',
          description: '文本报告最多显示多少条问题，默认 60',
        },
        include_json: {
          type: 'boolean',
          description: '是否同时返回完整结构化 JSON（issues 数组等），默认 false 以节省 token',
        },
      },
      required: ['path'],
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          verdict: { type: 'string' },
          errors: { type: 'number' },
          warnings: { type: 'number' },
          hints: { type: 'number' },
          text: { type: 'string' },
          json: { type: 'string' },
        },
        required: ['ok', 'text'],
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const payload = await callEngine(args, settings, exec)
      const summary = payload.summary || {}
      const value = {
        ok: true,
        verdict: summary.verdict || 'unknown',
        errors: summary.errors ?? 0,
        warnings: summary.warnings ?? 0,
        hints: summary.hints ?? 0,
        text: payload.text || '',
      }
      if (args.include_json) {
        value.json = JSON.stringify(
          {
            file: payload.file,
            kind: payload.kind,
            profile: payload.profile,
            summary,
            issues: payload.issues || [],
            suppressed: payload.suppressed || {},
            ruleErrors: payload.ruleErrors || [],
            stats: payload.stats || {},
          },
          null,
          2,
        )
      }
      return value
    },
  })

  ctx.tools.register({
    name: 'doc_format_norms',
    description: NORMS_DESCRIPTION,
    parameters: {
      type: 'object',
      properties: {
        profile: {
          type: 'string',
          enum: PROFILES,
          description: '规范档，默认 chinese-report',
        },
        template: {
          type: 'string',
          description: '可选：打印从这份 docx 样张提取出的规范',
        },
      },
      required: [],
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          text: { type: 'string' },
        },
        required: ['ok', 'text'],
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const python = await resolvePython(settings)
      const argv = [ENGINE, '--norms', '--profile', args.profile || settings.defaultProfile || 'chinese-report']
      if (args.template) argv.push('--template', resolveInputPath(args.template))
      const result = await runProcess(python, argv, {
        timeoutMs: settings.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        signal: exec?.signal,
      })
      if (result.code !== 0) {
        throw new Error(result.stderr.trim() || `docfmt --norms 失败（退出码 ${result.code}）`)
      }
      return { ok: true, text: result.stdout.trim() }
    },
  })
}
