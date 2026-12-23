/**
 * Browser half of @local/dsh-math-render.
 *
 * Registers an assistant-step renderer on DSH's keyed Chat node slot. It owns
 * the assistant Markdown presentation so formulas can be typeset while a
 * reply is still streaming, without waiting for the message to settle.
 */
import * as React from 'react'
import { createPortal } from 'react-dom'
import { createMarkdownRenderer, labelsFor, renderTex } from './markdown.js'
import { STYLES } from './styles.js'

const STYLE_ATTRIBUTE = 'data-dshm-plugin-style'
const rendererCache = new Map()

function getUi(language) {
  const localized = labelsFor(language)
  let entry = rendererCache.get(localized)
  if (entry === undefined) {
    entry = {
      labels: localized,
      renderer: createMarkdownRenderer({ labels: localized }),
    }
    rendererCache.set(localized, entry)
  }
  return entry
}

function currentLanguage() {
  if (typeof document !== 'undefined') {
    const lang = document.documentElement?.lang
    if (lang) return lang
  }
  if (typeof navigator !== 'undefined' && navigator.language) return navigator.language
  return 'zh-CN'
}

function decodeAttr(value) {
  if (typeof value !== 'string') return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return ''
  }
}

async function copyText(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // The async clipboard API can be denied; try the local selection fallback.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0'
    const previousFocus = document.activeElement
    try {
      ;(document.body || document.documentElement).appendChild(area)
      area.focus({ preventScroll: true })
      area.select()
      return document.execCommand('copy')
    } finally {
      area.remove()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true })
      }
    }
  } catch {
    return false
  }
}

function Chevron({ open }) {
  return (
    <svg className={`dshm-think-chevron${open ? ' is-open' : ''}`} width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="m6 3.5 4.5 4.5L6 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ThinkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M6.2 12.25h4M6.45 14h3.1M5.4 9.8c-.85-.65-1.4-1.7-1.4-2.9a4 4 0 0 1 8 0c0 1.2-.55 2.25-1.4 2.9-.35.28-.55.72-.6 1.2H6c-.04-.48-.25-.92-.6-1.2Z" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function useFallbackDisclosure() {
  const [expanded, setExpanded] = React.useState(false)
  return { expanded, setExpanded, toggle: () => setExpanded(value => !value) }
}

/** Modal preview of one formula with keyboard zoom and copy. */
function FormulaPreview({ formula, labels, onClose }) {
  const [zoom, setZoom] = React.useState(1)
  const [copyState, setCopyState] = React.useState('idle')
  const dialogRef = React.useRef(null)
  const closeRef = React.useRef(null)
  const copyTimer = React.useRef(0)

  React.useEffect(() => {
    if (!formula) return
    setZoom(1)
    setCopyState('idle')
  }, [formula])

  React.useEffect(() => {
    if (!formula || typeof document === 'undefined') return undefined
    const previous = document.activeElement
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 20)
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const root = dialogRef.current
      if (!root) return
      const nodes = Array.from(root.querySelectorAll('button:not([disabled]),[href],input,select,textarea,[tabindex]:not([tabindex="-1"])'))
        .filter(element => element.getClientRects().length > 0)
      if (nodes.length === 0) {
        event.preventDefault()
        return
      }
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('keydown', onKeyDown, true)
      if (previous instanceof HTMLElement && previous.isConnected) {
        window.setTimeout(() => previous.focus?.(), 0)
      }
    }
  }, [formula, onClose])

  React.useEffect(() => () => {
    if (copyTimer.current) window.clearTimeout(copyTimer.current)
  }, [])

  if (!formula || typeof document === 'undefined') return null

  const setBoundedZoom = next => setZoom(Math.min(2.5, Math.max(0.75, next)))
  const result = renderTex(formula.tex, formula.display)
  const copyFormula = async () => {
    const ok = await copyText(formula.tex)
    setCopyState(ok ? 'copied' : 'failed')
    if (copyTimer.current) window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopyState('idle'), 1600)
  }

  return createPortal(
    <div
      className="dshm-modal-backdrop"
      data-dshm-modal-backdrop
      onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}
    >
      <div
        ref={dialogRef}
        className="dshm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dshm-formula-preview-title"
      >
        <div className="dshm-modal-head">
          <div className="dshm-modal-heading">
            <h2 id="dshm-formula-preview-title" className="dshm-modal-title">{labels.previewTitle}</h2>
            <span className="dshm-modal-chip">{formula.display ? labels.displayMath : labels.inlineMath}</span>
          </div>
          <button ref={closeRef} type="button" className="dshm-btn dshm-modal-close" onClick={onClose} aria-label={labels.close} title={labels.close}>×</button>
        </div>
        <div className="dshm-modal-scroll">
          <div className="dshm-modal-formula" style={{ fontSize: `${Math.round(28 * zoom)}px` }}>
            {result.ok
              ? <div dangerouslySetInnerHTML={{ __html: result.html }} />
              : <pre className="dshm-modal-source">{formula.tex}</pre>}
          </div>
        </div>
        <div className="dshm-modal-foot">
          <div className="dshm-zoom-group" role="group" aria-label={labels.zoomFormula}>
            <button type="button" className="dshm-btn dshm-btn-compact" disabled={zoom <= 0.75} onClick={() => setBoundedZoom(zoom - 0.25)} aria-label={labels.zoomOut} title={labels.zoomOut}>−</button>
            <button type="button" className="dshm-zoom-readout" onClick={() => setZoom(1)} aria-label={labels.resetZoom} title={labels.resetZoom}>{Math.round(zoom * 100)}%</button>
            <button type="button" className="dshm-btn dshm-btn-compact" disabled={zoom >= 2.5} onClick={() => setBoundedZoom(zoom + 0.25)} aria-label={labels.zoomIn} title={labels.zoomIn}>+</button>
          </div>
          <button type="button" className="dshm-btn dshm-modal-copy" onClick={copyFormula} aria-live="polite" data-dshm-state={copyState === 'idle' ? undefined : copyState}>
            {copyState === 'copied' ? labels.copied : copyState === 'failed' ? labels.copyFailed : labels.copyTex}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

const MarkdownBlock = React.memo(function MarkdownBlock({ text, streaming, renderer, compact = false }) {
  const html = React.useMemo(
    () => renderer.renderMarkdown(text, { streaming }),
    [text, streaming, renderer],
  )
  return <div className={`dshm-md${compact ? ' dshm-compact' : ''}`} dangerouslySetInnerHTML={{ __html: html }} />
})

function previewLine(text) {
  const line = String(text || '').split(/\r?\n/u).find(candidate => candidate.trim() !== '')
  if (!line) return ''
  return line.replace(/\*\*|__|`/gu, '').trim().slice(0, 180)
}

function MathReasoningRow({ text, running, labels, renderer, useDisclosure }) {
  const useOpen = typeof useDisclosure === 'function' ? useDisclosure : useFallbackDisclosure
  const { expanded, toggle } = useOpen()
  const summary = previewLine(text)
  return (
    <div className="dshm-think" data-running={running || undefined} data-expanded={expanded || undefined}>
      <button type="button" className="dshm-think-toggle" aria-expanded={expanded} onClick={toggle}>
        <Chevron open={expanded} />
        <span className="dshm-think-icon"><ThinkIcon /></span>
        <span className="dshm-think-title">{running ? labels.thinking : labels.think}</span>
        {running && <span className="dshm-think-pulse" aria-hidden="true" />}
        {!expanded && summary && <span className="dshm-think-preview">{summary}</span>}
      </button>
      {expanded && (
        <div className="dshm-think-body">
          <MarkdownBlock text={text} streaming={running} renderer={renderer} compact />
        </div>
      )}
    </div>
  )
}

function ProcessReasoning({ hidden, reveal, useGroupAction, children }) {
  const fallbackRef = React.useRef(null)
  const ref = typeof useGroupAction === 'function' ? useGroupAction(hidden, reveal) : fallbackRef
  const hookControlled = typeof useGroupAction === 'function'
  return (
    <div
      ref={ref}
      className="dshm-process-reasoning"
      {...(hookControlled ? { 'data-turn-process-inline': hidden || undefined } : { hidden: hidden || undefined })}
    >
      {children}
    </div>
  )
}

function MathImage({ attachment, loadImage, labels }) {
  const cached = (() => {
    try { return typeof loadImage?.peek === 'function' ? loadImage.peek(attachment) || '' : '' } catch { return '' }
  })()
  const [url, setUrl] = React.useState(cached)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    let live = true
    setFailed(false)
    if (!attachment || typeof loadImage !== 'function') {
      setUrl('')
      setFailed(true)
      return () => { live = false }
    }
    let syncUrl = ''
    try { syncUrl = typeof loadImage.peek === 'function' ? loadImage.peek(attachment) || '' : '' } catch { syncUrl = '' }
    if (syncUrl) {
      setUrl(syncUrl)
      return () => { live = false }
    }
    setUrl('')
    Promise.resolve(loadImage(attachment)).then(nextUrl => {
      if (live) {
        setUrl(nextUrl)
        setFailed(false)
      }
    }).catch(() => {
      if (live) setFailed(true)
    })
    return () => { live = false }
  }, [attachment, loadImage])

  if (failed) return <div className="dshm-image-state">{labels.imageFailed}</div>
  if (!url) return <div className="dshm-image-state">{labels.imageLoading}</div>
  return <img className="dshm-message-image" src={url} alt={attachment?.name || labels.imageAlt} loading="lazy" />
}

function stringifyBlock(block) {
  try {
    const value = JSON.stringify(block, null, 2)
    return value.length > 8000 ? `${value.slice(0, 8000)}\n…` : value
  } catch {
    return String(block)
  }
}

/** Maintain overflow hints for every display formula currently mounted. */
function setupOverflowHints(root, labels) {
  if (!root) return () => {}
  const blocks = []
  for (const block of root.querySelectorAll('[data-dshm-formula][data-dshm-display="1"]')) {
    const scroll = block.querySelector('.dshm-scroll')
    if (scroll) blocks.push({ block, scroll })
  }
  if (blocks.length === 0) return () => {}
  const update = ({ block, scroll }) => {
    const overflow = scroll.scrollWidth > scroll.clientWidth + 1
    block.toggleAttribute('data-dshm-overflow', overflow)
    block.toggleAttribute('data-dshm-scrolled-start', scroll.scrollLeft <= 1)
    block.toggleAttribute('data-dshm-scrolled-end', scroll.scrollLeft + scroll.clientWidth >= scroll.scrollWidth - 1)
    const atStart = !overflow || scroll.scrollLeft <= 1
    const atEnd = !overflow || scroll.scrollLeft + scroll.clientWidth >= scroll.scrollWidth - 1
    const left = block.querySelector('[data-dshm-action="scroll-left"]')
    const right = block.querySelector('[data-dshm-action="scroll-right"]')
    if (left) {
      left.disabled = atStart
      left.setAttribute('aria-disabled', String(atStart))
    }
    if (right) {
      right.disabled = atEnd
      right.setAttribute('aria-disabled', String(atEnd))
    }
    if (overflow) {
      scroll.setAttribute('tabindex', '0')
      scroll.setAttribute('role', 'group')
      scroll.setAttribute('aria-label', labels.scrollable)
    } else {
      scroll.removeAttribute('tabindex')
      scroll.removeAttribute('role')
      scroll.removeAttribute('aria-label')
    }
  }
  const observers = []
  const cleanups = []
  const all = () => blocks.forEach(update)
  for (const entry of blocks) {
    const onScroll = () => update(entry)
    entry.scroll.addEventListener('scroll', onScroll, { passive: true })
    cleanups.push(() => entry.scroll.removeEventListener('scroll', onScroll))
  }
  let frame = 0
  const schedule = () => {
    if (frame) return
    frame = window.requestAnimationFrame(() => { frame = 0; all() })
  }
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(schedule)
    for (const { scroll } of blocks) {
      observer.observe(scroll)
      if (scroll.firstElementChild) observer.observe(scroll.firstElementChild)
    }
    observers.push(observer)
  }
  all()
  schedule()
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    document.fonts.ready.then(schedule).catch(() => {})
  }
  return () => {
    cleanups.forEach(fn => fn())
    observers.forEach(observer => observer.disconnect())
    if (frame) window.cancelAnimationFrame(frame)
  }
}

export const MathAssistantNodeView = React.memo(function MathAssistantNodeView(props) {
  const { node, groupPart, turnProcess, loadImage, useDisclosure, useGroupAction, usePresentation } = props
  const data = node?.data || { blocks: [], status: 'settled' }
  const blocks = Array.isArray(data.blocks) ? data.blocks : []
  const streaming = data.status === 'running'
  const interrupted = data.status === 'interrupted'
  const { labels, renderer } = getUi(currentLanguage())
  const [modal, setModal] = React.useState(null)
  const [announce, setAnnounce] = React.useState('')
  const rootRef = React.useRef(null)
  const timers = React.useRef(new Set())
  const closeModal = React.useCallback(() => setModal(null), [])

  const keepReplies = typeof usePresentation === 'function'
    ? usePresentation(policy => policy.foldedReplies === 'all')
    : false
  const reasoningHidden = turnProcess !== undefined
    && turnProcess.foldable
    && (keepReplies
      ? groupPart !== 'reasoning'
      : turnProcess.spec?.answerStep === data.step && turnProcess.spec?.inlineReasoning)
    && !turnProcess.open
  const revealProcess = React.useCallback(() => { turnProcess?.setOpen?.(true) }, [turnProcess])

  React.useEffect(() => () => {
    for (const id of timers.current) window.clearTimeout(id)
    timers.current.clear()
  }, [])

  // The rendered HTML changes on every streaming chunk; re-arm overflow
  // observation after each commit.
  React.useLayoutEffect(() => {
    const cleanup = setupOverflowHints(rootRef.current, labels)
    return cleanup
  })

  const schedule = (fn, delay) => {
    const id = window.setTimeout(() => {
      timers.current.delete(id)
      fn()
    }, delay)
    timers.current.add(id)
  }

  const fallbackCopy = async (button, text) => {
    const ok = await copyText(text)
    const oldLabel = button.getAttribute('aria-label') || ''
    const oldTitle = button.getAttribute('title') || ''
    button.dataset.dshmState = ok ? 'copied' : 'failed'
    const message = ok ? labels.copied : labels.copyFailed
    button.setAttribute('aria-label', message)
    button.setAttribute('title', message)
    setAnnounce(message)
    schedule(() => {
      if (!button.isConnected) return
      delete button.dataset.dshmState
      button.setAttribute('aria-label', oldLabel)
      button.setAttribute('title', oldTitle)
    }, 1600)
  }

  const handleClick = event => {
    const root = rootRef.current
    const eventTarget = event.target
    if (!root || !eventTarget || typeof eventTarget.closest !== 'function') return
    const actionElement = eventTarget.closest('[data-dshm-action]')
    if (!actionElement || !root.contains(actionElement)) return
    const action = actionElement.getAttribute('data-dshm-action')
    if (actionElement.disabled) return
    if (action === 'copy' || action === 'zoom') {
      const holder = actionElement.closest('.dshm-formula')
        || actionElement.closest('.dshm-code')
      if (!holder) return
      if (action === 'zoom') {
        const encoded = holder.getAttribute('data-dshm-tex')
        if (!encoded || !holder.hasAttribute('data-dshm-formula')) return
        event.preventDefault()
        setModal({ tex: decodeAttr(encoded), display: holder.getAttribute('data-dshm-display') === '1' })
        return
      }
      const encoded = holder.getAttribute('data-dshm-tex') || holder.getAttribute('data-dshm-copy')
      if (!encoded) return
      event.preventDefault()
      void fallbackCopy(actionElement, decodeAttr(encoded))
      return
    }
    if (action === 'copy-code') {
      const holder = actionElement.closest('[data-dshm-code]')
      const encoded = holder?.getAttribute('data-dshm-code')
      if (!encoded) return
      event.preventDefault()
      void fallbackCopy(actionElement, decodeAttr(encoded))
      return
    }
    if (action === 'scroll-left' || action === 'scroll-right') {
      const holder = actionElement.closest('[data-dshm-formula]') || actionElement.closest('.dshm-block')
      const scroll = holder?.querySelector('.dshm-scroll')
      if (!scroll) return
      event.preventDefault()
      const direction = action === 'scroll-left' ? -1 : 1
      const reduceMotion = typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      scroll.scrollBy({
        left: direction * Math.max(160, Math.round(scroll.clientWidth * 0.68)),
        behavior: reduceMotion ? 'auto' : 'smooth',
      })
    }
  }

  const last = blocks.length - 1
  const rendered = []
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]
    if (!block) continue
    if (groupPart === 'reasoning' && block.kind !== 'reasoning') continue
    if (groupPart === 'response' && block.kind === 'reasoning') continue
    if (block.kind === 'text') {
      if (typeof block.text !== 'string' || block.text === '') continue
      rendered.push(<MarkdownBlock key={`text-${index}`} text={block.text} streaming={streaming} renderer={renderer} />)
      continue
    }
    if (block.kind === 'reasoning') {
      if (typeof block.text !== 'string' || block.text.trim() === '') continue
      rendered.push(
        <ProcessReasoning key={`reasoning-${index}`} hidden={reasoningHidden} reveal={revealProcess} useGroupAction={useGroupAction}>
          <MathReasoningRow
            text={block.text}
            running={streaming && index === last}
            labels={labels}
            renderer={renderer}
            useDisclosure={useDisclosure}
          />
        </ProcessReasoning>,
      )
      continue
    }
    if (block.kind === 'image') {
      const start = index
      const group = [block]
      while (index + 1 < blocks.length && blocks[index + 1]?.kind === 'image') {
        index += 1
        group.push(blocks[index])
      }
      rendered.push(
        <div className="dshm-image-row" key={`images-${start}`}>
          {group.map((item, imageIndex) => (
            <MathImage key={imageIndex} attachment={item.attachment} loadImage={loadImage} labels={labels} />
          ))}
        </div>,
      )
      continue
    }
    if (block.kind === 'image-group') {
      const images = Array.isArray(block.images) ? block.images : []
      if (images.length > 0) {
        rendered.push(
          <div className="dshm-image-row" key={`image-group-${index}`}>
            {images.map((item, imageIndex) => (
              <MathImage key={imageIndex} attachment={item.attachment || item} loadImage={loadImage} labels={labels} />
            ))}
          </div>,
        )
      }
      continue
    }
    if (block.kind === 'tool-call') continue
    rendered.push(
      <details className="dshm-unknown" key={`unknown-${index}`}>
        <summary>{labels.unknownBlock}</summary>
        <pre>{stringifyBlock(block.block ?? block)}</pre>
      </details>,
    )
  }

  const hasVisible = streaming
    || interrupted
    || blocks.some(block => block.kind !== 'tool-call')
  if (!hasVisible) return null

  const showStopped = interrupted
    && (groupPart === undefined || groupPart === 'response'
      || !blocks.some(block => block.kind !== 'reasoning' && block.kind !== 'tool-call'))

  return (
    <div
      ref={rootRef}
      className="dshm-root"
      data-dshm-root
      data-streaming={streaming || undefined}
      data-text-interaction-source={data.status === 'settled' && data.finalNode?.messageId !== undefined ? '' : undefined}
      onClick={handleClick}
    >
      <div className="dshm-body">
        {rendered}
        {showStopped && <span className="dshm-stopped">{labels.interrupted}</span>}
      </div>
      <FormulaPreview formula={modal} labels={labels} onClose={closeModal} />
      <span className="dshm-sr-only" role="status" aria-live="polite">{announce}</span>
    </div>
  )
})

/** Cordis client plugin entry. */
export default {
  inject: ['slots'],
  apply(ctx) {
    // One shared stylesheet for every assistant message. Effect cleanup means
    // disable/uninstall/HMR removes it without leaving orphaned nodes.
    ctx.effect(() => {
      if (typeof document === 'undefined') return () => {}
      for (const old of document.querySelectorAll(`style[${STYLE_ATTRIBUTE}]`)) old.remove()
      const style = document.createElement('style')
      style.setAttribute(STYLE_ATTRIBUTE, '')
      style.textContent = STYLES
      document.head.appendChild(style)
      return () => style.remove()
    }, 'math-render: styles')

    ctx.slots.inject('conversation.chat.node', function* () {
      yield ctx.slots.register({
        name: 'conversation.chat.node',
        key: 'assistant-step',
        priority: -100,
      }, MathAssistantNodeView)
    })
  },
}
