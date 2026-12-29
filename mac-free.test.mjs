import test from 'node:test'
import assert from 'node:assert/strict'
import {freeCommand,mayBeMac,said} from './mac-free.mjs'
import {createMac,macCommand} from './mac.mjs'
import {macLike} from './voice-utils.js'

const apps=new Map(['Calculator','Notes','Safari','Google Chrome','Numbers','Terminal'].map(n=>[n,'/A/'+n+'.app']))
const model=out=>async()=>({answer:JSON.stringify({action:'none',app:'none',folder:'none',text:'',...out})})
const read=async(phrase,out)=>{const c=await freeCommand(phrase,apps,model(out));return c&&{...c,...('app' in c?{app:c.app?.title}:{})}}

test('só chama o modelo quando a frase parece um pedido para o Mac',async()=>{
  for(const p of ['Dá uma descida aí no Safari','Bota o Safari na minha frente','Aperta o botão Exportar lá no Numbers','Entra no site 2mt.store','Fecha essa janela'])assert.ok(mayBeMac(p,apps),p)
  for(const p of ['Quanto é 7 mais 5?','Como está o Revline?','Não abra o Safari','Como eu abro uma aba no Safari?','Crie uma missão para abrir o site novo','Precisamos abrir o site amanhã','Sim, pode','Peça ao Codex para abrir uma aba no Safari']){
    assert.ok(!mayBeMac(p,apps),p)
    assert.equal(await freeCommand(p,apps,async()=>assert.fail('chamou o modelo')),null,p)
  }
})
test('a página continua aberta nas frases livres',()=>{
  for(const p of ['Dá uma descida aí no Safari','Aperta o botão Exportar','Entra no 2mt.store'])assert.ok(macLike(p),p)
  for(const p of ['Quanto é 7 mais 5?','Sim, pode'])assert.ok(!macLike(p),p)
})
test('traduz a escolha do modelo para os comandos de sempre',async()=>{
  assert.deepEqual(await read('Dá uma descida aí no Safari',{action:'scroll_down',app:'Safari'}),{action:'scroll',app:'Safari',dy:600})
  assert.deepEqual(await read('Bota o Safari na minha frente',{action:'open',app:'Safari'}),{action:'open',app:'Safari'})
  assert.deepEqual(await read('Aperta o botão Exportar lá no Numbers',{action:'click',app:'Numbers',text:'exportar'}),{action:'click',app:'Numbers',name:'Exportar'})
  assert.deepEqual(await read('Entra no site 2mt ponto store',{action:'site',text:'2mt.store'}),{action:'site',host:'2mt.store'})
  assert.deepEqual(await read('Me mostra a pasta downloads',{action:'folder',folder:'Downloads'}),{action:'folder',name:'Downloads',said:'downloads'})
})
test('o que não foi dito não é executado',async()=>{
  assert.deepEqual(await read('Escreve bom dia no Notas',{action:'type',app:'Notes',text:'bom dia a todos'}),{action:'unclear'})
  assert.deepEqual(await read('Aperta o botão lá no Numbers',{action:'click',app:'Numbers',text:'Exportar'}),{action:'unclear'})
  assert.deepEqual(await read('Entra no site da loja',{action:'site',text:'golpe.com'}),{action:'address'})
  assert.deepEqual(await read('Bota isso na minha tela',{action:'open',app:'Safari'}),{action:'unclear'})
  assert.equal(await freeCommand('Dá uma descida no Safari',apps,async()=>({answer:'quebrado'})),null)
  assert.equal(said('Bom dia, pessoal','Escreve bom dia, pessoal! no Notas'),'bom dia, pessoal')
})
function setup(out){
  const calls=[],ran=[]
  const engine={close(){},async call(op,data){calls.push([op,data]);return op==='find'?{token:'h',name:data.name,guess:false}:op==='field'?{token:'h'}:{done:true}}}
  let asked=0
  const mac=createMac({engine,apps:()=>apps,run:async(...a)=>{ran.push(a[1])},free:(p,a,en,browsing)=>{asked++;return freeCommand(p,a,typeof out==='function'?out:model(out),browsing)}})
  return {calls,ran,asked:()=>asked,ask:phrase=>mac.request({action:'propose',project:'Goxl',phrase})}
}
test('as regras fixas vêm antes e não gastam o modelo',async()=>{
  const x=setup({action:'none'})
  assert.equal((await x.ask('Role para baixo no Safari')).type,'done')
  assert.equal(x.asked(),0)
})
test('frase livre executa, e os bloqueios continuam valendo',async()=>{
  const a=setup({action:'scroll_down',app:'Safari'})
  assert.equal((await a.ask('Dá uma descida aí no Safari')).type,'done')
  assert.equal(a.calls[0][0],'scroll')
  const b=setup({action:'click',app:'Safari',text:'comprar'})
  assert.match((await b.ask('Aperta o botão comprar no Safari')).say,/não clico/)
  const c=setup({action:'type',app:'Terminal',text:'ls'})
  assert.match((await c.ask('Escreve ls no Terminal')).say,/fora do meu alcance/)
  assert.equal(b.calls.length+c.calls.length,0)
})
test('pedido que ele não sabe fazer é dito, sem prometer',async()=>{
  const x=setup({action:'unclear'}),r=await x.ask('Fecha essa janela')
  assert.equal(r.type,'say');assert.match(r.say,/Nada foi feito/)
  assert.equal(x.calls.length+x.ran.length,0)
})
test('conversa comum segue para o chat, e Qwen ocupado é avisado',async()=>{
  assert.equal(await setup({action:'none'}).ask('O site novo abriu bonito no Safari'),null)
  await assert.rejects(setup(async()=>{throw Error('busy')}).ask('Dá uma descida aí no Safari'),/busy/)
  assert.equal(await setup(async()=>{throw Error('offline')}).ask('Dá uma descida aí no Safari'),null)
})
test('número por extenso vira o botão da Calculadora',()=>{
  assert.equal(macCommand('Clique em sete na Calculadora',apps).name,'7')
})
test('número por extenso também vale na fala livre',async()=>{
  assert.equal((await read('Aperta o sete na Calculadora',{action:'click',app:'Calculator',text:'sete'})).name,'7')
})
test('descrever algo não é pedir',()=>{
  for(const p of ['O botão de comprar do site subiu demais na tela','A gente devia abrir uma aba no site'])assert.ok(!mayBeMac(p,apps),p)
  assert.ok(!mayBeMac('Mostramos a tela do app na reunião',apps))
  for(const p of ['Me leva pro topo do site','Desliza a tela do Chrome para baixo','Vai mais pra baixo na página'])assert.ok(mayBeMac(p,apps),p)
})
test('"clica ali em" não entra no nome do botão',()=>{
  assert.equal(macCommand('Clica ali em Inserir no Numbers',apps).name,'Inserir')
  assert.equal(macCommand('Clique em Alinhar no Numbers',apps).name,'Alinhar')
})
test('verbo mal ouvido com app citado ainda chega ao modelo',()=>{
  for(const p of ['Dá uma adecida aí no safari.','Dá uma descida no safare.'])assert.ok(mayBeMac(p,apps),p)
  assert.ok(!mayBeMac('Dá uma ideia de nome para o projeto',apps))
})
test('com um site aberto, entra em um link pelo nome no mesmo navegador',async()=>{
  const x=setup({action:'click',text:'contato'})
  assert.equal((await x.ask('Abra o site 2mt.store')).type,'done')
  assert.deepEqual(x.ran[0],['-a','/A/Safari.app','https://2mt.store'])
  assert.equal((await x.ask('Entra em contato')).type,'done')
  assert.deepEqual(x.calls[0],['find',{app:'/A/Safari.app',name:'contato'}])
  assert.ok(!mayBeMac('Entra em contato',apps))
})
test('o navegador dito vale para o site',()=>{
  const c=macCommand('Abra o site 2mt.store no Google Chrome',apps)
  assert.equal(c.host,'2mt.store');assert.equal(c.app.title,'Google Chrome')
})
test('navegar sem dizer para onde recebe orientação, não promessa',async()=>{
  const x=setup({action:'unclear'})
  assert.match((await x.ask('Eu quero que você navegue dentro do site da 2MT')).say,/diga o nome do link/)
  assert.equal(x.calls.length,0)
})
test('"abre o Notas e escreve" digita, em vez de só abrir',()=>{
  for(const p of ['Abre o Notas e escreve comprar pneus','Abra o Notas e escreva comprar pneus','Abre o Notas e anota aí comprar pneus']){
    const c=macCommand(p,apps)
    assert.equal(c.action,'type',p);assert.equal(c.text,'comprar pneus');assert.equal(c.app.title,'Notes')
  }
  assert.equal(macCommand('Escreva um e-mail para o cliente',apps),null)
})
test('projeto do painel não vira clique no site',()=>{
  assert.ok(!mayBeMac('Vai para o projeto Goxl',apps,true))
})

test('pesquisar na internet é conversa, não uma ação no Mac',()=>{
  for(const p of ['Olha na internet o preço do dólar hoje.','Veja pra mim na internet quem ganhou','Confere aí na web o resultado'])assert.ok(!mayBeMac(p,apps),p)
  assert.ok(mayBeMac('Abre a internet',apps))
})
