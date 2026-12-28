import {randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createServer} from 'node:net'
import {existsSync,readdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir,homedir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {simple} from './voice-utils.js'
import {verdict} from './actions.mjs'
import {app as opensky} from './desktop.mjs'

// Spoken control of this Mac. Fixed rules read the request, never a model.
// Opening an app, folder or site needs no permission. Everything else goes to
// the engine inside Opensky, and clicks and typing wait for a "sim".
const life=60000,recent=600000
const exec=promisify(execFile)

// Portuguese names for apps that are stored under an English name.
const aliases={calculadora:'Calculator',notas:'Notes',lembretes:'Reminders',calendario:'Calendar',agenda:'Calendar',ajustes:'System Settings','ajustes do sistema':'System Settings',
  configuracoes:'System Settings','configuracoes do sistema':'System Settings','preferencias do sistema':'System Settings',fotos:'Photos',musica:'Music','apple music':'Music',mapas:'Maps',mensagens:'Messages',
  tempo:'Weather',clima:'Weather','previsao do tempo':'Weather',relogio:'Clock',gravador:'VoiceMemos','gravador de voz':'VoiceMemos','pre visualizacao':'Preview',visualizacao:'Preview','editor de texto':'TextEdit','text edit':'TextEdit',
  livros:'Books',contatos:'Contacts',atalhos:'Shortcuts',senhas:'Passwords',chrome:'Google Chrome','google crome':'Google Chrome',crome:'Google Chrome',navegador:'Safari','loja de aplicativos':'App Store',
  dicionario:'Dictionary',bolsa:'Stocks',casa:'Home',buscar:'FindMy',diario:'Journal','monitor de atividade':'Activity Monitor','utilitario de disco':'Disk Utility','whats app':'WhatsApp',zap:'WhatsApp',nubeiras:'Numbers','cap cut':'CapCut','facetime':'FaceTime','final cut':'Final Cut Pro'}
const shown={Calculator:'Calculadora',Notes:'Notas',Reminders:'Lembretes',Calendar:'Calendário','System Settings':'Ajustes do Sistema',Photos:'Fotos',Music:'Música',Maps:'Mapas',Messages:'Mensagens',Weather:'Tempo',Clock:'Relógio',Preview:'Pré-Visualização',Contacts:'Contatos',Books:'Livros',Passwords:'Senhas'}
const folders={downloads:'Downloads',transferencias:'Downloads',documentos:'Documents',documents:'Documents',mesa:'Desktop','area de trabalho':'Desktop',desktop:'Desktop',imagens:'Pictures',pictures:'Pictures',filmes:'Movies',videos:'Movies',musicas:'Music'}
// These approve things, hold secrets or run commands, so they get no input.
const closed=/^(?:terminal|iterm\d*|warp|ghostty|kitty|alacritty|wezterm|hyper|claude.*|chatgpt.*|codex.*|cursor|opensky|system settings|passwords|keychain access|1password.*|bitwarden|lastpass|dashlane|script editor|automator|shortcuts|disk utility|migration assistant|screen sharing|iphone mirroring)$/
// Also what Opensky's own list may miss in Portuguese.
const risky=/\b(?:pag(?:a|ar|ue|amento)|compr(?:a|ar|e)|assin(?:a|ar|e)|transfer(?:e|ir|encia)|pix|doar|envi(?:a|ar|e)|mandar|send|public(?:a|ar)|publique|publish|post(?:a|ar|e)?|compartilhar|share|responder|exclu(?:i|a|ir)|apag(?:a|ar|ue)|delet\w*|remov\w*|limpar|esvaziar|format(?:a|ar)|desinstalar|erase|trash|buy|pay|subscribe|aceit\w*|accept|concord\w*|agree|autoriz\w*|authorize|permit\w*|allow|aprov\w*|approve|confirm\w*|merge|deploy|implantar|sair|encerrar|log ?out|sign ?out|senha|password|instalar|install)\b/

export function applications(home=homedir(),read=readdirSync){
  const found=new Map([['Finder','/System/Library/CoreServices/Finder.app']])
  const scan=(dir,deep)=>{
    let items=[]
    try{items=read(dir,{withFileTypes:true})}catch{return}
    for(const item of items){
      if(item.name.startsWith('.'))continue
      if(item.name.endsWith('.app')){const name=item.name.slice(0,-4);if(!found.has(name))found.set(name,join(dir,item.name))}
      else if(deep&&item.isDirectory())scan(join(dir,item.name),false)
    }
  }
  for(const dir of ['/Applications','/System/Applications',join(home,'Applications')])scan(dir,true)
  // Safari is a link into a system volume there.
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
  let raw=phrase.trim().replace(/\b([nd])['’]([oa]s?)\b/giu,'$1$2').replace(/^(?:(?:por favor|please|agora|ent[aã]o|pode|voc[eê] pode)[,\s]+)+/iu,'')
  // "Abronotas" and "Abre-se no Chrome" are what Whisper makes of "abra o …".
  const glued=raw.match(/^abr[aeo](?:-se\s+n?[oa]?\s*|\s*)(\p{L}.*)$/iu)
  if(glued&&!/^abr[aeo]\s/i.test(raw)&&!/^abrir\b/i.test(raw)){
    const hit=findApp(clean(glued[1]),apps)
    if(hit)return {action:'open',app:hit}
  }
  let app
  const both=raw.match(/^(?:abra|abre|abrir|abri|open)\s+(.+?)\s*,?\s+(?:e|and)\s+((?:digit|cliqu|clic|clik|rol|desc|desç|type|click|scroll).+)$/iu)
  if(both){
    app=findApp(clean(both[1]),apps)
    if(!app)return {action:'unknown',name:clean(both[1])}
    raw=both[2]
  }
  const s=simple(raw)
  const look=raw.match(/^(?:o que|oque|what)\s+(?:(?:que\s+)?(?:tem|est[aá]|aparece|voc[eê] v[eê]|h[aá]|is|do you see)\s+)+(?:escrito\s+|aparecendo\s+)?(?:n?a|na minha|on (?:the|my))\s+(?:tela|screen)\b(.*)$/iu)||
    raw.match(/^(?:descreva|descreve|leia|l[eê]|olhe|olha|describe|read|look at)\s+(?:para\s+)?(?:a|the|my)?\s*(?:minha\s+)?(?:tela|screen)\b(.*)$/iu)
  if(look){
    const at=place(' '+look[1].trim(),apps)
    return {action:'look',app:at.app||app,question:clean(raw)}
  }
  const scroll=raw.match(/^(?:rol[ea]|rolar|cole(?=\s+(?:para|pra)\s+(?:baixo|cima)\b)|des[cç][ae]|descer|sub[aei]|subir|scroll)\b(.*)$/iu)
  if(scroll){
    const at=place(scroll[1],apps),rest=simple(at.text)
    if(!/^(?:(?:a|o|the|um pouco|mais|pagina|tela|page|screen|para|pra|baixo|cima|down|up|agora|por favor)\s*)*$/.test(rest))return null
    const up=/^sub/.test(s)||/\b(?:cima|up)\b/.test(rest)
    if(!up&&!/^desc|^desç/.test(s)&&!/\b(?:baixo|down)\b/.test(rest))return null
    return {action:'scroll',app:at.app||app,dy:up?-600:600}
  }
  const type=raw.match(/^(?:digite|digita|digitar|type)\s*[:,]?\s+(.+)$/isu)
  if(type){
    const at=place(type[1],apps),text=clean(at.text)
    return text?{action:'type',app:at.app||app,text}:null
  }
  const click=raw.match(/^(?:clique|clica|clicar|clic|click)\s+(?:(?:em|no|na|nos|nas|on|the)\s+)?(?:(?:o|a)\s+)?(?:(?:bot[aã]o|link|[ií]cone|menu|aba|op[cç][aã]o|button)\s+(?:de\s+|do\s+|da\s+)?)?(.+)$/iu)
  if(click){
    const at=place(click[1],apps),name=clean(at.text)
    return name&&name.length<=80?{action:'click',app:at.app||app,name}:null
  }
  const open=raw.match(/^(?:abra|abre|abrir|abri|abro|inicie|inicia|open|start)\s+(.+)$/iu)
  if(!open)return null
  const what=clean(open[1].replace(/[\s,]+(?:por favor|agora|pra mim|para mim|please|now)[.!]*$/iu,''))
  const folder=what.match(/^(?:a |the )?(?:pasta|folder)\s+(?:de |do |da |dos |das )?(.+)$/iu)
  if(folder){
    const name=folders[simple(folder[1])]
    return name?{action:'folder',name,said:folder[1]}:{action:'unknown',name:folder[1]}
  }
  const site=what.match(/^(?:o |the )?(?:site|p[aá]gina|website)\s+(?:d[oa]s? |de )?(.+)$/iu)
  if(site){
    const host=site[1].toLowerCase().replace(/\s+(?:ponto|dot)\s+/g,'.').replace(/^https?:\/\//,'').replace(/\/+$/,'').replace(/\s+/g,'')
    return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(host)?{action:'site',host}:{action:'address'}
  }
  const found=findApp(what,apps)
  if(found)return {action:'open',app:found}
  if(/^(?:o |the )?(?:app|aplicativo|programa)\s/iu.test(what))return {action:'unknown',name:what.replace(/^(?:o |the )/iu,'')}
  // Otherwise the chat would promise to open something it cannot open.
  const words=simple(what).split(' ')
  if(words.length<=4&&!/\b(?:miss(?:ao|oes)|tarefas?|decis(?:ao|oes)|projetos?|pr|prs|issues?|chamados?|conversas?|chat|task|project)\b/.test(simple(what)))return {action:'unknown',name:what.replace(/^(?:o|a|os|as|the)\s/iu,'')}
  return null
}

// Starts the engine through macOS, so Opensky's own permissions apply to it.
export function createEngine({run=exec,exists=existsSync,wait=15000}={}){
  const script=fileURLToPath(new URL('./mac-engine.cjs',import.meta.url))
  let link,starting,next=0
  const calls=new Map()
  function lost(){
    link=null
    for(const c of calls.values()){clearTimeout(c.timer);c.reject(Error('engine'))}
    calls.clear()
  }
  async function start(){
    if(!exists(opensky))throw Error('missing')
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
        server.listen(join(dir,'s'),()=>run('/usr/bin/open',['-n','-g','-a',opensky,'--env','ELECTRON_RUN_AS_NODE=1','--args',script,dir],{timeout:10000}).catch(reject))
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

const label=(app,en)=>app&&(!en&&shown[app.title]||app.title)
export function createMac({write=()=>{},log=()=>[],engine=createEngine(),run=exec,apps=applications,home=homedir(),now=Date.now}={}){
  let pending=null,last=null,busy=false
  const say=(value,extra)=>({type:'say',mac:true,say:value,...extra})
  const problem=(code,en,name='')=>{
    const t=(a,b)=>en?b:a
    const none=t(' Nada foi feito.',' Nothing was done.')
    if(code==='access'||code==='screen')engine.close()
    const text={
      missing:t('Não achei ','I could not find ')+name+t(' nessa janela.',' in that window.')+none,
      many:t('Há mais de um item com esse nome. Diga o nome completo.','More than one item has that name. Say the full name.')+none,
      access:t('Falta ligar o Opensky em Ajustes, Privacidade e Segurança, Acessibilidade.','Turn on Opensky in Settings, Privacy and Security, Accessibility.')+none,
      screen:t('Para olhar a tela, falta ligar o Opensky em Ajustes, Privacidade e Segurança, Gravação de Tela.','To see the screen, turn on Opensky in Settings, Privacy and Security, Screen Recording.')+none,
      risky:t('Nesse tipo de botão eu não clico. Faça você mesmo.','I do not click that kind of button. Please do it yourself.'),
      secret:t('Há um campo de senha ativo. Eu não digito senhas.','A password field is active. I do not type passwords.'),
      field:t('Clique antes no lugar onde o texto deve entrar e peça de novo.','Click where the text should go first, then ask again.'),
      display:t('A janela precisa estar inteira em uma tela só.','The whole window must be on one display.')+none,
      window:t('Não consegui ler a janela desse aplicativo.','I could not read that app’s window.')+none,
      front:t('Não consegui trazer o aplicativo para a frente.','I could not bring the app to the front.')+none,
      changed:t('A janela mudou, então parei. Confira a tela e peça de novo.','The window changed, so I stopped. Check the screen and ask again.'),
      control:t('Você assumiu o controle, então parei. Confira a tela.','You took control, so I stopped. Check the screen.'),
      expired:t('Essa proposta expirou.','That proposal expired.')+none,
      noapp:t('O Opensky não está em Aplicativos.','Opensky is not in Applications.')+none
    }[code]
    return say(text||t('O motor do Opensky não respondeu como esperado. Confira a tela antes de repetir.','The Opensky engine did not respond as expected. Check the screen before trying again.'))
  }
  const call=(op,data)=>engine.call(op,data).catch(e=>{throw e.message==='missing'&&op!=='find'?Error('noapp'):e})
  function used(app){last={app,at:now()}}

  async function propose(phrase,project,en){
    const t=(a,b)=>en?b:a
    const cmd=macCommand(phrase,apps())
    if(!cmd)return null
    if(cmd.action==='unknown')return say(t('Não encontrei ','I could not find ')+cmd.name+t(' neste Mac.',' on this Mac.'))
    if(cmd.action==='address')return say(t('Diga o endereço completo, como github ponto com.','Say the full address, such as github dot com.'))
    const record=text=>{try{write(project,'mac',text)}catch{console.warn('Action log failed')}}
    const done=(value,text)=>{record(text);return {type:'done',mac:true,kind:'mac',log:log(project),say:value}}
    if(cmd.action==='folder'||cmd.action==='site'||cmd.action==='open'){
      const title=label(cmd.app,en)||cmd.said||cmd.host
      const args=cmd.action==='open'?['-a',cmd.app.file]:[cmd.action==='site'?'https://'+cmd.host:join(home,cmd.name)]
      try{await run('/usr/bin/open',args,{timeout:10000})}
      catch{return say(t('Não consegui abrir ','I could not open ')+title+'.')}
      if(cmd.app)used(cmd.app)
      return done(t('Abrindo ','Opening ')+title+'.',t('Abriu ','Opened ')+title)
    }
    const app=cmd.app||(last&&now()-last.at<recent?last.app:null)
    if(!app)return say(t('Em qual aplicativo? Diga o pedido com o nome dele no fim, como: no Safari.','In which app? Say the request with its name at the end, such as: in Safari.'))
    const where=t(' em ',' in ')+label(app,en)
    if(cmd.action!=='scroll'&&closed.test(app.key))return say(label(app,en)+t(' fica fora do meu alcance por segurança.',' is off limits for safety.'))
    if(cmd.action==='click'&&risky.test(simple(cmd.name)))return problem('risky',en)
    used(app)
    try{
      if(cmd.action==='scroll'){
        await call('scroll',{app:app.file,dy:cmd.dy})
        return done(t('Pronto.','Done.'),t('Rolou a tela','Scrolled')+where)
      }
      if(cmd.action==='look'){
        const {answer}=await call('look',{app:app.file,question:cmd.question,en})
        return say(answer||t('Não consegui ler a tela.','I could not read the screen.'))
      }
      let found
      if(cmd.action==='type'){
        found=await call('field',{app:app.file})
        pending={kind:'type',text:cmd.text,name:cmd.text}
      }else{
        found=await call('find',{app:app.file,name:cmd.name})
        if(risky.test(simple(found.name))){await call('drop');return problem('risky',en)}
        pending={kind:'click',name:found.name}
      }
      Object.assign(pending,{token:randomUUID(),held:found.token,expires:now()+life,project,en,app})
      const {token,name}=pending
      const value=cmd.action==='type'?t('Digitar','Type')+where+': '+name:
        found.guess?t('Pela imagem, acho que ','From the picture, I think ')+name+t(' fica aqui',' is here')+where+t('. Clicar','. Click it'):
        t('Clicar em ','Click ')+name+where
      return {type:'proposal',mac:true,kind:'mac',token,text:name,project,ms:life,editable:false,
        detail:(cmd.action==='type'?t('Digitar','Type'):t('Clicar','Click'))+where+':\n'+name,image:found.image,
        say:value+t('. Confirma? Diga: sim, pode.','. Confirm?')}
    }catch(e){return problem(e.message,en,cmd.name)}
  }

  async function perform(p){
    const t=(a,b)=>p.en?b:a,where=t(' em ',' in ')+label(p.app,p.en)
    try{
      const result=await call(p.kind,p.kind==='type'?{token:p.held,text:p.text}:{token:p.held})
      used(p.app)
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
  return {request}
}
