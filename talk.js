import {orbit} from './dashboard.js'
import {intent,localVoices,detector,segments,promptNames,sentences} from './voice-utils.js'

const mic='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></svg>'
export function talk({state,t,headers,ask,add,project}){
  const el=id=>document.getElementById(id)
  const box=el('voiceBox'),main=el('voiceMain'),end=el('voiceEnd'),again=el('voiceRepeat')
  const text=el('voiceText'),reply=el('voiceReply'),select=el('voiceChoice'),test=el('voiceTest')
  const hands=el('hands'),synth=window.speechSynthesis
  const bars=el('voiceLevel')
  el('voiceOrb').innerHTML=orbit('voice-blue')
  for(let i=0;i<32;i++)bars.append(document.createElement('i'))
  let turn=0,mode='idle',stream,ctx,processor,controller,alarm,chunkEnd,utterance,lang,voices=[]
  let neural=false,output,playing,waited=false,detail=''
  const cut=el('voiceInterrupt')
  function unlock(){
    if(!window.AudioContext)return
    if(!output||output.state==='closed')output=new AudioContext()
    output.resume().catch(()=>{})
  }
  const valid=id=>id===turn&&box.open&&!document.hidden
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
    release()
    controller?.abort()
    controller=null
    if(playing){playing.onended=null;playing.stop();playing=null}
    if(utterance){utterance=null;synth.cancel()}
  }
  function show(stage,message){
    box.dataset.stage=stage
    el('core').dataset.stage=stage
    mode=stage
    el('voiceState').textContent=message
    const active=['record','waiting','transcribing','thinking','speaking'].includes(stage)
    const task=stage==='task'
    el('taskOffer').hidden=!task
    main.hidden=(active&&stage!=='record')||task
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
    interrupt()
    hands.checked=false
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
    el('voiceSave').textContent=t('Salvar missão','Save mission')
    el('voiceDiscard').textContent=t('Descartar','Discard')
  }
  function options(){
    voices=localVoices(synth?.getVoices()||[],state().en)
    if(neural&&!state().en){
      const list=[['pm_alex','Alex'],['pf_dora','Dora'],['pm_santa','Santa']]
      voices.unshift(...list.map(([voiceURI,name])=>({voiceURI,name:name+' · Kokoro',lang:'pt-BR',neural:true})))
    }
    select.replaceChildren(...voices.map(v=>new Option(v.name+' · '+v.lang,v.voiceURI)))
    if(!voices.length)select.add(new Option(t('Sem voz local','No local voice'),''))
    const saved=localStorage.getItem('jarvisVoice14-'+lang)
    if(voices.some(v=>v.voiceURI===saved))select.value=saved
    if(box.open)show(mode,el('voiceState').textContent)
  }
  select.onchange=()=>localStorage.setItem('jarvisVoice14-'+lang,select.value)
  synth?.addEventListener('voiceschanged',options)
  function done(message=t('Sua vez','Your turn')+detail){
    interrupt();detail='';show('idle',message)
  }
  function fail(message){
    detail=''
    hands.checked=false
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
        body:JSON.stringify({voice:voice.voiceURI,text:item.text})})
      if(!res.ok)throw Error()
      const pcm=new Int16Array(await res.arrayBuffer())
      if(!valid(id))return
      const audio=output.createBuffer(1,pcm.length,24000)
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
        if(resume&&hands.checked){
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
          playing.connect(output.destination)
          playing.onended=complete
          playing.start()
          prepare()
        }else{
          const u=new SpeechSynthesisUtterance(item.text)
          utterance=u;u.voice=voice;u.lang=voice.lang
          u.onend=()=>{if(u===utterance)complete()}
          u.onerror=()=>{if(u===utterance)error()}
          synth.speak(u)
        }
        show('speaking',t('Falando…','Speaking…'))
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
  function speak(id,value,resume=false){
    if(valid(id))playback(id,resume)(segments(value),true)
  }
  async function dispatch(id,phrase){
    const cmd=intent(phrase)
    text.textContent=phrase
    let answer=''
    if(cmd.type==='stop')return close()
    // A lone "Jarvis": keep listening once, silently, for the question.
    if(cmd.type==='wake'&&!waited){
      waited=true
      return listen(false,t('Pode falar, estou ouvindo…','Go ahead, I’m listening…'))
    }
    waited=false
    if(cmd.type==='hello'||cmd.type==='wake'){
      answer=t('Estou aqui. Por onde vamos começar?', 'I’m here. Where shall we start?')
    }else if(cmd.type==='project'){
      if(!project(cmd.project))return fail(t('Salve os rascunhos antes de mudar de projeto.','Save your drafts before switching projects.'))
      el('voiceTitle').textContent='Jarvis · '+cmd.project
      answer=t('Projeto selecionado. ','Selected project. ')+cmd.project
    }else if(cmd.type==='navigate'){
      close()
      el(cmd.target).scrollIntoView({block:'start'})
      return
    }else if(cmd.type==='task'){
      hands.checked=false
      if(!state().loaded||cmd.text.length>500)return fail(t('Confira o painel e dite uma missão mais curta.','Check the dashboard and dictate a shorter task.'))
      el('voiceTask').value=cmd.text
      el('voiceTaskLabel').textContent=t('Nova missão em ','New mission in ')+state().current
      show('task',t('Confira antes de salvar','Review before saving'))
      return
    }else if(cmd.type==='pending'){
      if(!state().loaded)return fail(t('Missões indisponíveis','Tasks unavailable'))
      const items=state().data[state().current].filter(m=>!m.note&&!m.done)
      answer=items.length?t('Pendências em ','Pending tasks in ')+state().current+': '+items.length+'. '+items.slice(0,3).map(m=>m.text).join('. '):t('Nenhuma missão pendente neste projeto.','No pending tasks in this project.')
    }else{
      show('thinking',t('Pensando no Mac…','Thinking on Mac…'))
      const feed=playback(id,true),split=sentences()
      reply.textContent=''
      answer=await ask(cmd.question,{signal:controller.signal,meta:m=>{
        if(valid(id)&&m.model)detail=' · '+m.model+' · '+(m.ms/1000).toFixed(1).replace('.',state().en?'.':',')+' s'
      },delta:chunk=>{
        if(!valid(id))return
        reply.textContent+=chunk
        feed(split(chunk))
      }})
      if(!valid(id))return
      if(!answer)return fail(el('feedback').textContent||t('Não recebi resposta do Qwen.','No response from Qwen.'))
      reply.textContent=answer
      feed(split('',true),true)
      return
    }
    reply.textContent=answer
    el('voiceLog').scrollTop=0
    speak(id,answer,true)
  }
  async function transcribe(id,pcm){
    release()
    show('transcribing',t('Transcrevendo…','Transcribing…'))
    controller=new AbortController()
    try{
      const r=await fetch('/voice',{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream',
        'X-Jarvis-Language':state().en?'en':'pt'},body:pcm,signal:controller.signal})
      const data=await r.json()
      if(!valid(id))return
      if(!r.ok||!data.text||data.text===promptNames){
        return fail(r.status===429?t('Outra transcrição está em curso.','Another transcription is running.'):
          data.error==='transcription'?t('Verifique o Whisper no Mac.','Check Whisper on your Mac.'):t('Não entendi. Tente de novo.','Please try again.'))
      }
      await dispatch(id,data.text)
    }catch{if(valid(id))fail(t('Não consegui processar a fala. Tente de novo.','Voice processing failed. Try again.'))}
  }
  async function listen(interrupting=false,prompt=null){
    interrupt()
    if(!prompt)waited=false
    detail=''
    const id=turn
    if(!interrupting&&state().pending)return fail(t('Aguarde a resposta do chat.','Wait for the chat reply.'))
    if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)return fail(t('Abra no Chrome atualizado no Mac.','Open in an updated Chrome browser on Mac.'))
    show('waiting',t('Preparando microfone…','Preparing microphone…'))
    let audio
    try{
      audio=ctx=new AudioContext({sampleRate:16000})
      alarm=setTimeout(()=>{if(valid(id))fail(t('Verifique as permissões do microfone e tente de novo.','Check microphone access and try again.'))},30000)
      await audio.resume()
      if(!valid(id))return
      const r=await fetch('/voice',{headers})
      const settings=await r.json()
      const ready=settings.ready
      if(!valid(id))return
      if(neural!==!!settings.neural){neural=!!settings.neural;options()}
      if(!ready)return fail(t('Instale a voz no Terminal com cd ~/myjarvis && bash Instalar-Voz.command','In Terminal run cd ~/myjarvis && bash Instalar-Voz.command'))
      await audio.audioWorklet.addModule('/recorder.js')
      if(!valid(id))return
      const source=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
      if(!valid(id)){source.getTracks().forEach(tr=>tr.stop());return}
      stream=source
      const input=audio.createMediaStreamSource(source)
      const processorNode=processor=new AudioWorkletNode(audio,'jarvis-pcm')
      const samples=new Int16Array(40*16000)
      const detect=detector()
      let pos=0,heard=false
      const silence=t('Não detectei fala. Confira o microfone.','No speech detected. Check the microphone.')
      chunkEnd=()=>{
        if(!valid(id))return
        if(!heard||pos<4000)return fail(silence)
        transcribe(id,samples.subarray(0,pos))
      }
      show('record',prompt||t('Ouvindo…','Listening…'))
      source.getAudioTracks()[0].onended=()=>{if(valid(id)&&mode==='record')fail(silence)}
      clearTimeout(alarm)
      alarm=setTimeout(()=>chunkEnd?.(),42000)
      processorNode.port.onmessage=({data})=>{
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
      input.connect(processorNode).connect(audio.destination)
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
    if(!read)fetch('/prepare',{method:'POST',headers,body:'{}'}).catch(()=>{})
    text.textContent='';reply.textContent=''
    el('voiceTitle').textContent='Jarvis · '+state().current
    options()
    box.showModal()
    if(read){
      reply.textContent=state().lastReply
      const id=++turn
      show('waiting',t('Preparando a voz…','Preparing speech…'))
      fetch('/voice',{headers}).then(r=>r.json()).then(settings=>{
        if(valid(id)){neural=!!settings.neural;options()}
      }).catch(()=>{}).finally(()=>speak(id,reply.textContent))
    }else listen()
  }
  el('voiceSave').onclick=async()=>{
    const input=el('voiceTask').value.trim(),id=turn
    if(!input||el('voiceSave').disabled)return
    el('voiceSave').disabled=true
    const ok=await add(input)
    el('voiceSave').disabled=false
    if(!valid(id))return
    if(!ok)return fail(t('Confira suas missões antes de repetir.','Check your tasks before trying again.'))
    reply.textContent=t('Missão salva em ','Mission saved in ')+state().current+'.'
    speak(id,reply.textContent)
  }
  el('voiceDiscard').onclick=()=>done(t('Missão descartada.','Mission discarded.'))
  el('voiceOpen').onclick=el('talkHere').onclick=()=>open()
  el('readLast').onclick=()=>open(true)
  cut.onclick=()=>listen(true)
  main.onclick=()=>mode==='record'?chunkEnd?.():listen()
  test.onclick=()=>speak(++turn,t('Olá! Aqui é o Jarvis. Como posso ajudar?','Hi! This is Jarvis. How can I help?'))
  again.onclick=()=>speak(++turn,reply.textContent)
  end.onclick=()=>fail(t('Pausado','Paused'))
  el('voiceClose').onclick=close
  box.oncancel=e=>{e.preventDefault();close()}
  window.addEventListener('pagehide',close)
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&box.open)close()})
  return {labels}
}
