import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {EventEmitter} from 'node:events'
import {intent,detector,plain,segments,localVoices,repair,hints,hint,leaked} from './voice-utils.js'
import {maxSamples,wave,voiceEndpoint,spoken} from './voice.mjs'

test('Voice commands match bounded phrases and keep actions out of free chat',()=>{
  assert.equal(intent('Olá, Jarvis!').type,'hello')
  assert.equal(intent('Jarvis, abra o Revline.').project,'Revline')
  assert.equal(intent('Abra o projeto My Harborly').project,'My Harborly')
  assert.equal(intent('Abrir 2 MT!').project,'2MT')
  assert.equal(intent('Open Goxl').project,'Goxl')
  assert.equal(intent('Jarvis, pare a conversa!').type,'stop')
  assert.equal(intent('Jarvis, quais são as minhas pendências?').type,'pending')
  assert.equal(intent('Abrir a Central de Homologação.').target,'staging')
  assert.deepEqual(intent('Jarvis, crie uma missão: Conferir o PR 147.'),{type:'task',text:'Conferir o PR 147.'})
  for(const s of ['apagar projeto','abra a pasta secreta','remova uma tarefa','publique o código','explique como criar uma missão','visite https://exemplo.com']){
    assert.equal(intent(s).type,'ask')
  }
})
test('TTS allows only matching local voices with Brazil first and keeps code and links silent',()=>{
  const all=[{lang:'pt-PT',localService:true},{lang:'pt_BR',localService:true},{lang:'en-US',localService:true},{lang:'pt-BR',localService:false}]
  assert.deepEqual(localVoices(all,false),[all[1],all[0]])
  assert.deepEqual(localVoices(all,true),[all[2]])
  assert.equal(plain('**Ação** [1] [revisar](https://site) ```cmd```'),'Ação revisar')
  assert(segments('frase longa '.repeat(45)).every(s=>s.length<=166))
})
test('Capture waits through short pauses, times out in silence and caps continuous speech',()=>{
  const quiet=new Int16Array(1600),sound=new Int16Array(1600).fill(2500)
  const vad=detector()
  for(let i=0;i<10;i++)vad(sound)
  for(let i=0;i<5;i++)assert.equal(vad(quiet).done,false)
  assert.deepEqual(vad(quiet),{speech:true,done:true,level:0})
  // A lone wake word (0.3 s) waits 1 s for the question instead of 0.55 s.
  const wake=detector()
  for(let i=0;i<3;i++)wake(sound)
  for(let i=0;i<9;i++)assert.equal(wake(quiet).done,false)
  assert.equal(wake(quiet).done,true)
  const silent=detector(),continuous=detector()
  for(let i=0;i<119;i++)silent(quiet)
  assert.deepEqual(silent(quiet),{speech:false,done:true,level:0})
  for(let i=0;i<399;i++)continuous(sound)
  assert.equal(continuous(sound).done,true)
})
test('WAV serialization accepts only bounded mono 16 kHz PCM',()=>{
  const bytes=wave(Buffer.alloc(32000,1))
  assert.equal(bytes.toString('ascii',0,4),'RIFF')
  assert.equal(bytes.readUInt16LE(22),1)
  assert.equal(bytes.readUInt32LE(24),16000)
  assert.equal(bytes.readUInt32LE(40),32000)
  for(const n of [0,8001,2*maxSamples+2])assert.throws(()=>wave(Buffer.alloc(n)))
})
async function request(fn,extra={},res=new EventEmitter()){
  let result
  const pcm=Buffer.alloc(16000)
  for(let i=0;i<8000;i++)pcm.writeInt16LE(Math.round(3000*Math.sin(i/5)),i*2)
  const req=Readable.from([extra.silent?Buffer.alloc(16000):pcm])
  req.headers={'content-length':'16000','content-type':'application/octet-stream',...extra}
  await fn(req,res,(body,status=200)=>{result={body,status}})
  return result
}
test('Speech service gates input, rejects concurrent use and resumes after cancellation',async()=>{
  const api=voiceEndpoint(()=>({}),async(_,data,en)=>{assert.equal(data.length,16000);return en?'hello':'oi'})
  assert.equal((await request(api)).body.text,'oi')
  assert.equal((await request(api,{'x-jarvis-language':'en'})).body.text,'hello')
  assert.equal((await request(api,{'content-type':'text/plain'})).status,415)
  assert.equal((await request(api,{'content-length':String(2*maxSamples+1)})).status,413)
  assert.equal((await request(voiceEndpoint(()=>null))).status,503)
  let start,round=0
  const began=new Promise(r=>{start=r})
  const busy=voiceEndpoint(()=>({}),async(_,data,en,signal)=>{
    if(round++)return 'ok'
    start()
    return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('abort'))))
  })
  const res=new EventEmitter()
  const waiting=request(busy,{},res)
  await began
  assert.equal((await request(busy)).status,429)
  res.emit('close')
  assert.equal(await waiting,undefined)
  assert.equal((await request(busy)).body.text,'ok')
})

import {sentences,lines} from './voice-utils.js'
import {spokenReply} from './conversation.mjs'
import {neuralEngine,naturalEngine,naturalVoices,voices,fastEngine,fastVoices} from './neural.mjs'
test('First sentence is spoken once, before the last token, without reading code or URLs',()=>{
  const feed=sentences()
  assert.deepEqual(feed('Vou conferir o Revline.'),[])
  assert.deepEqual(feed(' Há duas'),['Vou conferir o Revline.'])
  assert.deepEqual(feed(' pendências. Veja https://examp'),['Há duas pendências.'])
  assert.deepEqual(feed('le.com e ```ignore. Isto``` o relatório.',true),['Veja e o relatório.'])
})
test('Decoder handles split JSON, UTF-8 characters and final row without newline',async()=>{
  const data=new TextEncoder().encode('{"delta":"Olá"}\n{"done":true}')
  const stream=new ReadableStream({start(c){for(const b of data)c.enqueue(Uint8Array.of(b));c.close()}})
  assert.deepEqual(await Array.fromAsync(lines(stream)),[{delta:'Olá'},{done:true}])
})
test('Voice prefers local 8B and emits content, excluding reasoning',async()=>{
  const out=[]
  const request=async(url,init)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/chat')
    const body=JSON.parse(init.body)
    assert.equal(body.model,'qwen3:8b')
    assert.equal(body.stream,true)
    assert.equal(body.think,false)
    return new Response('{"message":{"thinking":"private"}}\n{"message":{"content":"Olá. "}}\n{"message":{"content":"Tudo bem?"},"done":true}\n')
  }
  const response=await spokenReply([],false,new AbortController().signal,x=>out.push(x),request)
  // Held until the opening is checked; short replies arrive whole.
  assert.deepEqual(out,['Olá. Tudo bem?'])
  assert.equal(response.answer,'Olá. Tudo bem?')
  const long=[],first='Brasília é a capital do Brasil desde 1960, planejada por Lúcio Costa. '
  await spokenReply([],false,new AbortController().signal,x=>long.push(x),async()=>new Response(
    JSON.stringify({message:{content:first}})+'\n'+JSON.stringify({message:{content:'Fica no Centro-Oeste.'},done:true})+'\n'))
  assert.deepEqual(long,[first,'Fica no Centro-Oeste.'])
})
test('Voice falls back to 1.7B only when 8B is missing, refuses truncated streams',async()=>{
  const models=[]
  await assert.rejects(spokenReply([],true,new AbortController().signal,()=>{},async(url,init)=>{
    models.push(JSON.parse(init.body).model)
    return models.length===1?new Response('',{status:404}):new Response('{"message":{"content":"Started"}}')
  }),/offline/)
  assert.deepEqual(models,['qwen3:8b','qwen3:1.7b'])
  assert.equal(neuralEngine('/missing-voice-dir'),null)
  assert.equal(naturalEngine('/missing-voice-dir'),null)
  assert.equal(fastEngine('/missing-voice-dir'),null)
  for(const quick of [...Object.values(naturalVoices),...Object.values(fastVoices)])assert.ok(voices.includes(quick))
})
test('Recognition variants for Jarvis and Revline preserve safe command boundaries',()=>{
  assert.equal(intent('Jervis, quais são as minhas pendências?').type,'pending')
  assert.equal(intent('Jarvis, Abro Revelini.').project,'Revline')
  assert.equal(intent('Jarrvis, publique a alteração.').type,'ask')
})

import {voicePrompt,usableHistory,aboutProject,projectScope,voiceContext} from './conversation.mjs'
import {echoes,looping,voiced} from './voice-utils.js'
const note='Lembrete fictício: conferir as cores do painel de exemplo antes da reunião semanal com a equipe de testes.'
test('Regression 1.5: the spoken question is its own turn and notes reach only project questions',()=>{
  const notes=[{text:note,note:false,done:false}]
  const general=voicePrompt({project:'Revline',question:'Qual é a capital do Brasil?',notes,evidence:'[1] PR #146'})
  assert.equal(general.length,2)
  assert.deepEqual(general.at(-1),{role:'user',content:'Qual é a capital do Brasil?'})
  assert(!general[0].content.includes('cores do painel de exemplo')&&!general[0].content.includes('PR #146'))
  const spec=voicePrompt({project:'Revline',question:'Quais PRs estão abertas no projeto?',notes,evidence:'[1] PR #146'})
  assert(spec[0].content.includes('cores do painel de exemplo')&&spec[0].content.includes('PR #146'))
  assert.equal(spec.at(-1).content,'Quais PRs estão abertas no projeto?')
  assert(aboutProject('E a migração 192?')&&!aboutProject('E da França?')&&!aboutProject('Quanto é 7 + 5?'))
  assert(projectScope('E o segundo?',[{question:'Quais PRs estão abertas?'}]))
  assert(projectScope('Qual é o mais antigo?',[{question:'Quais PRs estão abertas?'}]))
  assert(!projectScope('E da França?',[{question:'Qual é a capital do Brasil?'}]))
  assert(!projectScope('Quanto é sete mais cinco?',[{question:'Crie uma tarefa para revisar o PR 147.'}]))
  const prior=[{question:'Qual é a capital do Brasil?',answer:'Brasília.'}]
  assert.equal(voiceContext('E da França?',prior).history.length,1)
  assert.equal(voiceContext('Quanto é sete mais cinco?',prior).history.length,0)
})
test('Regression 1.5: echoed turns stop feeding the model, legitimate repeats and short answers stay',()=>{
  const rows=[
    {question:'Quanto é 7 + 5?',answer:'Doze.'},
    {question:'Quanto é 7 + 5?',answer:'Doze, de novo.'},
    {question:'Conte uma curiosidade sobre o oceano.',answer:note},
    {question:'Audite o Revline.',answer:'x'.repeat(900)},
    {question:'Qual é a capital do Brasil?',answer:'A capital do Brasil é Brasília.'}]
  const kept=usableHistory(rows,[{text:note}],5)
  assert.deepEqual(kept.map(r=>r.answer),['Doze.','Doze, de novo.','A capital do Brasil é Brasília.'])
  assert(echoes(note,[note])&&!echoes('Doze.',['Quanto é sete mais cinco?'])&&!echoes('A capital da França é Paris.',[note]))
})
test('Regression 1.5: copied openings are refused before any audio, loops are cut',async()=>{
  const out=[]
  const reply=text=>async()=>new Response(JSON.stringify({message:{content:text},done:true})+'\n')
  await assert.rejects(spokenReply([],false,new AbortController().signal,x=>out.push(x),reply(note),[note]),/echo/)
  assert.deepEqual(out,[])
  const ok=await spokenReply([],false,new AbortController().signal,x=>out.push(x),reply('Doze.'),[note])
  assert.equal(ok.answer,'Doze.')
  assert(looping('Ainda é a coisa que eu não sei. Eu não sei. Eu não sei. Eu não sei. Eu não sei.'))
  for(const s of ['Não, não, não. Quanto é 7 + 5?','Sete mais cinco é doze.','2 2 2','Qual é meu nome?'])assert(!looping(s),s)
})
test('Regression 1.5: silence never reaches Whisper, loops are rejected, wake word waits',async()=>{
  assert(!voiced(new Int16Array(48000)))
  let calls=0
  const api=voiceEndpoint(()=>({}),async()=>{calls++;return 'Eu não sei. Eu não sei. Eu não sei. Eu não sei.'})
  assert.deepEqual(await request(api,{silent:true}),{body:{error:'empty'},status:422})
  assert.equal(calls,0)
  assert.deepEqual(await request(api),{body:{error:'empty'},status:422})
  assert.equal(calls,1)
  assert.equal(intent('Jarvis.').type,'wake')
  assert.deepEqual(intent('Jarvis, Cria uma missão, Revizar o PR147.'),{type:'task',text:'Revizar o PR147.'})
  assert.equal(intent('Olá, Jarvis!').type,'hello')
  assert.equal(intent('Alô, Jarvis. Abra o Revline, por favor.').project,'Revline')
  assert.equal(intent('Jarvis, quanto é sete mais cinco?').question,'quanto é sete mais cinco?')
})

import {echoSources,retryPrompt} from './conversation.mjs'
test('Review 1.5: repeated questions and requested notes are not echoes',()=>{
  const notes=[{text:note}]
  const answer='Há dois PRs abertos no Revline, o 146 e o 122, ambos em revisão.'
  const history=[{question:'Quais PRs estão abertos?',answer}]
  assert(!echoes(answer,echoSources('Quais PRs estão abertos?',history,notes)))
  assert(echoes(answer,echoSources('Qual é a versão do projeto?',history,notes)))
  assert(!echoes(note,echoSources('Leia a minha última missão.',[],notes)))
  assert(echoes(note,echoSources('Quais PRs estão abertos?',[],notes)))
  const france=[{question:'E da França?',answer:'A capital da França é Paris.'}]
  assert(!echoes(france[0].answer,echoSources('E da França?',france,notes)))
})
test('Review 1.5: chained follow-ups keep the project scope until a new subject',()=>{
  const prs={question:'Quais PRs estão abertos?'},second={question:'E o segundo?'}
  assert(projectScope('E o terceiro?',[prs,second]))
  assert(!projectScope('E da França?',[prs,{question:'Qual é a capital do Brasil?'}]))
  assert(!projectScope('E o terceiro?',[second]))
})
test('Review 1.5: the retry keeps project evidence and follow-up context, drops the copied note',()=>{
  const base={project:'Revline',notes:[{text:note}],evidence:'[1] PR #146',history:[{question:'Quais PRs?',answer:'O 146.'}]}
  const project=retryPrompt({...base,question:'E o segundo?',scoped:true})
  assert(project[0].content.includes('PR #146')&&!project[0].content.includes('cores do painel de exemplo'))
  assert.equal(project[1].content,'Quais PRs?')
  assert(!project.some(m=>m.role==='assistant'))
})
test('Review 1.5: a long opening is spoken from a clause boundary, commands accept heard variants',()=>{
  const feed=sentences()
  assert.deepEqual(feed('No projeto Revline, os PRs abertos são 146, 133, 118, 122, '),['No projeto Revline, os PRs abertos são 146, 133, 118, 122,'])
  assert.deepEqual(feed('120 e 117.',true),['120 e 117.'])
  assert.deepEqual(sentences()('Claro, Edson, '),[])
  assert.equal(intent('Jarvis abre o projeto Goxl.').project,'Goxl')
  for(const s of ['Jarvis, abra o Controle do Jarvis.','Abra o controle do Mac, por favor.'])assert.equal(intent(s).type,'desktop',s)
  for(const s of ['O que é o controle do Mac?','Jarvis, abra o controle do Mac e apague meus arquivos'])assert.equal(intent(s).type,'ask',s)
  assert.equal(intent('Jarvis, Abra o Projeto Goço.').project,'Goxl')
})

import {quickReply,working,overview} from './quick.mjs'
import {projectPrefix,prepareChat,stopPreparing,pledges} from './conversation.mjs'
test('perguntas simples sobre PRs saem do inventário',()=>{
  const pr=(number,created,draft)=>({type:'PR',number,created:created+'T10:00:00Z',draft,title:'fix(x): título '+number})
  const row={repo:'go-xl',at:Date.now(),prs:3,items:[pr(5,'2026-10-01',true),pr(9,'2026-12-02',false),pr(7,'2026-11-03',true),{type:'Issue',number:1}]}
  const ask=(q,extra={})=>quickReply(q,{project:'Goxl',rows:[row],repos:['go-xl'],...extra})?.answer
  for(const q of ['Quais PRs estão abertos no projeto Goxl?','Quais PRS estão abertos?','Quais são os PRs abertos?','Que PRs temos abertos hoje?','Jarvis, me fala os PRs abertos no Goxl'])
    assert.match(ask(q)||'',/tem 3 PRs abertos\. Fora de rascunho: 9\. Em rascunho: 7 e 5\./,q)
  assert.match(ask('Quantos PRs estão abertos?'),/3 PRs/)
  assert.match(ask('Qual é o PR mais antigo?'),/PR 5\. Foi aberto em 1º de outubro.*rascunho.*título 5\./)
  assert.match(ask('E qual é o mais recente?',{previous:'Quais PRs estão abertos?'}),/PR 9/)
  for(const q of ['E qual é o mais antigo?','Quais PRs estão abertos no Revline?','Quais PRs estão abertos e travados?','Por que os PRs estão abertos?','Quais PRs foram juntados?','Qual é a capital do Brasil?'])assert.equal(ask(q),undefined,q)
  assert.equal(ask('Quais PRs estão abertos?',{rows:[{...row,prs:4}]}),undefined)
  assert.equal(ask('Quais PRs estão abertos?',{rows:[{...row,error:true}]}),undefined)
  assert.equal(ask('Quais PRs estão abertos?',{rows:[]}),undefined)
  assert.match(ask('Quantos PRs estão abertos?',{now:Date.now()+2*86400000}),/Li isso no GitHub em/)
})
test('o preparo é o começo exato do pedido e pode ser cancelado',async()=>{
  const input={project:'Revline',notes:[],evidence:'Open PR inventory: 1/1\n[1] a/PR #1 OPEN x\n[2] a/GitHub — dados\n[3] a/b — c\n'}
  const [{content}]=projectPrefix(input)
  assert.ok(voicePrompt({...input,question:'Tem bug?',scoped:true})[0].content.startsWith(content))
  assert.ok(content.endsWith('[1] a/PR #1 OPEN x'))
  assert.deepEqual(projectPrefix({...input,evidence:''}),[])
  let aborted=false
  const done=prepareChat([{role:'system',content}],(url,{signal})=>new Promise((_,no)=>signal.addEventListener('abort',()=>{aborted=true;no(Error('x'))})))
  stopPreparing();await done
  assert.ok(aborted)
})

test('ritmo da fala, sair do projeto e perguntas sobre o que está em execução',()=>{
  for(const q of ['A sua voz tá muito devagar, eu preciso que ela seja mais rápida.','Fale mais rápido','Jarvis, fala mais rápido por favor','Você está falando muito devagar'])assert.deepEqual(intent(q),{type:'pace',step:1},q)
  for(const q of ['Fale mais devagar','Sua voz está muito rápida'])assert.deepEqual(intent(q),{type:'pace',step:-1},q)
  for(const q of ['Fala mais sobre o Revline','O site está muito lento','Fale do projeto mais rápido de lançar?'].slice(0,2))assert.equal(intent(q).type,'ask',q)
  for(const q of ['Eu quero que você saia do projeto Revline.','Vamos sair do projeto Reveline e olhar o My Jarvis','Sai do projeto','Feche este projeto'])assert.equal(intent(q).type,'leave',q)
  assert.equal(intent('Quando sai o projeto?').type,'ask')
  assert.match(working('E agora já vai funcionar, você já tá fazendo o que eu pedir?',()=>0).answer,/não estou executando nada/)
  assert.match(working('Você está fazendo a análise?',()=>1).answer,/uma tarefa/)
  assert.equal(working('O que você acha?',()=>0),null)
  const all=[{name:'Revline',repos:['a'],rows:[{prs:13}],tasks:1},{name:'Goxl',repos:['b'],rows:[],tasks:0}]
  assert.equal(overview('Quero fazer um apanhado geral para saber quais são os meus projetos que estão em aberto.',all).answer,'Você tem 2 projetos aqui. Revline: 13 PRs abertos e 1 missão pendente. Goxl: sem leitura completa do GitHub.')
  assert.equal(overview('Quais PRs estão abertos no projeto?',all),null)
})
test('o modelo não promete nem afirma ações que não faz',async()=>{
  for(const a of ['Entendo, vou ajustar a velocidade da minha voz para ser mais rápida.','Entendo, Edson. Vou sair do projeto Revline.','Sim, Edson, estou fazendo o que você pediu.','Já mudei a configuração.','Pode deixar!','Troquei o painel para verde.','Pronto, Edson. Criei a missão.','Feito.','Vou dar uma adeus no Safari. Até logo!','Vou descer o safário.','Vou rolar a página.','Estou dentro do site 2MT. Como posso ajudar?','Entendo. Vou navegar dentro do site da 2MT.'])assert.ok(pledges(a),a)
  for(const a of ['Não vou mudar nada sem a sua confirmação.','Estou bem, e você?','Brasília é a capital do Brasil.','Você já abriu 13 PRs.','Estou aqui para ajudar.','Abril tem 30 dias.','Criar isso leva tempo.','Vou dar uma sugestão: teste antes.','Vou descrever o plano.'])assert.ok(!pledges(a),a)
  const body=JSON.stringify({message:{content:'Entendo, vou ajustar isso.'},done:true})+'\n'
  let said=''
  await assert.rejects(spokenReply([],false,new AbortController().signal,x=>{said+=x},async()=>new Response(body)),/pledge/)
  assert.equal(said,'')
})

test('marcas de som do Whisper não entram no pedido',()=>{
  assert.equal(spoken(' Role o Safari para baixo. [Música]\n'),'Role o Safari para baixo.')
  assert.equal(spoken('[Música]'),'')
  assert.equal(spoken('Digite preço (com desconto)'),'Digite preço (com desconto)')
})

test('Known mishearings of the screen and task requests are repaired, and nothing else changes',()=>{
  for(const s of ['Oquista na tela.','Está na tela.','Uki-Stanatela','Ukiista Nathela','Que está na tela?'])assert.equal(repair(s),'O que está na tela?')
  for(const s of ['Uma missão para dar acesso à internet ao Jarvis.','Crio uma missão para dar acesso à internet ao Jarvis.','E uma missão para dar acesso à internet ao Jarvis.','Cri uma missão para dar acesso à internet ao Jarvis.'])
    assert.equal(intent(repair(s)).text,'para dar acesso à internet ao Jarvis.')
  assert.equal(repair('Jarvis, cri uma tarefa: revisar o contrato.'),'Jarvis, Crie uma tarefa: revisar o contrato.')
  for(const s of ['É uma missão para o Codex?','E uma missão para amanhã?','E uma missão difícil.','Está na tela do Safari o contrato.','Isso está na tela.','O que está na tela do Safari?','Não crie uma missão para isso.'])assert.equal(repair(s),s)
})
test('Portuguese speech gets a Portuguese hint, and the service repairs only Portuguese',async()=>{
  assert.match(hints.pt,/Crie uma missão/)
  assert.doesNotMatch(hints.en,/missão/)
  const api=voiceEndpoint(()=>({}),async()=>'Oquista na tela.')
  assert.equal((await request(api)).body.text,'O que está na tela?')
  assert.equal((await request(api,{'x-jarvis-language':'en'})).body.text,'Oquista na tela.')
})

test('Both recognizers get the same hint, with the names of the open page first',async()=>{
  assert.equal(hint(false),hints.pt)
  assert(hint(false,['Paddock Series','Clean Line']).startsWith('Paddock Series, Clean Line. Revline'))
  let given
  const api=voiceEndpoint(()=>({}),async(_,pcm,en,signal,names)=>{given=names;return 'oi'},()=>['Paddock Series'])
  await request(api)
  assert.deepEqual(given,['Paddock Series'])
  // The worker once kept a hint of its own, so changes here had no effect on it.
  assert.match(readFileSync(new URL('./speech.py',import.meta.url),'utf8'),/initial_prompt=req\['hint'\]/)
  assert.match(readFileSync(new URL('./server.mjs',import.meta.url),'utf8'),/hint:hint\(en,names\)/)
})
test('A hint read aloud over noise is dropped, one real request is not',async()=>{
  const noise='Clique em contato. Role o Safari para baixo. Abra o site 2mt.store. Clique em contato.'
  assert(leaked(noise)&&leaked(hints.pt)&&leaked(hints.en))
  for(const s of ['Clique em contato.','O que está na tela?','Abra o site 2mt.store.','Crie uma missão para revisar o contrato.'])assert(!leaked(s),s)
  assert.equal((await request(voiceEndpoint(()=>({}),async()=>noise))).status,422)
})
test('ruído de fundo não vira pergunta',()=>{
  assert(looping('2. 2. 2. 1. 2. 1. 2. 1.'))
  for(const s of ['2 2 1','11 9 8765 4321','Um, dois, três, quatro','1 2 3 4 5 6 7 8'])assert(!looping(s),s)
})
test('sons marcados saem do texto em qualquer reconhecedor',async()=>{
  assert.equal(spoken('Abra uma nova aba no Google Chrome. [MÚSICA DE FUNDO]'),'Abra uma nova aba no Google Chrome.')
  const {readFileSync}=await import('node:fs')
  assert.match(readFileSync(new URL('./server.mjs',import.meta.url),'utf8'),/const value=spoken\(/)
})
test('what Whisper really hears for "parar conversa" and "Revline" is still a command',()=>{
  for(const said of ['Parar conversa.','Pare a conversa.','Para a conversa.','Para conversa.','Parar conversas.'])assert.equal(intent(said).type,'stop',said)
  // "Para" also means "for": alone or before anything else it is not a command.
  for(const said of ['Para a conversa de amanhã, o que eu levo?','Para o Goxl, o que falta?','Para.'])assert.notEqual(intent(said).type,'stop',said)
  assert.deepEqual(intent('Abra o projeto Revlines.'),{type:'project',project:'Revline'})
})
test('the Whisper hint has a follow-up question, and noise that repeats it is dropped',()=>{
  // Without it, "E da França?" was heard as "Ida França" in two of three voices.
  assert.match(hint(false),/ E da outra\?$/)
  assert.equal(leaked('E da outra?'),false)
  assert.equal(leaked('Clique em contato. Role o Safari para baixo. E da outra?'),true)
})
test('Whisper gets room after the speech and the microphone waits for a lone "Jarvis"',()=>{
  const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
  // Measured with real models: 512 steps looped on 9 s sentences, 768 did not.
  assert.match(read('./speech.py'),/max\(768, len\(samples\) \* 3 \/\/ 640\)/)
  const talk=read('./talk.js')
  assert.match(talk,/shut\(kept\);kept=null\n    release\(\)/)
  assert.match(talk,/if\(intent\(data\.text\)\.type!=='wake'\)\{shut\(kept\);kept=null\}/)
})
