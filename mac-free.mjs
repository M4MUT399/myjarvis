import {simple,macLike} from './voice-utils.js'
import {digits,findApp,folders,macCommand} from './mac.mjs'

// Free speech about this Mac, used only when the fixed rules do not match. The
// local model picks one action of a closed list. Everything it returns must have
// been said: the app, the button, the address and the text are checked here.
const words=text=>text.trim().split(/\s+/).filter(Boolean)
const nouns=/\b(?:abas?|guias?|tabs?|site|sites|pagina|page|website|janela|window|tela|screen|botao|button|link|icone|menu|pasta|folder|app|aplicativo|programa|navegador|browser|internet)\b/
// Work on projects, records and agents belongs to the other actions, and
// wishes, plans and memories are not orders.
const others=/\b(?:projetos?|miss(?:ao|oes)|tarefas?|decis(?:ao|oes)|anot\w*|registr\w*|lembr\w*|precisamos|temos que|prs?|pull request|codigo|commit|branch|deploy|producao|codex|claude|qwen|email|e mail|mensagem|whatsapp para|vamos ver|seria|devia|deveria|ontem|amanha|acho que|mostramos|abrimos|entramos|clicamos)\b/
const never=/\b(?:nao|nunca|never|don t|do not)\b/
const asking=/^(?:e )?(?:qual|quais|quanto|quantos|quantas|como|onde|quando|quem|por que|porque|how|where|when|who|why|which)\b/

export function candidates(phrase,apps){
  const list=words(phrase),found=new Map()
  for(let i=0;i<list.length;i++)for(let n=1;n<=3&&i+n<=list.length;n++){
    const app=findApp(list.slice(i,i+n).join(' ').replace(/[.,!?;:]+$/,''),apps,.25)
    if(app)found.set(app.title,app)
  }
  return found
}
const go=/^(?:(?:agora|entao|por favor|pode|jarvis) )*(?:entr[aeo]r?|acess[ae]r?|v(?:ai|a|amos)|naveg\w+|abr[aei]r?|volt[ae]r?|me lev[ae]|go to|open) (?:em|no|na|nos|nas|para|pra|pro|ate|o|a|to) /
// "Olha na internet o preço do dólar" asks for a search, not for a window.
const research=/\b(?:olh\w+|v(?:e|er|eja)|pesquis\w+|busc\w+|busque|procur\w+|confer\w+|confir\w+|descobr\w+|look up|search|check) (?:\w+ ){0,3}?(?:na|pela|on the|the) (?:internet|web)\b/
export function mayBeMac(phrase,apps,browsing=false){
  const s=simple(phrase)
  // "O botão do site sumiu" describes something; an order starts with a verb.
  if(/^(?:o|a|os|as|um|uma|esse|essa|este|esta|the|this) /.test(s))return false
  if(phrase.length>300||!macLike(phrase)||others.test(s)||research.test(s)||never.test(s)||asking.test(s))return false
  return nouns.test(s)||browsing&&s.length<=60&&go.test(s)||candidates(phrase,apps).size>0
}
// The same words, in the same order, as they were said. Otherwise nothing.
export function said(text,phrase){
  const want=simple(String(text||'')),list=words(phrase)
  if(!want)return null
  for(let i=0;i<list.length;i++)for(let j=i+1;j<=list.length;j++)
    if(simple(list.slice(i,j).join(' '))===want)return list.slice(i,j).join(' ').replace(/^["“'«]+|[\s.!?,;:"”'»]+$/g,'')
  return null
}
const actions=['none','unclear','open','folder','site','tab','scroll_down','scroll_up','click','type','look']
const system=`You turn one spoken sentence from Edson, usually in Brazilian Portuguese and with speech recognition mistakes, into one action on his Mac. Reply only with JSON.
- open: open or show an app. Set app.
- folder: open a folder. Set folder.
- site: open a web address. Set text to the address he said.
- tab: open a new browser tab.
- scroll_down, scroll_up: move the page or window.
- click: press a button, link or menu, or go to a section of the open website. Set text to its name, copied from the sentence.
- type: write words in an app. Set text to exactly the words to write, copied from the sentence.
- look: he asks what is on the screen or what a window shows.
- unclear: he wants something done on the Mac now, but it is not in this list, needs several steps, or a needed detail is missing.
- none: questions, opinions, plans, past events, work on projects, and any talk that is not an order for the Mac now.
app: the app he named, from the allowed values, or none. Never add words he did not say.
Examples:
"Dá uma descida aí no Safari" -> scroll_down, app Safari
"Quero ver o começo da página" -> scroll_up
"Bota o Safari na minha frente" -> open, app Safari
"Aperta o botão Exportar lá no Numbers" -> click, text "Exportar", app Numbers
"Escreve bom dia pessoal no Notas" -> type, text "bom dia pessoal", app Notes
"Entra no github ponto com" -> site, text "github ponto com"
"Entra em Produtos" with a website open -> click, text "Produtos"
"Vai na parte de contato do site" -> click, text "contato"
"Navega dentro do site" -> unclear
"Fecha essa janela" -> unclear
"Minimiza o Notas" -> unclear
"Abre duas janelas do Numbers lado a lado" -> unclear
"Ontem eu abri o Safari e travou" -> none
"O site novo ficou bonito" -> none
"A gente devia abrir uma aba de promoções no site" -> none`

export async function freeCommand(phrase,apps,think,browsing=false){
  if(!mayBeMac(phrase,apps,browsing))return null
  // Where he is, not what he wants opened.
  if(/^dentro d/.test(simple(phrase)))return {action:'unclear'}
  const named=candidates(phrase,apps)
  const format={type:'object',required:['action','app','folder','text'],properties:{
    action:{type:'string',enum:actions},app:{type:'string',enum:['none',...named.keys()]},
    folder:{type:'string',enum:['none',...new Set(Object.values(folders))]},text:{type:'string'}}}
  const {answer}=await think({messages:[{role:'system',content:system},{role:'user',content:(browsing?'A website is open in the browser.\n':'')+'Sentence: '+phrase}],
    format,keep_alive:'10m',options:{num_predict:160,temperature:0}})
  let out
  try{out=JSON.parse(answer)}catch{return null}
  const app=named.get(out.app)
  const unclear={action:'unclear'}
  switch(out.action){
    case 'open':return app?{action:'open',app}:unclear
    case 'folder':{
      const word=words(phrase).map(simple).find(w=>folders[w]===out.folder)||(/\barea de trabalho\b/.test(simple(phrase))&&out.folder==='Desktop'?'mesa':null)
      return word?{action:'folder',name:out.folder,said:word}:unclear
    }
    case 'site':{
      const tight=s=>simple(s.replace(/\s+(?:ponto|dot)\s+/gi,'.').replaceAll('.',' ponto ')).replaceAll(' ','')
      const cmd=macCommand('abra o site '+String(out.text||'').trim(),apps)
      return cmd?.action==='site'&&tight(phrase).includes(tight(cmd.host))?cmd:{action:'address'}
    }
    case 'tab':return {action:'tab',app}
    case 'scroll_down':case 'scroll_up':return {action:'scroll',app,dy:out.action==='scroll_up'?-600:600}
    case 'look':return {action:'look',app,question:phrase}
    case 'click':case 'type':{
      const text=said(out.text,phrase)
      if(!text||text.length>(out.action==='click'?80:500))return unclear
      return out.action==='click'?{action:'click',app,name:digits[simple(text)]||text}:{action:'type',app,text}
    }
    case 'unclear':return unclear
  }
  return null
}
