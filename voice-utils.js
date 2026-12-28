export const promptNames='Jarvis, MyJarvis, Revline, Goxl, My Harborly, 2MT, GitHub, Supabase, Codex, Claude Code.'
function simple(s){
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
}
export function intent(raw){
  const phrase=raw.trim().replace(/^(?:(?:oi|ok|ei|hey)\s*[,!]?[ ]*)?(?:my[ ]?)?(?:jarr?vis|j[aá]rves|jadvis|jervis|jardis)\b[\s.,!?:-]*/i,'')
  const key=simple(phrase)
  if((!key&&/jarvis/i.test(raw))||/^(oi|ola|bom dia|boa tarde|boa noite|hello|hi|hey)( jarvis)?$/.test(key))return {type:'hello'}
  if(/^(parar|pare|encerrar|encerre|finalizar|stop|end)( (a |the )?(conversa|escuta|microfone|conversation|listening))?$/.test(key))return {type:'stop'}
  const nav=key.match(/^(?:abrir|abra|abro|mostre|mostrar|ir para|mude para|mudar para|open|show|switch to) (?:(?:o |a |the )?(?:projeto |project )?)?(.+)$/)
  if(nav){
    const label=nav[1].replaceAll(' ','')
    const project=new Map([['revline','Revline'],['revelini','Revline'],['rivlini','Revline'],['goxl','Goxl'],['goexele','Goxl'],['myharborly','My Harborly'],['harborly','My Harborly'],['2mt','2MT'],['doismt','2MT'],['doisemete','2MT']]).get(label)
    if(project)return {type:'project',project}
    const target=new Map([['dashboard','mast'],['painel','mast'],['agentes','center'],['centraldeagentes','center'],['agents','center'],['homologacao','staging'],['centraldehomologacao','staging'],['staging','staging'],['auditoria','auditPanel'],['audit','auditPanel'],['missoes','tasks'],['missions','tasks'],['chat','assistant']]).get(label)
    if(target)return {type:'navigate',target}
  }
  const task=phrase.match(/^(?:(?:crie|criar|registre|registrar|adicione|adicionar|anote|anotar)\s+(?:uma\s+)?(?:miss[aã]o|tarefa)|(?:create|add) (?:a )?(?:task|mission))\b[\s,:.\-]+(.+)$/iu)
  if(task&&task[1].trim())return {type:'task',text:task[1].trim()}
  if(/^(?:(?:liste|listar|quais sao|leia|ler|mostre|quais|list|read) )?(?:(?:as |my |minhas |as minhas ))?(?:pendencias|(?:missoes|tarefas)(?: pendentes)?|pending tasks)$/.test(key))return {type:'pending'}
  return {type:'ask',question:phrase||raw}
}
export function plain(text){
  return text.replace(/```[\s\S]*?(?:```|$)/g,' ').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/https?:\/\/\S+|\[(?:[A-Z]*\d+(?::[^\]]*)?)\]|[*#_`>|]+/g,' ').replace(/\s+/g,' ').trim()
}
export function segments(text){
  return plain(text).match(/.{1,165}(?:[.!?](?:\s|$)|\s|$)|.{1,165}/gu)?.map(x=>x.trim()).filter(Boolean)||[]
}
export function localVoices(voices,english){
  const code=english?'en':'pt',preferred=english?'en-us':'pt-br'
  const lang=v=>v.lang.toLowerCase().replaceAll('_','-')
  return voices.filter(v=>v.localService===true&&lang(v).split('-')[0]===code)
    .sort((a,b)=>Number(lang(b)===preferred)-Number(lang(a)===preferred))
}
export function detector(){
  let total=0,loud=0,last=0,noise=.002
  return samples=>{
    let sum=0
    for(const s of samples)sum+=(s/32768)**2
    const level=Math.sqrt(sum/samples.length)
    total+=samples.length
    const voiced=level>Math.max(.009,noise*3.5)
    if(voiced){loud+=samples.length;last=total}
    else if(!loud)noise=.9*noise+.1*level
    if(loud<3200&&total-last>4800)loud=0
    const speech=loud>=3200
    return {level,speech,done:total>=16000*40||(!speech&&total>=16000*12)||(speech&&total-last>=16000*.68)}
  }
}

// Split NDJSON after decoding, even if a UTF-8 character spans HTTP chunks.
export async function* lines(body){
  const reader=body.getReader(),decoder=new TextDecoder()
  let rest=''
  try{
    while(true){
      const {done,value}=await reader.read()
      rest+=decoder.decode(value,{stream:!done})
      const rows=rest.split('\n')
      rest=rows.pop()
      for(const row of rows)if(row.trim())yield JSON.parse(row)
      if(done)break
    }
    if(rest.trim())yield JSON.parse(rest)
  }finally{reader.releaseLock()}
}

// Wait for a sentence boundary. Hold code blocks and incomplete URLs back.
export function sentences(){
  let buffer=''
  return (chunk='',end=false)=>{
    buffer+=chunk
    const out=[]
    while(buffer){
      const part=buffer.match(/^([\s\S]*?[.!?…])(?:\s+|$)/u)
      if(!part||(!end&&part[1]===buffer)||part[1].includes('```'))break
      out.push(...segments(part[1]))
      buffer=buffer.slice(part[0].length)
    }
    if(end){out.push(...segments(buffer));buffer=''}
    return out
  }
}
