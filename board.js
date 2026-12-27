import {studio} from './studio.js'
import {findings} from './findings.js'

export function board(node,t,headers,preview,library){
  const host=document.getElementById('diagnosis')
  let timer,sequence=0,refresh
  function show(a,en){
    clearTimeout(timer)
    sequence++
    refresh=null
    host.replaceChildren()
    host.hidden=!a
    if(!a)return
    const items=findings(a)
    const states={open:t('Aberta','Open'),investigating:t('Em análise','In review'),validate:t('Validar em homologação','Validate in staging'),reviewed:t('Revisada','Reviewed')}
    const origins={file:t('Só no GitHub','GitHub only'),history:t('Só no histórico','History only'),both:t('GitHub e histórico','GitHub and history')}
    const roles={qwen:t('Qwen · Organizar evidências','Qwen · Organize evidence'),codex:t('Codex · Propor correção','Codex · Propose a fix'),claude:t('Claude · Revisar proposta','Claude · Review proposal')}
    const row=parent=>{const r=node('div','',parent);r.className='row';return r}
    const head=row(host)
    node('strong',t('Central de Diagnóstico e Correções','Diagnostics and fixes'),head)
    node('small',a.project+' · '+t('Auditoria #','Audit #')+a.id,head)
    if(!items.length){
      node('p',t('Nenhuma divergência de versão ou função encontrada na leitura disponível.','No version or function discrepancies in the available reading.'),host)
      return
    }
    const progress=node('small','',head)
    progress.className='push'
    node('p',t('P1 combina falta de registro com função diferente ou sem confirmação. P2 indica diferenças ou dúvidas em versões registradas. P3 pede conferir histórico ou leitura parcial.',
      'P1 combines missing history with differing or unconfirmed functions. P2 flags those findings in recorded versions. P3 flags history or incomplete coverage.'),host)
    const grid=node('div','',host)
    grid.className='board'
    const left=node('div','',grid),right=node('div','',grid)
    right.className='caseDetail'
    const search=node('input','',left)
    search.className='caseSearch';search.type='search'
    search.ariaLabel=search.placeholder=t('Versão, função ou prioridade','Version, function or priority')
    const list=node('div','',left)
    list.className='cases'
    let active,status=new Map(),dirty=false
    function renderList(){
      const pos=list.scrollTop
      list.replaceChildren()
      const term=search.value.trim().toLowerCase()
      const reviewed=items.filter(x=>status.get(x.version)==='reviewed').length
      progress.textContent=reviewed+' / '+items.length+t(' revisadas',' reviewed')
      for(const item of items){
        const v=item.version,state=states[status.get(v)||'open']
        if(term&&!('p'+item.priority+' '+v+' '+state+' '+origins[item.origin]).toLowerCase().includes(term)&&
          !a.files.some(f=>f.version===v&&(f.path.toLowerCase().includes(term)||f.methods.some(m=>m.key.includes(term)))))continue
        const b=node('button','',list)
        b.ariaPressed=String(item===active)
        if(item===active)b.className='active'
        node('b','P'+item.priority,b).dataset.level=item.priority
        b.append(t('Migração ','Migration ')+v)
        node('small',origins[item.origin]+' · '+state,b)
        b.onclick=()=>{
          if(item===active)return
          if(dirty&&!confirm(t('Descartar a edição não salva?','Discard unsaved changes?')))return
          select(item)
        }
      }
      if(!list.children.length)node('p',t('Sem resultados','No results'),list)
      list.scrollTop=pos
    }
    search.oninput=renderList
    function select(item){
      active=item
      dirty=false
      const ticket=++sequence
      clearTimeout(timer)
      renderList()
      right.replaceChildren()
      const {version,origin,different,unknown,same,unread,skipped}=item
      const title=row(right)
      node('b',t('Migração ','Migration ')+version,title).className='caseTitle'
      node('small',origins[origin],title)
      if(origin!=='history')node('p',[different+t(' diferentes',' different'),unknown+t(' sem confirmação',' unconfirmed'),same+t(' iguais',' matching'),
        skipped+t(' fora do formato',' unsupported'),unread+t(' não lidos',' unread')].join(' · '),right)
      const guide=item.topic==='usage'?t('Confira os limites de mapas e voz. Valide o banco e os dois serviços em homologação antes de publicar.','Check map and voice quotas. Validate the database and both services in staging before release.'):
        item.topic==='pro'?t('Compare o acesso PRO no app e no site para assinaturas ativas, vencidas e benefícios concedidos.','Compare app and website PRO access for active, expired and complimentary plans.'):
        origin==='history'?t('Confira outras branches, PRs e registros manuais desta versão.','Check other branches, PRs and manual records for this version.'):
        different||unknown?t('Confira substituições, mudanças de assinatura e remoções antes de propor uma alteração.','Check replacements, signature changes and removals before proposing changes.'):
        t('Confira os comandos e registros da versão completa antes de decidir.','Check the complete migration and records before deciding.')
      node('p',guide,right)
      if(origin!=='history'){
        const files=node('details','',right)
        node('summary',t('Arquivos e funções no GitHub','GitHub files and functions'),files)
        const labels={different:t('Diferente','Different'),unknown:t('Sem confirmação','Unconfirmed'),older:t('Anterior','Earlier'),same:t('Igual','Match')}
        for(const f of a.files.filter(f=>f.version===version)){
          const url='https://github.com/M4MUT399/'+a.repo+'/blob/'+a.sha+'/'+f.path.split('/').map(encodeURIComponent).join('/')
          function link(title,href){
            const l=node('a',title+' ↗',files)
            l.target='_blank';l.rel='noopener';l.href=href
          }
          link(f.path,url)
          for(const m of f.methods)link(labels[m.state]+' · '+m.key+' · L'+m.line,url+'#L'+m.line)
        }
      }
      const msg=node('p','',right)
      msg.role='status'
      const form=node('div','',right)
      form.className='group'
      const bar=row(form)
      node('b',t('Decisão local','Local decision'),bar)
      const selectState=node('select','',bar)
      selectState.ariaLabel=t('Andamento','Progress')
      for(const [key,label] of Object.entries(states))selectState.add(new Option(label,key))
      const note=node('textarea','',form)
      note.rows=2;note.maxLength=1200
      note.ariaLabel=note.placeholder=t('Próximo passo ou motivo da revisão. Fica neste Mac.','Next step or review reason. Stays on this Mac.')
      const submit=row(form)
      const save=node('button',t('Salvar decisão','Save decision'),submit)
      const saved=node('small','',submit)
      saved.textContent=t('Salvar não altera o banco nem publica código.','Saving does not change the database or publish code.')
      const priorNote=node('div','',form)
      const center=node('div','',right)
      center.className='group studio'
      const updateStudio=studio(center,{a,version,en,preview,t,node,headers})
      const agentBox=node('div','',right)
      agentBox.className='group'
      node('b',t('Revisão manual e histórico','Manual review and history'),agentBox)
      node('p',t('Cada etapa abre uma prévia com o resumo desta versão. Selecione o que deseja compartilhar.','Each step previews a summary of this version. Choose what to share.'),agentBox)
      const options=row(agentBox)
      const agent=node('select','',options)
      agent.ariaLabel=t('Etapa','Step')
      for(const [id,label] of Object.entries(roles))agent.add(new Option(label,id))
      const prior=node('select','',options)
      prior.ariaLabel=t('Resposta para incluir','Answer to include')
      const attach=row(agentBox)
      attach.style.marginTop='10px'
      const choose=node('button',t('Consultar fontes','Browse sources'),attach)
      let attachment
      choose.onclick=()=>library.browse(version,(choice,name)=>{
        attachment=choice
        include.checked=true
        chosen.textContent=name
      })
      const label=node('label','',attach)
      const include=node('input','',label)
      include.type='checkbox'
      label.append(t(' Incluir anexo selecionado',' Include selected attachment'))
      const make=node('button',t('Ver prévia →','Preview →'),attach)
      make.className='primary push'
      node('small',t('Para revisar código, inclua uma fonte. Confira a data e o commit na prévia.','Attach a source for code review. Check the date and commit in the preview.'),agentBox)
      const results=node('div','',agentBox)
      const chosen=node('small','',attach)
      const ref={auditId:a.id,version}
      make.onclick=()=>{
        const focus=include.checked?attachment:null
        if(include.checked&&!focus){msg.textContent=t('Selecione um anexo em Consultar fontes.','Choose an attachment in Browse sources.');return}
        preview({diagnosis:{...ref,prior:prior.value?Number(prior.value):undefined},agents:[agent.value],en,sources:!!focus,focus},make)
      }
      let revision,request=0,lastRuns,saving=false
      function disable(flag){save.disabled=selectState.disabled=note.disabled=flag}
      disable(true)
      note.oninput=selectState.onchange=()=>{dirty=true;saved.textContent=t('Edição não salva','Unsaved changes')}
      async function load(action='read'){
        if(saving)return
        saving=action==='save'
        const index=++request
        clearTimeout(timer)
        const params={action,project:a.project,...ref}
        if(action==='save'){
          disable(true)
          Object.assign(params,{state:selectState.value,note:note.value,revision})
        }
        try{
          const res=await fetch('/diagnosis',{method:'POST',headers,body:JSON.stringify(params)})
          const data=await res.json()
          if(ticket!==sequence||index!==request)return
          if(!res.ok)throw Error(data.error)
          if(revision===undefined||action==='save'){
            dirty=false
            revision=data.decision.revision
            selectState.value=data.decision.state
            note.value=data.decision.note
            if(revision)saved.textContent=t('Salva em ','Saved ')+new Date(data.decision.updated).toLocaleString()
            if(data.previous&&!priorNote.firstChild){
              const d=node('details','',priorNote)
              node('summary',t('Decisão anterior · #','Earlier decision · #')+data.previous.audit+' · '+states[data.previous.state],d)
              node('p',data.previous.note,d)
            }
            msg.textContent=''
          }
          updateStudio(data)
          status=new Map(data.states.map(s=>[s.version,s.state]))
          renderList()
          const signature=JSON.stringify(data.runs)
          if(lastRuns!==signature){
            lastRuns=signature
            const selected=prior.value
            prior.replaceChildren(new Option(t('Sem resposta anterior','No previous answer'),''))
            results.replaceChildren()
            for(const r of data.runs){
              const name='#'+r.mission+' · '+roles[r.agent].split(' · ')[0]
              if(r.state==='done'&&r.answer)prior.add(new Option(t('Incluir ','Include ')+name,r.mission,false,String(r.mission)===selected))
              const d=node('details','',results)
              const words={queued:'Na fila',running:'Em execução',done:'Concluída',failed:'Falhou',partial:'Incompleta',cancelled:'Cancelada',interrupted:'Interrompida'}
              node('summary',name+' · '+t(words[r.state],r.state)+(r.prior?t(' · usou #',' · used #')+r.prior:''),d)
              node('pre',r.answer||t('Consulte a fila abaixo.','See the queue below.'),d)
            }
          }
          if(data.runs.some(r=>['queued','running'].includes(r.state)))timer=setTimeout(()=>load(),3500)
        }catch(e){
          if(ticket!==sequence||index!==request)return
          msg.textContent=e.message==='conflict'?t('Outra aba salvou alterações. Copie sua nota e recarregue.','Another tab saved changes. Copy your note and reload.'):
            t('Não foi possível atualizar este caso. Recarregue o painel.','Could not update this case. Reload the dashboard.')
        }finally{
          saving=false
          if(ticket===sequence&&index===request&&revision!==undefined)disable(false)
        }
      }
      save.onclick=()=>{
        if(selectState.value==='reviewed'&&!note.value.trim()){
          msg.textContent=t('Registre o motivo da revisão.','Record the review reason.')
          note.focus();return
        }
        load('save')
      }
      refresh=()=>load()
      load()
    }
    select(items[0])
  }
  return {show,refresh:()=>refresh?.()}
}
