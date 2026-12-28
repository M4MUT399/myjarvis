import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {EventEmitter} from 'node:events'
import {intent,detector,plain,segments,localVoices} from './voice-utils.js'
import {maxSamples,wave,voiceEndpoint} from './voice.mjs'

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
  for(let i=0;i<3;i++)vad(sound)
  for(let i=0;i<6;i++)assert.equal(vad(quiet).done,false)
  assert.deepEqual(vad(quiet),{speech:true,done:true,level:0})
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
  const req=Readable.from([Buffer.alloc(16000)])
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
import {neuralEngine} from './neural.mjs'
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
test('Voice uses a smaller local model and emits content, excluding reasoning',async()=>{
  const out=[]
  const request=async(url,init)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/chat')
    const body=JSON.parse(init.body)
    assert.equal(body.model,'qwen3:1.7b')
    assert.equal(body.stream,true)
    assert.equal(body.think,false)
    return new Response('{"message":{"thinking":"private"}}\n{"message":{"content":"Olá. "}}\n{"message":{"content":"Tudo bem?"},"done":true}\n')
  }
  const response=await spokenReply([],false,new AbortController().signal,x=>out.push(x),request)
  assert.deepEqual(out,['Olá. ','Tudo bem?'])
  assert.equal(response.answer,'Olá. Tudo bem?')
})
test('Voice retries only a missing model on local 8B, refuses truncated streams',async()=>{
  const models=[]
  await assert.rejects(spokenReply([],true,new AbortController().signal,()=>{},async(url,init)=>{
    models.push(JSON.parse(init.body).model)
    return models.length===1?new Response('',{status:404}):new Response('{"message":{"content":"Started"}}')
  }),/offline/)
  assert.deepEqual(models,['qwen3:1.7b','qwen3:8b'])
  assert.equal(neuralEngine('/missing-voice-dir'),null)
})
test('Recognition variants for Jarvis and Revline preserve safe command boundaries',()=>{
  assert.equal(intent('Jervis, quais são as minhas pendências?').type,'pending')
  assert.equal(intent('Jarvis, Abro Revelini.').project,'Revline')
  assert.equal(intent('Jarrvis, publique a alteração.').type,'ask')
})
