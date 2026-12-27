const by=id=>document.getElementById(id)
const stamp=ms=>new Date(ms).toLocaleString()
export function healthLabel(r,t){
  if(!r)return ''
  if(r.invalid)return t('Confira services.json','Check services.json')
  if(r.indexed<r.total||r.partial)return t('GitHub parcial','Partial GitHub')
  if(!r.oldest||Date.now()-r.oldest>86400000)return t('Atualize o GitHub','Refresh GitHub')
  if(!r.configured)return t('Sem Supabase','No Supabase')
  const a=r.audit
  if(!a)return t('Sem auditoria','No audit')
  if(!a.current||Date.now()-a.at>86400000)return t('Atualize a auditoria','Refresh audit')
  if(a.stats.different||a.changed)return t('Revisar mudanças','Review changes')
  if(a.filesOnly+a.historyOnly)return (a.filesOnly+a.historyOnly)+t(' versões a conferir',' versions to check')
  return a.partial?t('Auditoria parcial','Partial audit'):t('Comparação atual','Current comparison')
}
export function audits(node,t,headers,board){
  let project,language,seq=0,selected,overview=[],revision
  const button=by('auditRun'),notice=by('auditNotice'),output=by('auditOutput')
  const reset=()=>{by('useAudit').checked=false}
  function badges(){
    document.querySelectorAll('nav button').forEach((b,i)=>{
      const status=overview[i]
      if(!status)return
      const tag=b.querySelector('.dbState')||node('small','',b)
      tag.className='dbState'+(status.audit&&(status.audit.stats.different||status.audit.changed)?' check':'')
      tag.textContent=healthLabel(status,t)
    })
  }
  function render(history,id){
    output.replaceChildren()
    reset()
    selected=history.find(x=>x.id===id)||history[0]
    board.show(selected,language)
    by('shareAudit').hidden=!selected
    by('auditStamp').textContent=''
    const current=overview.find(x=>x.project===project)
    if(!selected){
      node('p',current?.configured?t('Atualize o GitHub e execute a primeira auditoria.','Refresh GitHub and run your first audit.'):
        t('Conecte o Supabase pelo Terminal com node connect.mjs.','Connect Supabase using node connect.mjs in Terminal.'),output)
      return
    }
    const a=selected,s=a.stats
    by('auditLabel').textContent=t('Incluir resumo da auditoria #','Include audit summary #')+a.id
    by('auditStamp').textContent=a.repo+' @ '+a.sha.slice(0,8)
    const head=node('div','',output)
    head.className='row'
    const select=node('select','',head)
    select.ariaLabel=t('Histórico de auditorias','Audit history')
    for(const h of history)select.add(new Option('#'+h.id+' · '+stamp(h.at),h.id,false,h.id===a.id))
    select.onchange=()=>render(history,+select.value)
    node('small',t('GitHub coletado em ','GitHub snapshot ')+stamp(a.indexedAt),head)
    if(a.id!==history[0].id||!current.audit?.current||Date.now()-a.at>86400000||Date.now()-a.indexedAt>86400000)
      node('p',t('Resultado histórico. Atualize o GitHub e rode uma nova auditoria antes de decidir.','Historical result. Refresh GitHub and run a new audit before making decisions.'),output).className='caution'
    const counts=node('div','',output)
    counts.className='metrics'
    for(const [value,label] of [[s.same,t('Corpos iguais','Matching bodies')],[s.different,t('Diferentes','Different')],[s.unknown,t('Sem confirmação','Unconfirmed')],[a.filesOnly.length,t('Só no GitHub','GitHub only')],[a.historyOnly.length,t('Só no histórico','History only')]]){
      const cell=node('div','',counts)
      node('strong',value,cell)
      node('small',label,cell)
    }
    const matches=a.files.filter(f=>!f.recorded&&f.methods.some(m=>m.state==='same'))
    if(matches.length)node('p',t('Sem registro, com pelo menos um corpo idêntico · ','Unrecorded, at least one body matches · ')+matches.map(f=>f.version).join(', '),output).className='caution'
    node('p',t('A igualdade do corpo não confirma a execução da migração inteira. Confira as demais alterações antes de decidir.','A matching body does not establish that a full migration ran. Check the other changes before deciding.'),output)
    const list=node('details','',output)
    node('summary',t('Comparar migrações e funções','Compare migrations and functions')+' · '+a.files.length+' SQL',list)
    node('p',t('Histórico · ','History · ')+a.recorded+t(' · ',' · ')+s.unread+t(' arquivos não lidos · ',' unread files · ')+s.skipped+t(' definições fora do formato · ',' unsupported definitions · ')+s.older+t(' definições anteriores',' earlier definitions'),list)
    node('p',t('Só no GitHub · ','GitHub only · ')+(a.filesOnly.join(', ')||'—'),list)
    node('p',t('Só no histórico · ','History only · ')+(a.historyOnly.join(', ')||'—'),list)
    node('small',t('Sem confirmação inclui funções não localizadas, assinaturas ambíguas e metadados indisponíveis. Diferenças podem ser apenas de formatação.','Unconfirmed includes missing functions, ambiguous signatures and inaccessible metadata. Differences may be formatting only.'),list)
    const search=node('input','',list)
    search.type='search'
    search.id='auditSearch'
    search.ariaLabel=search.placeholder=t('Filtrar por versão, arquivo ou função','Filter by version, file or function')
    const scroll=node('div','',list)
    scroll.className='tableWrap auditFiles'
    const labels={same:t('Igual','Match'),different:t('Diferente','Different'),unknown:t('Sem confirmação','Unconfirmed'),older:t('Anterior','Earlier')}
    function filter(){
      const q=search.value.toLowerCase().trim()
      scroll.replaceChildren()
      const table=node('table','',scroll)
      const h=node('tr','',table)
      for(const label of [t('Versão','Version'),t('Registro','History'),t('Corpo da função','Function body')])node('th',label,h)
      for(const file of a.files){
        if(q&&!file.path.toLowerCase().includes(q)&&!file.methods.some(m=>m.key.includes(q)))continue
        const tr=node('tr','',table)
        const cell=node('td','',tr)
        const url='https://github.com/M4MUT399/'+a.repo+'/blob/'+a.sha+'/'+file.path.split('/').map(encodeURIComponent).join('/')
        const link=node('a',file.version,cell)
        link.title=file.path;link.href=url;link.rel='noopener';link.target='_blank'
        node('td',file.recorded?t('Sim','Yes'):t('Ausente','Absent'),tr)
        const methods=node('td','',tr)
        for(const m of file.methods){
          const item=node('a',labels[m.state]+' · '+m.key+' · L'+m.line,methods)
          item.href=url+'#L'+m.line;item.target='_blank';item.rel='noopener'
          if(m.state!=='same')item.className='caution'
        }
        if(file.skipped)node('small',file.skipped+t(' fora do formato',' unsupported'),methods)
        if(!file.methods.length&&!file.skipped)node('small',file.unread?t('Arquivo não lido','File unread'):t('Sem corpo reconhecido','No recognized body'),methods)
      }
      if(table.rows.length===1)node('p',t('Nenhuma correspondência','No matches'),scroll)
    }
    search.oninput=filter
    list.ontoggle=()=>{if(list.open&&!scroll.firstChild)filter()}
    const access=node('details','',output)
    node('summary',t('Políticas e permissões · public','Policies and permissions · public'),access)
    if(!a.access){node('p',t('Metadados indisponíveis.','Metadata unavailable.'),access);return}
    node('p',a.since?t('Variação desde ','Change since ')+stamp(a.since):t('Primeiro registro disponível.','First available reading.'),access)
    const wrap=node('div','',access)
    wrap.className='tableWrap'
    const table=node('table','',wrap)
    const header=node('tr','',table)
    for(const label of [t('Medida','Measure'),t('Total','Count'),t('Variação','Change')])node('th',label,header)
    for(const [key,label] of Object.entries({tables:t('Tabelas','Tables'),rls:t('Tabelas com RLS','Tables with RLS'),policies:t('Políticas','Policies'),views:'Views',invoker:'Views · security_invoker=true',anon:'Grants · anon',authenticated:'Grants · authenticated',service:'Grants · service_role'})){
      const tr=node('tr','',table)
      const change=a.delta?.[key]
      for(const value of [label,a.access[key],change==null?'—':(change>0?'+':'')+change])node('td',value,tr)
    }
    node('small',t('Contagens de permissões diretas em tabelas e views. Mudanças que mantêm os totais e o acesso efetivo exigem revisão separada.','Counts of direct table and view grants. Same-count changes and effective access need separate review.'),access)
  }
  async function load(action){
    const ticket=++seq
    button.disabled=true
    notice.textContent=action==='run'?t('Comparando metadados e versões do GitHub…','Comparing metadata with GitHub…'):''
    try{
      const r=await fetch('/audit',{method:'POST',headers,body:JSON.stringify({project,action})})
      const data=await r.json()
      if(ticket!==seq)return
      if(!r.ok)throw Error(data.error)
      overview=data.overview
      badges()
      render(data.history)
      notice.textContent=''
    }catch(e){
      if(ticket!==seq)return
      const errors={config:t('Confira a conexão do Supabase com node connect.mjs.','Check Supabase settings with node connect.mjs.'),
        snapshot:t('Atualize o GitHub para carregar os arquivos do projeto.','Refresh GitHub to load project files.'),
        github:t('Não foi possível ler os arquivos SQL. Confira gh auth status.','Could not read SQL files. Check gh auth status.'),
        busy:t('Uma auditoria já está em execução.','An audit is already running.')}
      notice.textContent=errors[e.message]||t('Consulta indisponível. Confira a validade do token e as permissões de leitura.','Query unavailable. Check token validity and read permissions.')
      if(selected)notice.textContent+=t(' Exibindo a consulta anterior.',' Showing the previous result.')
    }finally{if(ticket===seq)button.disabled=false}
  }
  button.onclick=()=>load('run')
  return {reset,id:()=>by('useAudit').checked?selected?.id:undefined,update(p,en,rows){
    badges()
    const current=JSON.stringify(rows.map(r=>[r.repo,r.at,r.stale]))
    if(p===project&&en===language&&current===revision)return
    project=p;language=en;revision=current
    selected=null;reset();board.show(null)
    by('shareAudit').hidden=true
    output.replaceChildren()
    by('auditTitle').textContent=t('Auditoria do banco','Database audit')+' · '+p
    by('auditStamp').textContent=''
    by('auditHint').textContent=t('Consulta de leitura. O histórico fica neste Mac. A Central permite compartilhar apenas um resumo com sua autorização.','Read-only. History stays on this Mac. You can explicitly attach a summary in the agent center.')
    button.textContent=t('Executar auditoria','Run audit')
    load('history')
  }}
}
