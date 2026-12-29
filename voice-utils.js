// Whisper copies the language and style of its hint. A bare list of English names
// turned "crie" into "cri" and "o que está na tela" into invented words. The last
// sentence keeps "E da França?" from being heard as "Ida França".
export const hints={
  pt:'Revline, Goxl, My Harborly, 2MT, GitHub, Supabase, Codex, Claude Code. Jarvis, o que está na tela? Crie uma missão. Abra o site 2mt.store. Clique em contato. Role o Safari para baixo. E da outra?',
  en:'Jarvis, MyJarvis, Revline, Goxl, My Harborly, 2MT, GitHub, Supabase, Codex, Claude Code.'
}
// Names from the open page come first, so that "Paddock Series" is heard as said.
export const hint=(en,names=[])=>(names.length?names.join(', ')+'. ':'')+(en?hints.en:hints.pt)
// Loud noise can make Whisper read its own hint aloud. Nobody says two of those
// sentences in a row.
export function leaked(text){
  const s=' '+simple(text)+' '
  return Object.values(hints).some(h=>s.trim()===simple(h))||
    hints.pt.split(/[.?] /).slice(1).filter(x=>s.includes(' '+simple(x.replace(/^Jarvis, /,''))+' ')).length>1
}
// Whole-sentence repairs for a lost or slurred first word. Creating a task still
// needs a spoken confirmation, and looking at the screen changes nothing.
export function repair(text){
  if(/^(?:(?:[ou]?[kq]u?[ie]*)?e?sta|[ou]?[kq]u?ista)nath?ela$/.test(simple(text).replaceAll(' ','')))return 'O que está na tela?'
  return text.replace(/^((?:jarvis\s*[,.]?\s+)?)(?:(?:cri|crio|criei|e)\s+)?(uma\s+(?:miss[aã]o|tarefa)(?:\s*:|\s+(?:para|pra|de)\s)[^?]+)$/iu,'$1Crie $2')
}
export function simple(s){
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
}
// True when the opening of an answer is copied from one of the sources, or
// when a short answer is entirely contained in one. Short replies such as
// "Doze." or "Paris." are never treated as copies.
export function echoes(answer,sources){
  const a=simple(answer).slice(0,80).trim()
  if(a.length<24)return false
  return sources.some(x=>{const b=simple(x||'');return b.length>=24&&b.includes(a)})
}
// Whisper on silence and small models on bad context both fall into loops:
// the same phrase several times in a row, or almost no distinct words.
export function looping(text){
  const w=simple(text).split(' ').filter(Boolean)
  for(let n=1;n<=6;n++){
    for(let i=0;i+n*4<=w.length;i++){
      const g=w.slice(i,i+n).join(' ')
      let k=1
      while(k<4&&w.slice(i+n*k,i+n*(k+1)).join(' ')===g)k++
      if(k===4&&(n>1||g.length>2))return true
    }
  }
  // Background noise comes out as "2. 2. 2. 1. 2. 1.".
  if(w.length>=8&&new Set(w).size<=2&&w.every(x=>/^\d$/.test(x)))return true
  return w.length>=16&&new Set(w).size/w.length<.3
}
// At least 0.25 s of 20 ms frames above the detector floor.
export function voiced(pcm){
  let frames=0
  for(let i=0;i+320<=pcm.length;i+=320){
    let sum=0
    for(let j=i;j<i+320;j++)sum+=(pcm[j]/32768)**2
    if(Math.sqrt(sum/320)>.009&&++frames>=12)return true
  }
  return false
}
// Requests that may bring another app to the front of this page.
export const macCue=phrase=>/^(?:(?:por favor|please|agora|entao|pode|voce pode|ok|certo) )*(?:fech[ae]r?|close|mov[ae]r?|move|lev[ae]r?|pass[ae]r?|jog[ae]r?|trag[ao]|traz|abr[aeio]\w*|inici[ae]|open|start|rol[ae]|rolar|cole|desc[ae]|descer|sub[aei]|subir|scroll|digit[ae]|digitar|type|cli[cq]u?[ae]?|clicar|click|descrev[ae]|describe|(?:lei?a|le|olh[ae]|read|look)\b.* (?:tela|screen)|(?:o que|oque|what)\b.* (?:tela|screen))\b/.test(simple(phrase))
// Looser: free speech that may be about the Mac. The server decides for real.
export const macLike=phrase=>macCue(phrase)||/\b(?:abr\w+|entr[aeo]r?|acess\w+|mostr\w+|traz\w*|traga|v(?:ai|a) (?:para|pra|pro|no|na|ate)|rol\w+|desc\w+|desliz\w+|naveg\w+|dentro d[oa]|vamos|v(?:ai|a) (?:em|na parte)|vai mais|da uma?|sob[ea]|sub\w+|apert\w+|pression\w+|cli[cqk]\w*|toc[ae]|selecion\w+|digit\w+|escrev\w+|bot[ae]|coloc\w+|poe|fech\w+|minimiz\w+|lev[ae]|maximiz\w+|volt[ae]r?|ver|veja|olh\w+|leia|le|ler|aument\w+|diminu\w+|abaix\w+|show|press|write|close|go to)\b/.test(simple(phrase))
export const aboutWork=raw=>{
  const s=simple(raw)
  return s.length<=110&&/\b(?:voce|vc) (?:ja )?(?:esta|ta) (?:ja )?(?:fazendo|executando|trabalhando|rodando)\b/.test(s)
}
export function intent(raw){
  const start=raw.trim().match(/^(?:((?:oi|ok|ei|hey|oh|al[oô]|ol[aá])\s*[,!.]?[ ]*)|(?:e|ah|ahn|hum)\s*[,.]?\s+)?(?:my[ ]?)?(?:jarr?vis|j[aá]rves|jadvis|jervis|jardis|charvis)\b[\s.,!?:-]*/i)
  const phrase=start?raw.trim().slice(start[0].length):raw.trim()
  const key=simple(phrase)
  // Only the wake word: the question is still coming.
  if(!key&&start&&!start[1])return {type:'wake'}
  if(!key&&start||/^(oi|ola|alo|bom dia|boa tarde|boa noite|hello|hi|hey)( jarvis)?$/.test(key))return {type:'hello'}
  if(/^(?:acord[ea]|preciso de voce)$/.test(key)&&start)return {type:'wake'}
  if(/^(?:(?:pare|para|parar) de falar|sil[e]ncio|chega|(?:fica|fique) quiet[oa]|cala a boca|stop talking|quiet)(?: por favor)?$/.test(key))return {type:'quiet'}
  if(/^(?:parada de emergencia|emergencia|(?:pare|para) tudo(?: agora)?|emergency stop|stop everything)$/.test(key))return {type:'emergency'}
  if(/^(?:que horas sao|que hora e|me (?:diz|diga|fala) (?:as|que) horas(?: sao)?|what time is it)(?: agora)?$/.test(key))return {type:'time'}
  if(/^(?:desati?v|desach|deslig|silenci|mut)\w* (?:ao? |o |seu |the )?(?:microfone|microphone)$/.test(key))return {type:'mute'}
  if(/^(?:(?:abr|mostr)\w* |show )(?:(?:as |suas |your |the )*)(?:configurac(?:ao|oes)|settings)$/.test(key))return {type:'settings'}
  if(/^(?:aument\w*|sob[ea]) (?:o |seu )?volume$|^(?:fal[ae] )?mais alto$/.test(key))return {type:'volume',step:1}
  if(/^(?:diminu\w*|abaix\w*|baix[ae]) (?:o |seu )?volume$|^(?:fal[ae] )?mais baixo$/.test(key))return {type:'volume',step:-1}
  if(/^(?:alter|troc|troqu|mud)\w* (?:a |sua |de )*voz(?: (?:para|pra) (?:a |uma )?(?:voz )?(?:masculina|feminina))?$/.test(key))return {type:'voice',to:/feminina/.test(key)?'female':/masculina/.test(key)?'male':null}
  // Whisper hears "parar conversa" as "para a conversa" or "parar conversas".
  if(/^par(?:a|ar|e) (?:a )?conversas?$/.test(key))return {type:'stop'}
  if(/^(parar|pare|encerrar|encerre|finalizar|stop|end)( (a |the )?(conversa|escuta|microfone|conversation|listening))?$/.test(key))return {type:'stop'}
  const nav=key.replace(/ (?:por favor|agora|pra mim|para mim|please|now)$/,'').match(/^(?:abrir|abra|abre|abro|mostre|mostrar|ir para|mude para|mudar para|open|show|switch to) (?:(?:o |a |the )?(?:projeto |project )?)?(.+)$/)
  if(nav){
    const label=nav[1].replaceAll(' ','')
    const project=new Map([['revline','Revline'],['revlines','Revline'],['revelini','Revline'],['rivlini','Revline'],['goxl','Goxl'],['goexele','Goxl'],['goco','Goxl'],['myharborly','My Harborly'],['harborly','My Harborly'],['2mt','2MT'],['doismt','2MT'],['doisemete','2MT']]).get(label)
    if(project)return {type:'project',project}
    if(/^(?:controledojarvis|controledomac|controledocomputador|maccontrol)$/.test(label))return {type:'desktop'}
    const target=new Map([['dashboard','mast'],['painel','mast'],['agentes','center'],['centraldeagentes','center'],['agents','center'],['homologacao','staging'],['centraldehomologacao','staging'],['staging','staging'],['auditoria','auditPanel'],['audit','auditPanel'],['missoes','tasks'],['missions','tasks'],['chat','assistant']]).get(label)
    if(target)return {type:'navigate',target}
  }
  const task=phrase.match(/^(?:(?:crie|cria|criar|registre|registra|registrar|adicione|adiciona|adicionar|anote|anota|anotar)\s+(?:uma\s+)?(?:miss[aã]o|tarefa)|(?:create|add) (?:a )?(?:task|mission))\b[\s,:.\-]+(.+)$/iu)
  if(task&&task[1].trim())return {type:'task',text:task[1].trim()}
  if(/^(?:(?:liste|listar|quais sao|leia|ler|mostre|quais|list|read) )?(?:(?:as |my |minhas |as minhas ))?(?:pendencias|(?:missoes|tarefas)(?: pendentes)?|pending tasks)$/.test(key))return {type:'pending'}
  // About Jarvis' own speech only: "sua voz está muito devagar", "fale mais rápido".
  if(key.length<110&&/^(?:(?:por favor|entao|mas|agora|voce) )*(?:(?:pode|poderia|quero que voce|preciso que voce) )?(?:fale|fala|falar|falando)\b|\b(?:a|sua) voz\b|\bvoce (?:esta |ta )?(?:fala|falando)\b/.test(key)){
    if(/\bmais (?:devagar|lent[oa]|calma|pausad\w+)|\b(?:muito|tao) rapid[oa]|\brapid[oa] demais/.test(key))return {type:'pace',step:-1}
    if(/\bmais (?:rapid[oa]|depressa|acelerad[oa])|\b(?:muito|tao) (?:devagar|lent[oa])|\b(?:devagar|lent[oa]) demais|\baceler[ae]\b/.test(key))return {type:'pace',step:1}
  }
  if(key.length<140&&/^(?:(?:agora|entao|bom|por favor|eu|voce) )*(?:(?:quero|queria|preciso|vamos|pode)(?: que voce)? )?(?:sai|saia|sair|feche|fecha|fechar) d?[oe]?s?t?e? ?projeto\b/.test(key))return {type:'leave'}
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
// The word that wakes Jarvis, checked on this Mac. What was heard without it is
// thrown away. Returns what came after the name, or null.
export function wakeWord(text,strict=false){
  const m=text.trim().match(/^(?:(oi|ok|ei|hey|al[oô]|ol[aá])\s*[,!.]?\s*)?(?:(?:e|ah|bom dia|boa tarde|boa noite)\s*[,.]?\s+)?(my\s?)?(?:jarr?vis|j[aá]rves|jadvis|jervis|jardis|charvis|myjarvis)(?!\p{L})[\s.,!?:-]*(.*)$/isu)
  if(!m||strict&&!m[1]&&!m[2])return null
  return /^(?:acord[ea]|preciso de voce|esta ai|voce esta ai|me ajud[ea])$/.test(simple(m[3]))?'':m[3].trim()
}
// Jarvis hearing its own voice through the speakers.
export function ownVoice(heard,spoken){
  const words=simple(heard).split(' ').filter(w=>w.length>2),said=new Set(simple(spoken).split(' '))
  return words.length>=3&&words.filter(w=>said.has(w)).length/words.length>=.75
}
// Someone talking over the answer: louder than what the echo canceller leaves of
// Jarvis' own voice, for a third of a second.
export function overlap(sensitivity=2){
  let loud=0,floor=0,total=0
  const gate=[.05,.03,.018][sensitivity-1]
  return samples=>{
    let sum=0
    for(const s of samples)sum+=(s/32768)**2
    const level=Math.sqrt(sum/samples.length)
    total+=samples.length
    if(total<8000){floor=Math.max(floor,level);return false}
    if(level>Math.max(gate,Math.min(floor,.06)*2.2))loud+=samples.length
    else{loud=Math.max(0,loud-samples.length*2);floor=floor*.98+level*.02}
    return loud>=5120
  }
}
export function detector({silence=.55,gate=.009}={}){
  let total=0,loud=0,last=0,noise=.002
  return samples=>{
    let sum=0
    for(const s of samples)sum+=(s/32768)**2
    const level=Math.sqrt(sum/samples.length)
    total+=samples.length
    const voiced=level>Math.max(gate,noise*3.5)
    if(voiced){loud+=samples.length;last=total}
    else if(!loud)noise=.9*noise+.1*level
    if(loud<3200&&total-last>4800)loud=0
    const speech=loud>=3200
    // Under 0.9 s of speech (a lone "Jarvis") waits longer for the question.
    const pause=loud<16000*.9?16000*Math.max(1,silence):16000*silence
    return {level,speech,done:total>=16000*40||(!speech&&total>=16000*12)||(speech&&total-last>=pause)}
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
  let buffer='',opened=false
  return (chunk='',end=false)=>{
    buffer+=chunk
    const out=[]
    while(buffer){
      const part=buffer.match(/^([\s\S]*?[.!?…])(?:\s+|$)/u)
      if(!part||(!end&&part[1]===buffer)||part[1].includes('```'))break
      out.push(...segments(part[1]))
      buffer=buffer.slice(part[0].length)
    }
    // Start speaking a long first sentence at a clause instead of its end.
    if(!opened&&!out.length&&!end){
      const clause=buffer.match(/^([^`]{40,}[,;:])\s/u)
      if(clause){out.push(...segments(clause[1]));buffer=buffer.slice(clause[0].length)}
    }
    if(out.length)opened=true
    if(end){out.push(...segments(buffer));buffer=''}
    return out
  }
}
