import {orbit} from './dashboard.js'
import {aboutWork,intent,macLike,localVoices,detector,segments,hints,sentences,wakeWord,ownVoice,overlap} from './voice-utils.js'

const mic='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg>'
// Sound choices stay in this browser, which knows its microphones and speakers.
export const soundDefaults={volume:1,barge:true,bargeLevel:2,wake:false,wakeStrict:false,background:false,silence:.55,gate:2,mic:'',out:''}
export function sound(){
  try{return {...soundDefaults,...JSON.parse(localStorage.getItem('jarvisSound')||'{}')}}catch{return {...soundDefaults}}
}
export const saveSound=change=>{const next={...sound(),...change};localStorage.setItem('jarvisSound',JSON.stringify(next));return next}
const doing={read_webpage:['Lendo a página…','Reading the page…'],use_service:['Consultando seus serviços…','Checking your services…'],analyze_document:['Analisando o documento…','Analyzing the document…'],read_file:['Lendo o arquivo…','Reading the file…'],
  search_files:['Procurando arquivos…','Looking for files…'],look_at_screen:['Olhando a tela…','Looking at the screen…'],get_project_context:['Consultando o projeto…','Checking the project…'],create_event:['Criando o evento…','Creating the event…']}
export function talk({ui=()=>{},emergency=()=>{},state,t,headers,ask,project,desktop,action,sync,applied}){
  const el=id=>document.getElementById(id)
  const box=el('voiceBox'),main=el('voiceMain'),end=el('voiceEnd'),again=el('voiceRepeat')
  const text=el('voiceText'),reply=el('voiceReply'),select=el('voiceChoice'),test=el('voiceTest')
  const hands=el('hands'),synth=window.speechSynthesis
  const bars=el('voiceLevel')
  el('voiceOrb').innerHTML=orbit('voice-blue')
  for(let i=0;i<32;i++)bars.append(document.createElement('i'))
  let turn=0,mode='idle',stream,ctx,processor,controller,alarm,chunkEnd,utterance,lang,voices=[]
  let neural=false,natural=false,fast=false,output,playing,waited=false,detail=''
  // One spoken proposal at a time. The server holds it and decides if it is valid.
  let offer=null,asked=0,offerEnd
  // A request about the Mac puts another app in front. The dialog stays open
  // behind it only until that request ends, and hears only its answer.
  let away=false
  const notices=[]
  // `ear` listens for Edson talking over an answer. `guard` waits for the name.
  // `kept` holds the microphone while a sentence that may be only the name is read.
  let ear=null,guard=null,kept=null,deaf=false,resting=false
  const free=()=>away||sound().background
  const microphone=()=>({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true,...(sound().mic?{deviceId:sound().mic}:{})}})
  function shut(open){
    if(!open)return
    open.closed=true
    if(open.node)open.node.port.onmessage=null
    open.source?.getTracks().forEach(tr=>tr.stop())
    open.audio?.close().catch(()=>{})
  }
  // One microphone, delivered in pieces of 32 ms.
  async function microphoneInto(open,heard){
    try{
      open.audio=new AudioContext({sampleRate:16000})
      await open.audio.resume()
      await open.audio.audioWorklet.addModule('/recorder.js')
      open.source=await navigator.mediaDevices.getUserMedia(microphone())
      if(open.closed){shut(open);return false}
      open.node=new AudioWorkletNode(open.audio,'jarvis-pcm')
      open.node.port.onmessage=({data})=>heard(data)
      open.audio.createMediaStreamSource(open.source).connect(open.node).connect(open.audio.destination)
      return true
    }catch{shut(open);return false}
  }
  function compact(on){
    if(box.open){box.close()}
    box.dataset.compact=on?'1':''
    on?box.show():box.showModal()
    el('voiceCompact').textContent=on?'⤢':'–'
    el('voiceCompact').ariaLabel=on?t('Expandir','Expand'):t('Compactar','Compact')
  }
  const cut=el('voiceInterrupt')
  function unlock(){
    if(!window.AudioContext)return
    if(!output||output.state==='closed')output=new AudioContext()
    output.resume().catch(()=>{})
    if(sound().out)output.setSinkId?.(sound().out).catch(()=>{})
  }
  const valid=id=>id===turn&&box.open&&(!document.hidden||free())
  function release(){
    clearTimeout(alarm)
    if(processor){processor.port.onmessage=null;processor.disconnect();processor=null}
    stream?.getTracks().forEach(tr=>tr.stop())
    stream=null
    if(ctx){ctx.close().catch(()=>{});ctx=null}
    chunkEnd=null
    for(const b of bars.children)b.style.height=''
  }
  function interrupt(){
    turn++
    shut(ear);ear=null
    shut(guard);guard=null
    shut(kept);kept=null
    release()
    controller?.abort()
    controller=null
    if(playing){playing.onended=null;playing.stop();playing=null}
    if(utterance){utterance=null;synth.cancel()}
  }
  function drop(tell=true){
    clearTimeout(offerEnd)
    if(offer&&tell)action({action:'cancel',project:offer.project,token:offer.token}).catch(()=>{})
    offer=null;asked=0
    el('offerImage').hidden=true;el('offerImage').removeAttribute('src')
  }
  function show(stage,message){
    box.dataset.stage=stage
    el('core').dataset.stage=stage
    mode=stage
    el('voiceState').textContent=message
    const active=['record','waiting','transcribing','thinking','speaking','standby'].includes(stage)
    const task=!!offer
    // A spoken turn stays spoken. Its text appears when the conversation rests.
    el('voiceLog').hidden=active&&!!voices.length
    el('taskOffer').hidden=!task
    el('voiceSave').disabled=el('voiceDiscard').disabled=['transcribing','thinking'].includes(stage)
    main.hidden=active&&stage!=='record'
    main.textContent=stage==='record'?t('Enviar agora','Send now'):t('Falar','Speak')
    cut.hidden=stage!=='speaking'&&stage!=='thinking'
    end.hidden=!active
    end.textContent=stage==='speaking'?t('Parar voz','Stop speech'):t('Cancelar','Cancel')
    again.hidden=active||task||!reply.textContent||!voices.length
    test.disabled=active||task||!voices.length
    select.disabled=stage==='speaking'||!voices.length
    hands.disabled=!voices.length||task
    if(!voices.length)hands.checked=false
    el('speechHelp').textContent=voices.length?
      t('Áudio processado neste Mac. Diga “parar conversa” para encerrar.','Audio processed on this Mac. Say “stop listening” to finish.'):
      t('Sem voz local em português. Instale uma voz brasileira em Acessibilidade no Mac e reabra o navegador. As respostas aparecem em texto.','No local English voice. Install one in Mac Accessibility and restart your browser. Replies will appear as text.')
  }
  function close(){
    resting=true
    drop()
    away=false
    interrupt()
    hands.checked=false // The saved choice comes back in open().
    output?.close().catch(()=>{});output=null
    el('core').dataset.stage='idle'
    if(box.open)box.close()
  }
  function labels(){
    lang=state().en?'en-US':'pt-BR'
    const label=t('Falar com Jarvis','Talk to Jarvis')
    el('voiceOpen').innerHTML=mic+'<span>'+t('Falar','Talk')+'</span>'
    el('talkHere').innerHTML=mic
    for(const id of ['talkHere','voiceOpen','core']){
      el(id).title=label;el(id).ariaLabel=label
    }
    el('readLast').textContent=t('Ouvir resposta','Read aloud')
    el('voiceClose').ariaLabel=t('Encerrar e fechar','End and close')
    again.textContent=t('Ouvir de novo','Replay')
    cut.textContent=t('Minha vez','My turn')
    test.textContent=t('Testar voz','Test voice')
    el('handsLabel').textContent=t('Continuar ouvindo depois de cada resposta','Listen after each reply')
    select.ariaLabel=t('Voz local','Local voice')
    el('voiceSave').textContent=t('Confirmar','Confirm')
    el('voiceDiscard').textContent=t('Não fazer','Do not do it')
  }
  const installed=s=>{neural=!!s.neural;natural=!!s.natural;fast=!!s.fast}
  const pace=()=>Math.min(1.5,Math.max(.9,Number(localStorage.getItem('jarvisPace'))||1.2))
  function options(){
    voices=localVoices(synth?.getVoices()||[],state().en)
    if(neural&&!state().en){
      const list=[['pm_alex','Alex'],['pf_dora','Dora'],['pm_santa','Santa']]
      if(fast)list.unshift(['st_masculina','Rápida masculina'],['st_feminina','Rápida feminina'])
      if(natural)list.push(['cb_masculina','Natural masculina'],['cb_feminina','Natural feminina'])
      voices.unshift(...list.map(([voiceURI,name])=>({voiceURI,name:name+({cb_:' · Chatterbox',st_:' · Supertonic'}[voiceURI.slice(0,3)]||' · Kokoro'),lang:'pt-BR',neural:true})))
    }
    select.replaceChildren(...voices.map(v=>new Option(v.name+' · '+v.lang,v.voiceURI)))
    if(!voices.length)select.add(new Option(t('Sem voz local','No local voice'),''))
    const saved=localStorage.getItem('jarvisVoice17-'+lang)
    if(voices.some(v=>v.voiceURI===saved))select.value=saved
    if(box.open)show(mode,el('voiceState').textContent)
  }
  // The natural voice takes a few seconds to load, so it starts early.
  const warm=()=>fetch('/prepare',{method:'POST',headers,body:JSON.stringify({project:state().current,en:state().en,voice:localStorage.getItem('jarvisVoice17-'+lang)||(state().en?'':'st_masculina')})}).catch(()=>{})
  select.onchange=()=>{localStorage.setItem('jarvisVoice17-'+lang,select.value);warm()}
  synth?.addEventListener('voiceschanged',options)
  fetch('/voice',{headers}).then(r=>r.json()).then(s=>{installed(s);options()}).catch(()=>{})
  function done(message=t('Sua vez','Your turn')+detail){
    interrupt();detail='';show('idle',message)
    if(!offer)away=false
    if(document.hidden&&!free())return close()
    if(!offer&&notices.length)return announce()
    if(!offer&&sound().wake&&!resting)standby()
  }
  function fail(message){
    detail=''
    if(!sound().wake)hands.checked=false
    done(message)
  }
  // Fetch the next sentence while the current one plays. A turn owns all of
  // its fetches and playback, including late completions after interruption.
  function playback(id,resume){
    const voice=voices.find(v=>v.voiceURI===select.value)
    controller??=new AbortController()
    const signal=controller.signal
    const queue=[]
    let finished=false,running=false,started=false
    const error=()=>{if(valid(id))fail(t('Não consegui reproduzir. Teste outra voz.','Playback failed. Try another voice.'))}
    async function render(item){
      const res=await fetch('/speak',{method:'POST',headers,signal,
        body:JSON.stringify({voice:voice.voiceURI,text:item.text,pace:pace()})})
      if(!res.ok)throw Error()
      const pcm=new Int16Array(await res.arrayBuffer())
      if(!valid(id))return
      const audio=output.createBuffer(1,pcm.length,Number(res.headers.get('X-Audio-Rate'))||24000)
      const samples=audio.getChannelData(0)
      for(let i=0;i<pcm.length;i++)samples[i]=pcm[i]/32768
      return audio
    }
    function prepare(){
      const first=queue[0]
      if(first&&voice?.neural&&!first.audio)first.audio=render(first).catch(()=>null)
    }
    async function next(){
      if(!valid(id)||running)return
      clearTimeout(alarm)
      if(!queue.length){
        if(!finished)return
        if(!started)return done(t('Resposta em texto','Text reply'))
        // A proposal opens the microphone once for the answer.
        const then=typeof resume==='function'?resume():resume
        if(then==='answer'&&offer){
          show('waiting',t('Diga “sim, pode” ou “não”…','Say “yes, confirm” or “no”…'))
          alarm=setTimeout(()=>{if(valid(id)&&offer)listen(false,t('Diga “sim, pode” ou “não”…','Say “yes, confirm” or “no”…'))},260)
        }else if(then&&hands.checked&&(!document.hidden||sound().background)){
          show('waiting',t('Retomando a escuta…','Resuming…'))
          alarm=setTimeout(()=>{if(valid(id))hands.checked?listen():done()},260)
        }else done()
        return
      }
      running=true
      started=true
      prepare()
      const item=queue.shift()
      const complete=()=>{
        if(!valid(id))return
        playing=null;utterance=null;running=false
        next()
      }
      try{
        if(voice.neural){
          if(mode!=='speaking')show('thinking',t('Preparando a voz…','Preparing speech…'))
          const buffer=await item.audio
          if(!valid(id))return
          if(!buffer)throw Error()
          playing=output.createBufferSource()
          playing.buffer=buffer
          const gain=output.createGain()
          gain.gain.value=sound().volume
          playing.connect(gain).connect(output.destination)
          playing.onended=complete
          playing.start()
          prepare()
        }else{
          const u=new SpeechSynthesisUtterance(item.text)
          utterance=u;u.voice=voice;u.lang=voice.lang;u.rate=pace()/1.2;u.volume=Math.min(1,sound().volume)
          u.onend=()=>{if(u===utterance)complete()}
          u.onerror=()=>{if(u===utterance)error()}
          synth.speak(u)
        }
        listenOver(id)
        show('speaking',ear?t('Falando… pode me interromper','Speaking… you can interrupt me'):t('Falando…','Speaking…'))
        alarm=setTimeout(error,45000)
      }catch{error()}
    }
    return (parts,end=false)=>{
      if(!valid(id))return
      if(voice)for(const text of parts)queue.push({text})
      finished=end
      prepare()
      next()
    }
  }
  // Keeps the last second, so the first word said over the answer is not lost.
  function listenOver(id){
    if(ear||deaf||!sound().barge||!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)return
    const mine=ear={chunks:[]},over=overlap(sound().bargeLevel)
    microphoneInto(mine,data=>{
      if(mine!==ear||!valid(id))return
      mine.chunks.push(data)
      if(mine.chunks.length>36)mine.chunks.shift()
      if(mode==='speaking'&&over(data)){
        mine.spoken=reply.textContent
        ear=null
        listen(true,null,mine)
      }
    })
  }
  // Waits for "Jarvis". Each sentence is transcribed on this Mac and dropped
  // unless it starts with the name. Nothing is shown, saved or sent.
  async function standby(){
    interrupt()
    if(!box.dataset.compact)compact(true)
    text.textContent='';reply.textContent=''
    show('standby',t('Diga “Jarvis” para me chamar','Say “Jarvis” to call me'))
    const id=turn,mine=guard={}
    let samples=[],size=0,detect=detector({silence:.45}),working=false
    const reset=()=>{samples=[];size=0;detect=detector({silence:.45})}
    const ok=await microphoneInto(mine,async data=>{
      if(mine!==guard||!valid(id)||working)return
      samples.push(data);size+=data.length
      const now=detect(data)
      // Without speech, only the last half second is kept.
      if(!now.speech)while(size>12000){size-=samples[0].length;samples.shift()}
      if(!now.done&&size<16000*12)return
      if(!now.speech)return reset()
      const pcm=new Int16Array(size)
      let at=0
      for(const part of samples){pcm.set(part,at);at+=part.length}
      reset();working=true
      try{
        const r=await fetch('/voice',{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream','X-Jarvis-Language':state().en?'en':'pt'},body:pcm})
        const said=r.ok?wakeWord((await r.json()).text||'',sound().wakeStrict):null
        if(said===null||mine!==guard||!valid(id))return
        interrupt()
        unlock()
        hands.checked=!!voices.length
        said?dispatch(turn,said):listen(false,t('Estou ouvindo…','I’m listening…'))
      }catch{}finally{working=false}
    })
    if(!ok&&valid(id)&&mine===guard){guard=null;resting=true;done(t('Não consegui abrir o microfone','Could not open the microphone'));resting=false}
  }
  function speak(id,value,resume=false){
    if(valid(id))playback(id,resume)(segments(value),true)
  }
  async function dispatch(id,phrase){
    const cmd=intent(phrase)
    text.textContent=phrase
    let answer=''
    if(cmd.type==='stop')return close()
    if(cmd.type==='emergency'){drop();emergency();return tell(id,t('Parei tudo. Para religar, abra a Central.','Everything stopped. Turn it back on in the control center.'),false)}
    if(cmd.type==='quiet'){drop();return hands.checked?listen():done()}
    away=!!offer?.mac||offer?.kind==='tool'||macLike(cmd.question||phrase)
    if(offer){
      const current=offer
      show('thinking',t('Conferindo…','Checking…'))
      const result=await act(id,{action:'reply',project:current.project,token:current.token,phrase})
      if(!result)return
      if(result.type==='again'&&asked++<2)return tell(id,result.say,'answer')
      if(result.type==='again')return done(t('Confirme ou cancele nos botões.','Confirm or cancel with the buttons.'))
      drop(false)
      if(result.type!=='other')return outcome(id,result)
    }
    // A lone "Jarvis": keep listening once, silently, for the question.
    if(cmd.type==='wake'&&!waited){
      waited=true
      const open=kept
      kept=null
      return listen(false,t('Pode falar, estou ouvindo…','Go ahead, I’m listening…'),open)
    }
    waited=false
    if(cmd.type==='hello'||cmd.type==='wake'){
      answer=t('Estou aqui. Por onde vamos começar?', 'I’m here. Where shall we start?')
    }else if(cmd.type==='project'){
      if(!project(cmd.project))return fail(t('Salve os rascunhos antes de mudar de projeto.','Save your drafts before switching projects.'))
      el('voiceTitle').textContent='Jarvis · '+cmd.project
      answer=t('Projeto selecionado. ','Selected project. ')+cmd.project
    }else if(cmd.type==='pace'){
      const before=pace(),now=Math.min(1.5,Math.max(.9,Math.round((before+cmd.step*.15)*100)/100))
      if(select.value.startsWith('cb_'))answer=t('Esta voz não muda de ritmo. Escolha a Rápida no menu de vozes.','This voice has a fixed pace. Pick another one in the voice menu.')
      else if(now===before)answer=cmd.step>0?t('Este já é o meu ritmo mais rápido.','This is already my fastest pace.'):t('Este já é o meu ritmo mais lento.','This is already my slowest pace.')
      else{
        localStorage.setItem('jarvisPace',now)
        answer=cmd.step>0?t('Pronto, agora falo mais rápido.','Done, I speak faster now.'):t('Pronto, agora falo mais devagar.','Done, I speak slower now.')
      }
    }else if(cmd.type==='time'){
      answer=t('São ','It is ')+new Date().toLocaleTimeString(state().en?'en-US':'pt-BR',{hour:'2-digit',minute:'2-digit'})+'.'
    }else if(cmd.type==='volume'||cmd.type==='voice'||cmd.type==='mute'){
      answer=adjust(cmd.type==='mute'?'mute_microphone':cmd.type==='voice'?cmd.to||(/femin|dora/i.test(select.selectedOptions[0]?.text||'')?'male':'female'):cmd.step>0?'louder':'quieter')
      if(cmd.type==='mute')return done(answer)
    }else if(cmd.type==='settings'){
      if(!box.dataset.compact)compact(true)
      ui({show:'voice'})
      answer=t('Aqui estão as configurações.','Here are the settings.')
    }else if(cmd.type==='leave'){
      answer=t('Eu sempre fico com um projeto aberto. Para trocar, diga: abra o projeto Goxl. Para ver todos, peça um resumo dos meus projetos.','One project is always open. To switch, say: open project Goxl.')
    }else if(cmd.type==='desktop'){
      // Close first: only one app may hold the microphone.
      close()
      desktop()
      return
    }else if(cmd.type==='navigate'){
      close()
      el(cmd.target).scrollIntoView({block:'start'})
      return
    }else if(cmd.type==='pending'){
      if(!state().loaded)return fail(t('Missões indisponíveis','Tasks unavailable'))
      const items=state().data[state().current].filter(m=>!m.note&&!m.done)
      answer=items.length?t('Pendências em ','Pending tasks in ')+state().current+': '+items.length+'. '+items.slice(0,3).map(m=>m.text).join('. '):t('Nenhuma missão pendente neste projeto.','No pending tasks in this project.')
    }else{
      show('thinking',t('Pensando no Mac…','Thinking on Mac…'))
      const result=aboutWork(cmd.question||phrase)?{type:'none'}:await act(id,{action:'propose',project:state().current,phrase:cmd.question||phrase})
      if(!result)return
      if(result.type!=='none')return outcome(id,result)
      // A tool may put another app in front, so this turn goes on behind it.
      away=true
      let asks=null
      const resume=()=>asks?'answer':true
      const feed=playback(id,resume),split=sentences()
      reply.textContent=''
      answer=await ask(cmd.question,{signal:controller.signal,meta:m=>{
        if(valid(id)&&m.model)detail=' · '+m.model+' · '+(m.ms/1000).toFixed(1).replace('.',state().en?'.':',')+' s'
      },searching:()=>{
        if(valid(id)&&mode==='thinking')show('thinking',t('Buscando na internet…','Searching the web…'))
      },tool:name=>{
        if(valid(id)&&mode==='thinking')show('thinking',t(...(doing[name]||['Executando…','Working…'])))
      },ui:event=>{
        if(!valid(id))return
        if(event.voice)adjust(event.voice);else{if(event.show&&!box.dataset.compact)compact(true);ui(event)}
      },proposal:p=>{if(valid(id)){asks=p;propose(p);feed([p.say])}},
      delta:chunk=>{
        if(!valid(id))return
        reply.textContent+=chunk
        feed(split(chunk))
      }})
      if(!valid(id))return
      if(!answer)return fail(el('feedback').textContent||t('Não recebi resposta.','No response.'))
      reply.textContent=answer
      feed(split('',true),true)
      return
    }
    reply.textContent=answer
    el('voiceLog').scrollTop=0
    speak(id,answer,true)
  }
  async function act(id,body){
    try{
      const result=await action({...body,en:state().en})
      if(valid(id))return result
      // Cancelled or closed while the server was finishing: still show what it did.
      if(result.type==='done'){
        applied({...result,notice:result.say})
        if(result.kind==='agent'&&result.mission)watch(result.mission,result.agents,body.project)
      }else if(result.type==='proposal')action({action:'cancel',project:result.project,token:result.token}).catch(()=>{})
      return null
    }catch(e){
      if(valid(id))fail(e.message==='busy'?t('Estou ocupado com outro pedido. Nada foi feito. Tente de novo em instantes.','I am busy with another request. Nothing was done. Try again shortly.'):
        t('Não recebi a confirmação do servidor. Confira o histórico de ações antes de repetir.','The server did not confirm. Check the action history before trying again.'))
      return null
    }
  }
  function tell(id,value,resume=true){
    reply.textContent=value
    el('voiceLog').scrollTop=0
    speak(id,value,resume)
  }
  async function outcome(id,result){
    if(result.type==='sync'){
      show('thinking',t('Atualizando o GitHub…','Refreshing GitHub…'))
      const value=await sync()
      if(valid(id))tell(id,value)
      return
    }
    if(result.type==='proposal'){
      propose(result)
      return tell(id,result.say,'answer')
    }
    if(result.type==='done'){
      applied(result)
      for(const event of result.ui||[])ui(event)
      if(result.kind==='agent'&&result.mission)watch(result.mission,result.agents,state().current)
    }
    tell(id,result.say)
  }
  function propose(result){
      offer=result;asked=0
      const input=el('voiceTask'),agent=result.kind==='agent'
      input.value=result.detail
      input.readOnly=!result.editable
      input.rows=agent?7:3
      el('voiceTaskLabel').textContent=agent?t('Texto completo que será enviado','Full text that will be sent'):
        result.kind==='tool'?t('Ação que espera o seu sim','Action waiting for your yes'):
        result.kind==='mac'?t('Ação no Mac','Action on this Mac'):
        result.kind==='complete'?t('Missão a concluir','Task to complete'):t('Texto a registrar','Text to record')
      const image=el('offerImage')
      image.hidden=!result.image
      if(result.image){image.src=result.image;image.alt=t('Lugar do clique','Where the click goes')}
      // Speaking the proposal must not use up the time to answer it.
      offerEnd=setTimeout(()=>{
        if(offer!==result)return
        drop()
        if(!['transcribing','thinking'].includes(mode))fail(t('A proposta expirou. Nada foi feito.','The proposal expired. Nothing was done.'))
      },result.ms-1500)
  }
  function adjust(change){
    const s=sound(),name=()=>select.selectedOptions[0]?.text||''
    if(change==='slower'||change==='faster'){localStorage.setItem('jarvisPace',Math.min(1.5,Math.max(.9,Math.round((pace()+(change==='faster'?.15:-.15))*100)/100)));return t('Pronto.','Done.')}
    if(change==='louder'||change==='quieter'){
      const v=Math.min(2,Math.max(.2,Math.round((s.volume+(change==='louder'?.25:-.25))*100)/100))
      saveSound({volume:v})
      return v===s.volume?t('Já estou no limite do volume.','My volume is at its limit.'):change==='louder'?t('Aumentei o volume.','Louder now.'):t('Baixei o volume.','Quieter now.')
    }
    if(change==='male'||change==='female'){
      const next=[...select.options].find(o=>(change==='female'?/femin|dora|luciana/i:/mascul|alex|santa|felipe/i).test(o.text))
      if(!next)return t('Não tenho outra voz dessas neste Mac.','There is no such voice on this Mac.')
      select.value=next.value;select.onchange()
      return t('Pronto, esta é a minha nova voz.','Done, this is my new voice.')
    }
    if(change==='mute_microphone'){hands.checked=false;hands.onchange();saveSound({wake:false});return t('Microfone desligado','Microphone off')}
    if(change==='wake_word_on'||change==='wake_word_off'){saveSound({wake:change==='wake_word_on'});return t('Pronto.','Done.')}
    return ''
  }
  // Speak only when the dialog is open and quiet. The panel always shows it.
  function announce(){
    if(!box.open||document.hidden||mode!=='idle'||offer||!notices.length)return
    const value=notices.splice(0).join(' ')
    tell(++turn,value,false)
  }
  function watch(mission,agents,project){
    const names={qwen:'Qwen',codex:'Codex',claude:'Claude Code'},started=Date.now()
    const timer=setInterval(async()=>{
      if(Date.now()-started>3600000)return clearInterval(timer)
      let now
      try{now=await action({action:'state',project,mission})}catch{return}
      if(now.active)return
      clearInterval(timer)
      const ok=now.runs.filter(r=>r.state==='done'||r.state==='partial').map(r=>names[r.agent])
      const bad=now.runs.filter(r=>!['done','partial'].includes(r.state)).map(r=>names[r.agent])
      const value=[ok.length&&ok.join(t(' e ',' and '))+t(' terminou em ',' finished in ')+project+'.',
        bad.length&&bad.join(t(' e ',' and '))+t(' não concluiu em ',' did not finish in ')+project+'.'].filter(Boolean).join(' ')
      applied({notice:value})
      notices.push(value)
      announce()
    },4000)
  }
  // After a lone "Jarvis", the question may start before Whisper has read the name.
  // The microphone stays open until then, so its first words are not lost.
  function keep(){
    if(!stream||!ctx||!processor)return
    const open=kept={audio:ctx,source:stream,node:processor,chunks:[]}
    processor.port.onmessage=({data})=>open.chunks.push(data)
    ctx=stream=processor=null
  }
  async function transcribe(id,pcm,over=null){
    if(!waited&&!offer)keep()
    release()
    show('transcribing',t('Pensando…','Thinking…'))
    controller=new AbortController()
    try{
      const r=await fetch('/voice',{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream',
        'X-Jarvis-Language':state().en?'en':'pt'},body:pcm,signal:controller.signal})
      const data=await r.json()
      if(!valid(id))return
      if(!r.ok||!data.text||Object.values(hints).includes(data.text)){
        return fail(r.status===429?t('Outra transcrição está em curso.','Another transcription is running.'):
          data.error==='transcription'?t('Verifique o Whisper no Mac.','Check Whisper on your Mac.'):t('Não entendi. Tente de novo.','Please try again.'))
      }
      // It heard itself: stop trying to be interrupted until the page reloads.
      if(over&&ownVoice(data.text,over)){deaf=true;return done(t('Ouvi a minha própria voz. Desliguei a interrupção por fala até recarregar a página; com fone ela funciona melhor.','I heard my own voice, so talking over me is off until you reload.'))}
      if(intent(data.text).type!=='wake'){shut(kept);kept=null}
      await dispatch(id,data.text)
    }catch{if(valid(id))fail(t('Não consegui processar a fala. Tente de novo.','Voice processing failed. Try again.'))}
  }
  async function listen(interrupting=false,prompt=null,seed=null){
    resting=false
    interrupt()
    if(!prompt)waited=false
    detail=''
    const id=turn
    if(!interrupting&&state().pending)return fail(t('Aguarde a resposta do chat.','Wait for the chat reply.'))
    if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)return fail(t('Abra no Chrome atualizado no Mac.','Open in an updated Chrome browser on Mac.'))
    if(!seed)show('waiting',t('Preparando microfone…','Preparing microphone…'))
    if(!offer)warm()
    let audio
    try{
      audio=ctx=seed?.audio||new AudioContext({sampleRate:16000})
      if(seed){stream=seed.source;processor=seed.node}
      alarm=setTimeout(()=>{if(valid(id))fail(t('Verifique as permissões do microfone e tente de novo.','Check microphone access and try again.'))},30000)
      await audio.resume()
      if(!valid(id))return
      const settings=seed?{ready:true,neural,natural,fast}:await (await fetch('/voice',{headers})).json()
      const ready=settings.ready
      if(!valid(id))return
      if(neural!==!!settings.neural||natural!==!!settings.natural||fast!==!!settings.fast){installed(settings);options()}
      if(!ready)return fail(t('Instale a voz no Terminal com cd ~/myjarvis && bash Instalar-Voz.command','In Terminal run cd ~/myjarvis && bash Instalar-Voz.command'))
      if(!seed)await audio.audioWorklet.addModule('/recorder.js')
      if(!valid(id))return
      const source=seed?.source||await navigator.mediaDevices.getUserMedia(microphone())
      if(!valid(id)){source.getTracks().forEach(tr=>tr.stop());return}
      stream=source
      const input=seed?null:audio.createMediaStreamSource(source)
      const processorNode=processor=seed?.node||new AudioWorkletNode(audio,'jarvis-pcm')
      const samples=new Int16Array(40*16000)
      const detect=detector({silence:sound().silence,gate:[.018,.009,.005][sound().gate-1]})
      let pos=0,heard=false
      const silence=t('Não detectei fala. Confira o microfone.','No speech detected. Check the microphone.')
      chunkEnd=()=>{
        if(!valid(id))return
        if(!heard||pos<4000)return sound().wake&&!offer?done():fail(silence)
        transcribe(id,samples.subarray(0,pos),seed?.spoken)
      }
      show('record',prompt||t('Ouvindo…','Listening…'))
      source.getAudioTracks()[0].onended=()=>{if(valid(id)&&mode==='record')fail(silence)}
      clearTimeout(alarm)
      alarm=setTimeout(()=>chunkEnd?.(),42000)
      const take=({data})=>{
        if(!valid(id)||mode!=='record')return
        const part=data.subarray(0,samples.length-pos)
        samples.set(part,pos);pos+=part.length
        const reading=detect(part)
        heard=reading.speech
        if(heard&&(text.textContent||reply.textContent)){text.textContent='';reply.textContent=''}
        const bar=bars.firstElementChild
        bar.style.height=Math.max(3,Math.min(31,reading.level*360))+'px'
        bars.append(bar)
        if(reading.done)chunkEnd()
      }
      processorNode.port.onmessage=take
      if(seed)for(const data of seed.chunks)take({data})
      input?.connect(processorNode).connect(audio.destination)
    }catch(e){
      if(!valid(id))return
      fail(e.name==='NotAllowedError'?t('Libere o microfone no navegador e em Privacidade e Segurança no Mac.','Allow microphone access in the browser and Mac privacy settings.'):
        e.name==='NotFoundError'?t('Conecte um microfone ou fone com microfone ao Mac.','Connect a microphone or headset to this Mac.'):
        t('Não consegui iniciar o áudio. Verifique a entrada de som do Mac.','Could not start audio. Check the Mac input device.'))
    }
  }
  function open(read=false){
    if(box.open)return
    unlock()
    text.textContent='';reply.textContent=''
    el('voiceTitle').textContent='Jarvis · '+state().current
    options()
    hands.checked=!read&&!!voices.length&&localStorage.getItem('jarvisHands')!=='0'
    box.dataset.compact=''
    compact(false)
    resting=false
    if(read){
      reply.textContent=state().lastReply
      const id=++turn
      show('waiting',t('Preparando a voz…','Preparing speech…'))
      fetch('/voice',{headers}).then(r=>r.json()).then(settings=>{
        if(valid(id)){installed(settings);options()}
      }).catch(()=>{}).finally(()=>speak(id,reply.textContent))
    }else listen()
  }
  el('voiceSave').onclick=async()=>{
    const current=offer,value=el('voiceTask').value.trim()
    if(!current||current.editable&&!value||el('voiceSave').disabled)return
    interrupt()
    const id=turn
    show('thinking',t('Executando…','Working…'))
    const result=await act(id,{action:'confirm',project:current.project,token:current.token,...(current.editable?{text:value}:{})})
    drop(false)
    if(result)outcome(id,result)
  }
  el('voiceDiscard').onclick=()=>{drop();done(t('Cancelado. Nada foi feito.','Cancelled. Nothing was done.'))}
  el('voiceTask').oninput=()=>{if(offer?.editable&&mode!=='idle')el('voiceTask').onfocus()}
  // While the text is being edited, a spoken "sim" would confirm the old text.
  el('voiceTask').onfocus=()=>{if(offer?.editable)done(t('Edite e clique em Confirmar','Edit and click Confirm'))}
  el('voiceOpen').onclick=el('talkHere').onclick=()=>open()
  el('readLast').onclick=()=>open(true)
  cut.onclick=()=>listen(true)
  main.onclick=()=>mode==='record'?chunkEnd?.():listen()
  test.onclick=()=>speak(++turn,t('Olá! Aqui é o Jarvis. Como posso ajudar?','Hi! This is Jarvis. How can I help?'))
  again.onclick=()=>speak(++turn,reply.textContent)
  end.onclick=()=>{resting=true;hands.checked=false;done(t('Pausado','Paused'));resting=false}
  el('voiceCompact').onclick=()=>compact(!box.dataset.compact)
  hands.onchange=()=>localStorage.setItem('jarvisHands',hands.checked?'1':'0')
  el('voiceClose').onclick=close
  box.oncancel=e=>{e.preventDefault();close()}
  window.addEventListener('pagehide',close)
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&box.open&&!free())close()})
  // The browser only lets sound start after a click, so waiting for the name
  // begins with the first one.
  addEventListener('pointerdown',e=>{
    if(!sound().wake||box.open||e.target.closest?.('#voiceBox,#voiceOpen,#talkHere,#core'))return
    unlock();options();resting=false;compact(true);standby()
  },{once:true})
  return {labels,adjust,
    wake(on){saveSound({wake:on});if(on&&!box.open){unlock();options();resting=false;compact(true);standby()}else if(!on&&mode==='standby')close()},
    options:()=>{options();return {voices:[...select.options].map(o=>[o.value,o.text]),current:select.value,pace:pace()}},
    choose(value){options();select.value=value;select.onchange()},
    try(){if(!box.open){unlock();options();resting=true;compact(true)}test.onclick()},
    notice(value){notices.push(value);if(mode==='standby'){interrupt();mode='idle'}announce()}}
}
