import {guided} from './flow.js'

export function studio(host,{a,version,en,preview,t,node,headers}){
  const pilot=a.project==='Revline'&&a.repo==='revline'&&version==='172'
  const title=node('div','',host)
  title.className='row'
  node('b',t('Central de Desenvolvimento','Development center'),title)
  node('small',pilot?t('Piloto · 172','Pilot · 172'):t('Revisão guiada','Guided review'),title)
  const progress=node('div','',host)
  progress.className='pipeline'
  const summary=node('details','',host)
  const overview=node('div','',host)
  const source=node('div','',host)
  const actions=node('div','',host)
  actions.className='row'
  const result=node('div','',host)
  const message=node('p','',host)
  message.role='status'
  const labels={qwen:'Qwen',codex:'Codex',claude:'Claude'}
  const errors={
    postgres:t('Instale o PostgreSQL local com brew install postgresql@17 e tente novamente. Não inicie o serviço.','Install locally with brew install postgresql@17 and retry. Do not start a service.'),
    scope:t('Use a auditoria mais recente. O piloto exige a base revisada 0cf91899 e a 172 legível.','Use the latest audit. The pilot requires reviewed base 0cf91899 and a readable 172.'),
    stale:t('Base alterada ou expirada. Atualize o GitHub e a auditoria. Uma base nova exige nova revisão do piloto.','Base changed or expired. Refresh GitHub and the audit. A new base requires a fresh pilot review.'),
    approval:t('Autorização expirada ou decisão alterada. Repita os testes.','Approval expired or decision changed. Repeat the tests.'),
    github:t('Confira gh auth status e o GitHub. Uma tentativa de publicação pode ter criado o branch ou PR.','Check gh auth status and GitHub. A publication attempt may have created the branch or PR.'),
    shutdown:t('Confira se o PostgreSQL temporário encerrou. O diretório foi mantido por precaução.','Check the temporary PostgreSQL process. Its folder was retained as a precaution.'),
    busy:t('Já existe uma operação em curso.','Another operation is running.'),
    branch:t('O branch existente é diferente. Nenhum conteúdo foi sobrescrito.','Existing branch differs. Nothing was overwritten.'),
    closed:t('Há um PR anterior encerrado. Confira o GitHub.','A previous PR is closed. Check GitHub.'),
    path:t('Verifique se a versão 192 está livre e se o índice está completo.','Check version 192 availability and tree completeness.'),
    baseline:t('O teste original não reproduziu a recusa.','Could not reproduce the original issue.'),
    parallel:t('Falha no teste de concorrência.','Concurrency check failed.'),
    roles:t('Verifique os papéis no banco de teste.','Check roles in the test instance.')
  }
  let patch,runs=[],signature='',working=false,receipt,url
  const ref={auditId:a.id,version}
  function filePreview(){
    source.replaceChildren()
    const d=node('details','',source)
    node('summary',t('Conferir os dois arquivos e o texto do PR','Inspect both files and the PR text'),d)
    node('p','M4MUT399/revline · '+patch.branch+' → main @ '+patch.base.slice(0,8),d)
    node('pre',patch.title+'\n\n'+patch.body,d)
    for(const f of patch.files){
      node('b',f.path,d)
      node('pre',f.content,d)
    }
    node('small','SHA-256 · '+patch.digest,d)
    node('p',t('A proposta requer a estrutura da 172. A Central nunca aplica migrações no Supabase.','The proposal requires the 172 schema. This center never applies migrations to Supabase.'),source)
  }
  function button(label,click){
    const b=node('button',label,actions)
    b.className='primary'
    b.onclick=()=>click(b)
    b.disabled=working
    return b
  }
  async function request(action){
    if(working)return
    working=true
    message.textContent=action==='test'?t('Criando banco descartável e testando…','Testing in a disposable database…'):t('Consultando GitHub…','Contacting GitHub…')
    draw()
    try{
      const r=await fetch('/development',{method:'POST',headers,body:JSON.stringify({...ref,project:a.project,
        action,digest:patch?.digest,token:receipt?.token,approveDraft:action==='publish'})})
      const data=await r.json()
      if(!r.ok)throw Error(data.error)
      message.textContent=''
      if(action==='prepare'){patch=data;filePreview()}
      if(action==='test')receipt=data
      if(action==='publish')url=data.url
    }catch(e){
      receipt=null
      message.textContent=errors[e.message]||t('Etapa interrompida. Confira o caso e o ambiente de teste.','Step stopped. Check the case and local test environment.')
    }finally{working=false;draw()}
  }
  function draw(){
    const flow=guided(runs,patch)
    progress.replaceChildren()
    summary.replaceChildren()
    actions.replaceChildren()
    result.replaceChildren()
    overview.replaceChildren()
    summary.hidden=!flow.steps.length
    node('summary',t('Síntese local · trechos dos pareceres','Local summary · review excerpts'),summary)
    Object.entries(labels).forEach(([key,name],i)=>{
      const r=runs.find(run=>run.mission===flow.steps[i])
      const tag=node('span',name+(r?' ✓ #'+r.mission:''),progress)
      if(r){
        tag.className='complete'
        node('b',name+' · #'+r.mission,summary)
        node('pre',r.answer.length>900?r.answer.slice(0,900)+'…':r.answer,summary)
      }else if(flow.next===key)tag.className='current'
    })
    if(url){
      const link=node('a',t('Abrir PR no GitHub ↗','View PR on GitHub ↗'),result)
      link.href=url;link.target='_blank';link.rel='noopener'
      return
    }
    if(flow.busy){
      node('p',t('Aguardando a fila desta migração.','Waiting for this migration’s queue.'),overview)
      return
    }
    if(pilot&&!patch){
      node('p',t('A proposta 192 preserva a 172. Reutilize a análise do Qwen e peça nova revisão dos arquivos ao Codex e ao Claude.','Proposal 192 preserves 172. Reuse the Qwen assessment and have Codex and Claude review the files again.'),overview)
      button(t('Preparar proposta 192','Prepare proposal 192'),()=>request('prepare'))
      return
    }
    if(flow.next){
      const prior=flow.steps.at(-1)
      const description=patch?t('A prévia reúne a fonte original e, nas revisões externas, os arquivos propostos.','The preview includes the source and, for external reviews, the proposed files.'):
        t('Usa o resumo da auditoria. Para anexar um arquivo, use a revisão manual abaixo.','Uses the audit summary. Use manual review below to attach files.')
      node('p',description+(prior?t(' Inclui a resposta #',' Includes answer #')+prior+'.':''),overview)
      button(t('Ver prévia · ','Preview · ')+labels[flow.next],b=>preview({
        diagnosis:{...ref,prior,pilot:patch?.digest},agents:[flow.next],en
      },b))
      return
    }
    node('p',t('Pareceres reunidos. Confira as ressalvas nos textos completos antes de decidir.','Reviews collected. Check the full answers for reservations before deciding.'),overview)
    if(!patch)return
    if(!receipt){
      node('small',t('PostgreSQL temporário no Mac, sem rede. Compara o comportamento antes e depois e testa oito chamadas paralelas.','Temporary offline PostgreSQL on your Mac. Checks before and after and eight parallel calls.'),overview)
      button(t('Executar testes isolados','Run isolated tests'),()=>request('test'))
      return
    }
    node('p',t('Testes locais passaram. Recusa reproduzida e corrigida, permissões verificadas, 3 chamadas aceitas e 5 recusadas.','Local tests passed. Reproduced and fixed the refusal, verified grants, 3 calls accepted and 5 refused.'),overview)
    const label=node('label','',actions)
    const approve=node('input','',label)
    approve.type='checkbox'
    label.append(t(' Conferi os pareceres e os dois arquivos. Autorizo criar o branch e o PR em rascunho no Revline.',' I checked the reviews and both files. I authorize creating the Revline branch and draft PR.'))
    const send=button(t('Criar PR em rascunho','Create draft PR'),()=>{
      if(approve.checked&&confirm(t('Criar branch e PR no GitHub? Não haverá merge nem deploy pelo MyJarvis.','Create a GitHub branch and PR? MyJarvis will not merge or deploy.')))request('publish')
    })
    send.disabled=true
    approve.onchange=()=>{send.disabled=working||!approve.checked}
    node('small',t('Testes válidos até ','Tests valid until ')+new Date(receipt.expires).toLocaleTimeString(),result)
    const retry=node('button',t('Repetir testes','Repeat tests'),result)
    retry.disabled=working;retry.onclick=()=>{receipt=null;request('test')}
  }
  return data=>{
    const next=JSON.stringify([data.runs.map(r=>[r.mission,r.state]),data.decision.revision])
    if(next===signature)return
    signature=next
    runs=data.runs
    receipt=null
    draw()
  }
}
