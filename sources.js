const $=id=>document.getElementById(id)
export function sources(node,t,headers){
  let project,rows=[],selected,focus,onChoose,seq=0,signature
  const dialog=$('sources')
  function reset(){
    focus=null
    $('focus').hidden=true
    $('focusName').textContent=''
  }
  function list(){
    const q=$('findSource').value.trim().toLowerCase()
    const host=$('sourceList')
    host.replaceChildren()
    let count=0
    for(const r of rows){
      const add=(label,params)=>{
        if(!label.toLowerCase().includes(q)||++count>60)return
        const b=node('button',label,host)
        b.onclick=()=>show({repo:r.repo,sha:r.sha,at:r.at,...params})
      }
      if(!r.merged||r.stale)continue
      for(const p of [...r.items,...r.merged].filter(p=>p.type==='PR')){
        const state=p.mergedAt?t('Integrado','Merged'):p.draft?t('Rascunho','Draft'):t('Aberto','Open')
        add(r.repo+' · #'+p.number+' · '+state+' · '+p.title,{number:p.number})
      }
      for(const {path} of r.index.readable||[])add(r.repo+'/'+path,{path})
    }
    node('p',count?Math.min(60,count)+' / '+count:t('Sem resultados. Atualize o GitHub ou mude a busca.','No matches. Refresh GitHub or change the search.'),host)
  }
  function back(){
    seq++
    selected=null
    $('sourceRead').hidden=true
    $('sourceSelect').hidden=false
    $('sourceBody').textContent=''
    list()
  }
  async function show(params){
    const n=++seq
    $('sourceSelect').hidden=true
    $('sourceRead').hidden=false
    $('sourceName').textContent=t('Lendo fonte…','Reading source…')
    $('useSource').disabled=true
    $('sourceBody').textContent=''
    try{
      const res=await fetch('/source',{method:'POST',headers,body:JSON.stringify({project,focus:params})})
      if(!res.ok)throw Error()
      const {label,body}=await res.json()
      if(n!==seq)return
      selected=params
      const lines=body.split('\n')
      $('sourceName').textContent=label
      $('sourceBody').textContent=lines.map((l,i)=>(i+1)+'  '+l).join('\n')
      $('sourceBody').scrollTop=0
      $('fromLine').value=1
      $('toLine').value=lines.length
      $('fromLine').max=$('toLine').max=lines.length
      $('useSource').disabled=false
    }catch{if(n===seq)$('sourceName').textContent=t('Fonte indisponível. Atualize o GitHub.','Source unavailable. Refresh GitHub.')}
  }
  $('useSource').onclick=()=>{
    const from=$('fromLine'),to=$('toLine')
    to.min=from.value||1
    if(!selected||!from.reportValidity()||!to.reportValidity())return
    const choice={...selected,from:+from.value,to:+to.value}
    if(onChoose){
      onChoose(choice,$('sourceName').textContent+' · L'+choice.from+'–'+choice.to)
      dialog.close()
      return
    }
    focus=choice
    $('focusName').textContent=$('sourceName').textContent+' · L'+focus.from+'–'+focus.to
    $('focus').hidden=false
    $('attach').checked=true
    $('patch').hidden=false
    dialog.close()
  }
  $('forgetSource').onclick=reset
  $('sourceBack').onclick=back
  $('sourceClose').onclick=()=>dialog.close()
  $('findSource').oninput=list
  function browse(query='',callback=null){
    onChoose=callback
    $('findSource').value=query
    back()
    dialog.showModal()
    $('findSource').focus()
  }
  $('browseSource').onclick=()=>browse()
  return {browse,reset,get:()=>focus,update(p,current){
    const key=p+JSON.stringify(current.map(r=>[r.repo,r.at,r.stale]))
    if(signature!==key){reset();seq++;dialog.close();signature=key}
    project=p
    rows=current
    $('sourceTitle').textContent=t('Consultar fontes','Browse sources')+' · '+p
    $('browseSource').textContent=t('Consultar fontes','Browse sources')
    $('forgetSource').textContent=t('Remover','Remove')
    $('sourceBack').textContent=t('← Voltar','← Back')
    $('sourceClose').textContent=t('Fechar','Close')
    $('findSource').placeholder=t('Buscar por #PR, título ou caminho do arquivo','Search by #PR, title or file path')
    $('findSource').ariaLabel=$('findSource').placeholder
    $('useSource').textContent=t('Anexar à missão','Attach to mission')
    $('lineLabel').textContent=t('Linhas','Lines')
    $('sourceInfo').textContent=t('PRs abertos, até 15 integrados recentes por repositório e arquivos de texto de até 256 KB. Confira os dados privados. Linhas sensíveis podem aparecer como […].','Open PRs, up to 15 recently updated merged PRs per repository and text files up to 256 KB. Check for private data. Some lines may appear as […].')
    $('lineTip').textContent=t('Escolha o intervalo para a prévia. Até 3.600 caracteres com Qwen ou 36.000 com agentes externos, incluindo números das linhas.','Choose the range for preview. Up to 3,600 characters with Qwen or 36,000 with external agents, including line numbers.')
  }}
}
