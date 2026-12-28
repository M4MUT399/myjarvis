import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {macCommand,findApp,createMac} from './mac.mjs'
import {macCue} from './voice-utils.js'
const {createEngine:inner,choose,toDisplay}=createRequire(import.meta.url)('./mac-engine.cjs')

const apps=new Map(['Calculator','Notes','Safari','Google Chrome','Numbers','Terminal','System Settings','Claude','WhatsApp','Blackmagic ATEM Setup','Blackmagic ATEM Software Control'].map(n=>[n,'/A/'+n+'.app']))
const read=p=>{const c=macCommand(p,apps);return c&&{...c,app:c.app?.title}}

test('reads spoken requests with fixed rules',()=>{
  for(const [phrase,want] of [
    ['Abra a calculadora.',{action:'open',app:'Calculator'}],
    ['Por favor, abre o Google Chrome',{action:'open',app:'Google Chrome'}],
    ['abra a pasta downloads',{action:'folder',name:'Downloads',said:'downloads',app:undefined}],
    ['Abra o site github ponto com',{action:'site',host:'github.com',app:undefined}],
    ['Role para baixo no Safari.',{action:'scroll',dy:600,app:'Safari'}],
    ['Suba a página',{action:'scroll',dy:-600,app:undefined}],
    ['Digite comprar pneus no box no Notas.',{action:'type',text:'comprar pneus no box',app:'Notes'}],
    ['Abra as Notas e digite Olá, Edson',{action:'type',text:'Olá, Edson',app:'Notes'}],
    ['Clique em Exportar no Numbers',{action:'click',name:'Exportar',app:'Numbers'}],
    ['clica no botão Novo arquivo',{action:'click',name:'Novo arquivo',app:undefined}],
    ['O que está na tela do Safari?',{action:'look',question:'O que está na tela do Safari',app:'Safari'}],
    ['O que tem na tela?',{action:'look',question:'O que tem na tela',app:undefined}],
    ['Abra Calculadoras.',{action:'open',app:'Calculator'}],
    ['Abronotas.',{action:'open',app:'Notes'}],
    ['Abre-se no Google Chrome.',{action:'open',app:'Google Chrome'}],
    ['Cole para baixo no safari.',{action:'scroll',dy:600,app:'Safari'}],
    ['Clique em exportar no Numbeiras',{action:'click',name:'exportar',app:'Numbers'}],
    ['Digite pagar o mercado na sexta',{action:'type',text:'pagar o mercado na sexta',app:undefined}],
    ['Abra o Photoshop',{action:'unknown',name:'Photoshop',app:undefined}],
    ['Abra o aplicativo Fotoxop',{action:'unknown',name:'aplicativo Fotoxop',app:undefined}]
  ])assert.deepEqual(read(phrase.trim()),want,phrase)
})
test('leaves ordinary talk to the chat',()=>{
  for(const p of ['Abra uma missão para revisar o login','Como está o Revline?','Escreva um e-mail para o cliente','Desce a lenha nesse código','O que você acha da tela de login?','Subir a versão para produção','Precisamos abrir o Safari para testar'])
    assert.equal(read(p),null,p)
})
test('finds one app or none, and rejects odd addresses',()=>{
  assert.equal(findApp('ATEM',apps).title,'Blackmagic ATEM Software Control')
  assert.equal(findApp('Blackmagic',new Map([['Blackmagic A','a'],['Blackmagic B','b']])),null)
  assert.equal(findApp('o Chrome',apps).title,'Google Chrome')
  for(const p of ['abra o site javascript:alert(1)','abra o site localhost','abra o site a.com/x?y=1'])assert.equal(read(p).action,'address',p)
})
test('page stays open only for requests about the Mac',()=>{
  for(const p of ['Abra a calculadora','Clique em Exportar','digite olá','o que está na tela do Safari?','role para baixo'])assert.ok(macCue(p),p)
  for(const p of ['Como está o Revline?','sim, pode','crie uma missão'])assert.ok(!macCue(p),p)
})

function setup(answers={}){
  const calls=[],ran=[],rows=[]
  let time=1000
  const engine={close(){calls.push(['close'])},async call(op,data){
    calls.push([op,data])
    const a=answers[op]
    if(a instanceof Error)throw a
    return a||{}
  }}
  const mac=createMac({engine,apps:()=>apps,home:'/H',now:()=>time,run:async(...a)=>{ran.push(a.slice(0,2))},write:(...a)=>rows.push(a),log:()=>rows})
  const ask=(phrase,extra={})=>mac.request({action:'propose',project:'Goxl',phrase,...extra})
  return {mac,ask,calls,ran,rows,tick:ms=>{time+=ms}}
}
test('opens apps, folders and sites with fixed arguments and no engine',async()=>{
  const x=setup()
  await x.ask('Abra a calculadora');await x.ask('Abra a pasta documentos');await x.ask('Abra o site github.com')
  assert.deepEqual(x.ran,[['/usr/bin/open',['-a','/A/Calculator.app']],['/usr/bin/open',['/H/Documents']],['/usr/bin/open',['https://github.com']]])
  assert.equal(x.calls.length,0)
})
test('clicks only after a yes, once',async()=>{
  const x=setup({find:{token:'h',name:'Exportar'},click:{done:true}})
  const p=await x.ask('Clique em Exportar no Numbers')
  assert.equal(p.type,'proposal');assert.equal(p.editable,false)
  assert.deepEqual(x.calls.map(c=>c[0]),['find'])
  const reply={action:'reply',project:'Goxl',token:p.token,phrase:'sim, pode'}
  assert.equal((await x.mac.request(reply)).type,'done')
  assert.deepEqual(x.calls.at(-1),['click',{token:'h'}])
  assert.equal(await x.mac.request(reply),null)
  assert.equal(x.calls.length,2)
})
test('no, doubt, another project and time never click',async()=>{
  for(const [phrase,project,wait] of [['não','Goxl',0],['sing','Goxl',0],['sim, pode','Revline',0],['sim, pode','Goxl',61000],['Como está o Goxl hoje de manhã?','Goxl',0]]){
    const x=setup({find:{token:'h',name:'Exportar'}})
    const p=await x.ask('Clique em Exportar no Numbers')
    x.tick(wait)
    const r=await x.mac.request({action:'reply',project,token:p.token,phrase})
    assert.notEqual(r.type,'done',phrase)
    assert.ok(!x.calls.some(c=>c[0]==='click'),phrase)
  }
})
test('refuses costly buttons, also when only the real name shows it',async()=>{
  for(const name of ['Pagar','Enviar','Excluir tudo','Confirmar compra','Permitir']){
    const x=setup()
    assert.equal((await x.ask('Clique em '+name+' no Safari')).type,'say',name)
    assert.equal(x.calls.length,0,name)
  }
  const x=setup({find:{token:'h',name:'Continuar e pagar'}})
  assert.equal((await x.ask('Clique em Continuar no Safari')).type,'say')
  assert.equal(x.calls.at(-1)[0],'drop')
})
test('keeps away from terminals, settings, passwords and agents',async()=>{
  for(const app of ['Terminal','Ajustes do Sistema','Claude']){
    const x=setup()
    for(const p of ['Digite ls no '+app,'Clique em Novo no '+app,'O que está na tela do '+app])assert.equal((await x.ask(p)).type,'say',p)
    assert.equal(x.calls.length,0)
  }
})
test('typed words stay out of the history',async()=>{
  const x=setup({field:{token:'h'},type:{done:true}})
  const p=await x.ask('Digite segredo do cliente no Notas')
  const r=await x.mac.request({action:'confirm',project:'Goxl',token:p.token,text:'outra coisa'})
  assert.equal(r.type,'done')
  assert.deepEqual(x.calls.at(-1),['type',{token:'h',text:'segredo do cliente'}])
  assert.ok(!JSON.stringify(x.rows).includes('segredo'))
})
test('needs an app, remembers the last one for ten minutes',async()=>{
  const x=setup({find:{token:'h',name:'Novo'}})
  assert.equal((await x.ask('Clique em Novo')).type,'say')
  await x.ask('Abra o Numbers')
  assert.equal((await x.ask('Clique em Novo')).type,'proposal')
  x.tick(600001)
  assert.equal((await x.ask('Clique em Novo')).type,'say')
})
test('explains a missing permission and restarts the engine',async()=>{
  const x=setup({find:Error('access')})
  const r=await x.ask('Clique em Novo no Numbers')
  assert.match(r.say,/Acessibilidade/)
  assert.deepEqual(x.calls.at(-1),['close'])
})

// The engine with a pretend Mac.
function desk(change={}){
  const log=[],app='/A/N.app'
  const control={id:'1',role:'button',name:'Exportar',x:100,y:100,width:80,height:20,...change.control}
  const state={front:'/A/Chrome.app',pid:7,secure:false,window:'w',field:'f',press:true,same:true}
  const deps={
    front:async()=>({file:state.front,pid:state.front===app?state.pid:1}),open:async f=>{log.push('open');state.front=f},delay:async()=>{},
    access:()=>true,sight:()=>true,secure:()=>state.secure,risk:n=>/^delete$/i.test(n)?'delete':null,shrink:async x=>x,
    screen:{bounds:async()=>({x:0,y:0,width:1000,height:1000}),crop:async()=>'data:image/png;base64,AA'},
    controls:{snapshot:()=>({window:'w',controls:change.controls||[control]}),press:()=>{log.push('press');return state.press},matches:()=>state.same,
      focus:()=>({window:state.window,frame:{x:0,y:0,width:500,height:500},field:state.field&&{id:state.field}})},
    patch:()=>({x:0,y:0,w:1,h:1}),
    bind:async steps=>({steps,bounds:{},ready:async()=>{if(!state.same)throw Error('Paused')},verify:async()=>{}}),
    runner:{act:async(steps,o)=>{await o.verify(steps[0],'click');log.push(steps[0])}},
    vision:{complete:async()=>JSON.stringify(change.point||{found:false,x:0,y:0})},...change.deps
  }
  return {engine:inner(deps),log,state,app}
}
const code=c=>e=>e.code===c
test('engine presses the named control, once',async()=>{
  const x=desk(),{token,guess}=await x.engine.run({op:'find',app:x.app,name:'exportar'})
  assert.equal(guess,false);assert.deepEqual(x.log,['open'])
  await x.engine.run({op:'click',token})
  assert.deepEqual(x.log,['open','press'])
  await assert.rejects(x.engine.run({op:'click',token}),code('expired'))
})
test('engine stops when the target or app changed',async()=>{
  const a=desk(),{token}=await a.engine.run({op:'find',app:a.app,name:'Exportar'})
  a.state.pid=8
  await assert.rejects(a.engine.run({op:'click',token}),code('changed'))
  assert.ok(!a.log.includes('press'))
  const b=desk({controls:[],point:{found:true,x:500,y:500}}),f=await b.engine.run({op:'find',app:b.app,name:'Exportar'})
  assert.equal(f.guess,true)
  b.state.same=false
  await assert.rejects(b.engine.run({op:'click',token:f.token}),code('changed'))
})
test('engine maps the picture to the display and clicks one point',async()=>{
  const x=desk({controls:[],point:{found:true,x:500,y:500}}),{token}=await x.engine.run({op:'find',app:x.app,name:'Exportar'})
  await x.engine.run({op:'click',token})
  assert.deepEqual(x.log.at(-1),{effect:'none',action:'click',x:250,y:250})
  assert.throws(()=>toDisplay({x:500,y:500},{x:2000,y:0,width:10,height:10},{x:0,y:0,width:1000,height:1000}),code('display'))
})
test('engine works on the display that holds the window',async()=>{
  let left=0
  const x=desk({controls:[],point:{found:true,x:500,y:500},deps:{
    aim:f=>{left=f.x>=1000?1000:0},
    screen:{bounds:async()=>({x:left,y:0,width:1000,height:1000}),crop:async()=>'data:image/png;base64,AA'},
    controls:{snapshot:()=>({window:'w',controls:[]}),press:()=>true,matches:()=>true,focus:()=>({window:'w',frame:{x:1200,y:0,width:500,height:500}})}
  }})
  const {token}=await x.engine.run({op:'find',app:x.app,name:'Exportar'})
  await x.engine.run({op:'click',token})
  assert.deepEqual(x.log.at(-1),{effect:'none',action:'click',x:450,y:250})
})
test('engine refuses a risky control under the guessed point, and two of a kind',async()=>{
  const x=desk({control:{name:'Delete',x:200,y:200,width:100,height:100},point:{found:true,x:500,y:500}})
  await assert.rejects(x.engine.run({op:'find',app:x.app,name:'Exportar'}),code('risky'))
  assert.throws(()=>choose([{name:'Salvar cópia'},{name:'Salvar como'}],'salvar'),code('many'))
  assert.equal(choose([{name:'Salvar'},{name:'Salvar como'}],'salvar').name,'Salvar')
})
test('engine types only in the same ordinary field',async()=>{
  const x=desk(),{token}=await x.engine.run({op:'field',app:x.app})
  await x.engine.run({op:'type',token,text:'olá'})
  assert.equal(x.log.at(-1).text,'olá')
  for(const [key,value,want] of [['field','outro','changed'],['secure',true,'secret']]){
    const y=desk(),h=await y.engine.run({op:'field',app:y.app})
    y.state[key]=value
    await assert.rejects(y.engine.run({op:'type',token:h.token,text:'olá'}),code(want))
  }
  const z=desk(),h=await z.engine.run({op:'field',app:z.app})
  await assert.rejects(z.engine.run({op:'type',token:h.token,text:'a\nb'}),code('text'))
})
test('engine moves the pointer and waits before it scrolls',async()=>{
  const x=desk({deps:{delay:async ms=>{if(ms===80)x.log.push('wait')}}})
  await x.engine.run({op:'scroll',app:x.app,dy:1})
  assert.deepEqual(x.log.map(s=>s.action||s),['open','move','wait','scroll'])
})
