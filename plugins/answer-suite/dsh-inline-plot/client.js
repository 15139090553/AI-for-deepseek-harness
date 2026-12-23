window.__ModuleLoader__.load({
  id: '@local/dsh-inline-plot',
  factory() {
    'use strict'
// Math grammar only. Input never reaches an interpreter or HTML parser.
function check(ok){if(!ok)throw Error('plot')}
function compile(raw) {
 const src=raw.toLowerCase().replaceAll('**','^').replace(/[×·]/g,'*').replaceAll('π','pi').replaceAll('−','-').replace(/\s+/g,'')
 const tokens=src.match(/(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[a-z]+|[()+*/^-]/g)||[]
 check(tokens.length<=120 && tokens.join('')===src)
 const funcs=new Map(['sin','cos','tan','abs','sqrt','log','exp','sign','floor','ceil'].map(k=>[k,Math[k]]))
 funcs.set('ramp',v=>Math.max(0,v));funcs.set('step',v=>v<0?0:1)
 funcs.set('sinc',v=>v===0?1:Math.sin(Math.PI*v)/(Math.PI*v))
 let i=0
 function primary(){
   const v=tokens[i++]
   if(v==='x'||v==='t')return x=>x
   if(v==='pi')return ()=>Math.PI
   if(v==='e')return ()=>Math.E
   if(Number.isFinite(Number(v)))return ()=>Number(v)
   if(v==='('){const f=sum();check(tokens[i++]===')');return f}
   check(funcs.has(v)&&tokens[i++]==='(')
   const f=sum(),fn=funcs.get(v);check(tokens[i++]===')');return x=>fn(f(x))
 }
 function unary(){
   if(tokens[i]==='-'||tokens[i]==='+'){const sign=tokens[i++]==='-'?-1:1,g=unary();return x=>sign*g(x)}
   const f=primary()
   if(tokens[i]==='^'){i++;const g=unary();return x=>f(x)**g(x)}
   return f
 }
 function product(){
   let a=unary()
   while(tokens[i]==='*'||tokens[i]==='/'){
     const p=a,op=tokens[i++],b=unary()
     a=op==='*'?x=>p(x)*b(x):x=>p(x)/b(x)
   }
   return a
 }
 function sum(){
   let a=product()
   while(tokens[i]==='+'||tokens[i]==='-'){
     const p=a,sign=tokens[i++]==='+'?1:-1,b=product()
     a=x=>p(x)+sign*b(x)
   }
   return a
 }
 const result=sum();check(i===tokens.length)
 return result
}
function render(rows){
 check(rows.length>=2&&rows.length<=6)
 const [xlabel,ylabel,lo,hi,...marks]=rows[0].split(/\s+/)
 const from=Number(lo),to=Number(hi),range=to-from
 check(range>0 && Number.isFinite(range)&&marks.length<=5&&xlabel.length<=12&&ylabel.length<=12)
 const tags=marks.map(a=>{
   const [p,n]=a.split('=')
   check(n&&n.length<=12&&Number(p)>=from&&Number(p)<=to);return [Number(p),n]
 })
 const colors=[blue,'#cc5916','#00816f','#8149b9','#b43664']
 const lines=rows.slice(1).map((row,index)=>{
   const stem=/^stem\s+/i.test(row)
   const body=row.replace(/^stem\s+/i,'').replace(/[，]/g,',').replace(/\s*,\s*/g,',')
   let series=[]
   if(body.includes(',')){
     series=body.split('|').map(part=>part.trim().split(/\s+/).map(pair=>{
       const parts=pair.replace(/^\((.*)\)$/,'$1').split(',')
       check(parts.length===2&&parts.every(p=>p!==''&&Number.isFinite(Number(p))))
       const [x,y]=parts.map(Number);check(x>=from&&x<=to);return [x,y]
     }))
   }else{
     check(!stem)
     const fn=compile(body.replace(/^[a-z]\s*=\s*/i,''))
     let current=[]
     const xs=Array.from({length:801},(_,i)=>from+range*(i/800))
     for(const [x] of tags)xs.push(x)
     if(from<0&&to>0)xs.push(0)
     xs.sort((a,b)=>a-b)
     for(const x of xs){
       const y=fn(x)
       if(Number.isFinite(y))current.push([x,y])
       else if(current.length){series.push(current);current=[]}
     }
     if(current.length)series.push(current)
   }
   check(series.length>0&&series.length<130)
   return {series,stem,color:colors[index]}
 })
 const ys=lines.flatMap(l=>l.series.flatMap(a=>a.map(p=>p[1])))
 const ymin=Math.min(0,...ys),ymax=Math.max(0,...ys)|| (ymin===0?1:0)
 check(Number.isFinite(ymax-ymin)&&ymax>ymin)
 const container=elem('div')
 function chart(mobile){
   const W=mobile?372:660,H=mobile?263:330
   const svg=canvas(W,H,ylabel+' 随 '+xlabel+' 的变化')
   svg.setAttribute('class',mobile?'portrait':'wide')
   const right=W-Math.max(47,xlabel.length*9+23),left=mobile?49:67,top=53,bottom=H-46
   function X(x){return left+(right-left)*((x-from)/range)}
   function Y(y){return bottom-(bottom-top)*((y-ymin)/(ymax-ymin))}
   const ax=X(Math.max(from,Math.min(to,0))),ay=Y(0)
   const small={'font-size':mobile?11:13,fill:muted}
   function math(x,y,s){
     const [base,sub]=s.replace(/[{}$]/g,'').split('_')
     const node=label(svg,x,y,base,{'font-family':'Cambria,Times New Roman,serif','font-style':'italic','font-size':mobile?17:20})
     if(sub)svgNode(node,'tspan',{'baseline-shift':'sub','font-size':'72%'},sub)
   }
   function ticks(a,b,n){
     const guess=(b-a)/n,p=10**Math.floor(Math.log10(guess))
     const d=p*([1,2,2.5,5,10].find(k=>k*p>=guess)||10)
     const list=[]
     for(let i=0;i<=n+1;i++){
       const z=(Math.ceil(a/d)+i)*d
       if(z<=b+1e-9*d&&z>=a-1e-9*d)list.push(Number(z.toPrecision(4)))
     }
     return list
   }
   if(!tags.length){
     for(const z of ticks(ymin,ymax,4)){
       if(z)line(svg,left,Y(z),right,Y(z),grid,.9)
       label(svg,left-10,Y(z)+4,String(z),{...small,'text-anchor':'end'})
     }
     for(const z of ticks(from,to,mobile?4:6)){
       if(z)line(svg,X(z),top,X(z),bottom,grid,.8)
       if(z||ax!==left||ay!==bottom)label(svg,X(z),bottom+20,String(z),small)
     }
   }else if(from<=0&&to>=0&&!tags.some(t=>t[0]===0)){
     label(svg,ax-10,ay+17,'0',small)
   }
   line(svg,left,ay,right+14,ay)
   line(svg,ax,bottom,ax,top-13)
   svgNode(svg,'path',{d:'M'+(right+20)+' '+ay+'l-9 -4v8z M'+ax+' '+(top-19)+'l-4 9h8z'})
   math(Math.min(right+32+xlabel.length*3,W-13),ay+4,xlabel)
   math(ax,20,ylabel)
   for(const [x,n] of tags) {
     line(svg,X(x),ay,X(x),ay+6)
     math(X(x),ay+25,n)
   }
   for(const {series,stem,color} of lines){
     for(const points of series){
       if(stem||points.length===1){
         for(const [x,y] of points){
           if(stem)line(svg,X(x),ay,X(x),Y(y),color,2.2)
           svgNode(svg,'circle',{cx:X(x),cy:Y(y),r:3.8,fill:color})
         }
       }else{
         const coords=points.map(([x,y])=>X(x).toFixed(2)+','+Y(y).toFixed(2)).join(' ')
         svgNode(svg,'polyline',{points:coords,stroke:color,'stroke-width':mobile?2.6:3,fill:'none','stroke-linejoin':'round','stroke-linecap':'round'})
       }
     }
   }
   for(const [x] of tags){
     if(lines[0].series.some(ps=>ps.some(([a,b])=>a===x&&b===0)))
       svgNode(svg,'circle',{cx:X(x),cy:ay,r:4.3,fill:blue})
   }
   container.append(svg)
 }
 chart(false);chart(true)
 return container
}

const kind='plot', tag='study-'+kind, selector='.dshm-md .dshm-code pre > code.language-'+kind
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
