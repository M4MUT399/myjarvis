// Render the Markdown subset used in reports. Model text never becomes HTML.
function add(host,tag,text=''){
  const el=document.createElement(tag)
  el.textContent=text
  host.append(el)
  return el
}
function inline(host,text){
  for(const part of text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g)){
    if(part.startsWith('**')&&part.endsWith('**')&&part.length>4)add(host,'b',part.slice(2,-2))
    else if(part.startsWith('`')&&part.endsWith('`')&&part.length>2)add(host,'code',part.slice(1,-1))
    else if(part.startsWith('*')&&part.endsWith('*')&&part.length>2)add(host,'em',part.slice(1,-1))
    else host.append(part)
  }
}
const clean=s=>s.replace(/\*\*|`/g,'').trim()
const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim())
export function markdown(host,text,onTask,label){
  host.classList.add('markdown')
  const lines=text.replaceAll('\r','').split('\n')
  let list
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim()
    if(!line){list=null;continue}
    const item=line.match(/^(\d+[.)]|[-+*])\s+(?:\[[ xX]\]\s*)?(.+)$/)
    if(item){
      const tag=/^\d/.test(item[1])?'ol':'ul'
      if(!list||list.localName!==tag)list=add(host,tag)
      const li=add(list,'li')
      inline(li,item[2])
      if(onTask&&/\[ \]/.test(line)){
        const b=add(li,'button',label)
        b.className='quickTask'
        b.onclick=()=>onTask(clean(item[2]))
      }
      continue
    }
    list=null
    const heading=line.match(/^(#{1,6})\s+(.+)$/)
    if(heading)inline(add(host,'h'+Math.min(5,heading[1].length+2)),heading[2])
    else if(/^---+$/.test(line))add(host,'hr')
    else if(line.startsWith('```')){
      const block=[]
      while(++i<lines.length&&!lines[i].trim().startsWith('```'))block.push(lines[i])
      add(host,'pre',block.join('\n'))
    }else if(line.includes('|')&&lines[i+1]?.includes('|')&&cells(lines[i+1]).every(c=>/^:?-{2,}:?$/.test(c))){
      const wrap=add(host,'div')
      wrap.className='tableWrap'
      const table=add(wrap,'table')
      const row=(items,tag)=>{
        const tr=add(table,'tr')
        for(const c of items)inline(add(tr,tag),c)
      }
      row(cells(line),'th')
      i++
      while(lines[i+1]?.includes('|')&&lines[i+1].trim())row(cells(lines[++i]),'td')
    }else inline(add(host,'p'),line)
  }
}

const el=id=>document.getElementById(id)
function printBody(title,content){
  const output=el('paper')
  output.replaceChildren()
  add(output,'small','MyJarvis  /  '+new Date().toLocaleString())
  add(output,'h2',title)
  output.append(content.cloneNode(true))
  output.querySelectorAll('button').forEach(b=>b.remove())
  document.body.classList.add('printing')
  try{window.print()}finally{document.body.classList.remove('printing');output.replaceChildren()}
}
function button(host,text,handler){
  const b=add(host,'button',text)
  b.type='button'
  b.onclick=handler
  return b
}
export function reader(t,save){
  function task(source,value=''){
    const dlg=el('taskDialog')
    el('taskTitle').textContent=t('Criar missão local','Create local mission')
    el('taskHelp').textContent=source+' · '+t('Edite a recomendação. Salvar não executa agentes.','Edit the recommendation. Saving does not start agents.')
    const area=el('taskDraft')
    area.value=value.slice(0,500)
    area.placeholder=t('Descreva uma ação e como validá-la','Describe an action and how to check it')
    el('taskCancel').textContent=t('Cancelar','Cancel')
    el('taskCancel').onclick=()=>dlg.close()
    const submit=el('taskSave')
    submit.textContent=t('Salvar missão','Save mission')
    submit.onclick=async()=>{
      if(!area.value.trim()){area.focus();return}
      submit.disabled=true
      try{
        if(await save('add',{text:area.value.trim(),note:false}))dlg.close()
        else el('taskHelp').textContent=t('Falha ao salvar. Tente novamente.','Save failed. Try again.')
      }finally{submit.disabled=false}
    }
    dlg.showModal()
    area.focus()
  }
  function open(title,content){
    const dialog=el('viewer')
    el('viewerTitle').textContent=title
    el('viewerBody').replaceChildren(content)
    el('viewerClose').textContent=t('Fechar','Close')
    el('viewerClose').onclick=()=>dialog.close()
    el('viewerPrint').textContent=t('Imprimir / PDF','Print / PDF')
    el('viewerPrint').onclick=()=>printBody(title,content)
    dialog.showModal()
    dialog.scrollTop=0
  }
  function response(host,title,text){
    const tools=add(host,'div')
    tools.className='row responseTools'
    const body=add(host,'div')
    body.className='answer'
    const render=target=>markdown(target,text,value=>task(title,value),t('+ Missão','+ Mission'))
    render(body)
    const copy=button(tools,t('Copiar','Copy'),async()=>{
      try{
        await navigator.clipboard.writeText(text)
        copy.textContent=t('Copiado','Copied')
      }catch{
        const range=document.createRange()
        range.selectNodeContents(body)
        const selection=getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
        copy.textContent='⌘ C'
      }
      setTimeout(()=>{copy.textContent=t('Copiar','Copy')},2100)
    })
    button(tools,t('Tela cheia','Full screen'),()=>{
      const full=document.createElement('div')
      render(full)
      open(title,full)
    })
    button(tools,'PDF',()=>printBody(title,body))
    button(tools,t('+ Missão','+ Mission'),()=>{
      const selection=getSelection()
      const selected=body.contains(selection?.anchorNode)?selection.toString():''
      const first=text.split('\n').find(s=>/^\s*[-*] \[ \]/.test(s))
      task(title,clean(selected||first?.replace(/^\s*[-*] \[ \]\s*/,'')||''))
    })
  }
  function report(rows){
    const body=document.createElement('div')
    const names={qwen:'Qwen3',codex:'Codex',claude:'Claude Code'}
    add(body,'p',t('Histórico de todas as missões neste Mac. Médias apenas de execuções concluídas. Tokens informados pelos agentes não medem custo nem saldo.','All-time mission history on this Mac. Averages use completed runs. Reported tokens do not measure cost or balance.'))
    for(const r of rows){
      const card=add(body,'section')
      card.className='reportProject'
      add(card,'h3',r.project)
      const info=[r.pending+t(' pendentes',' pending'),r.indexed+'/'+r.expected+t(' repositórios',' repositories'),
        r.indexed?r.prs+' PRs':t('Sem índice','Not indexed')]
      if(r.oldest)info.push(t('Consulta mais antiga ','Oldest snapshot ')+new Date(r.oldest).toLocaleString())
      add(card,'p',info.join('  ·  '))
      if(r.usage.length){
        const wrap=add(card,'div')
        wrap.className='tableWrap'
        const table=add(wrap,'table')
        const h=add(table,'tr')
        for(const label of [t('Agente','Agent'),t('Concluídas / total','Done / total'),t('Falhas','Failed'),t('Tempo médio','Mean time'),'Tokens',t('Com medição','Measured')])add(h,'th',label)
        for(const a of r.usage){
          const tr=add(table,'tr')
          for(const value of [names[a.agent],a.completed+'/'+a.attempts,a.failed,a.avgMs===null?'—':(a.avgMs/1000).toFixed(1)+' s',a.tokens?.toLocaleString()||'—',a.measured+'/'+a.attempts])add(tr,'td',value)
        }
      }
      const m=r.latest
      if(m){
        add(card,'h4',t('Último consenso','Latest consensus')+' #'+m.id+' · '+names[m.agent]+' · '+new Date(m.created).toLocaleString()+' · '+(m.accepted?t('Aprovado','Approved'):t('Em revisão','In review')))
        markdown(add(card,'div'),m.answer)
      }else add(card,'small',t('Nenhum consenso concluído.','No completed consensus.'))
    }
    open(t('Relatório executivo · 4 projetos','Executive report · 4 projects'),body)
  }
  return {response,report}
}
