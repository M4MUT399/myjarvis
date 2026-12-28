export function stagingPanel(node,t,headers){
  const host=document.getElementById('staging')
  const stamp=at=>new Date(at).toLocaleString(t('pt-BR','en-US'),{timeZone:'America/New_York',timeZoneName:'short'})
  const short=sha=>sha?.slice(0,8)||'—'
  const row=parent=>{const e=node('div','',parent);e.className='row';return e}
  function link(parent,repo,id,title){
    const a=node('a',title,parent)
    a.href='https://github.com/M4MUT399/'+repo+'/pull/'+id
    a.target='_blank';a.rel='noopener'
  }
  let project,lang,key,sequence=0,history=[],pr,loading='',error=''
  function paint(){
    const main=document.getElementById('stagePilot')
    if(!main||project!=='Revline')return
    main.replaceChildren()
    const latest=history[0]
    const current=pr?.ready&&latest?.head===pr.head&&latest?.base===pr.base&&latest?.suite===1
    const passed=current&&latest.result.ok&&!loading&&!error
    const states={open:t('Aberto','Open'),draft:t('Rascunho','Draft'),merged:t('Integrado','Merged'),closed:t('Fechado','Closed')}
    const ci={none:t('Sem checks no GitHub','No GitHub checks'),passed:t('Checks passaram','Checks passed'),failed:t('Checks falharam','Checks failed'),pending:t('Checks pendentes','Checks pending'),unknown:t('Checks indisponíveis','Checks unavailable')}
    const head=row(main)
    link(head,'revline',147,t('#147 · Cotas por minuto e dia','#147 · Minute and daily limits'))
    if(pr){
      node('small',states[pr.state]+' · '+short(pr.head)+' → main @ '+short(pr.main),head)
      node('small',ci[pr.ci],head).className='push'
    }
    const statuses=node('div','',main)
    statuses.className='stageGrid'
    for(const [label,detail] of [
      [t('Banco','Database'),'172 → 192'],
      [t('Concorrência','Concurrency'),t('3 aceitas · 5 recusadas','3 allowed · 5 denied')],
      ['Maps',t('Busca e recusa','Search and denial')],
      ['TTS',t('Voz, cache e recusa','Speech, cache and denial')],
      [t('Reversão','Rollback'),'192 → 172 → 192']]){
      const item=node('div','',statuses)
      item.className=passed?'verified':''
      node('b',(passed?'✓ ':'')+label,item)
      node('small',passed?detail:t('A verificar','Pending'),item)
    }
    const controls=row(main)
    const check=node('button',t('Conferir PR #147','Check PR #147'),controls)
    check.disabled=!!loading
    check.onclick=()=>load('inspect')
    const run=node('button',t('Executar homologação','Run local validation'),controls)
    run.className='primary'
    run.disabled=!!loading||!pr?.ready
    run.onclick=()=>load('run')
    if(pr)node('small',t('GitHub conferido em ','GitHub checked ')+stamp(pr.at),controls)
    const status=node('p','',main)
    status.role='status'
    const failures={
      postgres:t('Instale com brew install postgresql@17. Não inicie o serviço.','Install with brew install postgresql@17. Do not start the service.'),
      source:t('O conteúdo difere dos arquivos revisados.','Source differs from the reviewed files.'),
      github:t('Falha ao consultar o GitHub. Confira gh auth status.','GitHub unavailable. Check gh auth status.'),
      changed:t('O PR mudou durante o teste.','PR changed during validation.'),
      busy:t('Em execução em outra aba. Confira novamente em instantes.','Running in another tab. Check again shortly.'),
      shutdown:t('Não foi possível confirmar o encerramento do PostgreSQL local.','Local PostgreSQL shutdown unconfirmed.'),
      startup:t('PostgreSQL local não iniciou. Confira os binários.','Local PostgreSQL did not start. Check installed binaries.')
    }
    const failure=code=>failures[code]||t('Teste interrompido · ','Test stopped · ')+code
    if(loading)status.textContent=loading==='run'?t('Testando o PR em banco temporário…','Testing the PR in a temporary database…'):t('Consultando…','Checking…')
    else if(error)status.textContent=failure(error)
    else if(pr&&!pr.ready)status.textContent=t('Teste bloqueado. Confira o estado, os commits e os dois arquivos do PR.','Test blocked. Review PR state, commits and both files.')
    else if(latest&&!latest.result.ok)status.textContent=failure(latest.result.reason)
    else if(passed)status.textContent=t('Homologação local concluída em ','Local checks passed at ')+stamp(latest.ended)
    else status.textContent=pr?t('Arquivos conferidos. Pronto para o teste local.','Files verified. Ready for local testing.'):
      t('Confira o PR para validar a base e os dois arquivos antes do teste.','Check the PR to verify the base and both files before testing.')
    status.className=passed?'stagePass':''
    node('small',t('PostgreSQL local descartável. Google, ElevenLabs e armazenamento simulados. Sem escrita no GitHub ou no Supabase.','Disposable local PostgreSQL. Google, ElevenLabs and storage are simulated. No GitHub or Supabase writes.'),main)
    const release=node('details','',main)
    node('summary',t('Critérios de liberação · revisão humana pendente','Release criteria · human review pending'),release)
    const list=node('ul','',release)
    for(const line of [
      t('Confirmar o estado da 172 no destino. A 192 exige a tabela e a função originais.','Verify 172 in the target environment. The original table and function are required.'),
      t('Validar Maps e TTS em homologação no ambiente Deno, com custos simulados e monitoramento.','Validate Maps and TTS in Deno staging with simulated costs and monitoring.'),
      t('Revisar checks, permissões, ordem de aplicação e recuperação no destino. Obter aprovação antes de integrar.','Review checks, permissions, execution order and recovery on target. Obtain approval before merging.')
    ])node('li',line,list)
    if(history.length){
      const log=node('details','',main)
      node('summary',t('Histórico local · ','Local history · ')+history.length,log)
      for(const item of history){
        const line=row(log)
        node('small','#'+item.id+' · '+stamp(item.ended)+' · '+short(item.head),line)
        node('b',item.result.ok?t('Passou','Passed'):failure(item.result.reason),line)
      }
      const download=node('button',t('Baixar relatório','Export report'),log)
      download.onclick=()=>{
        const json=JSON.stringify({scope:'Revline #147 · local PostgreSQL, simulated providers, no release approval',pr,history},null,2)
        const a=document.createElement('a')
        a.download='revline-pr147-'+latest.id+'.json'
        a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}))
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
      }
    }
  }
  async function load(action){
    const ticket=++sequence
    loading=action;error=''
    paint()
    try{
      const r=await fetch('/staging',{method:'POST',headers,body:JSON.stringify({action,project})})
      const data=await r.json()
      if(ticket!==sequence)return
      if(!r.ok)throw Error(data.error||'github')
      history=data.history
      pr=data.pr
      if(data.busy)error='busy'
    }catch(e){
      if(ticket===sequence){pr=null;error=e.message==='busy'?'busy':'github'}
    }finally{if(ticket===sequence){loading='';paint()}}
  }
  return (p,en,rows,standalone=false)=>{
    const revision=JSON.stringify(rows.map(r=>[r.repo,r.at,r.stale]))
    if(project===p&&lang===en&&key===revision)return
    const switched=project!==p
    if(switched){sequence++;pr=null;history=[];loading='';error=''}
    project=p;lang=en;key=revision
    host.replaceChildren()
    const top=row(host)
    node('strong',t('Central de Homologação','Staging center'),top)
    node('small',project,top)
    if(p==='Revline'){
      node('div','',host).id='stagePilot'
      if(switched)load('history')
      else paint()
    }
    const pulls=rows.flatMap(r=>(r.items||[]).filter(x=>x.type==='PR').map(item=>({...item,repo:r.repo,stale:r.stale})))
    if(standalone)return
    if(!rows.length){
      node('p',t('Atualize o GitHub para listar os PRs do projeto.','Refresh GitHub to list project PRs.'),host)
      return
    }
    const other=node('details','',host)
    node('summary',t('PRs abertos no último índice · ','Open PRs in the latest index · ')+pulls.length,other)
    if(rows.some(r=>r.partial||r.stale||r.truncated||r.error))node('small',t('Índice parcial ou desatualizado.','Index partial or out of date.'),other)
    if(!pulls.length)node('p',t('Atualize o GitHub para conferir o índice.','Refresh GitHub to check the index.'),other)
    for(const item of pulls){
      const line=row(other)
      link(line,item.repo,item.number,item.repo+' #'+item.number+' · '+item.title)
      node('small',[item.draft?t('Rascunho','Draft'):t('Aberto','Open'),short(item.oid),item.stale?t('Desatualizado','Stale'):''].filter(Boolean).join(' · '),line)
    }
  }
}
