window.__ModuleLoader__.load({
  id: '@local/dsh-answer-guide',
  factory() {
    'use strict'
function apply(ctx) {
  ctx.effect(() => {
    if (typeof document === 'undefined') return
    const style = document.createElement('style')
    style.dataset.answerGuide = ''
    style.textContent = `
.dshm-root .dshm-md:not(.dshm-compact) {--ag-ink:var(--dsw-alias-label-primary,inherit);--ag-blue:var(--dsw-alias-brand-primary,#2278cb);line-height:1.78}
.dshm-root .dshm-md :is(h1,h2,h3,h4) {margin:1.42em 0 .6em;letter-spacing:.008em;font-weight:650;text-wrap:pretty}
.dshm-root .dshm-md :is(h1,h2){font-size:1.28em}
.dshm-root .dshm-md h3{font-size:1.14em}
.dshm-root .dshm-md :is(p,ul,ol){margin-bottom:.86em}
.dshm-root .dshm-md li::marker{font-weight:650;color:var(--ag-blue)}
.dshm-root .dshm-md li+li{margin-top:.4em}
.dshm-root .dshm-md blockquote {color:var(--ag-ink);background:color-mix(in srgb,var(--ag-blue) 6%,transparent);border-left:3px solid var(--ag-blue);padding:.66em 1em;border-radius:0 8px 8px 0}
.dshm-root .dshm-md blockquote p:last-child{margin-bottom:0}
.dshm-root .dshm-md .dshm-table-wrap th{background:color-mix(in srgb,var(--ag-blue) 7%,transparent);font-weight:650}
.dshm-root .dshm-md .dshm-table-wrap td{font-variant-numeric:tabular-nums;vertical-align:middle}
.dshm-root .dshm-md .dshm-table-wrap tr:nth-child(even) td{background:color-mix(in srgb,currentColor 2.3%,transparent)}
`
    document.head.append(style)
    return () => style.remove()
  }, 'answer-guide: typography')
}

    return { apply }
  }
})
