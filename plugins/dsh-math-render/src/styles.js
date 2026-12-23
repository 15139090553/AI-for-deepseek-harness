/**
 * Plugin-scoped styles. All classes use the dshm- prefix; colour comes from
 * DSH theme tokens so light, dark and user font-size preferences keep working.
 */
export const STYLES = `
.dshm-root{
  --dshm-media-radius:12px;
  display:flex;flex-direction:column;min-width:0;
  font-size:var(--dsh-content-font-size,14px);
  line-height:calc(24px + var(--dsh-content-font-delta,0px));
  color:var(--dsw-alias-label-primary);
}
.dshm-root *{box-sizing:border-box}
.dshm-body{display:flex;flex-direction:column;gap:16px;min-width:0}
[data-chat-group-part="reasoning"] .dshm-body{gap:4px}
.dshm-sr-only{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}

/* ---------- Markdown block typography ---------- */
.dshm-md{min-width:0;overflow-wrap:anywhere}
.dshm-md>:first-child{margin-top:0!important}
.dshm-md>:last-child{margin-bottom:0!important}
.dshm-md p{margin:0 0 16px}
.dshm-md h1,.dshm-md h2,.dshm-md h3,.dshm-md h4,.dshm-md h5,.dshm-md h6{
  margin:24px 0 12px;font-weight:600;line-height:1.35;color:var(--dsw-alias-label-primary);
}
.dshm-md h1{font-size:1.5em}
.dshm-md h2{font-size:1.3em}
.dshm-md h3{font-size:1.15em}
.dshm-md h4,.dshm-md h5,.dshm-md h6{font-size:1em}
.dshm-md ul,.dshm-md ol{margin:0 0 16px;padding-left:1.75em}
.dshm-md li{margin:4px 0}
.dshm-md li>p{margin:0 0 6px}
.dshm-md li>ul,.dshm-md li>ol{margin:4px 0 0}
.dshm-md strong{font-weight:600}
.dshm-md a{color:var(--dsw-alias-brand-primary);text-decoration:none;border-bottom:1px dotted var(--dsw-alias-brand-primary);transition:opacity .15s ease}
.dshm-md a:hover{opacity:.78}
.dshm-md a:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:3px}
.dshm-md blockquote{margin:0 0 16px;padding:2px 0 2px 14px;border-left:2px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.dshm-md blockquote>:last-child{margin-bottom:0}
.dshm-md hr{height:1px;margin:24px 0;border:0;background:var(--dsw-alias-border-l1)}
.dshm-md img{max-width:100%;height:auto;border-radius:8px}
.dshm-md del{color:var(--dsw-alias-label-secondary)}

.dshm-md code,.dshm-code pre,.dshm-md pre{
  font-family:var(--ds-font-family-code,ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace);
}
.dshm-md :not(pre)>code{
  display:inline;padding:1px 5px;border:1px solid var(--dsw-alias-border-l1);border-radius:4px;
  background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);
  font-size:.88em;white-space:break-spaces;
}
.dshm-md pre{
  margin:0 0 16px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;
  background:var(--dsw-alias-bg-layer-2);overflow-x:auto;overscroll-behavior-x:contain;
  font-size:.88em;line-height:1.6;color:var(--dsw-alias-label-primary);
}
.dshm-md pre code{padding:0;border:0;background:transparent;font-size:inherit;white-space:pre}
.dshm-code{margin:0 0 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;overflow:hidden;background:var(--dsw-alias-bg-layer-2)}
.dshm-code-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:30px;padding:2px 6px 2px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:20px}
.dshm-code-lang{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--ds-font-family-code,ui-monospace,Consolas,monospace)}
.dshm-md .dshm-code pre{margin:0;padding:12px 14px;border:0;border-radius:0;background:transparent;font-size:.9em}

.dshm-table-wrap{max-width:100%;margin:0 0 16px;overflow-x:auto;overscroll-behavior-x:contain;border:1px solid var(--dsw-alias-border-l1);border-radius:10px}
.dshm-md table{width:100%;border-collapse:collapse;border-spacing:0;margin:0;font-size:.95em;line-height:1.6}
.dshm-md th,.dshm-md td{padding:8px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);text-align:left;vertical-align:top}
.dshm-md th{font-weight:600;background:var(--dsw-alias-bg-layer-2);white-space:nowrap}
.dshm-md tr:last-child td{border-bottom:0}
.dshm-md tbody tr:hover{background:var(--dsw-alias-bg-layer-1)}

/* ---------- Thinking rows ---------- */
.dshm-process-reasoning{min-width:0}
.dshm-think{min-width:0;color:var(--dsw-alias-label-secondary)}
.dshm-think-toggle{display:flex;align-items:center;gap:6px;width:100%;max-width:100%;min-height:26px;padding:2px 4px 2px 0;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:.93em;line-height:22px;text-align:left;cursor:pointer;transition:color .15s ease}
.dshm-think-toggle:hover{color:var(--dsw-alias-label-primary)}
.dshm-think-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dshm-think-chevron{display:inline-flex;align-items:center;justify-content:center;flex:none;color:var(--dsw-alias-label-secondary);transition:transform .16s ease}
.dshm-think-chevron.is-open{transform:rotate(90deg)}
.dshm-think-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;color:var(--dsw-alias-label-secondary)}
.dshm-think-title{flex:none;font-weight:500;white-space:nowrap}
.dshm-think[data-running] .dshm-think-title{color:var(--dsw-alias-brand-primary)}
.dshm-think-preview{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);opacity:.82}
.dshm-think-pulse{flex:none;width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-brand-primary);animation:dshm-pulse 1.25s ease-in-out infinite}
.dshm-think-body{margin:5px 0 5px 17px;padding-left:12px;border-left:1.5px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);min-width:0}
.dshm-compact{font-size:calc(var(--dsh-content-font-size,14px) - 1px);line-height:1.58}
.dshm-compact p{margin-bottom:10px}
.dshm-compact h1,.dshm-compact h2,.dshm-compact h3,.dshm-compact h4,.dshm-compact h5,.dshm-compact h6{font-size:1em;font-weight:600;margin:14px 0 8px}
.dshm-compact .dshm-code{margin-bottom:10px}
.dshm-compact pre{margin-bottom:10px}

/* ---------- Buttons and display formulas ---------- */
.dshm-btn{
  appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;
  min-width:26px;height:26px;padding:0 7px;border:0;border-radius:6px;background:transparent;color:inherit;
  font:inherit;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;
  transition:background-color .15s ease,color .15s ease,opacity .15s ease;
}
.dshm-btn:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.dshm-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-btn:active{transform:translateY(.5px)}
.dshm-btn-compact{width:24px;min-width:24px;height:24px;padding:0}
.dshm-icon{display:block;flex:none;width:14px;height:14px}
.dshm-show-copied,.dshm-show-failed{display:none!important}
button[data-dshm-state="copied"]{color:var(--dsw-alias-state-success-primary)!important}
button[data-dshm-state="copied"] .dshm-show-default{display:none!important}
button[data-dshm-state="copied"] .dshm-show-copied{display:inline-flex!important}
button[data-dshm-state="failed"]{color:var(--dsw-alias-state-error-primary)!important}
button[data-dshm-state="failed"] .dshm-show-default{display:none!important}
button[data-dshm-state="failed"] .dshm-show-failed{display:inline-flex!important}
.dshm-btn-label{display:inline-block}

.dshm-toolbar{display:flex;align-items:center;gap:1px;min-height:32px;padding:1px 8px 6px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.dshm-toolbar-spacer{flex:1 1 auto;min-width:4px}
.dshm-scroll-btn{display:none;min-width:28px;padding:0;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
[data-dshm-overflow] .dshm-scroll-btn{display:inline-flex}
.dshm-scroll-btn:disabled{opacity:.3}

.dshm-formula{min-width:0}
.dshm-block{
  margin:0;padding:0;overflow:hidden;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dshm-media-radius);
  background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);
}
.dshm-scroll{
  max-width:100%;padding:13px 16px 8px;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;
  scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l2) transparent;-webkit-overflow-scrolling:touch;
}
.dshm-scroll::-webkit-scrollbar{height:6px}
.dshm-scroll::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2);border-radius:99px}
.dshm-scroll::-webkit-scrollbar-track{background:transparent}
.dshm-scroll:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;border-radius:10px}
.dshm-formula-inner{display:flex;justify-content:center;min-width:max-content;padding:3px 4px}
.dshm-formula-inner .katex-display{margin:0;text-align:center}
.dshm-block .katex{font-size:1.28em}
.dshm-block .katex-display>.katex{display:inline-block;text-align:left}
.dshm-inline{position:relative;display:inline-flex;align-items:center;max-width:100%;vertical-align:baseline;line-height:inherit}
.dshm-inline-math{display:inline-block;min-width:0;max-width:100%;overflow-x:auto;overflow-y:hidden;vertical-align:baseline;scrollbar-width:none}
.dshm-inline-math::-webkit-scrollbar{display:none}
.dshm-inline-tools{
  position:absolute;left:100%;top:50%;z-index:6;display:inline-flex;align-items:center;gap:0;margin-left:3px;padding:2px;
  transform:translateY(-50%);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);
  color:var(--dsw-alias-label-secondary);box-shadow:0 4px 14px rgba(0,0,0,.12);opacity:0;pointer-events:none;transition:opacity .14s ease;
}
.dshm-inline:hover .dshm-inline-tools,.dshm-inline:focus-within .dshm-inline-tools{opacity:1;pointer-events:auto}

.dshm-pending{border-style:dashed;background:var(--dsw-alias-bg-layer-2)}
.dshm-pending-head{display:flex;align-items:center;gap:7px;padding:10px 14px 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-weight:500}
.dshm-pending-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-brand-primary);animation:dshm-pulse 1.25s ease-in-out infinite}
.dshm-pending-source{margin:0!important;padding:8px 14px 13px!important;border:0!important;border-radius:0!important;background:transparent!important;white-space:pre-wrap!important;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary)!important;font-size:.86em!important;line-height:1.55!important}
.dshm-pending-inline{
  display:inline;padding:0 3px;border-bottom:1px dashed var(--dsw-alias-border-l2);border-radius:3px;
  background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);
  font-family:var(--ds-font-family-code,ui-monospace,Consolas,monospace);font-size:.88em;white-space:pre-wrap;overflow-wrap:anywhere;
}
.dshm-unclosed.dshm-pending{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1)}

.dshm-error-block{border-color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-bg-layer-1)}
.dshm-error-head{display:flex;align-items:center;gap:7px;padding:11px 14px 0;color:var(--dsw-alias-state-error-primary);font-size:12px;font-weight:500;line-height:18px}
.dshm-error-source{margin:0!important;padding:8px 14px 6px!important;border:0!important;border-radius:0!important;background:transparent!important;white-space:pre-wrap!important;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary)!important;font-size:.86em!important;line-height:1.55!important}
.dshm-error-detail{padding:0 14px 10px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.55;overflow-wrap:anywhere}
.dshm-inline-error{display:inline;padding:0 3px;border-bottom:1px dashed var(--dsw-alias-state-error-primary);border-radius:3px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-family:var(--ds-font-family-code,ui-monospace,Consolas,monospace);font-size:.88em;white-space:pre-wrap;overflow-wrap:anywhere}
.dshm-inline-error .dshm-inline-tools{display:none}
.dshm-inline-error:hover .dshm-inline-tools,.dshm-inline-error:focus-within .dshm-inline-tools{display:inline-flex}
.dshm-inline-error-note{font-family:inherit;font-size:.84em;color:var(--dsw-alias-state-error-primary);white-space:nowrap}

.dshm-image-row{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;min-width:0}
.dshm-message-image{display:block;max-width:min(100%,420px);max-height:360px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);object-fit:contain}
.dshm-image-state{display:inline-flex;align-items:center;min-height:38px;padding:0 12px;border:1px dashed var(--dsw-alias-border-l1);border-radius:8px;color:var(--dsw-alias-label-secondary);font-size:12px}
.dshm-unknown{margin:0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:6px 10px;color:var(--dsw-alias-label-secondary);font-size:13px}
.dshm-unknown summary{cursor:pointer}
.dshm-unknown pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0 0;border:0;background:transparent;padding:0}
.dshm-stopped{align-self:flex-start;padding:0 6px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:18px}

/* ---------- Enlarged formula dialog ---------- */
.dshm-modal-backdrop{
  position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;
  background:rgba(10,16,28,.48);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);animation:dshm-fade .15s ease-out;
}
.dshm-modal{
  display:flex;flex-direction:column;width:min(920px,100%);max-height:min(84vh,100%);min-width:0;overflow:hidden;
  border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-layer-1);
  color:var(--dsw-alias-label-primary);box-shadow:0 24px 70px rgba(0,0,0,.3);animation:dshm-rise .18s ease-out;
}
.dshm-modal-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px 12px 18px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshm-modal-heading{display:flex;align-items:center;gap:9px;min-width:0}
.dshm-modal-title{margin:0;font-size:14px;line-height:22px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshm-modal-chip{padding:1px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:99px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:18px;white-space:nowrap}
.dshm-modal-close{min-width:30px;height:30px;padding:0;font-size:20px;line-height:1;color:var(--dsw-alias-label-secondary)}
.dshm-modal-scroll{flex:1 1 auto;min-height:0;overflow:auto;padding:26px 26px;background:var(--dsw-alias-bg-base);overscroll-behavior:contain}
.dshm-modal-formula{display:flex;align-items:center;justify-content:center;width:max-content;min-width:100%;line-height:1.25;color:var(--dsw-alias-label-primary);transition:font-size .12s ease}
.dshm-modal-formula .katex-display{margin:0;text-align:center}
.dshm-modal-formula .katex-display>.katex{display:inline-block;text-align:left}
.dshm-modal-source{margin:0;padding:0;border:0;background:transparent;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-state-error-primary);font-family:var(--ds-font-family-code,ui-monospace,Consolas,monospace)}
.dshm-modal-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:10px 14px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px}
.dshm-zoom-group{display:inline-flex;align-items:center;gap:1px;padding:2px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.dshm-zoom-readout{min-width:54px;height:26px;padding:0 6px;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-variant-numeric:tabular-nums;cursor:pointer}
.dshm-zoom-readout:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.dshm-zoom-readout:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-btn:disabled{opacity:.35;cursor:default;pointer-events:none}
.dshm-modal-copy{color:var(--dsw-alias-label-primary)}

@keyframes dshm-pulse{0%,100%{opacity:.3;transform:scale(.82)}50%{opacity:1;transform:scale(1)}}
@keyframes dshm-fade{from{opacity:0}to{opacity:1}}
@keyframes dshm-rise{from{opacity:0;transform:translateY(6px) scale(.992)}to{opacity:1;transform:translateY(0) scale(1)}}

@media (hover:none){
  .dshm-inline-tools{position:static;display:inline-flex;margin-left:2px;padding:0;transform:none;border:0;border-radius:0;background:transparent;box-shadow:none;opacity:.72;pointer-events:auto}
  .dshm-inline .dshm-btn-compact{width:32px;min-width:32px;height:32px}
  .dshm-toolbar .dshm-btn{min-width:32px;height:32px}
  .dshm-modal .dshm-btn-compact{width:36px;min-width:36px;height:36px}
  .dshm-modal .dshm-zoom-readout{min-width:64px;height:36px}
  .dshm-modal .dshm-modal-close{min-width:40px;height:40px;font-size:24px}
}
@media (max-width:560px){
  .dshm-modal-backdrop{padding:10px}
  .dshm-modal{max-height:90vh;border-radius:12px}
  .dshm-modal-head{padding:9px 9px 9px 14px}
  .dshm-modal-scroll{padding:18px 14px}
  .dshm-modal-foot{padding:8px 10px}
  .dshm-toolbar{padding-left:5px;padding-right:5px}
  .dshm-btn{padding:0 6px}
}
@media (prefers-reduced-motion:reduce){
  .dshm-pending-dot,.dshm-think-pulse{animation:none;opacity:.8}
  .dshm-modal-backdrop,.dshm-modal{animation:none}
  .dshm-btn,.dshm-inline-tools,.dshm-think-chevron,.dshm-modal-formula{transition:none}
}
`
