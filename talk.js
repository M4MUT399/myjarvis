import {orbit} from './dashboard.js'
import {intent,localVoices,detector,segments,promptNames} from './voice-utils.js'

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
    test.textContent=t('Testar voz','Test voice')
    el('handsLabel').textContent=t('Continuar ouvindo depois de cada resposta','Listen after each reply')
    select.ariaLabel=t('Voz local','Local voice')
    el('voiceSave').textContent=t('Salvar missão','Save mission')
    el('voiceDiscard').textContent=t('Descartar','Discard')
  }
  function options(){
    voices=localVoices(synth?.getVoices()||[],state().en)
    select.replaceChildren(...voices.map(v=>new Option(v.name+' · '+v.lang,v.voiceURI)))
    if(!voices.length)select.add(new Option(t('Sem voz local','No local voice'),''))
    const saved=localStorage.getItem('jarvisVoice-'+lang)
    if(voices.some(v=>v.voiceURI===saved))select.value=saved
    if(box.open)show(mode,el('voiceState').textContent)
  }
  select.onchange=()=>localStorage.setItem('jarvisVoice-'+lang,select.value)
  synth?.addEventListener('voiceschanged',options)
  function done(message=t('Sua vez','Your turn')){
    interrupt();show('idle',message)
  }
  function fail(message){
    hands.checked=false
    done(message)
  }
  function speak(id,value,resume=false){
    if(!valid(id))return
    const voice=voices.find(v=>v.voiceURI===select.value)
    const parts=segments(value)
    if(!voice||!parts.length)return done(t('Resposta em texto','Text reply'))
    show('speaking',t('Falando…','Speaking…'))
    const error=()=>{if(valid(id))fail(t('Não consegui reproduzir. Teste outra voz.','Playback failed. Try another voice.'))}
    function next(){
      if(!valid(id))return
      clearTimeout(alarm)
      if(!parts.length){
        utterance=null
        if(resume&&hands.checked){
          show('waiting',t('Retomando a escuta…','Resuming…'))
          alarm=setTimeout(()=>{if(valid(id))hands.checked?listen():done()},750)
        }else done()
        return
      }
      const u=new SpeechSynthesisUtterance(parts.shift())
      utterance=u;u.voice=voice;u.lang=voice.lang;u.rate=1
      u.onend=()=>{if(u===utterance)next()}
      u.onerror=()=>{if(u===utterance)error()}
      alarm=setTimeout(error,35000)
      try{synth.speak(u)}catch{error()}
    }
    next()
  }
  async function dispatch(id,phrase){
    const cmd=intent(phrase)
    text.textContent=phrase
    let answer=''
    if(cmd.type==='stop')return close()
    if(cmd.type==='project'){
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
      answer=await ask(cmd.question)
      if(!valid(id))return
      if(!answer)return fail(el('feedback').textContent||t('Não recebi resposta do Qwen.','No response from Qwen.'))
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
  async function listen(){
    interrupt()
    const id=turn
    if(state().pending)return fail(t('Aguarde a resposta do chat.','Wait for the chat reply.'))
    if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)return fail(t('Abra no Chrome atualizado no Mac.','Open in an updated Chrome browser on Mac.'))
    show('waiting',t('Preparando microfone…','Preparing microphone…'))
    let audio
    try{
      audio=ctx=new AudioContext({sampleRate:16000})
      alarm=setTimeout(()=>{if(valid(id))fail(t('Verifique as permissões do microfone e tente de novo.','Check microphone access and try again.'))},30000)
      await audio.resume()
      if(!valid(id))return
      const r=await fetch('/voice',{headers})
      const ready=(await r.json()).ready
      if(!valid(id))return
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
      show('record',t('Ouvindo…','Listening…'))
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
    text.textContent='';reply.textContent=''
    el('voiceTitle').textContent='Jarvis · '+state().current
    options()
    box.showModal()
    if(read){
      reply.textContent=state().lastReply
      speak(++turn,reply.textContent)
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
  main.onclick=()=>mode==='record'?chunkEnd?.():listen()
  test.onclick=()=>speak(++turn,t('Olá! Aqui é o Jarvis. Como posso ajudar?','Hi! This is Jarvis. How can I help?'))
  again.onclick=()=>speak(++turn,reply.textContent)
  end.onclick=()=>fail(mode==='thinking'?t('Voz interrompida. A resposta ficará no chat.','Voice stopped. The reply will appear in chat.'):t('Pausado','Paused'))
  el('voiceClose').onclick=close
  box.oncancel=e=>{e.preventDefault();close()}
  window.addEventListener('pagehide',close)
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&box.open)close()})
  return {labels}
}
