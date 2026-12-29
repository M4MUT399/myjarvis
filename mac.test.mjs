import test from 'node:test'
import assert from 'node:assert/strict'
import {choose,createHands,linkNames} from './mac-engine.mjs'
import {macCommand,findApp,createMac,applications,risk,pageLink} from './mac.mjs'
import {macCue} from './voice-utils.js'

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
  assert.deepEqual(x.ran,[['/usr/bin/open',['-a','/A/Calculator.app']],['/usr/bin/open',['/H/Documents']],['/usr/bin/open',['-a','/A/Safari.app','https://github.com']]])
  assert.equal(x.calls.length,0)
})
test('clicks a control found by name at once, without asking',async()=>{
  const x=setup({find:{token:'h',name:'Exportar',guess:false},click:{done:true}})
  const r=await x.ask('Clique em Exportar no Numbers')
  assert.equal(r.type,'done')
  assert.match(r.say,/Cliquei em Exportar/)
  assert.deepEqual(x.calls,[['find',{app:'/A/Numbers.app',name:'Exportar'}],['click',{token:'h'}]])
  assert.equal(x.rows.length,1)
})
test('a direct action that fails is not reported as done',async()=>{
  const x=setup({find:{token:'h',name:'Exportar',guess:false},click:Error('changed')})
  const r=await x.ask('Clique em Exportar no Numbers')
  assert.equal(r.type,'say');assert.match(r.say,/A janela mudou/)
  assert.equal(x.rows.length,0)
})
test('clicks a spot guessed from the picture only after a yes, once',async()=>{
  const x=setup({find:{token:'h',name:'Exportar',guess:true},click:{done:true}})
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
    const x=setup({find:{token:'h',name:'Exportar',guess:true}})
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
test('types at once and keeps the words out of the history',async()=>{
  const x=setup({field:{token:'h'},type:{done:true}})
  const r=await x.ask('Digite segredo do cliente no Notas')
  assert.equal(r.type,'done')
  assert.deepEqual(x.calls.at(-1),['type',{token:'h',text:'segredo do cliente'}])
  assert.ok(!JSON.stringify(x.rows).includes('segredo'))
})
test('needs an app, remembers the last one for ten minutes',async()=>{
  const x=setup({find:{token:'h',name:'Novo',guess:false},click:{done:true}})
  assert.equal((await x.ask('Clique em Novo')).type,'say')
  await x.ask('Abra o Numbers')
  assert.equal((await x.ask('Clique em Novo')).type,'done')
  x.tick(600001)
  assert.equal((await x.ask('Clique em Novo')).type,'say')
})
test('explains a missing permission and restarts the engine',async()=>{
  const x=setup({find:Error('access')})
  const r=await x.ask('Clique em Novo no Numbers')
  assert.match(r.say,/Acessibilidade/)
  assert.deepEqual(x.calls.at(-1),['close'])
})

test('um atalho para outro volume, como o Safari, vira o caminho que o macOS informa',()=>{
  const read=dir=>dir==='/Applications'?[{name:'Safari.app',isDirectory:()=>false},{name:'Fora.app',isDirectory:()=>false}]:[]
  const real=file=>{if(file.endsWith('Safari.app'))return '/Volumes/X/Safari.app';throw Error('ENOENT')}
  const apps=applications('/casa',read,real)
  assert.equal(apps.get('Safari'),'/Volumes/X/Safari.app')
  assert.equal(apps.get('Fora'),'/Applications/Fora.app')
})

test('rolagem com o nome do app no meio da frase, como se fala',()=>{
  for(const [phrase,dy] of [['Role o safário para baixo.',600],['Role o Safari para baixo',600],['Rola o Safari pra cima',-600],['Rolê para baixo no Safari',600],['Desça o Safari',600],['Suba a página do Safari',-600]]){
    assert.deepEqual(read(phrase),{action:'scroll',dy,app:'Safari'},phrase)
    assert.ok(macCue(phrase),phrase)
  }
  for(const phrase of ['Role o preço para baixo','Desça o valor do produto','Suba o arquivo para o site'])assert.equal(read(phrase),null,phrase)
})

test('entende pedidos de nova aba, só em navegadores',()=>{
  for(const [phrase,app] of [['Abra uma aba no Safari','Safari'],['Abra uma aba do safari,','Safari'],['Abra uma aba do safari nova.','Safari'],['Abra uma nova aba no Google Chrome','Google Chrome'],['Abre outra aba no safário, por favor','Safari'],['Abra uma nova área no safari.','Safari'],['Abra uma nova aba',undefined],['Open a new tab in Safari','Safari']]){
    assert.deepEqual(read(phrase),{action:'tab',app},phrase)
    assert.ok(macCue(phrase),phrase)
  }
  for(const phrase of ['Abra a aba Evidências do projeto','Abra uma nova área no projeto','Abra uma aba no Notas'])assert.notEqual(read(phrase)?.action,'tab',phrase)
})
test('abre a aba sem confirmar e usa o navegador recente ou o Safari',async()=>{
  const calls=[],engine={call:async(op,data)=>{calls.push([op,data.app]);return {done:true}},close(){}}
  const mac=createMac({engine,run:async()=>{},apps:()=>apps})
  const ask=phrase=>mac.request({action:'propose',project:'Goxl',phrase})
  const first=await ask('Abra uma nova aba')
  assert.equal(first.type,'done')
  await ask('Abra o Google Chrome');await ask('Abra uma nova aba')
  await ask('Abra as Notas');await ask('Abra uma nova aba')
  assert.deepEqual(calls,['Safari','Google Chrome','Safari'].map(n=>['tab',apps.get(n)]))
})
test('olhar a tela aceita um complemento no fim',()=>{
  assert.equal(read('Olha a tela do Safari e me diz o que tem').app,'Safari')
})

// The engine with a pretend Mac.
const code=c=>e=>e.code===c
const button={id:'1',role:'button',name:'Exportar',x:100,y:100,width:80,height:20}
function desk({controls=[button],words=[],partial=false,...change}={}){
  const log=[],waits=[],app='/A/N.app'
  const s={front:'/A/Chrome.app',pid:7,access:true,screen:true,secure:false,window:'w',field:'f',press:true,same:true,...change}
  const replies={
    state:()=>({access:s.access,screen:s.screen,secure:s.secure}),ask:()=>true,
    focus:()=>({window:s.window,frame:{x:1000,y:0,width:500,height:400},...(s.field?{field:{id:s.field}}:{})}),
    snapshot:()=>({window:'w',controls,partial}),matches:()=>s.same,press:()=>s.press,
    capture:()=>({capture:'c',frame:{x:1000,y:0,width:500,height:400}}),words:()=>words,patch:()=>'data:image/jpeg;base64,AA',
    picture:()=>'data:image/jpeg;base64,BB',still:()=>s.same,click:()=>true,scroll:()=>true,type:()=>true,tab:()=>true}
  const engine=createHands({risk,delay:async ms=>{waits.push(ms)},open:async f=>{log.push(['open']);s.front=f},
    front:async()=>({file:s.front,pid:s.front===app?s.pid:1}),
    hand:async(op,data)=>{log.push([op,data]);return replies[op](data)}})
  const did=()=>log.filter(([op])=>['press','click','type','scroll','tab'].includes(op))
  return {run:(op,data)=>engine.run(op,{app,...data}),log,waits,s,did}
}
test('motor aperta o botão pelo nome, uma vez só e sem esperar a animação',async()=>{
  const x=desk(),{token,guess}=await x.run('find',{name:'exportar'})
  assert.equal(guess,false)
  await x.run('click',{token})
  assert.deepEqual(x.did(),[['press',{control:'1'}]])
  assert.ok(!x.waits.some(ms=>ms>300))
  await assert.rejects(x.run('click',{token}),code('expired'))
})
test('motor clica em link no meio dele, depois da animação e de conferir de novo',async()=>{
  const x=desk({controls:[{...button,role:'link'}]}),{token}=await x.run('find',{name:'Exportar'})
  await x.run('click',{token})
  assert.deepEqual(x.did(),[['click',{pid:7,x:140,y:110}]])
  assert.equal(x.waits.filter(ms=>ms>300).length,1)
  const y=desk({controls:[{...button,role:'link'}]}),h=await y.run('find',{name:'Exportar'})
  y.s.same=false
  await assert.rejects(y.run('click',{token:h.token}),code('changed'))
  assert.deepEqual(y.did(),[])
})
test('motor para quando o aplicativo ou a janela mudou',async()=>{
  const x=desk(),{token}=await x.run('find',{name:'Exportar'})
  x.s.pid=8
  await assert.rejects(x.run('click',{token}),code('changed'))
  assert.deepEqual(x.did(),[])
})
test('texto achado na imagem vira ponto na tela certa, mostra a foto e pede confirmação',async()=>{
  const x=desk({controls:[],words:[{name:'Exportar',x:500,y:250}]}),f=await x.run('find',{name:'exportar'})
  assert.equal(f.guess,true);assert.match(f.image,/^data:image/)
  assert.deepEqual(x.did(),[])
  await x.run('click',{token:f.token})
  assert.deepEqual(x.did(),[['click',{pid:7,x:1250,y:100}]])
  const y=desk({controls:[],words:[{name:'Exportar',x:500,y:250}]}),h=await y.run('find',{name:'Exportar'})
  y.s.same=false
  await assert.rejects(y.run('click',{token:h.token}),code('changed'))
})
test('motor recusa botão perigoso pelo nome real, também sob o ponto da imagem, e nomes repetidos',async()=>{
  const under={...button,name:'Delete',x:1200,y:50,width:100,height:100}
  await assert.rejects(desk({controls:[under],words:[{name:'Exportar',x:500,y:250}]}).run('find',{name:'Exportar'}),code('risky'))
  await assert.rejects(desk({controls:[{...button,name:'Continuar e pagar'}]}).run('find',{name:'Continuar'}),code('risky'))
  await assert.rejects(desk({controls:[]}).run('find',{name:'Exportar'}),code('missing'))
  assert.throws(()=>choose([{name:'Salvar cópia'},{name:'Salvar como'}],'salvar'),code('many'))
  assert.equal(choose([{name:'Salvar'},{name:'Salvar como'}],'salvar').name,'Salvar')
  for(const name of ['Buy now','Submit order','Move to Trash','Enviar','Run','Não salvar',"Don't save"])assert.ok(risk(name),name)
  for(const name of ['Exportar','Contact','Shop all','Salvar','Novo'])assert.ok(!risk(name),name)
})
test('janela lida pela metade nunca vira clique direto',async()=>{
  const x=desk({partial:true,words:[{name:'Exportar',x:500,y:250}]})
  assert.equal((await x.run('find',{name:'Exportar'})).guess,true)
})
test('motor digita só no mesmo campo comum',async()=>{
  const x=desk(),{token}=await x.run('field')
  await x.run('type',{token,text:'olá'})
  assert.deepEqual(x.did(),[['type',{pid:7,text:'olá'}]])
  for(const [key,value,want] of [['field','outro','changed'],['window','outra','changed'],['secure',true,'secret']]){
    const y=desk(),h=await y.run('field')
    y.s[key]=value
    await assert.rejects(y.run('type',{token:h.token,text:'olá'}),code(want))
    assert.deepEqual(y.did(),[])
  }
  const z=desk(),h=await z.run('field')
  await assert.rejects(z.run('type',{token:h.token,text:'a\nb'}),code('text'))
  await assert.rejects(desk({field:null}).run('field'),code('field'))
})
test('sem permissão, pede uma vez e não faz nada',async()=>{
  const x=desk({access:false})
  for(const op of ['find','field','scroll','tab','look'])await assert.rejects(x.run(op,{name:'Novo'}),code('access'))
  assert.ok(x.log.every(([op])=>['state','ask'].includes(op)))
  await assert.rejects(desk({screen:false}).run('look'),code('screen'))
})
test('rolar, nova aba e olhar usam só passos fixos',async()=>{
  const x=desk()
  await x.run('scroll',{dy:99999});await x.run('tab',{text:'cmd+q'})
  assert.deepEqual(x.did(),[['scroll',{pid:7,dy:600,x:1250,y:200}],['tab',{pid:7}]])
  assert.match((await x.run('look')).image,/^data:image/)
  await assert.rejects(x.run('constructor'),code('op'))
})
test('a foto da janela só sai do Mac no pedido de olhar a tela',async()=>{
  const seen=[],engine={call:async op=>op==='look'?{image:'IMG'}:{token:'h',name:'Novo',guess:false},close(){}}
  const mac=createMac({engine,apps:()=>apps,run:async()=>{},see:async x=>{seen.push(x);return 'Um gráfico.'}})
  const ask=phrase=>mac.request({action:'propose',project:'Goxl',phrase})
  await ask('Clique em Novo no Numbers')
  assert.equal(seen.length,0)
  assert.equal((await ask('O que está na tela do Numbers?')).say,'Um gráfico.')
  assert.equal(seen[0].image,'IMG')
  const off=createMac({engine,apps:()=>apps,run:async()=>{},see:async()=>{throw Error('claude')}})
  assert.match((await off.request({action:'propose',project:'Goxl',phrase:'O que está na tela do Numbers?'})).say,/fora de alcance/)
})

test('nomes de links vêm do alto da página, curtos, sem repetir e só com o navegador na frente',async()=>{
  const c=(name,y,role='link')=>({id:name,role,name,x:0,y,width:9,height:9})
  assert.deepEqual(linkNames([c('Fim da página',900),c('SHOP ALL',10),c('Paddock Series',10),c('Voltar',1,'button'),c('shop all',50),c('Verdict Pending Tee · $49.90',60)]),['Shop All','Paddock Series','Fim da página'])
  const x=desk({controls:[c('SHOP ALL',10)]})
  assert.deepEqual(await x.run('names'),{names:null});assert.deepEqual(x.log,[])
  x.s.front='/A/N.app'
  assert.deepEqual(await x.run('names'),{names:['Shop All']})
  assert.deepEqual(x.did(),[])
})
test('link pedido só vale quando um nome é claramente o mais próximo',()=>{
  const names=['Shop All','Paddock Series','Clean Line','Track Notes','Biker Classics','Contact','Journal']
  for(const [p,n] of [['Agora, abra Paddock Series.','Paddock Series'],['Ok, abre Shop All.','Shop All'],['Abrá o Paddock Series.','Paddock Series'],['Clique em Track Notches.','Track Notes'],['Entra e Biker Classics','Biker Classics']])assert.equal(pageLink(p,names)?.name,n,p)
  for(const p of ['Abra a calculadora','Agora, abram a paradoxia.','Está no cabeçalho.','Quem foi o campeão?','Abra o aplicativo Journal','Clique em Comprar'])assert.equal(pageLink(p,names),null,p)
})
test('com um site aberto, "abra" e o nome do link clicam nele em vez de procurar um app',async()=>{
  const jobs=[],calls=[],ran=[]
  let page=['Paddock Series','Clean Line']
  const engine={close(){},async call(op,d){calls.push([op,d]);return op==='names'?{names:page}:op==='find'?{token:'h',name:d.name,guess:false}:{done:true}}}
  const mac=createMac({engine,apps:()=>apps,run:async(...a)=>{ran.push(a[1])},later:w=>jobs.push(w)})
  const ask=phrase=>mac.request({action:'propose',project:'Goxl',phrase})
  const settle=async()=>{for(const w of jobs.splice(0))await w()}
  assert.deepEqual(mac.names(),[])
  await ask('Abra o site 2mt.store');await settle()
  assert.deepEqual(mac.names(),page)
  const r=await ask('Agora, abram Paddock Series.')
  assert.equal(r.say,'Cliquei em Paddock Series.')
  assert.deepEqual(calls.find(c=>c[0]==='find')[1],{app:'/A/Safari.app',name:'Paddock Series'})
  assert.deepEqual(mac.names(),[])
  page=['Clean Line'];await settle()
  await ask('Abra a calculadora')
  assert.deepEqual(ran.at(-1),['-a','/A/Calculator.app'])
  // Out of the browser, the names of its page no longer apply.
  assert.deepEqual(mac.names(),[])
})

test('cartão de produto repete o mesmo link e ainda é um item só',()=>{
  const link=(id,x,y,width,height,name='Apex Hunter Tee')=>({id,role:'link',name,x,y,width,height})
  // The store draws the card, the photo and the title as three links.
  const card=[link('card',800,200,300,420),link('photo',800,200,300,370),link('title',800,575,300,40)]
  assert.equal(choose(card,'apex hunter tee').id,'title')
  assert.equal(choose(card.slice(1),'apex hunter tee').id,'title')
  const many=code('many')
  // Two cards, or a list of rows that all say the same, stay ambiguous.
  assert.throws(()=>choose([...card,link('other',1150,200,300,370)],'apex hunter tee'),many)
  assert.throws(()=>choose([link('a',0,100,80,20,'Editar'),link('b',0,120,80,20,'Editar')],'editar'),many)
  assert.throws(()=>choose([{...card[0],role:'button'},card[2]],'apex hunter tee'),many)
})
test('entende fechar aba e mudar a janela de tela, só em navegadores',()=>{
  assert.deepEqual(read('Abra uma nova aba do Google Chrome na tela.'),{action:'tab',app:'Google Chrome'})
  for(const [p,app] of [['Ok, fecha essa arma do Safari.','Safari'],['Feche esta aba','' ],['Fecha a aba do Chrome','Google Chrome'],['Feche o site.',''],['Close this tab','']]){
    assert.deepEqual(read(p),{action:'close',app:app||undefined},p)
    assert.ok(macCue(p),p)
  }
  for(const [p,app,to] of [['Mova esta aba nova do Google Chrome para a segunda tela.','Google Chrome','second'],['Leva o Safari para a outra tela','Safari','other'],['Passe a janela para o outro monitor',undefined,'other'],['Traga o Chrome para a tela principal','Google Chrome','main']]){
    assert.deepEqual(read(p),{action:'move',app,to},p)
    assert.ok(macCue(p),p)
  }
  for(const p of ['Feche o Safari','Feche a missão','Fecha essa janela','Feche todas as abas','Feche o site do cliente até sexta','Mova a missão para a segunda etapa','Fecha essa arma','Não feche a aba'])assert.ok(!['close','move'].includes(read(p)?.action),p)
})
test('fechar aba e mover janela usam o navegador certo e contam a verdade',async()=>{
  const calls=[],rows=[]
  let answer={title:'Loja'}
  const mac=createMac({engine:{call:async()=>({}),close(){}},apps:()=>apps,run:async()=>{},write:(...a)=>rows.push(a),
    browser:async(...a)=>{calls.push(a);if(answer instanceof Error)throw answer;return answer}})
  const ask=phrase=>mac.request({action:'propose',project:'Goxl',phrase})
  await ask('Abra o Google Chrome')
  const r=await ask('Feche o site')
  assert.equal(r.type,'done');assert.match(r.say,/Fechei/)
  assert.deepEqual(calls.at(-1),['close','google chrome',undefined])
  assert.ok(!JSON.stringify(rows).includes('Loja'))
  await ask('Leve a janela para a segunda tela')
  assert.deepEqual(calls.at(-1),['move','google chrome','second'])
  const before=rows.length
  for(const [e,re] of [['automation',/Automação/],['panel',/meu painel/],['single',/uma tela/],['notab',/aba aberta/],['stuck',/tela cheia/]]){
    answer=Error(e);const x=await ask('Feche esta aba');assert.equal(x.type,'say');assert.match(x.say,re,e)
  }
  assert.equal(rows.length,before)
  answer={};assert.match((await ask('Feche a aba do Notas'))?.say||'',/^$|navegador/)
})
