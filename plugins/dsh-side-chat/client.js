window.__ModuleLoader__.load({
  id: '@local/dsh-side-chat',
  factory(require) {
    const React = require('react')
    const { createElement: h, useRef, useState, useEffect, useLayoutEffect } = React
    const { MarkdownText } = require('@deepseek-ai/dsh-client-ui-primitives/client')
    const id = '@local/dsh-side-chat', kind = 'local-side-chat'
    const labels = { code: { copyLabel: '复制', copiedLabel: '已复制',
      toolbarLabels: { codeLabel: '代码', wrapLabel: '自动换行', unwrapLabel: '取消换行' } }, footnotes: '注释' }
    const codec = { mode: 'strict', typeSymbol: 'SideChatTurns', create: () => ({
      parse(value) {
        if (!Array.isArray(value) || !value.every(t => typeof t === 'string')) throw Error('invalid history')
        return value
      }
    }) }
    const remote = { package: id, descriptors: [{
      id: id + '#ask', service: 'localSideChat', namespace: 'localSideChat', method: 'ask',
      mode: 'stream', invocation: { kind: 'direct' }, cancellation: { parameter: 'signal' },
      parameters: [{ name: 'turns', wire: 'turns', source: 'json', codec }],
      result: { mode: 'src-json' }
    }] }
    const css = `
    .sc-open,.sc-pick,.sc-pane button{appearance:none;cursor:pointer;border:0;color:inherit;background:none;font:inherit;display:inline-flex;align-items:center;justify-content:center;gap:5px;border-radius:9px;padding:6px;line-height:1.4}
    .sc-pick{border-radius:0;padding:7px 12px;font-size:14px;white-space:nowrap;border-left:1px solid #83879033}
    .sc-open:hover,.sc-pick:hover,.sc-pane button:hover{background:#8882}
    .sc-pane{--line:#8884;--soft:#8881;--blue:var(--dsw-alias-brand-primary,#4168cf);display:flex;flex-direction:column;height:100%;min-height:0;max-width:100%;flex:1;min-width:0;font-size:var(--dsh-content-font-size,16px);line-height:1.65;color:var(--dsw-alias-label-primary,inherit)}
    .sc-pane *{box-sizing:border-box}
    .sc-log{flex:auto;min-height:0;overflow:auto;overscroll-behavior:contain;padding:18px clamp(12px,4%,32px);overflow-wrap:anywhere;user-select:text}
    .sc-empty{height:100%;min-height:120px;display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center;gap:9px}
    .sc-empty b{font-size:1.2em;font-weight:550}
    .sc-muted,.sc-empty span{opacity:.68;font-size:.85em}
    .sc-q{margin:6px 0 16px auto;max-width:92%;width:fit-content;border-radius:16px;background:var(--soft);padding:9px 14px;white-space:pre-wrap}
    .sc-pane details{font-size:.85em;white-space:pre-wrap;max-height:9em;overflow:auto;overflow-wrap:anywhere;padding:3px 0;color:inherit}
    .sc-pane summary{cursor:pointer;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;opacity:.75}
    .sc-a{margin-bottom:26px;min-width:0}
    .sc-pane .sc-action{font-size:14px;padding:5px 8px}
    .sc-compose{margin:10px clamp(8px,3%,24px) 16px;padding:10px 12px;box-shadow:0 2px 12px #00000009;border:1px solid var(--line);border-radius:20px}
    .sc-compose:focus-within{border-color:color-mix(in srgb,var(--blue) 50%,transparent)}
    .sc-compose textarea{font:inherit;color:inherit;line-height:1.5;resize:none;display:block;width:100%;background:transparent;outline:0;border:0;padding:5px 3px;max-height:25vh;min-height:2.7em;field-sizing:content}
    .sc-row,.sc-fragment{display:flex;align-items:center;gap:6px;min-width:0}
    .sc-fragment{border:1px solid var(--line);padding-left:8px;border-radius:10px;margin-bottom:5px}
    .sc-fragment details{flex:1;min-width:0}
    .sc-fragments{max-height:22vh;overflow:auto}
    /* Keep send/stop clear of the desktop diagnostics button. */
    .sc-row{justify-content:space-between;font-size:14px;flex-wrap:wrap;padding-inline-end:36px}
    .sc-pane .sc-send{background:var(--blue);color:white;width:34px;height:34px;border-radius:50%;margin-left:auto}
    .sc-pane .sc-send:hover{background:var(--blue);filter:brightness(1.08)}
    .sc-pane button:disabled{opacity:.38;cursor:default}
    .sc-err{color:var(--dsw-alias-label-secondary,#b56231);font-size:.88em;overflow-wrap:anywhere}
    `
    function Icon({size=19, type='chat'}) {
      return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
        strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},
        h('path',{d: type==='stop'?'M6 6H18V18H6Z':type==='send'?'M5 11L12 4L19 11M12 4V20':
          'M14 20H10L4 22L5 17A9 9 0 1 1 21 12M18 14V22M14 18H22',fill:type==='stop'?'currentColor':'none'}))
    }
    function prompt(text, quotes) {
      return quotes.length ? '用户引用的片段（JSON 数组）\n' + JSON.stringify(quotes) + '\n\n用户的问题\n' + text : text
    }
    function history(rows, last) {
      const turns=[last]
      let left=64000-last.length
      for(const row of rows.slice().reverse()){
        if(!row.ok) continue
        if(turns.length>=25 || (left-=row.question.length+row.answer.length)<0) break
        turns.unshift(row.question,row.answer)
      }
      return turns
    }
    function Fragment({text,index,remove}) {
      return h('div',{className:'sc-fragment'},h('details',null,
        h('summary',{title:text.slice(0,300)},'引用 '+(index+1)+' · '+text.replace(/\s+/g,' ').slice(0,72)),text),
        remove && h('button',{type:'button','aria-label':'移除引用 '+(index+1),onClick:remove},'×'))
    }

    async function apply(ctx) {
      await ctx.remote.$mount(remote)
      ctx.inject(['remote.localSideChat'], setup)
    }
    function setup(ctx) {
      ctx.effect(()=>{
        const style=document.createElement('style')
        style.textContent=css
        document.head.append(style)
        return ()=>style.remove()
      },'side-chat styles')
      function open(sessionId, quote) {
        if(ctx.sidebarRight.mounted.getSnapshot()!==sessionId) return
        ctx.sidebarRight.openTab(kind,{params:{quote:quote || '', request:crypto.randomUUID()}})
      }
      function Selection({sessionId,readText,clearSelection,dismiss}) {
        return h('button',{className:'sc-pick',type:'button',onPointerDown:e=>e.preventDefault(),
          onClick:()=>{
            const text=readText()?.trim()
            if(text){ open(sessionId,text); clearSelection() }
            dismiss()
          }},'在侧边聊天中提问')
      }
      function Launcher({sessionId}) {
        return h('button',{className:'sc-open',type:'button','aria-label':'打开侧边聊天',title:'侧边聊天',
          onClick:()=>open(sessionId)},h(Icon))
      }
      function Pane({useTabInfo}) {
        const {tab}=useTabInfo()
        const [rows,setRows]=useState([]), [draft,setDraft]=useState(''), [quotes,setQuotes]=useState([])
        const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false)
        const input=useRef(), log=useRef(), active=useRef(), seen=useRef(), follow=useRef(true)
        const params=tab.navigation.params
        useEffect(()=>{
          if(!tab.visible || !params?.request || seen.current===params.request) return
          seen.current=params.request
          const text=params.quote
          if(text) {
            if(text.length>16000) setNotice('片段超过 16000 字，请缩短选区。')
            else setQuotes(old=>old.includes(text)?old:[...old,text])
          }
          input.current?.focus({preventScroll:true})
        },[tab.visible,params])
        useEffect(()=>()=>active.current?.abort(),[])
        useLayoutEffect(()=>{
          if(tab.visible && follow.current) log.current.scrollTop=log.current.scrollHeight
        },[rows,tab.visible])
        useEffect(()=>{
          if(!confirm)return
          const timer=setTimeout(()=>setConfirm(false),3500)
          return ()=>clearTimeout(timer)
        },[confirm])
        const patch=(key,data)=>setRows(old=>old.map(r=>r.key===key?{...r,...data}:r))
        async function send(questionText=draft.trim(), fragments=quotes, retryKey) {
          if(!questionText || active.current || tab.signal.aborted) return
          const question=prompt(questionText,fragments)
          if(question.length>24000){setNotice('问题和引用合计过长，请缩短到 24000 字以内。');return}
          const ctrl=new AbortController(), key=crypto.randomUUID()
          const signal=AbortSignal.any([ctrl.signal,tab.signal])
          active.current=ctrl
          follow.current=true
          setNotice('');setConfirm(false);setBusy(true)
          if(!retryKey){setDraft('');setQuotes([])}
          setRows(old=>[...old.filter(r=>r.key!==retryKey),{key,question,text:questionText,quotes:fragments,answer:'',pending:true}])
          input.current?.focus({preventScroll:true})
          let answer='', done=false, limited=false, error=''
          try {
            const stream=ctx.remote.localSideChat.ask(history(rows,question),signal)
            for await(const part of stream){
              if(signal.aborted) break
              if(part.error){error=part.error;break}
              if(part.text){answer+=part.text;patch(key,{answer})}
              if(part.limited)limited=true
              if(part.done)done=true
            }
          } catch {error='连接中断，请重试。'}
          finally {
            if(active.current===ctrl){
              active.current=null
              if(!tab.signal.aborted){
                error=signal.aborted?'已停止':error || (!done?'连接中断，请重试。':!answer.trim()?'未收到正文，请重试。':'')
                patch(key,{pending:false,ok:!error,error,limited})
                setBusy(false)
              }
            }
          }
        }
        function clear(){
          if(!confirm){setConfirm(true);return}
          setRows([]);setQuotes([]);setDraft('');setConfirm(false);setNotice('')
        }
        return h('section',{className:'sc-pane','aria-label':'侧边聊天'},
          h('div',{className:'sc-log',ref:log,onScroll:({currentTarget:t})=>{follow.current=t.scrollHeight-t.clientHeight-t.scrollTop<70}},
            !rows.length && h('div',{className:'sc-empty'},h(Icon,{size:38}),h('b',null,'侧边聊天'),
              h('span',null,'在这里继续提问，不会打断主对话。'),
              h('span',null,'只使用所选片段和近期侧聊内容。')),
            rows.map(row=>h('article',{key:row.key},
              h('div',{className:'sc-q'},row.quotes.map((text,index)=>h(Fragment,{key:index,text,index})),row.text),
              h('div',{className:'sc-a'},row.answer && h(MarkdownText,{text:row.answer,streaming:row.pending,labels,omitHtml:true}),
                row.pending && h('span',{className:'sc-muted',role:'status'},row.answer?'正在回答…':'正在思考…'),
                row.limited && h('div',{className:'sc-muted'},'已达输出上限，可追问“继续”。'),
                row.error && h('div',{className:'sc-err',role:'alert'},row.error,
                  row===rows.at(-1) && h('button',{className:'sc-action',disabled:busy,onClick:()=>send(row.text,row.quotes,row.key)},'重试')))))),
          h('div',{className:'sc-compose'},
            notice && h('div',{className:'sc-err',role:'alert'},notice),
            h('div',{className:'sc-fragments'},quotes.map((text,index)=>h(Fragment,{key:index,text,index,
              remove:()=>{setQuotes(old=>old.filter(t=>t!==text));setNotice('')}}))),
            h('textarea',{ref:input,rows:2,value:draft,'aria-label':'侧边提问',placeholder:'在侧边聊天中提问…',
              onChange:e=>{setDraft(e.target.value);setNotice('')},
              onKeyDown:e=>{
                e.stopPropagation()
                if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){
                  e.preventDefault();send()
                }
              }}),
            h('div',{className:'sc-row'},
              h('span',{className:'sc-muted',title:'关闭标签或刷新会清空侧聊。收起侧栏可保留。'},'临时聊天 · 默认模型'),
              (rows.length>0||quotes.length>0||draft) && h('button',{className:'sc-action',disabled:busy,onClick:clear},confirm?'确认清空？':'清空'),
              h('button',{type:'button',className:'sc-send','aria-label':busy?'停止侧聊':'发送侧聊',
                disabled:!busy&&!draft.trim(),onClick:()=>busy?active.current?.abort():send()},h(Icon,{type:busy?'stop':'send'})))))
      }
      ctx.effect(()=>ctx.sidebarRightTabs.register({id,kind,title:()=> '侧边聊天',keepMounted:true,
        guide:[{id:'ask',order:15,title:()=> '侧边聊天',description:()=> '独立提问，不打断主对话',icon:Icon}]}),'side-chat tab')
      function slot(name,Component,extra={}) {
        ctx.slots.inject(name,()=>ctx.slots.register({name,...extra},Component))
      }
      slot('sidebar.right.pane.tab',Pane,{key:id})
      slot('sidebar.right.pane.tab.title',()=>h('span',{style:{fontSize:'14px'},title:'侧边聊天'},'侧边聊天'),{key:id})
      slot('conversation.chat.selection-actions',Selection,{id})
      slot('conversation.session.header.utilities',Launcher,{id})
    }
    return {name:'local-side-chat',inject:['slots','remote','sidebarRight','sidebarRightTabs'],apply}
  }
})
