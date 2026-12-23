window.__ModuleLoader__.load({
  id: '@local/dsh-block-flow',
  factory() {
    'use strict'
function render(rows){
 const groups=rows.map(row=>row.split(/\s*(?:-+>|→|=>|⟶)\s*/))
 if(rows.length>5||groups.some(g=>g.length<2||g.length>10||g.some(v=>!v||v.length>28)))throw Error('flow')
 const wrap=elem('div')
 function layout(vertical){
   const all=groups.flat(), max=Math.max(...groups.map(a=>a.length))
   const verticalLayout=vertical||max>5||all.some(v=>v.length>15)
   const W=verticalLayout?340:660,H=verticalLayout?all.length*70+groups.length*15:groups.length*96+8
   const svg=canvas(W,H,groups.map(g=>g.join(' → ')).join('。'))
   svg.setAttribute('class',vertical?'portrait':'wide')
   let pos=0
   for(const [i,g] of groups.entries()){
     const step=verticalLayout?70:Math.min(208,(W-8)/g.length)
     const w=verticalLayout?286:step-32
     const h=verticalLayout?46:54
     for(const [j,txt] of g.entries()){
       const x=verticalLayout?W/2:W/2+step*(j-(g.length-1)/2)
       const y=verticalLayout?38+pos*70+i*15:52+i*96
       const last=j===g.length-1
       const chars=[...txt]
       const split=chars.length>Math.floor((w-14)/15)
       const n=Math.ceil(chars.length/2)
       svgNode(svg,'rect',{x:x-w/2,y:y-h/2,width:w,height:h,rx:9,fill:last?'#e7f2ff':'#f6f9fd',stroke:last?'#75a9df':'#c4d2e1'})
       const font={fill:last?'#145a9e':ink,'font-size':Math.min(15,(w-12)/(split?n:chars.length)),'font-weight':last?600:500}
       if(split){
         label(svg,x,y-4,chars.slice(0,n).join(''),font)
         label(svg,x,y+14,chars.slice(n).join(''),font)
       }else label(svg,x,y+5,txt,font)
       if(!last){
         const a=verticalLayout?x:x+w/2+4,b=verticalLayout?y+h/2+3:y
         const c=verticalLayout?x:x+step-w/2-5,d=verticalLayout?y+step-h/2-4:y
         line(svg,a,b,c,d,muted,1.6)
         svgNode(svg,'path',{d:'M'+c+' '+d+(verticalLayout?'l-4 -7h8z':'l-7 -4v8z'),fill:muted})
       }
       pos++
     }
   }
   wrap.append(svg)
 }
 layout(false);layout(true)
 return wrap
}

const kind='flow', tag='study-'+kind, selector='.dshm-md .dshm-code pre > code.language-'+kind
const ink='#233850', muted='#536780', grid='#dfE7F0', blue='#096bc6'
function elem(tag,txt) {
  const e=document.createElement(tag)
  if(txt!=null)e.textContent=txt
  return e
}
function svgNode(parent,tag,attrs,txt) {
  const e=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [k,v] of Object.entries(attrs)) e.setAttribute(k,String(v))
  if(txt!=null)e.textContent=txt
  if(parent)parent.append(e)
  return e
}
function canvas(w,h,desc){
  const svg=svgNode(null,'svg',{viewBox:'0 0 '+w+' '+h,width:w,height:h,role:'img','aria-label':desc,'font-size':15,'font-family':'Segoe UI,Microsoft YaHei,sans-serif',fill:ink})
  svgNode(svg,'title',{},desc)
  svgNode(svg,'rect',{width:w,height:h,fill:'white',rx:10})
  return svg
}
function line(svg,x1,y1,x2,y2,stroke=ink,width=1.45) {
  svgNode(svg,'line',{x1,y1,x2,y2,stroke,'stroke-width':width,'stroke-linecap':'round'})
}
function label(svg,x,y,text,attrs={}) {
  return svgNode(svg,'text',{x,y,'text-anchor':'middle',...attrs},text)
}
function install(code) {
  if(!code.matches(selector)||code.closest('.dshm-think,.dshm-process-reasoning,[data-chat-group-part="reasoning"]'))return
  const source=code.closest('.dshm-code')
  if(!source||source.hasAttribute('data-'+tag))return
  const raw=code.textContent.trim()
  if(!raw||raw.length>4096)return
  const rows=raw.split(/\r?\n/).map(t=>t.trim()).filter(Boolean)
  let graphic
  try{graphic=render(rows)}catch{return}
  const box=elem('figure'), tools=elem('figcaption')
  box.className=tag
  function button(caption,action){
    const b=elem('button',caption)
    b.type='button';b.onclick=action;tools.append(b);return b
  }
  const toggle=button('查看图源',()=>{
    const opened=source.toggleAttribute('data-'+tag+'-open')
    toggle.setAttribute('aria-expanded',String(opened))
    toggle.textContent=opened?'收起图源':'查看图源'
  })
  toggle.setAttribute('aria-expanded','false')
  button('保存 SVG',()=>{
    const svg=[...graphic.querySelectorAll('svg')].find(e=>e.getBoundingClientRect().width>0) || graphic.querySelector('svg')
    const link=elem('a')
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml;charset=utf-8'}))
    link.href=url;link.download=kind+'.svg'
    link.click();setTimeout(()=>URL.revokeObjectURL(url),10000)
  })
  box.append(graphic,tools)
  source.before(box)
  source.setAttribute('data-'+tag,'')
}
function apply(ctx){
 ctx.effect(()=>{
  if(typeof document==='undefined')return
  const style=elem('style',`
.dshm-md .${tag}{margin:0 0 16px;border:1px solid var(--dsw-alias-border-l1,#dae3ee);border-radius:12px;overflow:hidden;container-type:inline-size;background:white;color:#233850}
.dshm-md .${tag} svg{display:block;max-width:100%;height:auto;margin:auto}
.dshm-md .${tag} .portrait{display:none}
@container (max-width:480px){.dshm-md .${tag} .portrait{display:block}.dshm-md .${tag} .wide{display:none}}
.dshm-md .${tag} figcaption{display:flex;justify-content:flex-end;align-items:center;gap:6px;padding:4px 10px 7px}
.dshm-md .${tag} button{font:inherit;font-size:12px;line-height:1.6;cursor:pointer;border:0;background:transparent;color:#466079;border-radius:6px;padding:3px 8px}
.dshm-md .${tag} button:hover,.dshm-md .${tag} button:focus-visible{background:#eaf3fc;color:#145da1}
.dshm-md .${tag} + [data-${tag}]:not([data-${tag}-open]){display:none}
`)
  document.head.append(style)
  const scan=root=>{
    if(root.nodeType!==1)return
    if(root.matches(selector))install(root)
    else root.querySelectorAll(selector).forEach(install)
  }
  const observer=new MutationObserver(entries=>{
    for(const m of entries)for(const node of m.addedNodes)scan(node)
  })
  scan(document.documentElement)
  observer.observe(document.documentElement,{subtree:true,childList:true})
  return ()=>{
    observer.disconnect();style.remove()
    document.querySelectorAll('.dshm-md .'+tag).forEach(e=>e.remove())
    document.querySelectorAll('[data-'+tag+']').forEach(e=>{
      e.removeAttribute('data-'+tag);e.removeAttribute('data-'+tag+'-open')
    })
  }
 },tag)
}

    return { apply }
  }
})
