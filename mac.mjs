import {randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createServer} from 'node:net'
import {existsSync,readdirSync,mkdtempSync,realpathSync,rmSync} from 'node:fs'
import {tmpdir,homedir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import {join} from 'node:path'
import {simple} from './voice-utils.js'
import {verdict} from './actions.mjs'
import {app as control} from './desktop.mjs'
import {createHands} from './mac-engine.mjs'
import {createBrowser} from './browser.mjs'

// Spoken control of this Mac. Fixed rules read the request first. What they do
// not know goes to `free` (mac-free.mjs), which may only return these commands.
// Opening an app, folder or site needs no permission. Everything else goes to
// the small app in mac-app/. Typing and clicks on a control found by its name
// run at once. Only a spot guessed from the picture waits for a "sim".
const life=60000,recent=600000
const exec=promisify(execFile)

// Portuguese names for apps that are stored under an English name.
const aliases={calculadora:'Calculator',notas:'Notes',lembretes:'Reminders',calendario:'Calendar',agenda:'Calendar',ajustes:'System Settings','ajustes do sistema':'System Settings',
  configuracoes:'System Settings','configuracoes do sistema':'System Settings','preferencias do sistema':'System Settings',fotos:'Photos',musica:'Music','apple music':'Music',mapas:'Maps',mensagens:'Messages',
  tempo:'Weather',clima:'Weather','previsao do tempo':'Weather',relogio:'Clock',gravador:'VoiceMemos','gravador de voz':'VoiceMemos','pre visualizacao':'Preview',visualizacao:'Preview','editor de texto':'TextEdit','text edit':'TextEdit',
  livros:'Books',contatos:'Contacts',atalhos:'Shortcuts',senhas:'Passwords',chrome:'Google Chrome','google crome':'Google Chrome',crome:'Google Chrome',navegador:'Safari','loja de aplicativos':'App Store',
  dicionario:'Dictionary',bolsa:'Stocks',casa:'Home',buscar:'FindMy',diario:'Journal','monitor de atividade':'Activity Monitor','utilitario de disco':'Disk Utility','whats app':'WhatsApp',zap:'WhatsApp',nubeiras:'Numbers','cap cut':'CapCut','facetime':'FaceTime','final cut':'Final Cut Pro'}
const shown={Calculator:'Calculadora',Notes:'Notas',Reminders:'Lembretes',Calendar:'Calendário','System Settings':'Ajustes do Sistema',Photos:'Fotos',Music:'Música',Maps:'Mapas',Messages:'Mensagens',Weather:'Tempo',Clock:'Relógio',Preview:'Pré-Visualização',Contacts:'Contatos',Books:'Livros',Passwords:'Senhas'}
export const folders={downloads:'Downloads',transferencias:'Downloads',documentos:'Documents',documents:'Documents',mesa:'Desktop','area de trabalho':'Desktop',desktop:'Desktop',imagens:'Pictures',pictures:'Pictures',filmes:'Movies',videos:'Movies',musicas:'Music'}
// Names people say without the address.
const sites={google:'www.google.com',youtube:'www.youtube.com','you tube':'www.youtube.com',gmail:'mail.google.com','google drive':'drive.google.com','google agenda':'calendar.google.com','google maps':'maps.google.com',
  instagram:'www.instagram.com',facebook:'www.facebook.com',linkedin:'www.linkedin.com',netflix:'www.netflix.com',github:'github.com','git hub':'github.com',amazon:'www.amazon.com',wikipedia:'pt.wikipedia.org',twitter:'x.com',chatgpt:'chatgpt.com'}
export const digits=Object.fromEntries('zero um dois tres quatro cinco seis sete oito nove'.split(' ').map((w,i)=>[w,String(i)]))
// These approve things, hold secrets or run commands, so they get no input.
const closed=/^(?:terminal|iterm\d*|warp|ghostty|kitty|alacritty|wezterm|hyper|claude.*|chatgpt.*|codex.*|cursor|controle do jarvis|system settings|passwords|keychain access|1password.*|bitwarden|lastpass|dashlane|script editor|automator|shortcuts|disk utility|migration assistant|screen sharing|iphone mirroring)$/
const browsers=/^(?:safari|google chrome|firefox|arc|brave browser|microsoft edge|opera)$/
// Costs money, reaches people, destroys, gives permission or runs something.
const risky=/\b(?:pag(?:a|ar|ue|amento)|compr(?:a|ar|e)|assin(?:a|ar|e)|transfer(?:e|ir|encia)|pix|doar|envi(?:a|ar|e)|mandar|send|public(?:a|ar)|publique|publish|post(?:a|ar|e)?|compartilhar|share|responder|exclu(?:i|a|ir)|apag(?:a|ar|ue)|delet\w*|remov\w*|limpar|esvaziar|format(?:a|ar)|desinstalar|erase|trash|buy|pay|subscribe|aceit\w*|accept|concord\w*|agree|autoriz\w*|authorize|permit\w*|allow|aprov\w*|approve|confirm\w*|merge|deploy|implantar|sair|encerrar|log ?out|sign ?out|senha|password|instalar|install|purchase|check ?out|order now|place order|donate|transfer|withdraw|book now|reserve|reservar|encomendar|finalizar (?:compra|pedido)|fazer pedido|submit|submeter|tweet|invite|convidar|reply|discard|descartar|uninstall|wipe|destroy|empty|reset|redefinir|restaurar|don t save|nao salvar|replace|substituir|overwrite|sobrescrever|rename|renomear|move|mover|grant|conceder|run|executar|record|gravar|unsubscribe|cancelar assinatura)\b/
export const risk=name=>risky.test(simple(name))

export function applications(home=homedir(),read=readdirSync,real=realpathSync){
  const found=new Map([['Finder','/System/Library/CoreServices/Finder.app']])
  // Safari is a link into a system volume, and macOS reports the app in front by
  // its real path, so links are followed here.
  const follow=file=>{try{return real(file)}catch{return file}}
  const scan=(dir,deep)=>{
    let items=[]
    try{items=read(dir,{withFileTypes:true})}catch{return}
    for(const item of items){
      if(item.name.startsWith('.'))continue
      if(item.name.endsWith('.app')){const name=item.name.slice(0,-4);if(!found.has(name))found.set(name,follow(join(dir,item.name)))}
      else if(deep&&item.isDirectory())scan(join(dir,item.name),false)
    }
  }
  for(const dir of ['/Applications','/System/Applications',join(home,'Applications')])scan(dir,true)
  return found
}
function distance(a,b){
  let row=Array.from({length:b.length+1},(_,i)=>i)
  for(let i=1;i<=a.length;i++){
    const next=[i]
    for(let j=1;j<=b.length;j++)next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+(a[i-1]===b[j-1]?0:1))
    row=next
  }
  return row[b.length]
}
export function findApp(said,apps,loose=.3){
  const name=simple(said.replace(/^(?:o|a|os|as|the)\s+/i,'').replace(/^(?:app|aplicativo|programa)\s+(?:do |da |de )?/i,''))
  if(!name)return null
  const wanted=simple(aliases[name]||name),tight=wanted.replaceAll(' ','')
  const list=[...apps].map(([title,file])=>({title,file,key:simple(title)}))
  const exact=list.find(a=>a.key===wanted||a.key.replaceAll(' ','')===tight)
  if(exact)return exact
  // "O Google" is the site. The browser has its own full name.
  if(Object.hasOwn(sites,name))return null
  if(tight.length<4)return null
  const near=list.filter(a=>(' '+a.key+' ').includes(' '+wanted+' ')&&!/uninstall|setup|desinstal/.test(a.key))
  if(near.length===1)return near[0]
  if(near.length||tight.length<5)return null
  // Whisper misspells foreign names. Only one clearly closest app may match.
  const heard=[...list.map(a=>[a.key,a]),...Object.entries(aliases).map(([key,title])=>[key,list.find(a=>a.title===title)])]
    .filter(([,a])=>a).map(([key,a])=>{const k=key.replaceAll(' ','');return {a,d:distance(tight,k)/Math.max(tight.length,k.length)}}).sort((x,y)=>x.d-y.d)
  const best=heard[0],other=heard.find(x=>x.a!==best?.a)
  return best&&best.d<=loose&&(!other||other.d-best.d>=.1)?best.a:null
}

const clean=s=>s.replace(/\s+/g,' ').trim().replace(/[\s.!?,;:]+$/,'').replace(/^["“'«]+|["”'»]+$/g,'').trim()
// "… no Notas": only when the last words name an installed app.
function place(text,apps){
  const re=/\s+(?:n[oa]s?|d[oa]s?|em|in|on)\s+(?=\S)/giu
  for(const m of text.matchAll(re)){
    const app=findApp(clean(text.slice(m.index+m[0].length)),apps,.25)
    if(app)return {text:text.slice(0,m.index),app}
  }
  return {text}
}
export function macCommand(phrase,apps){
  let raw=phrase.trim().replace(/\b([nd])['’]([oa]s?)\b/giu,'$1$2').replace(/^(?:(?:por favor|please|agora|ent[aã]o|pode|voc[eê] pode|ok|certo)[,.\s]+)+/iu,'')
  // "Abronotas" and "Abre-se no Chrome" are what Whisper makes of "abra o …".
  const glued=raw.match(/^abr[aeo](?:-se\s+n?[oa]?\s*|\s*)(\p{L}.*)$/iu)
  if(glued&&!/^abr[aeo]\s/i.test(raw)&&!/^abrir\b/i.test(raw)){
    const hit=findApp(clean(glued[1]),apps)
    if(hit)return {action:'open',app:hit}
  }
  let app
  const both=raw.match(/^(?:abra|abre|abrir|abri|open)\s+(.+?)\s*,?\s+(?:e|and)\s+((?:digit|escrev|anot|cliqu|clic|clik|rol|desc|desç|type|click|scroll).+)$/iu)
  if(both){
    app=findApp(clean(both[1]),apps)
    if(!app)return {action:'unknown',name:clean(both[1])}
    // With the app named first, "escreve" means typing there.
    raw=both[2].replace(/^(?:escrev|anot)\p{L}*(?:\s+(?:a[ií]|l[aá]|nele|nela))?/iu,'digite')
  }
  const s=simple(raw)
  const look=raw.match(/^(?:o que|oque|what)\s+(?:(?:que\s+)?(?:tem|est[aá]|aparece|voc[eê] v[eê]|h[aá]|is|do you see)\s+)+(?:escrito\s+|aparecendo\s+)?(?:n?a|na minha|on (?:the|my))\s+(?:tela|screen)\b(.*)$/iu)||
    raw.match(/^(?:descreva|descreve|leia|l[eê]|olhe|olha|describe|read|look at)\s+(?:para\s+)?(?:a|the|my)?\s*(?:minha\s+)?(?:tela|screen)\b(.*)$/iu)
  if(look){
    const at=place(' '+look[1].replace(/\s+(?:e|and)\s+(?:me\s+)?(?:diz|diga|fala|fale|conta|conte|tell)(?!\p{L}).*$/iu,'').trim(),apps)
    return {action:'look',app:at.app||app,question:clean(raw)}
  }
  const scroll=raw.match(/^(?:rol[eaê]|rolar|cole(?=\s+(?:para|pra)\s+(?:baixo|cima)\b)|des[cç][ae]|descer|sub[aei]|subir|scroll)(?!\p{L})(.*)$/iu)
  if(scroll){
    const at=place(scroll[1],apps)
    let rest=simple(at.text)
    const filler=/\b(?:a|o|the|um pouco|mais|pagina|tela|page|screen|para|pra|baixo|cima|down|up|agora|por favor)\b/g
    // "Role o Safari para baixo": what is left must be the name of an app.
    const left=rest.replace(filler,' ').replace(/\s+/g,' ').trim()
    if(left){
      if(at.app||!(at.app=findApp(left,apps,.25)))return null
      rest=rest.replace(left,' ')
    }
    const up=/^sub/.test(s)||/\b(?:cima|up)\b/.test(rest)
    if(!up&&!/^desc|^desç/.test(s)&&!/\b(?:baixo|down)\b/.test(rest))return null
    return {action:'scroll',app:at.app||app,dy:up?-600:600}
  }
  const type=raw.match(/^(?:digite|digita|digitar|type)\s*[:,]?\s+(.+)$/isu)
  if(type){
    const at=place(type[1],apps),text=clean(at.text)
    return text?{action:'type',app:at.app||app,text}:null
  }
  const click=raw.match(/^(?:clique|clica|clicar|clic|click)\s+(?:(?:ali|a[ií]|l[aá]|aqui)\s+)?(?:(?:em|no|na|nos|nas|on|the)\s+)?(?:(?:o|a)\s+)?(?:(?:bot[aã]o|link|[ií]cone|menu|aba|op[cç][aã]o|button)\s+(?:de\s+|do\s+|da\s+)?)?(.+)$/iu)
  if(click){
    const at=place(click[1],apps),said=clean(at.text),name=digits[simple(said)]||said
    return name&&name.length<=80?{action:'click',app:at.app||app,name}:null
  }
  // "Fecha essa aba do Safari", "feche o site". Whisper also hears "arma".
  const shut=raw.match(/^(?:feche|fecha|fechar|close)\s+(?:(?:o|a|essa|esse|esta|este|the|this)\s+)?(aba|guia|tab|[aá]rea|arma|site|p[aá]gina|page)(?!\p{L})(.*)$/iu)
  if(shut){
    const name=simple(shut[2]).replace(/\b(?:nova|aberta|atual|por favor|agora|please|now)\b/g,' ').replace(/^\s*(?:n[oa]|d[oa]|em|in|on)\s/,' ').trim()
    const at=name?findApp(name,apps,.25):undefined
    if(name?browsers.test(at?.key):!/^(?:arma|.rea)$/i.test(shut[1]))return {action:'close',app:at||undefined}
    return null
  }
  // "Mova esta aba do Chrome para a segunda tela" takes the whole window along.
  const shift=raw.match(/^(?:mova|move|mover|leve|leva|levar|passe|passa|passar|jogue|joga|jogar|traga|traz|coloque|coloca|bote|bota)\s+(.+?)\s+(?:para|pra|na|no|to)\s+(?:a\s+|o\s+|the\s+)?(?:(segund[ao]|second|outr[ao]|other|primeir[ao]|first|main)\s+)?(?:tela|monitor|screen|display)(?:\s+(principal|de l[aá]|do lado))?[\s.!]*$/iu)
  if(shift&&(shift[2]||shift[3])){
    const name=simple(shift[1]).replace(/^(?:(?:o|a|essa|esse|esta|este|the|this|minha) )*(?:janela|aba|guia|window|tab)?\b/,' ').replace(/\b(?:nova|aberta|atual)\b/g,' ').replace(/^\s*(?:(?:n|d)?[oa]|em|in|of)\s/,' ').trim()
    const at=name?findApp(name,apps,.25):undefined
    if(!name||browsers.test(at?.key))return {action:'move',app:at||undefined,to:/^(?:primeir|first|main)/i.test(shift[2])||/^principal/i.test(shift[3])?'main':/^s/i.test(shift[2]||'')?'second':'other'}
    return null
  }
  const open=raw.match(/^(?:abra|abre|abram|abrem|abrir|abri|abro|inicie|inicia|open|start)\s+(.+)$/iu)
  if(!open)return null
  // "Abra uma nova aba no Safari". Whisper also hears "área" for "aba".
  const tab=open[1].match(/^((?:(?:uma|a|mais|outra|nova|another|new)\s+)+)(aba|guia|tab|[aá]rea)(?!\p{L})(.*)$/iu)
  if(tab&&/uma|outra|nova|another|new/i.test(tab[1])){
    const name=simple(tab[3]).replace(/\b(?:n[ao] (?:minha )?(?:tela|mac)|nova|new|em branco|por favor|agora|please|now)\b/g,' ').replace(/^\s*(?:n[oa]|d[oa]|em|in|on)\s/,' ').trim()
    const at=name?findApp(name,apps,.25):undefined
    if(name?browsers.test(at?.key):!/rea$/i.test(tab[2]))return {action:'tab',app:at||undefined}
  }
  const what=clean(open[1].replace(/[\s,]+(?:por favor|agora|pra mim|para mim|please|now)[.!]*$/iu,''))
  const folder=what.match(/^(?:a |the )?(?:pasta|folder)\s+(?:de |do |da |dos |das )?(.+)$/iu)
  if(folder){
    const name=folders[simple(folder[1])]
    return name?{action:'folder',name,said:folder[1]}:{action:'unknown',name:folder[1]}
  }
  const site=what.match(/^(?:o |the )?(?:site|p[aá]gina|website)\s+(?:d[oa]s? |de )?(.+)$/iu)
  if(site){
    // "… no Safari" names the browser, not the address.
    const at=place(site[1],apps),named=browsers.test(at.app?.key)
    const host=(named?at.text:site[1]).trim().toLowerCase().replace(/\s+(?:ponto|dot)\s+/g,'.').replace(/^https?:\/\//,'').replace(/\/+$/,'').replace(/\s+/g,'')
    return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(host)?{action:'site',host,...(named?{app:at.app}:{})}:{action:'address'}
  }
  const found=findApp(what,apps)
  if(found)return {action:'open',app:found}
  if(/^(?:o |the )?(?:app|aplicativo|programa)\s/iu.test(what))return {action:'unknown',name:what.replace(/^(?:o |the )/iu,'')}
  // Otherwise the chat would promise to open something it cannot open.
  const words=simple(what).split(' ')
  if(words.length<=4&&!/\b(?:miss(?:ao|oes)|tarefas?|decis(?:ao|oes)|projetos?|pr|prs|issues?|chamados?|conversas?|chat|task|project)\b/.test(simple(what)))return {action:'unknown',name:what.replace(/^(?:o|a|os|as|the)\s/iu,'')}
  return null
}

// Starts the app through macOS, so that its own permissions apply to it.
export function createLink({run=exec,exists=existsSync,wait=15000}={}){
  let link,starting,next=0
  const calls=new Map()
  function lost(){
    link=null
    for(const c of calls.values()){clearTimeout(c.timer);c.reject(Error('engine'))}
    calls.clear()
  }
  async function start(){
    if(!exists(control))throw Error('noapp')
    const dir=mkdtempSync(join(tmpdir(),'jarvis-mac-'))
    let server,timer
    try{
      return await new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(Error('engine')),wait)
        server=createServer(socket=>{
          server.close()
          let rest=''
          socket.setEncoding('utf8')
          socket.on('error',()=>{})
          socket.on('close',()=>{if(link===socket)lost()})
          socket.on('data',chunk=>{
            rest+=chunk
            const lines=rest.split('\n')
            rest=lines.pop()
            for(const line of lines){
              const {id,value,error}=JSON.parse(line),call=calls.get(id)
              if(!call)continue
              calls.delete(id);clearTimeout(call.timer)
              if(error)call.reject(Error(error));else call.resolve(value)
            }
          })
          link=socket
          resolve()
        })
        server.on('error',reject)
        server.listen(join(dir,'s'),()=>run('/usr/bin/open',['-n','-g','-a',control,'--args',dir],{timeout:10000}).catch(reject))
      })
    }finally{
      clearTimeout(timer)
      server?.close()
      rmSync(dir,{recursive:true,force:true})
    }
  }
  return {
    async call(op,data={}){
      if(!link){starting??=start().finally(()=>{starting=null});await starting}
      return new Promise((resolve,reject)=>{
        const id=++next
        const timer=setTimeout(()=>{calls.delete(id);link?.destroy();reject(Error('late'))},120000)
        calls.set(id,{resolve,reject,timer})
        link.write(JSON.stringify({id,op,...data})+'\n')
      })
    },
    // A new permission only counts in a new process.
    close(){link?.destroy();link=null}
  }
}
export function createEngine({link=createLink(),run=exec}={}){
  const hands=createHands({hand:(op,data)=>link.call(op,data),risk,delay,
    open:file=>run('/usr/bin/open',['-a',file],{timeout:10000}),
    async front(){
      const id=(await run('/usr/bin/lsappinfo',['front'],{timeout:3000})).stdout.trim()
      const out=(await run('/usr/bin/lsappinfo',['info','-only','pid,bundlepath',id],{timeout:3000})).stdout
      return {pid:Number(out.match(/"pid"=(\d+)/)?.[1]),file:out.match(/"LSBundlePath"="([^"]+)"/)?.[1]}
    }})
  return {call:async(op,data)=>hands.run(op,data),close:()=>link.close()}
}

// The link of the open page that was asked for: "abra Paddock Series", "entra em
// Track Notches". Only one clearly closest name may match.
export function pageLink(phrase,names){
  const said=simple(phrase).replace(/^(?:(?:agora|entao|por favor|pode|jarvis|voce pode|ok|certo) )*/,'')
    .match(/^(?:abr\w*|entr\w*|acess\w*|va|vai|cli[cq]\w*|open|click|go)(?: (?:em|e|no|na|nos|nas|para|pra|o|a|os|as|on|to|the|link|menu|aba|secao|pagina))* (.+)$/)?.[1]
  if(!said||/^(?:app|aplicativo|programa|site|pasta) /.test(said))return null
  const list=names.map(name=>({name,key:simple(name)})),same=list.find(n=>n.key===said)
  if(same)return {name:same.name,exact:true}
  if(said.length<5)return null
  const near=list.map(n=>({name:n.name,d:distance(said,n.key)/Math.max(said.length,n.key.length)})).sort((a,b)=>a.d-b.d)
  return near[0]?.d<=.3&&(near.length<2||near[1].d-near[0].d>=.15)?{name:near[0].name,exact:false}:null
}
const label=(app,en)=>app&&(!en&&shown[app.title]||app.title)
export function createMac({write=()=>{},log=()=>[],engine=createEngine(),browser=createBrowser(),run=exec,apps=applications,home=homedir(),now=Date.now,free=async()=>null,see=async()=>'',later=(work,ms)=>setTimeout(work,ms).unref(),smart=()=>false}={}){
  let pending=null,last=null,busy=false
  const say=(value,extra)=>({type:'say',mac:true,say:value,...extra})
  const problem=(code,en,name='')=>{
    const t=(a,b)=>en?b:a
    const none=t(' Nada foi feito.',' Nothing was done.')
    if(code==='access'||code==='screen')engine.close()
    const text={
      missing:t('Não achei ','I could not find ')+name+t(' nessa janela.',' in that window.')+none,
      many:t('Há mais de um item com esse nome. Diga o nome completo.','More than one item has that name. Say the full name.')+none,
      access:t('Falta ligar o Controle do Jarvis em Ajustes, Privacidade e Segurança, Acessibilidade.','Turn on Controle do Jarvis in Settings, Privacy and Security, Accessibility.')+none,
      screen:t('Para olhar a tela, falta ligar o Controle do Jarvis em Ajustes, Privacidade e Segurança, Gravação de Tela.','To see the screen, turn on Controle do Jarvis in Settings, Privacy and Security, Screen Recording.')+none,
      risky:t('Nesse tipo de botão eu não clico. Faça você mesmo.','I do not click that kind of button. Please do it yourself.'),
      secret:t('Há um campo de senha ativo. Eu não digito senhas.','A password field is active. I do not type passwords.'),
      field:t('Clique antes no lugar onde o texto deve entrar e peça de novo.','Click where the text should go first, then ask again.'),
      display:t('A janela precisa estar inteira em uma tela só.','The whole window must be on one display.')+none,
      window:t('Não consegui ler a janela desse aplicativo.','I could not read that app’s window.')+none,
      front:t('Não consegui trazer o aplicativo para a frente.','I could not bring the app to the front.')+none,
      changed:t('A janela mudou, então parei. Confira a tela e peça de novo.','The window changed, so I stopped. Check the screen and ask again.'),
      control:t('Você assumiu o controle, então parei. Confira a tela.','You took control, so I stopped. Check the screen.'),
      expired:t('Essa proposta expirou.','That proposal expired.')+none,
      noapp:t('Falta instalar o Controle do Jarvis neste Mac.','Controle do Jarvis is not installed on this Mac.')+none,
      browser:t('Isso eu só sei fazer no Safari, no Chrome, no Brave e no Edge.','I can only do that in Safari, Chrome, Brave and Edge.')+none,
      automation:t('Falta permitir o controle do navegador em Ajustes, Privacidade e Segurança, Automação, no item node.','Allow control of the browser in Settings, Privacy and Security, Automation, under node.')+none,
      asking:t('O macOS está perguntando se pode controlar o navegador. Permita na janela que apareceu e peça de novo.','macOS is asking for permission to control the browser. Allow it in the window that appeared, then ask again.')+none,
      panel:t('Essa aba é o meu painel, e fechar encerraria a nossa conversa.','That tab is my panel, and closing it would end our talk.')+none,
      single:t('Só há uma tela ligada neste Mac.','Only one display is connected to this Mac.')+none,
      notab:t('Não achei uma aba aberta nesse navegador.','I found no open tab in that browser.')+none,
      open:t('A aba continua aberta. O site pode estar pedindo para confirmar a saída.','The tab is still open. The site may be asking to confirm.'),
      stuck:t('A janela não mudou de tela. Isso acontece quando ela, ou um app na tela de destino, está em tela cheia. Saia da tela cheia e peça de novo.','The window did not move. That happens when it, or an app on the other display, is in full screen. Leave full screen and ask again.'),
      closed:t('Esse aplicativo fica fora do meu alcance por segurança.','That app is off limits for safety.'),
      sight:t('Só consigo descrever a tela com o Claude, e ele está fora de alcance agora.','I can only describe the screen with Claude, which is out of reach now.')
    }[code]
    return say(text||t('O controle do Mac não respondeu como esperado. Confira a tela antes de repetir.','The Mac control did not respond as expected. Check the screen before trying again.'))
  }
  const call=(op,data)=>engine.call(op,data)
  function used(app){last={app,at:now()}}
  const browsing=()=>!!last&&now()-last.at<recent&&browsers.test(last.app.key)
  // Names of the links on the open page. They stay in memory on this Mac and help
  // the recognizer hear them. Read while the browser is still in front.
  let links=[],page=0
  const names=()=>browsing()?links:[]
  function learn(app,keep=false){
    if(!browsers.test(app?.key))return
    const visit=++page
    if(!keep)links=[]
    for(const ms of [1500,4000])later(async()=>{
      if(busy||visit!==page)return
      try{
        const found=(await engine.call('names',{app:app.file})).names
        if(visit===page&&found?.length)links=[...new Set(keep?[...links,...found]:found)].slice(0,20)
      }catch{}
    },ms)
  }

  async function propose(phrase,project,en){
    const t=(a,b)=>en?b:a
    const list=apps()
    let cmd=macCommand(phrase,list)
    // A link he can see on the open page. An app of a similar name only gives
    // way to a link with exactly the name that was said.
    const link=pageLink(phrase,names())
    if(link&&(!cmd||cmd.action==='unknown'||cmd.action==='click'&&!cmd.app||cmd.action==='open'&&link.exact&&!browsers.test(cmd.app.key)))cmd={action:'click',app:last.app,name:link.name}
    if(cmd?.action==='unknown'&&sites[simple(cmd.name)])cmd={action:'site',host:sites[simple(cmd.name)]}
    // With its tools, Claude understands the rest of these better in the talk.
    if((!cmd||['unknown','address'].includes(cmd.action))&&smart())return null
    if(!cmd||cmd.action==='unknown'){
      try{cmd=await free(phrase,list,en,browsing())||cmd}
      catch(e){if(e.message==='busy')throw e}
    }
    return cmd?carry(cmd,phrase,project,en):null
  }
  async function carry(cmd,phrase,project,en){
    const t=(a,b)=>en?b:a
    const list=apps()
    if(cmd.action==='unclear'&&/\bnaveg|\bdentro d[oa] (?:site|pagina)\b/.test(simple(phrase)))return say(t('Para navegar no site, diga o nome do link, como: entre em Contato. Nada foi feito.','To move around the site, say the name of a link, such as: go to Contact. Nothing was done.'))
    if(cmd.action==='unclear')return say(t('Isso eu ainda não sei fazer no Mac, ou faltou um detalhe. Nada foi feito. Sei abrir, rolar, clicar, digitar, abrir e fechar aba, mudar a janela do navegador de tela e olhar a tela.','I cannot do that on the Mac yet, or a detail is missing. Nothing was done. I can open, scroll, click, type, open and close a tab, move a browser window to another display and look at the screen.'))
    if(cmd.action==='unknown')return say(t('Não encontrei ','I could not find ')+cmd.name+t(' neste Mac.',' on this Mac.'))
    if(cmd.action==='address')return say(t('Diga o endereço completo, como github ponto com.','Say the full address, such as github dot com.'))
    const record=text=>{try{write(project,'mac',text)}catch{console.warn('Action log failed')}}
    const done=(value,text)=>{record(text);return {type:'done',mac:true,kind:'mac',log:log(project),say:value}}
    if(cmd.action==='folder'||cmd.action==='site'||cmd.action==='open'){
      const title=cmd.host||cmd.url?.hostname||label(cmd.app,en)||cmd.said
      // Links can be found by name in Safari, but not in Chrome. The next
      // request, such as "entre em Contato", must look at this same browser.
      if(cmd.action==='site')cmd.app=cmd.app||(browsing()?last.app:findApp('Safari',list))
      const args=cmd.action==='open'?['-a',cmd.app.file]:cmd.action==='site'?[...(cmd.app?['-a',cmd.app.file]:[]),cmd.url?.href||'https://'+cmd.host]:[join(home,cmd.name)]
      try{await run('/usr/bin/open',args,{timeout:10000})}
      catch{return say(t('Não consegui abrir ','I could not open ')+title+'.')}
      if(cmd.app){used(cmd.app);learn(cmd.app)}
      return done(t('Abrindo ','Opening ')+title+'.',t('Abriu ','Opened ')+title)
    }
    let app=cmd.app||(last&&now()-last.at<recent?last.app:null)
    const tabs=['tab','close','move'].includes(cmd.action)
    if(tabs&&cmd.app&&!browsers.test(app.key))return problem('browser',en)
    if(tabs&&!browsers.test(app?.key))app=findApp('Safari',apps())
    if(!app)return say(t('Em qual aplicativo? Diga o pedido com o nome dele no fim, como: no Safari.','In which app? Say the request with its name at the end, such as: in Safari.'))
    const where=t(' em ',' in ')+label(app,en)
    if(cmd.action!=='scroll'&&closed.test(app.key))return say(label(app,en)+t(' fica fora do meu alcance por segurança.',' is off limits for safety.'))
    if(cmd.action==='click'&&risky.test(simple(cmd.name)))return problem('risky',en)
    used(app)
    try{
      if(cmd.action==='scroll'){
        await call('scroll',{app:app.file,dy:cmd.dy})
        learn(app,true)
        return done(t('Pronto.','Done.'),t('Rolou a tela','Scrolled')+where)
      }
      if(cmd.action==='tab'){
        await call('tab',{app:app.file})
        learn(app)
        return done(t('Abri uma nova aba','Opened a new tab')+where+'.',t('Abriu uma nova aba','Opened a new tab')+where)
      }
      if(cmd.action==='close'){
        await browser('close',app.key,undefined)
        learn(app)
        return done(t('Fechei a aba','Closed the tab')+where+'.',t('Fechou uma aba','Closed a tab')+where)
      }
      if(cmd.action==='move'){
        const {already}=await browser('move',app.key,cmd.to)
        if(already)return say(t('A janela já está nessa tela.','The window is already on that display.'))
        return done(t('Levei a janela para a outra tela','Moved the window to the other display')+where+'.',t('Mudou a janela de tela','Moved the window')+where)
      }
      if(cmd.action==='look'){
        const {image}=await call('look',{app:app.file})
        // Only here a picture leaves the Mac: he asked what this window shows.
        const answer=await see({image,question:cmd.question,en}).catch(()=>{throw Error('sight')})
        return say(answer||t('Não consegui ler a tela.','I could not read the screen.'))
      }
      if(cmd.action==='type'){
        const field=await call('field',{app:app.file})
        return perform({kind:'type',text:cmd.text,name:cmd.text,held:field.token,project,en,app})
      }
      const found=await call('find',{app:app.file,name:cmd.name}),name=found.name
      if(risky.test(simple(name))){await call('drop');return problem('risky',en)}
      const click={kind:'click',name,held:found.token,project,en,app}
      if(found.guess===false)return perform(click)
      const token=randomUUID()
      pending={...click,token,expires:now()+life}
      return {type:'proposal',mac:true,kind:'mac',token,text:name,project,ms:life,editable:false,
        detail:t('Clicar','Click')+where+':\n'+name,image:found.image,
        say:t('Pela imagem, acho que ','From the picture, I think ')+name+t(' fica aqui',' is here')+where+t('. Clicar. Confirma? Diga: sim, pode.','. Click it. Confirm?')}
    }catch(e){return problem(e.message,en,cmd.name)}
  }

  async function perform(p){
    const t=(a,b)=>p.en?b:a,where=t(' em ',' in ')+label(p.app,p.en)
    try{
      const result=await call(p.kind,p.kind==='type'?{token:p.held,text:p.text}:{token:p.held})
      used(p.app)
      if(p.kind==='click')learn(p.app)
      // What was typed can be private, so only the place is recorded.
      try{write(p.project,'mac',p.kind==='type'?t('Digitou um texto','Typed text')+where:t('Clicou em ','Clicked ')+p.name+where)}catch{console.warn('Action log failed')}
      return {type:'done',mac:true,kind:'mac',log:log(p.project),say:p.kind==='type'?t('Digitei.','Typed.'):
        result.unsure?t('Mandei o clique, mas o aplicativo não respondeu. Confira a tela.','I sent the click, but the app did not respond. Check the screen.'):t('Cliquei em ','Clicked ')+p.name+'.'}
    }catch(e){return problem(e.message,p.en,p.name)}
  }

  async function alone(work){
    if(busy)throw Error('busy')
    busy=true
    try{return await work()}finally{busy=false}
  }
  // Returns null when the request is not about the Mac.
  async function request(data){
    const {action,project,token,phrase}=data,en=data.en===true
    if(action==='propose'){
      const old=pending
      pending=null
      if(old)engine.call('drop').catch(()=>{})
      if(typeof phrase!=='string'||!phrase.trim()||phrase.length>1500)return null
      return alone(()=>propose(phrase,project,en))
    }
    if(!pending||pending.token!==token)return null
    const valid=pending.project===project&&pending.expires>now()
    const take=()=>{const p=pending;pending=null;return p}
    if(action==='cancel'){take();return {type:'cancelled'}}
    if(action==='confirm'){const p=take();return valid?alone(()=>perform(p)):problem('expired',en)}
    if(action!=='reply'||typeof phrase!=='string'||phrase.length>1500)return null
    const answer=verdict(phrase)
    if(answer==='unclear'&&valid)return {type:'again',mac:true,say:en?'Say yes, confirm. Or say no.':'Não entendi. Diga: sim, pode. Ou diga: não, cancela.'}
    const p=take()
    if(answer==='other')return {type:'other'}
    if(answer==='yes')return valid?alone(()=>perform(p)):problem('expired',en)
    if(answer==='no')return {type:'cancelled',mac:true,say:en?'Cancelled. Nothing was done.':'Cancelado. Nada foi feito.'}
    return say(en?'Nothing was done. Say the whole request again.':'Nada foi feito. Diga o pedido completo de novo.')
  }
  // The same steps and the same refusals, for a tool call of Claude.
  const act=(command,{project,en,question=''})=>alone(()=>carry(command,question,project,en===true))
  return {request,names,act,find:name=>findApp(name,apps())}
}
