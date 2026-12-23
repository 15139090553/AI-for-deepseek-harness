/**
 * Streaming-first Markdown + TeX renderer for the DSH conversation.
 *
 * The installed DSH renderer deliberately waits for a reply to settle before
 * running KaTeX. This module keeps the same strong defaults (no raw HTML,
 * no trusted KaTeX commands, no network access) but renders every closed,
 * valid formula immediately while a reply is still streaming. An unfinished
 * formula is shown as a quiet source placeholder; it only becomes an error
 * after the reply has settled.
 */
import MarkdownIt from 'markdown-it'
import katex from 'katex'

export const ZH_LABELS = {
  copyTex: '复制 TeX',
  copySource: '复制源码',
  copied: '已复制',
  copyFailed: '复制失败',
  zoom: '放大',
  zoomFormula: '放大公式',
  previewTitle: '公式预览',
  inlineMath: '行内公式',
  displayMath: '行间公式',
  close: '关闭',
  zoomOut: '缩小',
  zoomIn: '放大',
  resetZoom: '恢复 100%',
  generating: '公式生成中',
  unclosed: '未闭合的公式',
  parseError: '公式暂时无法解析',
  errorHint: '请检查 TeX 源码；也可以复制后在外部工具中编辑。',
  copyCode: '复制代码',
  code: '代码',
  scrollLeft: '向左滚动公式',
  scrollRight: '向右滚动公式',
  scrollable: '可横向滚动的公式',
  interrupted: '已停止',
  think: '思考过程',
  thinking: '正在思考',
  unknownBlock: '未识别的消息内容',
  imageLoading: '图片加载中…',
  imageFailed: '图片加载失败',
  imageAlt: '消息图片',
  formulaTools: '公式操作',
  reading: '公式已排版，可横向滚动或用按钮放大',
}

export const EN_LABELS = {
  copyTex: 'Copy TeX',
  copySource: 'Copy source',
  copied: 'Copied',
  copyFailed: 'Copy failed',
  zoom: 'Enlarge',
  zoomFormula: 'Enlarge formula',
  previewTitle: 'Formula preview',
  inlineMath: 'Inline formula',
  displayMath: 'Display formula',
  close: 'Close',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  resetZoom: 'Reset to 100%',
  generating: 'Typesetting formula',
  unclosed: 'Unclosed formula',
  parseError: 'Formula cannot be parsed yet',
  errorHint: 'Check the TeX source, or copy it and edit it in another tool.',
  copyCode: 'Copy code',
  code: 'Code',
  scrollLeft: 'Scroll formula left',
  scrollRight: 'Scroll formula right',
  scrollable: 'Horizontally scrollable formula',
  interrupted: 'Stopped',
  think: 'Reasoning',
  thinking: 'Thinking',
  unknownBlock: 'Unrecognised message content',
  imageLoading: 'Loading image…',
  imageFailed: 'Image failed to load',
  imageAlt: 'Message image',
  formulaTools: 'Formula actions',
  reading: 'Formula typeset. Scroll horizontally or enlarge it.',
}

/** Return a complete label set for the two shipped UI languages. */
export function labelsFor(language) {
  return String(language || '').toLowerCase().startsWith('zh') ? ZH_LABELS : EN_LABELS
}

const MAX_MATH_CACHE = 640
const MAX_RENDER_CACHE = 96
const mathCache = new Map()

function normalizeError(error) {
  const text = error instanceof Error ? error.message : String(error)
  return text
    .replace(/^KaTeX parse error:\s*/u, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, 240)
}

/**
 * Typeset one TeX string with KaTeX and remember both successes and failures.
 * @param {string} value TeX without delimiters.
 * @param {boolean} displayMode Use display (block) typesetting.
 * @returns {{ok:boolean, html:string, error:string}}
 */
export function renderTex(value, displayMode) {
  const tex = String(value ?? '').trim()
  const key = `${displayMode ? 'D' : 'I'}:${tex}`
  const hit = mathCache.get(key)
  if (hit !== undefined) {
    mathCache.delete(key)
    mathCache.set(key, hit)
    return hit
  }
  let result
  try {
    const html = katex.renderToString(tex, {
      displayMode,
      throwOnError: true,
      strict: 'ignore',
      trust: false,
      output: 'htmlAndMathml',
    })
    result = { ok: true, html, error: '' }
  } catch (error) {
    result = { ok: false, html: '', error: normalizeError(error) }
  }
  mathCache.set(key, result)
  if (mathCache.size > MAX_MATH_CACHE) mathCache.delete(mathCache.keys().next().value)
  return result
}

/** Clear the bounded KaTeX result cache (used by tests). */
export function clearMathCache() {
  mathCache.clear()
}

/** Inspect the cache size without exposing its entries. */
export function mathCacheSize() {
  return mathCache.size
}

const icon = body => `<svg class="dshm-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">${body}</svg>`
const ICONS = {
  copy: icon('<rect x="5.25" y="5.25" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M10.75 5.25V4A1.25 1.25 0 0 0 9.5 2.75H4A1.25 1.25 0 0 0 2.75 4v6.5A1.25 1.25 0 0 0 4 11.75h1.25" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'),
  check: icon('<path d="m3.25 8.25 3.1 3.1 6.4-6.7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  expand: icon('<path d="M9.5 2.75h3.75V6.5M6.5 13.25H2.75V9.5M13.25 2.75 9 7M2.75 13.25 7 9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  left: icon('<path d="m9.75 3.75-4.25 4.25 4.25 4.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>'),
  right: icon('<path d="m6.25 3.75 4.25 4.25-4.25 4.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>'),
  warning: icon('<path d="M8 2.25 14 13H2L8 2.25Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M8 6.25v3.5M8 11.25h.01" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'),
}

const asciiWord = /[A-Za-z0-9`\\]/
const whitespace = /\s/u

function isBlank(char) {
  return char === undefined || whitespace.test(char)
}

/** Count a run of dollars ending at `index` (the run starts at the returned offset). */
function dollarRunAround(source, index) {
  let start = index
  let end = index
  while (source[start - 1] === '$') start -= 1
  while (source[end] === '$') end += 1
  return { start, end, length: end - start }
}

/** Find the end of the line containing `index`, not including its CR/LF. */
function lineEndFrom(source, index) {
  let end = index
  while (end < source.length && source[end] !== '\n' && source[end] !== '\r') end += 1
  return end
}

function restOfLineIsBlank(source, index) {
  const end = lineEndFrom(source, index)
  for (let i = index; i < end; i += 1) {
    if (source[i] !== ' ' && source[i] !== '\t') return false
  }
  return true
}

function countNewlines(source, from, to) {
  let count = 0
  for (let i = from; i < to; i += 1) if (source[i] === '\n') count += 1
  return count
}

/** Escape a TeX string for safe storage in a double-quoted HTML attribute. */
export function encodeAttr(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/gu, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
}

/**
 * Create one Markdown renderer instance. Each instance owns its own HTML/LRU
 * cache, while the KaTeX output cache is shared across instances.
 * @param {{labels?: Partial<typeof ZH_LABELS>, maxRenderCache?: number}} [options]
 */
export function createMarkdownRenderer(options = {}) {
  const labels = { ...ZH_LABELS, ...(options.labels || {}) }
  const maxRenderCache = Number.isFinite(options.maxRenderCache) ? options.maxRenderCache : MAX_RENDER_CACHE
  const esc = value => String(value).replace(/[&<>"]/gu, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
  const renderCache = new Map()
  const md = new MarkdownIt({
    html: false,
    linkify: false,
    typographer: false,
    breaks: false,
    xhtmlOut: false,
  })

  // Markdown-it validates link protocols by default; keep that protection and
  // make every rendered link safe when opened by the desktop shell.
  md.validateLink = url => /^(?:https?:|mailto:|#)/iu.test(String(url))

  /** Build the copy button shared by formulas and code blocks. */
  function copyButtonHtml(action, label, compact = false) {
    return `<button type="button" class="dshm-btn${compact ? ' dshm-btn-compact' : ''}" data-dshm-action="${action}" aria-label="${esc(label)}" title="${esc(label)}">`
      + `<span class="dshm-show-default">${ICONS.copy}</span><span class="dshm-show-copied">${ICONS.check}</span>`
      + (compact ? '' : `<span class="dshm-btn-label dshm-show-default">${esc(label)}</span><span class="dshm-btn-label dshm-show-copied">${esc(labels.copied)}</span>`)
      + `<span class="dshm-btn-label dshm-show-failed">${esc(labels.copyFailed)}</span>`
      + '</button>'
  }

  function zoomButtonHtml() {
    return `<button type="button" class="dshm-btn" data-dshm-action="zoom" aria-label="${esc(labels.zoomFormula)}" title="${esc(labels.zoomFormula)}">${ICONS.expand}<span class="dshm-btn-label">${esc(labels.zoom)}</span></button>`
  }

  function scrollButtonHtml(direction) {
    return `<button type="button" class="dshm-btn dshm-scroll-btn" data-dshm-action="scroll-${direction}" aria-label="${esc(direction === 'left' ? labels.scrollLeft : labels.scrollRight)}" title="${esc(direction === 'left' ? labels.scrollLeft : labels.scrollRight)}">${ICONS[direction]}</button>`
  }

  function toolbarHtml(withScroll = false) {
    return '<div class="dshm-toolbar">'
      + (withScroll ? scrollButtonHtml('left') + scrollButtonHtml('right') : '')
      + '<span class="dshm-toolbar-spacer"></span>'
      + copyButtonHtml('copy', labels.copyTex)
      + zoomButtonHtml()
      + '</div>'
  }

  function validDisplayHtml(tex, html) {
    return `<div class="dshm-formula dshm-block" data-dshm-formula data-dshm-display="1" data-dshm-tex="${encodeAttr(tex)}">`
      + `<div class="dshm-scroll"><div class="dshm-formula-inner">${html}</div></div>`
      + toolbarHtml(true)
      + '</div>'
  }

  function validInlineHtml(tex, html) {
    return `<span class="dshm-formula dshm-inline" data-dshm-formula data-dshm-tex="${encodeAttr(tex)}">`
      + `<span class="dshm-inline-math">${html}</span>`
      + `<span class="dshm-inline-tools">${copyButtonHtml('copy', labels.copyTex, true)}`
      + `<button type="button" class="dshm-btn dshm-btn-compact" data-dshm-action="zoom" aria-label="${esc(labels.zoomFormula)}" title="${esc(labels.zoomFormula)}">${ICONS.expand}</button></span>`
      + '</span>'
  }

  function pendingBlockHtml(raw, settled) {
    const label = settled ? labels.unclosed : labels.generating
    return `<div class="dshm-formula dshm-block dshm-pending${settled ? ' dshm-unclosed' : ''}" data-dshm-pending data-dshm-display="1" aria-label="${esc(label)}">`
      + `<div class="dshm-pending-head">${settled ? ICONS.warning : '<span class="dshm-pending-dot" aria-hidden="true"></span>'}<span>${esc(label)}</span></div>`
      + `<pre class="dshm-pending-source">${esc(raw)}</pre>`
      + '</div>'
  }

  function pendingInlineHtml(raw, settled) {
    const label = settled ? labels.unclosed : labels.generating
    return `<span class="dshm-formula dshm-inline dshm-pending-inline${settled ? ' dshm-unclosed' : ''}"${settled ? '' : ' data-dshm-pending'} aria-label="${esc(label)}" title="${esc(label)}">${esc(raw)}</span>`
  }

  function errorBlockHtml(raw, error) {
    return `<div class="dshm-formula dshm-block dshm-error-block" data-dshm-copy="${encodeAttr(raw)}" role="group" aria-label="${esc(labels.parseError)}">`
      + `<div class="dshm-error-head">${ICONS.warning}<span>${esc(labels.parseError)}</span></div>`
      + `<pre class="dshm-error-source">${esc(raw)}</pre>`
      + `<div class="dshm-error-detail">${esc(error || labels.errorHint)}</div>`
      + '<div class="dshm-toolbar"><span class="dshm-toolbar-spacer"></span>'
      + copyButtonHtml('copy', labels.copySource)
      + '</div></div>'
  }

  function errorInlineHtml(raw, error) {
    return `<span class="dshm-formula dshm-inline dshm-inline-error" data-dshm-copy="${encodeAttr(raw)}" title="${esc(error)}" aria-label="${esc(labels.parseError)}">${esc(raw)}<span class="dshm-inline-error-note"> · ${esc(labels.parseError)}</span>`
      + `<span class="dshm-inline-tools">${copyButtonHtml('copy', labels.copySource, true)}</span></span>`
  }

  function displayOutcome(raw, tex, known) {
    const result = known || renderTex(tex, true)
    if (result.ok) return validDisplayHtml(tex, result.html)
    return errorBlockHtml(raw, result.error)
  }

  function inlineOutcome(raw, tex, known) {
    const result = known || renderTex(tex, false)
    if (result.ok) return validInlineHtml(tex, result.html)
    return errorInlineHtml(raw, result.error)
  }

  /**
   * A display block starts with `$$`, `\[`, or a bare `\begin{env}` at the
   * beginning of a line. A closing delimiter must end its line.
   * Pending blocks consume the rest of the current container instead of
   * flashing an error while the model is still producing the formula.
   */
  function mathBlockRule(state, startLine, endLine, silent) {
    if (startLine >= endLine) return false
    const start = state.bMarks[startLine] + state.tShift[startLine]
    const lineStop = state.eMarks[startLine]
    const first = state.src.slice(start, lineStop)
    let openLength = 0
    let closer = ''
    let envName = ''
    if (first.startsWith('$$')) {
      if (first[2] === '$') return false
      openLength = 2
      closer = '$$'
    } else if (first.startsWith('\\[')) {
      openLength = 2
      closer = '\\]'
    } else {
      const match = /^\\begin\{([A-Za-z*]+)\}/u.exec(first)
      if (!match) return false
      openLength = match[0].length
      envName = match[1]
      closer = `\\end{${envName}}`
    }

    const source = state.src
    const limit = state.eMarks[endLine - 1]
    const from = start + openLength
    let closeAt = -1

    if (closer === '$$') {
      for (let i = from; i < limit;) {
        if (source[i] === '\\') {
          i += 2
          continue
        }
        if (source[i] === '$') {
          const run = dollarRunAround(source, i)
          if (run.start < from) {
            i = run.end
            continue
          }
          if (run.length === 2 && restOfLineIsBlank(source, run.end)) {
            closeAt = run.start
            break
          }
          i = run.end
          continue
        }
        i += 1
      }
    } else if (closer === '\\]') {
      for (let i = from; i < limit;) {
        if (source[i] === '\\') {
          if (source[i + 1] === ']' && restOfLineIsBlank(source, i + 2)) {
            closeAt = i
            break
          }
          i += 2
          continue
        }
        i += 1
      }
    } else {
      const found = source.indexOf(closer, from)
      if (found !== -1 && found < limit && restOfLineIsBlank(source, found + closer.length)) closeAt = found
    }

    if (closeAt === -1) {
      const raw = source.slice(start, limit).replace(/\s+$/u, '')
      if (!raw) return false
      if (silent) return true
      state.line = endLine
      const token = state.push('math_block_pending', 'math', 0)
      token.block = true
      token.markup = closer === '$$' ? '$$' : closer === '\\]' ? '\\[' : `\\begin{${envName}}`
      token.content = raw
      token.map = [startLine, endLine]
      token.meta = { raw }
      return true
    }

    // KaTeX needs the surrounding \begin…\end pair for a bare environment;
    // for $$ and \[ delimiters only the interior is TeX.
    const tex = source.slice(envName ? start : from, envName ? closeAt + closer.length : closeAt).trim()
    if (!tex) return false
    const endLineAfter = startLine + countNewlines(source, start, closeAt) + 1
    if (endLineAfter > endLine) return false
    if (silent) return true
    state.line = endLineAfter
    const token = state.push('math_block', 'math', 0)
    token.block = true
    token.markup = closer === '$$' ? '$$' : closer === '\\]' ? '\\[' : `\\begin{${envName}}`
    token.content = tex
    token.map = [startLine, endLineAfter]
    token.meta = { raw: source.slice(start, closeAt + closer.length) }
    return true
  }

  /** Inline `$…$`, `$$…$$`, and `\(…\)` with streaming-aware pending tokens. */
  function mathInlineRule(state, silent) {
    const src = state.src
    const start = state.pos
    const max = state.posMax
    const ch = src[start]
    let content = ''
    let raw = ''
    let found = false
    let pending = false
    let next = start

    if (ch === '$') {
      let end = start + 1
      while (src[end] === '$') end += 1
      const runLength = end - start
      if (runLength > 2) return false
      if (runLength === 1) {
        if (start > 0 && asciiWord.test(src[start - 1])) return false
        if (isBlank(src[start + 1]) || src[start + 1] === '$') return false
        for (let i = start + 1; i < max;) {
          if (src[i] === '\\') {
            i += 2
            continue
          }
          if (src[i] === '$') {
            const run = dollarRunAround(src, i)
            if (run.length !== 1) return false
            if (isBlank(src[i - 1]) || asciiWord.test(src[i + 1] || '')) return false
            content = src.slice(start + 1, i)
            raw = src.slice(start, i + 1)
            found = true
            next = i + 1
            break
          }
          if (src[i] === '\n') {
            // A blank line ends inline content; an unfinished delimiter before
            // it is ordinary text in the current paragraph.
            let look = i + 1
            while (src[look] === ' ' || src[look] === '\t') look += 1
            if (src[look] === '\n' || src[look] === '\r') break
          }
          i += 1
        }
        if (!found) {
          content = src.slice(start + 1, max).trim()
          raw = src.slice(start, max)
          pending = true
          next = max
        }
      } else {
        for (let i = end; i < max;) {
          if (src[i] === '\\') {
            i += 2
            continue
          }
          if (src[i] === '$') {
            const run = dollarRunAround(src, i)
            if (run.length === 2) {
              content = src.slice(end, i)
              raw = src.slice(start, i + 2)
              found = true
              next = i + 2
              break
            }
            i = run.end
            continue
          }
          i += 1
        }
        if (!found) {
          content = src.slice(end, max).trim()
          raw = src.slice(start, max)
          pending = true
          next = max
        }
      }
    } else if (ch === '\\' && src[start + 1] === '(') {
      for (let i = start + 2; i < max;) {
        if (src[i] === '\\') {
          if (src[i + 1] === ')') {
            content = src.slice(start + 2, i)
            raw = src.slice(start, i + 2)
            found = true
            next = i + 2
            break
          }
          if (src[i + 1] === '(') return false
          i += 2
          continue
        }
        i += 1
      }
      if (!found) {
        content = src.slice(start + 2, max).trim()
        raw = src.slice(start, max)
        pending = true
        next = max
      }
    } else {
      return false
    }

    if (!pending && !content.trim()) return false
    if (silent) return true
    state.pos = next
    const token = state.push(pending ? 'math_inline_pending' : 'math_inline', 'math', 0)
    token.markup = ch === '$' ? (raw.startsWith('$$') ? '$$' : '$') : '\\('
    token.content = content
    token.meta = { raw, display: false }
    return true
  }

  md.block.ruler.before('fence', 'math_block', mathBlockRule, {
    alt: ['paragraph', 'reference', 'blockquote', 'list'],
  })
  md.inline.ruler.before('escape', 'math_inline', mathInlineRule)

  // Renderer rules receive env as their fourth argument.
  function renderBlockToken(tokens, idx, _options, env) {
    const token = tokens[idx]
    const tex = token.content.trim()
    const raw = token.meta?.raw || `$$${tex}$$`
    if (env.streaming) {
      if (token.type === 'math_block_pending') return pendingBlockHtml(raw, false)
      const result = renderTex(tex, true)
      return result.ok ? validDisplayHtml(tex, result.html) : pendingBlockHtml(raw, false)
    }
    if (token.type === 'math_block_pending') return pendingBlockHtml(raw, true)
    return displayOutcome(raw, tex)
  }
  md.renderer.rules.math_block = renderBlockToken
  md.renderer.rules.math_block_pending = renderBlockToken

  function renderInlineToken(tokens, idx, _options, env) {
    const token = tokens[idx]
    const raw = token.meta?.raw || token.content
    if (env.streaming && token.type === 'math_inline_pending') return pendingInlineHtml(raw, false)
    if (env.streaming) {
      const tex = token.content.trim()
      const result = renderTex(tex, false)
      return result.ok ? validInlineHtml(tex, result.html) : pendingInlineHtml(raw, false)
    }
    if (token.type === 'math_inline_pending') return pendingInlineHtml(raw, true)
    return inlineOutcome(raw, token.content.trim())
  }
  md.renderer.rules.math_inline = renderInlineToken
  md.renderer.rules.math_inline_pending = renderInlineToken

  // A link from an assistant reply must never navigate the DSH window itself.
  const defaultLinkOpen = md.renderer.rules.link_open || ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer nofollow')
    return defaultLinkOpen(tokens, idx, options, env, self)
  }

  md.renderer.rules.table_open = () => '<div class="dshm-table-wrap"><table>'
  md.renderer.rules.table_close = () => '</table></div>'

  function codeBlockHtml(code, lang) {
    const safeLang = String(lang || '').toLowerCase().replace(/[^a-z0-9_+-]/gu, '')
    const languageLabel = safeLang || labels.code
    const cls = safeLang ? ` class="language-${esc(safeLang)}"` : ''
    return `<div class="dshm-code" data-dshm-code="${encodeAttr(code)}">`
      + `<div class="dshm-code-head"><span class="dshm-code-lang">${esc(languageLabel)}</span>${copyButtonHtml('copy-code', labels.copyCode)}</div>`
      + `<pre><code${cls}>${esc(code)}</code></pre></div>`
  }

  md.renderer.rules.fence = (tokens, idx, _options, env) => {
    const token = tokens[idx]
    const info = String(token.info || '').trim()
    const lang = info.split(/\s+/u)[0].toLowerCase()
    const code = token.content.replace(/\n$/u, '')
    if (lang === 'math') {
      const tex = code.trim()
      if (!tex) return ''
      const raw = `\`\`\`${info}\n${code}\n\`\`\``
      if (env.streaming) {
        const result = renderTex(tex, true)
        return result.ok ? validDisplayHtml(tex, result.html) : pendingBlockHtml(raw, false)
      }
      return displayOutcome(raw, tex)
    }
    return codeBlockHtml(code, lang)
  }

  /**
   * Render one Markdown document to sanitized HTML.
   * @param {string} text Assistant reply source.
   * @param {{streaming?: boolean}} [renderOptions]
   * @returns {string}
   */
  function renderMarkdown(text, renderOptions = {}) {
    const source = String(text ?? '')
    const streaming = renderOptions.streaming === true
    const key = `${streaming ? 's' : 't'}\u0000${source}`
    const cached = renderCache.get(key)
    if (cached !== undefined) {
      renderCache.delete(key)
      renderCache.set(key, cached)
      return cached
    }
    const html = md.render(source, { streaming, labels })
    if (maxRenderCache > 0) {
      renderCache.set(key, html)
      if (renderCache.size > maxRenderCache) renderCache.delete(renderCache.keys().next().value)
    }
    return html
  }

  function clearRenderCache() {
    renderCache.clear()
  }

  return { md, labels, renderMarkdown, clearRenderCache }
}
