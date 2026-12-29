import {simple,aboutWork} from './voice-utils.js'

// Spoken questions about open PRs that the saved inventory answers exactly.
// Going through the model took about 7 s and it could leave a PR out.
// Only whole, plain questions match. Anything else goes to the model.
const tail='(?: (?:aqui|hoje|agora|(?:n[oa]|d[oa]|em)(?: (?:projeto|github))?(?: (revline|goxl|my harborly|harborly|2 ?mt))?))*'
const pr='(?:prs?|pull requests?)'
const open='(?:(?: (?:que|e))?(?: (?:estao|esta|tem|temos|sao|existem|ainda))* abert[oa]s?)'
const verb='(?: (?:temos|tem|ha|existem|estao))?'
const start='^(?:(?:alo|oi|ola|ok|bom|jarvis|entao) )*(?:e )?'
const list=new RegExp(start+'(?:quais(?: sao)?(?: [oa]s)?|que|liste|me (?:diga|fala|fale|mostra)(?: quais sao)?(?: [oa]s)?) '+pr+verb+open+tail+'$')
const count=new RegExp(start+'quant[oa]s '+pr+verb+open+tail+'$')
const extreme=new RegExp(start+'qual(?: e)?(?: [oa])?( '+pr+')?(?: abert[oa])?(?: e)?(?: [oa])?( '+pr+')? mais (antig[oa]|velh[oa]|nov[oa]|recente)( '+pr+')?(?: abert[oa])?(?: de todos)?'+tail+'$')
const months=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro']
const day=iso=>{
  const [y,m,d]=iso.slice(0,10).split('-').map(Number)
  return (d===1?'1º':d)+' de '+months[m-1]+(y===new Date().getFullYear()?'':' de '+y)
}
const join=list=>list.length>1?list.slice(0,-1).join(', ')+' e '+list.at(-1):list[0]
const about=title=>{
  const text=title.replace(/^\w+(?:\([^)]*\))?!?:\s*/,'').replace(/[`*_#]/g,'').trim()
  return text.length>80?text.slice(0,80).replace(/\s+\S*$/,'')+'…':text
}

export function quickReply(question,{project,rows,repos,previous='',now=Date.now()}){
  const q=simple(question)
  let kind,named
  let m=q.match(list)||q.match(count)
  if(m){kind=/quant[oa]s /.test(q)?'count':'list';named=m[1]}
  else if((m=q.match(extreme))){
    // "E qual é o mais antigo?" only continues a question about PRs.
    if(!m[1]&&!m[2]&&!m[4]&&!/\b(?:prs?|pull)\b/.test(simple(previous)))return null
    kind=/antig|velh/.test(m[3])?'old':'new';named=m[5]
  }else return null
  if(named&&!simple(project).replace(/ /g,'').includes(named.replace(/ /g,'')))return null
  // An incomplete or old reading needs the model's caveats.
  if(rows.length!==repos.length||rows.some(r=>r.error||r.stale))return null
  const pulls=rows.flatMap(r=>(r.items||[]).filter(i=>i.type==='PR').map(i=>({...i,repo:r.repo})))
  if(pulls.length!==rows.reduce((n,r)=>n+(r.prs||0),0)||pulls.some(p=>!p.created))return null
  const read=Math.min(...rows.map(r=>r.at))
  const age=now-read>86400000?' Li isso no GitHub em '+day(new Date(read-new Date(read).getTimezoneOffset()*60000).toISOString())+'.':''
  if(!pulls.length)return {answer:`Nenhum PR aberto no ${project}.`+age,refs:[]}
  pulls.sort((a,b)=>b.created.localeCompare(a.created)||b.number-a.number)
  // The same number can exist in two repositories of a project.
  const several=new Set(pulls.map(p=>p.repo)).size>1
  const name=p=>p.number+(several?' do '+p.repo:'')
  const refs=pulls.map(p=>p.repo+'/PR #'+p.number)
  if(kind==='old'||kind==='new'){
    const p=kind==='old'?pulls.at(-1):pulls[0]
    return {answer:`O mais ${kind==='old'?'antigo':'recente'} é o PR ${name(p)}. Foi aberto em ${day(p.created)}${p.draft?' e ainda está em rascunho':''}. O título é: ${about(p.title)}`.replace(/([^.!?…])$/,'$1.')+age,refs:[p.repo+'/PR #'+p.number]}
  }
  const draft=pulls.filter(p=>p.draft),ready=pulls.filter(p=>!p.draft)
  const total=`O ${project} tem ${pulls.length} ${pulls.length>1?'PRs abertos':'PR aberto'}.`
  if(kind==='count')return {answer:total+` ${ready.length} fora de rascunho e ${draft.length} em rascunho.`+age,refs}
  return {answer:total+(ready.length?` Fora de rascunho: ${join(ready.map(name))}.`:'')+(draft.length?` Em rascunho: ${join(draft.map(name))}.`:'')+age,refs}
}

// "Você já está fazendo o que eu pedi?" is answered from the real queue.
export function working(question,running){
  if(!aboutWork(question)&&!/\b(?:progresso|segundo plano)\b/.test(simple(question)))return null
  const n=running()
  return {answer:n?`Sim, ${n>1?`há ${n} tarefas`:'há uma tarefa'} em andamento.`:'Não, agora não estou executando nada. Eu só faço algo depois de propor a ação e você confirmar.',refs:[]}
}

// "Quais são os meus projetos em aberto?" covers every project, not the open one.
export function overview(question,all){
  const q=simple(question)
  if(q.length>140||!/\b(?:meus|todos os|nossos) (?:meus )?projetos\b/.test(q)||!/\b(?:resumo|resume|resuma|apanhado|apanhar|visao|panorama|geral|situacao|status|abert[oa]s?|andamento|quais)\b/.test(q))return null
  const parts=all.map(({name,repos,rows,tasks})=>{
    const known=rows.length===repos.length&&!rows.some(r=>r.error)
    const n=rows.reduce((sum,r)=>sum+(r.prs||0),0)
    const prs=known?(n?`${n} ${n>1?'PRs abertos':'PR aberto'}`:'nenhum PR aberto'):'sem leitura completa do GitHub'
    return `${name}: ${prs}${tasks?` e ${tasks} ${tasks>1?'missões pendentes':'missão pendente'}`:''}.`
  })
  return {answer:`Você tem ${all.length} projetos aqui. `+parts.join(' '),refs:[]}
}
