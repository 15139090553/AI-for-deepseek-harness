/**
 * Host half of @local/dsh-desktop-notify.
 *
 * Three moments in a running conversation become one Windows toast each,
 * without touching the conversation itself:
 *
 *   turn/end (completed · max-tokens · error)   -> "the turn is over"
 *   approval/asked                              -> "this tool call needs you"
 *   tool/call named ask_user_question           -> "the agent is waiting on you"
 *
 * Detection deliberately uses committed Session events, never the
 * `approval/request` / `user-questions/request` waterfalls: those are claimed by
 * the first answerer (the Web client's own bridge), so an observing listener
 * registered later may never run, and a listener that runs first would have to
 * replay the whole flow correctly. The Session log is the durable source of
 * truth for all three, and reading it cannot change any decision.
 *
 * An approval is announced only if it is still pending shortly after it was
 * asked: an auto-rejected ask (approval policy `never`) appends `approval/decided`
 * within milliseconds, which cancels the pending notification.
 *
 * The toast is emitted by notify.ps1 through WinRT and owned by the desktop
 * client's AppUserModelId, so it lands in the Windows notification center under
 * "DeepSeek Harness"; clicking it focuses that window through the registered
 * `dsh://open` protocol.
 *
 * Subagent turns are skipped: their turns are internal steps of a conversation
 * the user already sees, and notifying each one would bury what matters.
 *
 * Tunables live in this bundle row's `config` (see DEFAULTS); a missing or
 * partial object keeps the documented defaults.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The Session store distinguishes a subagent child from a user-facing chat. */
export const inject = ['sessions']

/** Toast helper resolved beside this module; the bundle links its directory. */
const HELPER = fileURLToPath(new URL('./notify.ps1', import.meta.url))

/** AppUserModelId registered by the DeepSeek Harness Start-menu shortcut. */
const DEFAULT_AUMID = 'com.deepseek.dsh'

/** Foreground process names that mean "the user is already looking at DSH". */
const FOCUS_TARGETS = 'DeepSeek Harness'

/** The tool whose call is a pending user question. */
const QUESTION_TOOL = 'ask_user_question'

/** Two notifications for the same key closer than this collapse into one. */
const MIN_GAP_MS = 1500

/** How long an approval must stay undecided before it is worth announcing. */
const APPROVAL_PENDING_MS = 600

/** Bounds for the toast text; Windows wraps two short lines comfortably. */
const MAX_HEADLINE = 120
const MAX_DETAIL = 110
const MAX_TITLE = 60
const MAX_EXCERPT = 120

/** Every tunable value and its default. */
const DEFAULTS = Object.freeze({
  enabled: true,
  notifyOnTurnComplete: true,
  notifyOnTurnError: true,
  notifyOnApproval: true,
  notifyOnQuestion: true,
  includeReplyExcerpt: true,
  /** Skip the toast while the DSH window itself owns the foreground. */
  skipWhenFocused: true,
  /** Mute the toast sound. */
  silent: false,
  /** Keep approval and question toasts on screen until dismissed. */
  keepOnScreen: true,
  /** Clicking the toast runs `dsh://open`, which focuses the DSH window. */
  openOnClick: true,
  /** AppUserModelId the toast is attributed to. */
  aumid: DEFAULT_AUMID,
  /** "auto" follows the OS locale, otherwise "zh" or "en". */
  locale: 'auto',
  /** Optional absolute path: the helper appends one line per attempt. */
  logFile: '',
})

/** UI copy per locale; every message is one plain sentence. */
const COPY = {
  zh: {
    fallbackTitle: 'DSH 会话',
    turnComplete: '任务完成 · 等待你的下一步指令',
    turnTruncated: '输出达到本轮上限 · 已暂停',
    turnError: '任务出错',
    approval: (tool) => `需要授权：${tool}`,
    approvalFallback: '有工具调用在等你授权',
    question: (count) => (count > 1 ? `需要你的选择（${count} 个问题）` : '需要你的选择'),
    planReview: '计划待确认',
    approvalIntent: (subject) => (subject === '' ? '需要你确认' : `需要你确认：${subject}`),
  },
  en: {
    fallbackTitle: 'DSH conversation',
    turnComplete: 'Turn complete — waiting for your next message',
    turnTruncated: 'Output limit reached — turn paused',
    turnError: 'Turn failed',
    approval: (tool) => `Authorization needed: ${tool}`,
    approvalFallback: 'A tool call is waiting for your authorization',
    question: (count) => (count > 1 ? `Your choice is needed (${count} questions)` : 'Your choice is needed'),
    planReview: 'Plan ready for review',
    approvalIntent: (subject) => (subject === '' ? 'Your confirmation is needed' : `Confirmation needed: ${subject}`),
  },
}

/** True for a non-null non-array object. */
function isObject(value) {
  return value !== null && typeof value === 'object'
}

/** One boolean config value, or its default. */
function booleanOf(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

/** One non-empty string config value, or its default. */
function stringOf(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

/** Merge the row config over DEFAULTS without trusting field types. */
function normalizeConfig(raw) {
  const source = isObject(raw) ? raw : {}
  return {
    enabled: booleanOf(source.enabled, DEFAULTS.enabled),
    notifyOnTurnComplete: booleanOf(source.notifyOnTurnComplete, DEFAULTS.notifyOnTurnComplete),
    notifyOnTurnError: booleanOf(source.notifyOnTurnError, DEFAULTS.notifyOnTurnError),
    notifyOnApproval: booleanOf(source.notifyOnApproval, DEFAULTS.notifyOnApproval),
    notifyOnQuestion: booleanOf(source.notifyOnQuestion, DEFAULTS.notifyOnQuestion),
    includeReplyExcerpt: booleanOf(source.includeReplyExcerpt, DEFAULTS.includeReplyExcerpt),
    skipWhenFocused: booleanOf(source.skipWhenFocused, DEFAULTS.skipWhenFocused),
    silent: booleanOf(source.silent, DEFAULTS.silent),
    keepOnScreen: booleanOf(source.keepOnScreen, DEFAULTS.keepOnScreen),
    openOnClick: booleanOf(source.openOnClick, DEFAULTS.openOnClick),
    aumid: stringOf(source.aumid, DEFAULTS.aumid),
    locale: stringOf(source.locale, DEFAULTS.locale).toLowerCase(),
    logFile: stringOf(source.logFile, DEFAULTS.logFile),
  }
}

/** Resolve "auto" against the Host process locale, defaulting to English. */
export function resolveLocale(mode) {
  if (mode === 'zh' || mode === 'en') return mode
  let tag = ''
  try {
    tag = Intl.DateTimeFormat().resolvedOptions().locale ?? ''
  } catch {
    tag = ''
  }
  return /^zh/i.test(tag) ? 'zh' : 'en'
}

/** Collapse whitespace and clip one displayed string. */
export function clip(value, limit) {
  const text = String(value).replace(/\s+/g, ' ').trim()
  if (text.length <= limit) return text
  return `${text.slice(0, Math.max(1, limit - 1)).trimEnd()}…`
}

/** Strip the inline Markdown a chat reply carries into a notification line. */
function plainText(value) {
  return String(value)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+/gm, '')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim()
}

/** Join the text blocks of one message body. */
function textOfContent(content) {
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (isObject(block) && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join(' ')
}

/** Read the last assistant text of a session without replaying the whole log. */
export function lastAssistantText(session) {
  try {
    const end = Number(session.seq)
    if (!Number.isFinite(end)) return ''
    const floor = Math.max(0, end - 600)
    for (let seq = end - 1; seq >= floor; seq -= 1) {
      const event = session.eventAt(seq)
      if (!isObject(event) || event.type !== 'assistant/message') continue
      const text = textOfContent(event.data?.message?.content)
      if (text !== '') return text
    }
  } catch {
    // A degraded session log only costs the excerpt line.
  }
  return ''
}

/** Read one localized string out of a `{ en, [locale]: text }` map. */
function localized(value, locale) {
  if (!isObject(value)) return ''
  const direct = value[locale]
  if (typeof direct === 'string' && direct.trim() !== '') return direct.trim()
  const english = value.en
  return typeof english === 'string' ? english.trim() : ''
}

/** Resolve the toast title from the session title fold, with a locale fallback. */
export function titleOf(ctx, session, copy) {
  try {
    const snapshot = ctx.get?.('sessionTitle')?.get(session)
    const title = typeof snapshot?.title === 'string' ? snapshot.title : ''
    if (title.trim() !== '') return clip(title, MAX_TITLE)
  } catch {
    // Titles are decoration; a missing fold keeps the generic one.
  }
  return copy.fallbackTitle
}

/** Build the two toast lines of one `ask_user_question` call. */
export function questionLines(copy, locale, argumentsJson) {
  let parsed
  try {
    parsed = JSON.parse(argumentsJson)
  } catch {
    return undefined
  }
  const questions = Array.isArray(parsed?.questions) ? parsed.questions : []
  if (questions.length === 0) return undefined
  const first = isObject(questions[0]) ? questions[0] : undefined
  const intent = isObject(first?.intent) ? first.intent : undefined
  const subject = typeof intent?.subject?.name === 'string' ? intent.subject.name : ''
  const headline =
    intent?.kind === 'plan-review'
      ? copy.planReview
      : intent?.kind === 'approval'
        ? copy.approvalIntent(clip(subject, 40))
        : copy.question(questions.length)
  const lines = [clip(headline, MAX_HEADLINE)]
  const asked = clip(localized(intent?.display?.question, locale) || String(first?.question ?? ''), MAX_DETAIL)
  if (asked !== '') lines.push(asked)
  return lines
}

/** Build the two toast lines of one pending approval. */
export function approvalLines(copy, toolName, reason) {
  const tool = typeof toolName === 'string' ? toolName.trim() : ''
  const detail = clip(String(reason ?? ''), MAX_DETAIL)
  if (tool === '') return detail === '' ? [copy.approvalFallback] : [copy.approvalFallback, detail]
  const lines = [clip(copy.approval(tool), MAX_HEADLINE)]
  if (detail !== '') lines.push(detail)
  return lines
}

/** Locate the Windows PowerShell shipped with this Windows install. */
export function powershellPath() {
  const root = process.env.SystemRoot ?? process.env.windir
  if (typeof root === 'string' && root !== '') {
    const candidate = join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    if (existsSync(candidate)) return candidate
  }
  return 'powershell.exe'
}

/** Build one toast callback bound to the resolved configuration. */
export function createToastSender(config) {
  const shell = powershellPath()
  const helper = HELPER
  const log = (message) => {
    try {
      console.warn(`[desktop-notify] ${message}`)
    } catch {
      // Never let diagnostics escape into the conversation machinery.
    }
  }

  return function sendToast(title, lines) {
    if (!existsSync(helper)) {
      log(`toast helper missing: ${helper}`)
      return
    }
    const environment = {
      ...process.env,
      DSH_NOTIFY_AUMID: config.aumid,
      DSH_NOTIFY_TITLE: title,
      DSH_NOTIFY_BODY: lines[0] ?? '',
      DSH_NOTIFY_DETAIL: lines.slice(1).join('\n'),
      DSH_NOTIFY_SILENT: config.silent ? '1' : '0',
      DSH_NOTIFY_SCENARIO: config.keepOnScreen ? 'reminder' : '',
      DSH_NOTIFY_LAUNCH: config.openOnClick ? 'dsh://open' : '',
      DSH_NOTIFY_SKIP_FOCUSED: config.skipWhenFocused ? '1' : '0',
      DSH_NOTIFY_FOCUS_TARGETS: FOCUS_TARGETS,
      DSH_NOTIFY_LOG: config.logFile,
    }
    let child
    try {
      child = spawn(shell, ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', helper], {
        env: environment,
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
      })
    } catch (error) {
      log(`could not start the toast helper: ${error instanceof Error ? error.message : String(error)}`)
      return
    }

    let settled = false
    let stderr = ''
    const finish = () => {
      if (settled) return false
      settled = true
      clearTimeout(guard)
      return true
    }
    const guard = setTimeout(() => {
      if (!finish()) return
      try {
        child.kill()
      } catch {
        // The process is already gone.
      }
      log('toast helper timed out')
    }, 20_000)
    guard.unref?.()

    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < 2_000) stderr += chunk
    })
    child.on('error', (error) => {
      if (!finish()) return
      log(`toast helper failed: ${error instanceof Error ? error.message : String(error)}`)
    })
    child.on('close', (code) => {
      if (!finish()) return
      // 0 shown, 2 skipped because DSH owns the foreground window.
      if (code === 0 || code === 2) return
      log(`toast helper exited with ${String(code)}: ${stderr.trim()}`)
    })
  }
}

/**
 * Register the three notification sources.
 * @param ctx - the plugin's Cordis context.
 * @param config - the bundle row's config object, if any.
 */
export function apply(ctx, config) {
  const settings = normalizeConfig(config)
  if (!settings.enabled) return
  const locale = resolveLocale(settings.locale)
  const copy = COPY[locale]
  const sendToast = createToastSender(settings)
  const lastSentAt = new Map()
  const pendingApprovals = new Map()

  /** One toast per key per MIN_GAP_MS, so a burst stays readable. */
  const notify = (key, title, lines) => {
    const now = Date.now()
    const previous = lastSentAt.get(key)
    if (previous !== undefined && now - previous < MIN_GAP_MS) return
    lastSentAt.set(key, now)
    if (lastSentAt.size > 64) {
      for (const [entryKey, at] of lastSentAt) {
        if (now - at >= MIN_GAP_MS) lastSentAt.delete(entryKey)
      }
    }
    if (!Array.isArray(lines) || lines.length === 0) return
    sendToast(title, lines)
  }

  const announceApproval = (session, data) => {
    const id = String(data?.id ?? '')
    if (id === '') return
    const title = titleOf(ctx, session, copy)
    const lines = approvalLines(copy, data?.toolName, data?.reason)
    // An auto-rejected ask (approval policy `never`) decides within milliseconds.
    const timer = setTimeout(() => {
      pendingApprovals.delete(id)
      notify(`approval:${String(session.id)}:${id}`, title, lines)
    }, APPROVAL_PENDING_MS)
    timer.unref?.()
    pendingApprovals.set(id, timer)
  }

  const settleApproval = (data) => {
    const id = String(data?.id ?? '')
    const timer = pendingApprovals.get(id)
    if (timer === undefined) return
    clearTimeout(timer)
    pendingApprovals.delete(id)
  }

  const announceQuestion = (session, callId, argumentsJson) => {
    const lines = questionLines(copy, locale, argumentsJson)
    if (lines === undefined) return
    notify(`question:${String(session.id)}:${String(callId)}`, titleOf(ctx, session, copy), lines)
  }

  const announceTurnEnd = (session, event) => {
    const reason = event.data?.reason
    const kind = isObject(reason) ? reason.kind : undefined
    const turn = event.data?.turn
    if (kind === 'completed' || kind === 'max-tokens') {
      if (!settings.notifyOnTurnComplete) return
      const lines = [kind === 'completed' ? copy.turnComplete : copy.turnTruncated]
      if (settings.includeReplyExcerpt) {
        const excerpt = clip(plainText(lastAssistantText(session)), MAX_EXCERPT)
        if (excerpt !== '') lines.push(excerpt)
      }
      notify(`turn:${String(session.id)}:${String(turn)}`, titleOf(ctx, session, copy), lines)
      return
    }
    if (kind === 'error') {
      if (!settings.notifyOnTurnError) return
      const failure = clip(String(reason?.error?.message ?? ''), MAX_DETAIL)
      notify(`turn:${String(session.id)}:${String(turn)}`, titleOf(ctx, session, copy), failure === '' ? [copy.turnError] : [copy.turnError, failure])
    }
  }

  const disposers = []
  disposers.push(
    ctx.on('session/event', (session, event) => {
      if (!isObject(event) || !isObject(session)) return
      try {
        switch (event.type) {
          case 'turn/end': {
            // Subagent turns are internal steps of a conversation the user already sees.
            if (session.header?.origin === 'subagent') return
            announceTurnEnd(session, event)
            return
          }
          case 'approval/asked': {
            if (!settings.notifyOnApproval) return
            announceApproval(session, event.data)
            return
          }
          case 'approval/decided': {
            settleApproval(event.data)
            return
          }
          case 'tool/call': {
            if (!settings.notifyOnQuestion) return
            if (event.data?.name !== QUESTION_TOOL) return
            announceQuestion(session, event.data?.callId, event.data?.arguments)
            return
          }
          default:
            return
        }
      } catch (error) {
        console.warn(`[desktop-notify] event observer failed: ${error instanceof Error ? error.message : String(error)}`)
      }
    }),
  )

  ctx.effect(() => () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        // The owning fiber may already have removed it.
      }
    }
    disposers.length = 0
    for (const timer of pendingApprovals.values()) clearTimeout(timer)
    pendingApprovals.clear()
    lastSentAt.clear()
  })
}
