import {sound,saveSound} from './talk.js'

// The control center: what Jarvis is doing, what it may do and what it knows.
// Everything shown comes from the server. Nothing here is a sample.
export function central({t,headers,voice,node,confirmText=confirm,onHalt=()=>{}}){
  const el=id=>document.getElementById(id),box=el('central'),body=el('centralBody'),nav=el('centralTabs')
  let tab='tasks',data=null,version=0
  const tabs=()=>({tasks:t('Tarefas','Tasks'),notices:t('Avisos','Notices'),memory:t('Memória','Memory'),permissions:t('Permissões','Permissions'),
    integrations:t('Integrações','Integrations'),voice:t('Voz','Voice'),log:t('Registro','Activity')})
  const when=at=>at?new Date(at).toLocaleString(undefined,{dateStyle:'short',timeStyle:'short'}):'—'
  async function send(fields={action:'view'}){
    const mine=++version
    try{
      const res=await fetch('/central',{method:'POST',headers,body:JSON.stringify(fields)}),value=await res.json()
      if(!res.ok)throw Error(value.error)
      if(mine===version||fields.action!=='view'){data=value;onHalt(data.settings.halted);render()}
      return true
    }catch(e){
      el('centralNote').textContent=e.message&&!['failed','Failed to fetch'].includes(e.message)?e.message:t('Não deu certo. Recarregue e confira.','That did not work. Reload and check.')
      return false
    }
  }
  const button=(text,parent,click,kind='')=>{const b=node('button',text,parent);b.type='button';b.className=kind;b.onclick=async()=>{b.disabled=true;try{await click()}finally{b.disabled=false}};return b}
  const row=(parent=body)=>{const r=node('div','',parent);r.className='centralRow';return r}
  const choice=(label,options,value,change,parent=body)=>{
    const l=node('label',label,parent),s=node('select','',l)
    l.className='centralField'
    s.append(...options.map(([v,text])=>new Option(text,v)));s.value=String(value);s.onchange=()=>change(s.value)
    return s
  }
  const toggle=(label,value,change,parent=body)=>{
    const l=node('label','',parent),i=node('input','',l)
    l.className='centralToggle';i.type='checkbox';i.checked=value;i.onchange=()=>change(i.checked);node('span',label,l)
  }
  const range=(label,min,max,step,value,change,parent=body)=>{
    const l=node('label',label,parent),i=node('input','',l),out=node('output',String(value),l)
    l.className='centralField';Object.assign(i,{type:'range',min,max,step});i.value=value
    i.oninput=()=>{out.textContent=i.value};i.onchange=()=>change(Number(i.value))
  }
  const names=()=>({waiting:t('Aguardando','Waiting'),planning:t('Planejando','Planning'),running:t('Executando','Running'),approval:t('Aguardando autorização','Needs your yes'),
    paused:t('Pausada','Paused'),done:t('Concluída','Done'),cancelled:t('Cancelada','Cancelled'),failed:t('Falhou','Failed'),refused:t('Recusada','Refused')})
  const pages={
    tasks(){
      if(data.over)node('p',t('O limite mensal foi atingido. As tarefas em segundo plano estão paradas.','The monthly limit was reached. Background tasks are stopped.'),body).className='centralWarn'
      if(!data.tasks.length)node('p',t('Nenhuma tarefa ainda. Diga, por exemplo: “pesquise em segundo plano…”.','No tasks yet.'),body)
      for(const j of data.tasks){
        const card=node('details','',body),head=node('summary','',card)
        card.className='centralCard'
        const state=node('span',names()[j.state]||j.state,head);state.className='centralState';state.dataset.state=j.state
        node('b',j.title,head);node('small',when(j.updated),head)
        if(j.ask){card.open=true;node('p',t('Quer fazer: ','Wants to: ')+j.ask,card);const r=row(card)
          button(t('Autorizar','Allow'),r,()=>send({action:'approve',id:j.id,value:true}),'primary');button(t('Não autorizar','Do not allow'),r,()=>send({action:'approve',id:j.id,value:false}))}
        if(j.error)node('p',j.error,card).className='centralWarn'
        for(const s of j.steps.slice(-12))node('small',when(s.at)+' · '+s.text,card)
        if(j.result)node('pre',j.result,card)
        const r=row(card),act=(text,value)=>button(text,r,()=>send({action:'task',id:j.id,value}))
        if(['waiting','planning','running'].includes(j.state))act(t('Pausar','Pause'),'pause')
        if(j.state==='paused')act(t('Retomar','Resume'),'resume')
        if(['failed','cancelled'].includes(j.state))act(t('Tentar de novo','Try again'),'retry')
        if(['waiting','planning','running','approval','paused'].includes(j.state))act(t('Cancelar','Cancel'),'cancel')
      }
      node('h3',t('Lembretes e rotinas','Reminders and routines'),body)
      if(!data.routines.length)node('p',t('Nenhum ativo.','None active.'),body)
      for(const r of data.routines){const l=row();node('span',when(r.at)+' · '+(r.kind==='task'?t('Rotina: ','Routine: '):'')+r.text+(r.repeat==='none'?'':' · '+({hourly:t('a cada hora','hourly'),daily:t('todo dia','daily'),weekdays:t('dias úteis','weekdays'),weekly:t('toda semana','weekly'),monthly:t('todo mês','monthly')}[r.repeat])),l);button(t('Cancelar','Cancel'),l,()=>send({action:'routine',id:r.id}))}
    },
    notices(){
      if(!data.notices.length)node('p',t('Nenhum aviso.','No notices.'),body)
      for(const n of data.notices){const l=row();node('span',n.text,l);node('small',when(n.at),l)}
      if(data.notices.some(n=>!n.seen))send({action:'seen'})
    },
    memory(){
      const form=node('form','',body),input=node('input','',form)
      form.className='centralRow';input.type='text';input.maxLength=240;input.placeholder=t('Algo que o Jarvis deve lembrar sobre você','Something Jarvis should remember');input.ariaLabel=input.placeholder
      const save=node('button',t('Guardar','Save'),form);save.className='primary'
      form.onsubmit=e=>{e.preventDefault();if(input.value.trim())send({action:'fact-add',value:input.value.trim()})}
      if(!data.facts.length)node('p',t('A memória está vazia.','Memory is empty.'),body)
      for(const f of data.facts){
        const l=row(),i=node('input','',l);i.type='text';i.value=f.text;i.maxLength=240;i.ariaLabel=t('Memória','Memory')
        button(t('Salvar','Save'),l,()=>i.value.trim()&&i.value!==f.text&&send({action:'fact-edit',id:f.id,value:i.value}))
        button(t('Esquecer','Forget'),l,()=>confirmText(t('Esquecer esta memória? Não dá para desfazer pelo painel.','Forget this memory? The panel cannot undo it.'))&&send({action:'fact-delete',id:f.id}))
      }
      if(data.facts.length)button(t('Exportar','Export'),row(),()=>{
        const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data.facts,null,2)],{type:'application/json'}));a.download='memoria-jarvis.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)})
      node('small',t('Senhas, documentos e números de conta são recusados.','Passwords, documents and account numbers are refused.'),body)
    },
    permissions(){
      const s=data.settings,set=(key,value)=>send({action:'set',key,value})
      choice(t('Autonomia','Autonomy'),[[1,t('1 · Assistido: pergunta antes de qualquer ação','1 · Assisted: asks before any action')],[2,t('2 · Operacional: faz o que é reversível, pergunta o resto','2 · Operational: does what is reversible')],[3,t('3 · Autônomo: só pergunta o que é crítico','3 · Autonomous: asks only what is critical')]],s.level,v=>set('level',Number(v)))
      node('small',t('Em qualquer nível, depois de ler páginas, arquivos ou e-mails, o Jarvis pede o seu sim antes de mudar algo.','At any level, after reading pages, files or mail, Jarvis asks before changing anything.'),body)
      choice(t('Modelo','Model'),Object.entries(data.models),s.model,v=>set('model',v))
      const cost=node('label',t('Limite mensal estimado, em dólares (0 = sem limite)','Estimated monthly limit in dollars (0 = none)'),body),c=node('input','',cost);cost.className='centralField';c.type='number';c.min=0;c.max=10000;c.value=s.budget;c.onchange=()=>set('budget',Number(c.value)||0)
      node('small',t('Neste mês: US$ ','This month: US$ ')+data.spent.toFixed(2)+t(' pelo preço da API. É só uma medida: o uso conta no seu plano, sem cobrança separada.',' at API prices. Only a measure: use counts toward your plan.'),body)
      toggle(t('Modo privado: a conversa não entra no histórico nem na memória','Private mode: talk is not saved'),s.private,v=>set('private',v))
      node('h3',t('Ferramentas','Tools'),body)
      const risks={read:t('só consulta','reads'),local:t('reversível','reversible'),change:t('altera','changes'),critical:t('crítica','critical')}
      for(const tool of data.tools){
        const l=row();node('span',tool.title,l);node('small',risks[tool.risk],l)
        const options=[['ask',t('Seguir o nível','Follow the level')],['block',t('Bloquear','Block')]]
        if(['local','change'].includes(tool.risk))options.splice(1,0,['allow',t('Sempre permitir','Always allow')])
        const pick=node('select','',l);pick.ariaLabel=tool.title;pick.append(...options.map(([v,x])=>new Option(x,v)));pick.value=tool.grant;pick.onchange=()=>send({action:'grant',tool:tool.name,value:pick.value})
      }
      button(t('Restaurar padrão','Restore defaults'),row(),()=>send({action:'reset'}))
    },
    integrations(){
      node('p',t('Usam os conectores já ligados à sua conta do Claude. Para ligar ou desligar um deles, abra claude.ai em Configurações, Conectores.','These use the connectors of your Claude account. Manage them in claude.ai, Settings, Connectors.'),body)
      for(const i of data.integrations){const l=row();node('span',i.title,l);node('small',i.ok===null?t('Ainda não testado desde que o Jarvis iniciou','Not tested since start'):(i.ok?t('Respondeu em ','Answered at '):t('Falhou em ','Failed at '))+when(i.at),l)
        const b=button(t('Testar','Test'),l,async()=>{b.textContent=t('Testando…','Testing…');await send({action:'test',value:i.id})})}
      node('p',t('GitHub, Supabase e Vercel continuam nas áreas próprias do painel.','GitHub, Supabase and Vercel stay in their own areas.'),body)
    },
    voice(){
      const s=sound(),o=voice.options(),set=change=>{saveSound(change)}
      choice(t('Voz','Voice'),o.voices,o.current,v=>voice.choose(v))
      range(t('Velocidade','Speed'),.9,1.5,.05,o.pace,v=>localStorage.setItem('jarvisPace',v))
      range(t('Volume','Volume'),.2,2,.05,s.volume,v=>set({volume:v}))
      range(t('Silêncio que encerra a frase, em segundos','Silence that ends a sentence, in seconds'),.4,2,.05,s.silence,v=>set({silence:v}))
      choice(t('Sensibilidade do microfone','Microphone sensitivity'),[[1,t('Baixa','Low')],[2,t('Normal','Normal')],[3,t('Alta','High')]],s.gate,v=>set({gate:Number(v)}))
      toggle(t('Falar por cima interrompe o Jarvis','Talking over Jarvis interrupts it'),s.barge,v=>set({barge:v}))
      choice(t('Sensibilidade da interrupção','Interruption sensitivity'),[[1,t('Baixa','Low')],[2,t('Normal','Normal')],[3,t('Alta','High')]],s.bargeLevel,v=>set({bargeLevel:Number(v)}))
      toggle(t('Esperar pela palavra “Jarvis”','Wait for the word “Jarvis”'),s.wake,v=>voice.wake(v))
      toggle(t('Exigir “Ei, Jarvis” ou “My Jarvis”','Require “Hey, Jarvis”'),s.wakeStrict,v=>set({wakeStrict:v}))
      toggle(t('Continuar ouvindo com outra janela na frente','Keep listening behind other windows'),s.background,v=>set({background:v}))
      node('small',t('Enquanto espera pelo nome, o microfone fica aberto. O que você diz sem “Jarvis” é reconhecido neste Mac e descartado.','While waiting, the microphone is open. What you say without “Jarvis” is recognized on this Mac and dropped.'),body)
      const devices=node('div','',body)
      navigator.mediaDevices?.enumerateDevices().then(list=>{
        const of=(kind,none)=>[['',none],...list.filter(d=>d.kind===kind&&d.deviceId&&d.deviceId!=='default').map((d,i)=>[d.deviceId,d.label||t('Aparelho ','Device ')+(i+1)])]
        choice(t('Microfone','Microphone'),of('audioinput',t('Padrão do Mac','Mac default')),s.mic,v=>set({mic:v}),devices)
        if(window.AudioContext?.prototype.setSinkId)choice(t('Saída de som','Output'),of('audiooutput',t('Padrão do Mac','Mac default')),s.out,v=>set({out:v}),devices)
      }).catch(()=>{})
      const l=row();button(t('Testar voz','Test voice'),l,()=>voice.try())
      const meter=node('progress','',l);meter.max=1;meter.value=0;meter.hidden=true;meter.ariaLabel=t('Nível do microfone','Microphone level')
      button(t('Testar microfone','Test microphone'),l,async()=>{
        let stream,ctx
        try{
          stream=await navigator.mediaDevices.getUserMedia({audio:s.mic?{deviceId:s.mic}:true});ctx=new AudioContext()
          const a=ctx.createAnalyser(),b=new Float32Array(a.fftSize);ctx.createMediaStreamSource(stream).connect(a);meter.hidden=false
          let top=0
          for(let i=0;i<50;i++){await new Promise(r=>setTimeout(r,80));a.getFloatTimeDomainData(b);const v=Math.min(1,Math.sqrt(b.reduce((n,x)=>n+x*x,0)/b.length)*8);meter.value=v;top=Math.max(top,v)}
          el('centralNote').textContent=top>.08?t('O microfone está captando som.','The microphone hears sound.'):t('Quase nenhum som. Confira o microfone escolhido.','Almost no sound. Check the chosen microphone.')
        }catch{el('centralNote').textContent=t('O navegador não liberou o microfone.','The browser did not allow the microphone.')}
        finally{stream?.getTracks().forEach(x=>x.stop());ctx?.close();meter.hidden=true}
      })
      button(t('Restaurar padrão','Restore defaults'),l,()=>{localStorage.removeItem('jarvisSound');localStorage.removeItem('jarvisPace');render()})
    },
    log(){
      node('h3',t('Medidas deste mês','This month'),body)
      const wrap=node('div','',body),table=node('table','',wrap),line=(cells,tag)=>{const r=node('tr','',table);for(const c of cells)node(tag,String(c),r)}
      wrap.className='tableWrap'
      const sec=v=>v==null?'—':(v/1000).toFixed(1)+' s'
      line([t('Uso','Use'),t('Vezes','Calls'),t('Sucesso','Success'),t('1º texto','First text'),t('Tempo médio','Average'),'Tokens','US$'],'th')
      const uses={chat:t('Conversa','Talk'),task:t('Segundo plano','Background'),code:t('Programação','Code'),document:t('Documentos','Documents'),service:t('Serviços','Services'),short:t('Tarefas curtas','Short jobs')}
      const label=k=>uses[k]||data.tools.find(x=>'tool:'+x.name===k)?.title||k
      for(const u of data.usage)line([label(u.kind),u.calls,Math.round(u.ok*100/u.calls)+'%',sec(u.first),sec(u.ms),u.tokens??'—',u.cost==null?'—':u.cost.toFixed(3)],'td')
      node('h3',t('O que as ferramentas fizeram','What the tools did'),body)
      if(!data.log.length)node('p',t('Nada ainda.','Nothing yet.'),body)
      for(const r of data.log){const l=row();node('span',r.summary,l);node('small',(names()[r.state]||r.state)+' · '+when(r.at),l)}
    }
  }
  function render(){
    if(!box.open||!data)return
    el('centralTitle').textContent=t('Central do Jarvis','Jarvis control center')
    el('centralClose').ariaLabel=t('Fechar','Close')
    const stop=el('centralStop'),halted=data.settings.halted
    stop.textContent=halted?t('Religar o Jarvis','Turn Jarvis back on'):t('Parar tudo','Stop everything')
    stop.classList.toggle('primary',halted)
    nav.replaceChildren()
    for(const [key,name] of Object.entries(tabs())){const b=button(name,nav,()=>{tab=key;el('centralNote').textContent='';return send()});b.setAttribute('aria-pressed',key===tab);b.disabled=false}
    const top=body.scrollTop,open=[...body.querySelectorAll('details[open] b')].map(b=>b.textContent)
    body.replaceChildren()
    pages[tab]()
    for(const d of body.querySelectorAll('details'))if(open.includes(d.querySelector('b').textContent))d.open=true
    body.scrollTop=top
  }
  el('centralClose').onclick=()=>box.close()
  el('centralStop').onclick=()=>send({action:data?.settings.halted?'release':'emergency'})
  box.addEventListener('keydown',e=>{if(e.key==='Escape')box.close()})
  return {show(which='tasks'){tab=pages[which]?which:'tasks';if(!box.open)box.show();return send()},
    // While he types in a field, a refresh would take the text away.
    refresh(){if(box.open&&['tasks','notices','log'].includes(tab)&&!box.contains(document.activeElement?.closest?.('input,select')))send()},
    stop:()=>send({action:'emergency'})}
}
