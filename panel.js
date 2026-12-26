export function mount({node,t,headers,view}){
  const $=s=>document.querySelector(s)
  const titles={qwen:'Qwen3 8B',codex:'Codex',claude:'Claude Code'}
  const vendors={qwen:'Ollama',codex:'OpenAI',claude:'Anthropic'}
  let project,lang,health={},draft,before,back=[],last='',seq=0
  const words=()=>({
    source:t('São necessárias duas respostas completas da mesma missão.','Two complete responses from one mission are required.'),
    pending:t('Aguarde a conclusão da missão.','Wait for the mission to finish.'),
    patch:t('Erro ao ler o diff. Verifique o GitHub e tente novamente.','Could not read the diff. Check GitHub and retry.'),
    noPatch:t('Nenhum trecho compatível neste PR.','No eligible changes in this PR.'),
    outdated:t('O PR mudou. Atualize o GitHub.','PR changed. Refresh GitHub.'),
    ready:t('Disponível','Available'),login:t('Verifique o login','Check login'),
    offline:t('Indisponível','Offline'),missing:t('CLI ausente','CLI missing'),
    model:t('Instale qwen3:8b','Install qwen3:8b'),checking:t('Verificando…','Checking…'),
    queued:t('Na fila','Queued'),running:t('Em execução','Running'),done:t('Concluída','Done'),
    failed:t('Falhou','Failed'),interrupted:t('Interrompida','Interrupted'),partial:t('Incompleta','Partial'),
    cancelled:t('Cancelada','Cancelled'),timeout:t('Tempo esgotado','Timed out'),
    cli:t('Verifique a versão, o login e os limites da CLI.','Check CLI version, login and limits.'),
    snapshot:t('Atualize o GitHub ou desmarque as amostras.','Refresh GitHub or uncheck excerpts.'),
    full:t('Fila cheia. Aguarde uma execução terminar.','Queue full. Wait for a run to finish.'),
    expired:t('Prévia expirada. Revise novamente.','Preview expired. Review again.'),
    invalid:t('Atualize o painel e tente novamente.','Refresh the page and retry.')
  })
  async function api(action,params={}){
    const r=await fetch('/missions',{method:'POST',headers,body:JSON.stringify({action,project,...params})})
    const result=await r.json()
    if(!r.ok)throw Error(result.error||'invalid')
    return result
  }
  function showError(e){$('#agentError').textContent=words()[e.message]||words().invalid;$('#agentError').scrollIntoView({block:'center'})}
  function indicators(){
    for(const name of Object.keys(titles)){
      const h=health[name]||{state:'checking'}
      const el=$('#status-'+name)
      el.dataset.state=h.state
      el.textContent=[words()[h.state],name==='qwen'?t('Local','Local'):h.version].filter(Boolean).join(' · ')
    }
  }
  async function check(){
    $('#checkAgents').disabled=true
    try{
      const res=await fetch('/agents',{headers})
      if(!res.ok)throw Error()
      health=await res.json()
    }catch{health=Object.fromEntries(Object.keys(titles).map(n=>[n,{state:'offline'}]))}
    finally{indicators();$('#checkAgents').disabled=false}
  }
  $('#checkAgents').onclick=check
  function clocks(){
    for(const clock of document.querySelectorAll('[data-started]')){
      clock.textContent=Math.max(0,Math.floor((Date.now()-Number(clock.dataset.started))/1000))+' s'
    }
  }
  setInterval(clocks,1000)
  function controls(d,m){
    if(m.runs.some(r=>['queued','running'].includes(r.state)))return
    const count=m.runs.filter(r=>r.state==='done'&&r.answer).length
    const reviewing=m.kind==='consensus'
    if(m.kind==='review'||count<(reviewing?1:2))return
    const bar=node('div','',d)
    bar.className='synthesis'
    node('b',reviewing?t('Revisão independente','Independent review'):t('Consenso executivo','Executive consensus'),bar)
    node('small',reviewing?t('Confira a síntese com outro agente.','Check this synthesis with a second agent.'):
      count+'/'+m.runs.length+t(' respostas completas · requer aprovação antes do envio',' complete answers · approval before sending'),bar)
    const actions=node('div','',bar)
    actions.className='row'
    const agent=node('select','',actions)
    agent.ariaLabel=t('Agente responsável','Reviewing agent')
    for(const key of ['codex','claude','qwen']){
      if(reviewing&&m.runs[0].agent===key)continue
      agent.add(new Option(titles[key],key))
    }
    const label=node('label','',actions)
    const fresh=node('input','',label)
    fresh.type='checkbox'
    label.append(t(' Incluir índice atual do GitHub',' Include current GitHub index'))
    const make=node('button',reviewing?t('Solicitar revisão','Request review'):t('Gerar consenso','Generate consensus'),actions)
    make.className='primary'
    make.onclick=()=>preview({sourceId:m.id,agents:[agent.value],sources:fresh.checked,en:lang},make)
    if(reviewing){
      const accept=node('button',m.accepted?t('Retirar aprovação','Withdraw approval'):t('Aprovar plano','Approve plan'),actions)
      if(m.accepted)node('small',t('Aprovado em ','Approved ')+new Date(m.accepted).toLocaleString(),bar)
      accept.onclick=async()=>{
        if(!m.accepted&&!confirm(t('Registrar aprovação local do plano? Isto não executa tarefas, merges ou publicações.','Record local plan approval? No tasks, merges or releases will run.')))return
        accept.disabled=true
        try{await api('accept',{id:m.id,accepted:!m.accepted});await refresh()}catch(e){showError(e);accept.disabled=false}
      }
    }
  }
  function display({rows,total}){
    $('#queueCount').textContent=total+t(' ativas no Mac',' active on Mac')
    const signature=JSON.stringify(rows)
    if(last===signature)return
    last=signature
    const list=$('#jobs')
    const opened=new Set([...list.querySelectorAll('details[open]')].map(e=>e.id))
    list.replaceChildren()
    if(!rows.length)node('small',t('Nenhuma execução nesta página.','No runs on this page.'),list)
    for(const m of rows){
      const d=node('details','',list)
      d.className='mission'
      d.id='m'+m.id
      d.open=opened.has(d.id)||m.runs.some(r=>r.state==='running')||
        (m===rows[0]&&!opened.size&&(m.kind||m.runs.filter(r=>r.state==='done').length>1))
      const summary=node('summary','#'+m.id+'  '+m.task.slice(0,105)+(m.task.length>105?'…':''),d)
      node('small',[new Date(m.created).toLocaleString(),m.priority?t('Alta','High'):'Normal',
        ...m.runs.map(r=>titles[r.agent]+' · '+words()[r.state])].join('   /   '),summary)
      if(!m.kind)controls(d,m)
      const panel=node('div','',d)
      panel.className='responses'
      for(const r of m.runs){
        const card=node('div','',panel)
        const h=node('div','',card)
        h.className='row'
        node('b',titles[r.agent],h)
        node('small',words()[r.state],h).dataset.state=r.state
        if(r.state==='queued'||r.state==='running'){
          const stop=node('button',t('Cancelar','Cancel'),h)
          stop.onclick=async()=>{
            stop.disabled=true
            try{await api('cancel',{id:r.id});await refresh()}catch(e){showError(e);stop.disabled=false}
          }
        }
        if(r.started&&r.ended)node('small',((r.ended-r.started)/1000).toFixed(1)+' s'+(r.tokens?' · '+r.tokens+' tokens':''),card)
        if(r.started&&!r.ended)node('small','',h).dataset.started=r.started
        if(r.answer)view.response(card,project+' · #'+m.id+' · '+titles[r.agent],r.answer)
        if(r.error&&r.state==='failed')node('p',words()[r.error]||words().invalid,card)
      }
      if(m.kind)controls(d,m)
      const details=node('details','',d)
      details.id='p'+m.id
      details.open=opened.has(details.id)
      node('summary',t('Texto autorizado','Approved prompt'),details)
      node('pre',m.prompt,details)
    }
    clocks()
    $('#newer').disabled=!back.length
    $('#older').disabled=rows.length<10
    $('#older').onclick=()=>{back.push(before);before=rows.at(-1).id;refresh()}
  }
  $('#newer').onclick=()=>{before=back.pop();refresh()}
  async function refresh(){
    const index=++seq
    try{
      const result=await api('history',{before})
      if(index===seq)display(result)
    }catch{if(index===seq)$('#queueCount').textContent=words().offline}
  }
  function resetPage(){before=undefined;back=[];last='';$('#jobs').replaceChildren();refresh()}
  $('#review').onclick=async()=>{
    const task=$('#missionText').value.trim()
    const agents=[...document.querySelectorAll('#targets input:checked')].map(el=>el.value)
    $('#agentError').textContent=''
    if(!task||!agents.length){
      $('#agentError').textContent=t('Selecione um agente e descreva a missão.','Choose an agent and describe the mission.')
      return
    }
    const patch=$('#attach').checked&&$('#patch').value?JSON.parse($('#patch').value):undefined
    await preview({task,agents,en:lang,sources:$('#attach').checked,priority:Number($('#priority').value),patch},$('#review'))
  }
  async function preview(params,button){
    const original=button.textContent
    button.disabled=true
    button.textContent=t('Preparando…','Preparing…')
    $('#agentError').textContent=''
    try{
      const next=await api('preview',params)
      const agents=next.agents
      if(next.project!==project)return
      draft=next
      const external=agents.filter(a=>a!=='qwen')
      $('#dest').textContent=[project,...agents.map(n=>titles[n]+' · '+vendors[n])].join('  /  ')
      $('#previewText').textContent=next.prompt
      $('#warning').textContent=(next.kind?t('Inclui respostas anteriores e a entrada original, possivelmente abreviadas. ','Includes previous answers and original input, possibly shortened. '):'')+t('Confira dados privados. A prévia expira em 5 minutos.','Check for private data. Preview expires in 5 minutes.')
      $('#consent').checked=false
      $('#consentRow').hidden=!external.length
      $('#consentText').textContent=t('Autorizo o envio deste texto a ','I authorize sending this text to ')+external.map(n=>vendors[n]).join(' + ')+t('. Pode consumir minha cota.','. This may use my quota.')
      $('#confirm').disabled=!!external.length
      $('#confirm').textContent=external.length?t('Autorizar e enfileirar','Approve and queue'):t('Executar no Mac','Run on Mac')
      $('#preview').showModal()
      $('#previewText').scrollTop=0
    }catch(e){showError(e)}finally{button.disabled=false;button.textContent=original}
  }
  $('#consent').onchange=()=>{$('#confirm').disabled=!$('#consent').checked}
  $('#dismiss').onclick=()=>$('#preview').close()
  $('#confirm').onclick=async()=>{
    if(!draft||draft.project!==project)return
    const {token,kind}=draft
    draft=null
    $('#confirm').disabled=true
    try{
      await api('approve',{token,external:$('#consent').checked})
      if(!kind)$('#missionText').value=''
      resetPage()
      $('#historyTitle').scrollIntoView({block:'center'})
    }catch(e){showError(e)}finally{$('#preview').close()}
  }
  $('#attach').onchange=()=>{$('#patch').hidden=!$('#attach').checked}
  $('#report').onclick=async()=>{
    try{
      const r=await fetch('/report',{headers})
      if(!r.ok)throw Error()
      view.report(await r.json())
    }catch(e){showError(e)}
  }
  check()
  setInterval(()=>{if(!document.hidden)refresh()},3500)
  setInterval(()=>{if(!document.hidden)check()},120000)
  return (p,en,rows)=>{
    const selected=project===p?$('#patch').value:''
    $('#patch').replaceChildren(new Option(t('Sem diff · somente índice','No diff · index only'),''))
    for(const row of rows)for(const item of row.items.filter(x=>x.type==='PR'&&x.oid)){
      const value=JSON.stringify({repo:row.repo,number:item.number})
      $('#patch').add(new Option('Diff · '+row.repo+' #'+item.number+' · '+item.title,value,false,value===selected))
    }
    $('#patch').hidden=project!==p||!$('#attach').checked
    $('#patch').ariaLabel=t('Amostra de alterações de um PR','Sample changes from one PR')
    $('#report').textContent=t('Relatório executivo','Executive report')
    if(project===p&&lang===en)return
    if(project!==p){
      $('#missionText').value=''
      $('#attach').checked=false
      for(const el of document.querySelectorAll('#targets input'))el.checked=el.value==='qwen'
    }
    project=p;lang=en
    $('#agentError').textContent=''
    $('#agentHeading').textContent=t('Central de agentes','Agent center')
    $('#checkAgents').textContent=t('Verificar conexão','Check status')
    $('#access').textContent=t('Somente leitura · Selecione vários para comparar.','Read-only · Select multiple to compare.')
    $('#missionText').placeholder=t('O que deseja revisar em ','What should we review in ')+p+'?'
    $('#missionText').ariaLabel=$('#missionText').placeholder
    $('#attachLabel').textContent=t('Incluir amostras do GitHub','Include GitHub excerpts')
    $('#priority').ariaLabel=t('Prioridade','Priority')
    $('#priority').options[1].text=t('Alta prioridade','High priority')
    $('#review').textContent=t('Revisar missão →','Review mission →')
    $('#historyTitle').textContent=t('Fila e histórico','Queue and history')
    $('#older').textContent=t('Anteriores','Older')
    $('#newer').textContent=t('Recentes','Newer')
    $('#reviewTitle').textContent=t('Confira o texto antes de executar','Check the prompt before running')
    $('#dismiss').textContent=t('Voltar','Back')
    $('#warning').textContent=t('Confira dados privados. A prévia expira em 5 minutos.','Check for private data. Preview expires in 5 minutes.')
    indicators()
    resetPage()
  }
}
