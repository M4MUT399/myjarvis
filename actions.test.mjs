import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openMemory} from './memory.mjs'
import {inventory} from './knowledge.mjs'
import {createQueue} from './missions.mjs'
import {createActions,direct,verdict,mayAct,grounded} from './actions.mjs'

function setup(t,{model=()=>({action:'none',text:'',agent:'none',task:0}),rows}={}){
  const dir=mkdtempSync(join(tmpdir(),'actions-'))
  const memory=openMemory(dir)
  t.after(()=>{memory.db.close();rmSync(dir,{recursive:true})})
  const snapshot=()=>rows||[{repo:'revline',at:Date.now(),sha:'deadbeef',index:inventory([]),sources:[],overlap:[],items:[],merged:[],issues:0,prs:0}]
  const sent=[],asked=[]
  const queue=createQueue(memory.db,snapshot,async(agent,prompt)=>{sent.push({agent,prompt});return {answer:'O PR precisa de testes.',tokens:9}})
  const clock={at:Date.now()}
  const {request}=createActions({db:memory.db,memory,queue:()=>queue,snapshot,now:()=>clock.at,
    think:async body=>{asked.push(body);const r=model(body);return {answer:typeof r==='string'?r:JSON.stringify(r)}}})
  const say=(phrase,project='Revline')=>request({action:'propose',project,phrase})
  const reply=(p,phrase,project='Revline')=>request({action:'reply',project,token:p.token,phrase})
  return {memory,request,say,reply,sent,asked,clock,notes:()=>memory.list('Revline'),settle:()=>new Promise(r=>setTimeout(r,60))}
}

test('spoken answers: only a whole yes confirms',()=>{
  for(const s of ['Sim.','Sim, por favor.','Pode.','Pode enviar.','Confirmo!','Sim, Jarvis.','Sim, pode criar.'])assert.equal(verdict(s),'yes',s)
  for(const s of ['Não.','Não, obrigado.','Cancela.','Deixa pra lá.','Não precisa.'])assert.equal(verdict(s),'no',s)
  for(const s of ['Não, troque por testar o cadastro.','Sim, mas mude o texto para testar o login.','Na verdade é para sexta.'])assert.equal(verdict(s),'change',s)
  for(const s of ['Sing!','Sangue.','Seng.','Sem confirmo.']){assert.equal(verdict(s,true),'yes',s);assert.notEqual(verdict(s),'yes',s)}
  for(const s of ['Sim, pode parar.','Sim, pode cancelar.','Sim, podem esperar.'])assert.notEqual(verdict(s,true),'yes',s)
  for(const s of ['Náus.','Nãos.','Não, quecela!','Cancelo.'])assert.equal(verdict(s,true),'no',s)
  for(const s of ['5.','Meng.','Bois!','[Bip]','Buongiorno.'])assert.notEqual(verdict(s,true),'yes',s)
  for(const s of ['Obrigado.','Hã?','Simone.','Pode ser'])assert.equal(verdict(s),'unclear',s)
  for(const s of ['Quanto é sete mais cinco?','Será que sim ou será que não?','Pode me explicar o que é isso?'])assert.equal(verdict(s),'other',s)
})
test('clear requests are understood without the model',()=>{
  assert.deepEqual(direct('Crie uma missão: testar o login.'),{action:'task',text:'testar o login.'})
  assert.deepEqual(direct('Registre a decisão de que vamos lançar só no iPhone.'),{action:'decision',text:'vamos lançar só no iPhone.'})
  assert.equal(direct('Atualize o GitHub, por favor.').action,'sync')
  assert.deepEqual(direct('Peça ao Códex para revisar o PR 146.'),{action:'agent',agents:['codex'],text:'revisar o PR 146.'})
  assert.deepEqual(direct('Peça alcoodex para revisar o PR-27.').agents,['codex'])
  assert.deepEqual(direct('Peça ao Codex e ao Cloud Code para revisar o login').agents,['codex','claude'])
  assert.equal(direct('Pede ajuda do Codex para achar falhas no login.').text,'achar falhas no login.')
  assert.equal(direct('O Codex já terminou?').action,'status')
  assert.equal(direct('O que o Claude respondeu?').action,'result')
  for(const s of ['O que é o Codex?','Qual é o PR mais antigo?','Atualize o banco de dados'])assert.equal(direct(s),undefined,s)
})
test('ordinary questions never reach the classifier',async t=>{
  const x=setup(t)
  for(const s of ['Quanto é sete mais cinco?','O que precisamos fazer hoje?','Qual é a capital do Brasil?']){
    assert.equal(mayAct(s),false,s);assert.equal((await x.say(s)).type,'none')
  }
  assert.equal(x.asked.length,0)
})
test('nothing is stored before the yes, and one yes works once',async t=>{
  const x=setup(t)
  const p=await x.say('Crie uma missão: testar o login.')
  assert.equal(p.type,'proposal');assert.match(p.say,/Revline: Testar o login\. Confirma\?/);assert.equal(x.notes().length,0)
  const done=await x.reply(p,'Sim.')
  assert.equal(done.type,'done');assert.equal(x.notes()[0].text,'Testar o login');assert.equal(done.log[0].kind,'task')
  assert.match((await x.reply(p,'Sim.')).say,/expirou/);assert.equal(x.notes().length,1)
})
test('late, foreign, cancelled and replaced proposals do nothing',async t=>{
  const x=setup(t)
  let p=await x.say('Crie uma missão: testar o login.')
  x.clock.at+=60001;assert.match((await x.reply(p,'Sim.')).say,/expirou/)
  p=await x.say('Crie uma missão: testar o login.')
  assert.match((await x.reply(p,'Sim.','Goxl')).say,/expirou/)
  assert.match((await x.reply(p,'Sim.')).say,/expirou/)
  p=await x.say('Crie uma missão: testar o login.');assert.equal((await x.reply(p,'Não.')).type,'cancelled')
  assert.match((await x.reply(p,'Sim.')).say,/expirou/)
  p=await x.say('Crie uma missão: testar o login.');assert.equal((await x.reply(p,'Quanto é sete mais cinco?')).type,'other')
  assert.match((await x.reply(p,'Sim.')).say,/expirou/)
  p=await x.say('Crie uma missão: testar o login.');await x.say('Crie uma missão: testar o cadastro.')
  assert.match((await x.reply(p,'Sim.')).say,/expirou/)
  assert.equal(x.notes().length,0);assert.equal((await x.request({action:'history',project:'Revline'})).log.length,0)
})
test('an unclear sound keeps the proposal and a correction makes a new one',async t=>{
  const x=setup(t)
  const p=await x.say('Crie uma missão: testar o login.')
  assert.equal((await x.reply(p,'Hã?')).type,'again')
  const q=await x.reply(p,'Não, troque por testar o cadastro.')
  assert.equal(q.type,'proposal');assert.equal(q.text,'Testar o cadastro');assert.equal(x.notes().length,0)
  assert.match((await x.reply(p,'Sim.')).say,/expirou/)
  assert.equal((await x.reply(q,'Sim.')).type,'done');assert.equal(x.notes().length,1)
})
test('a decision, a duplicate and a finished task',async t=>{
  let id
  const x=setup(t,{model:()=>({action:'complete',text:'',agent:'none',task:id})})
  let p=await x.say('Registre a decisão: lançar só no iPhone.');await x.reply(p,'Confirmo.')
  assert.equal(x.notes()[0].note,true)
  assert.match((await x.say('Registre a decisão: lançar só no iPhone.')).say,/já está registrado/)
  p=await x.say('Crie uma missão: testar o login.');await x.reply(p,'Sim.');id=x.notes()[0].id
  p=await x.say('Já terminei o teste do login.');assert.equal(p.kind,'complete');assert.equal(x.notes()[0].done,false)
  assert.equal((await x.reply(p,'Sim.')).type,'done');assert.equal(x.notes()[0].done,true)
})
test('the model cannot invent text or act outside the list',async t=>{
  const out={action:'task',text:'Contratar três pessoas em Orlando',agent:'none',task:0}
  const x=setup(t,{model:()=>out})
  assert.equal((await x.say('Precisamos testar o login.')).type,'none')
  out.text='Testar o login';assert.equal((await x.say('Precisamos testar o login.')).type,'proposal')
  out.action='agent';assert.match((await x.say('Precisamos testar o login.')).say,/Para qual agente/)
  out.action='deploy';out.text='Testar o login'
  assert.equal((await x.say('Precisamos testar o login.')).type,'none')
  assert.ok(grounded('Testar o login','precisamos testar o login'));assert.ok(!grounded('Apagar o banco','precisamos testar o login'))
})
test('an agent gets the reviewed text only after the yes',async t=>{
  const x=setup(t)
  x.memory.notes({action:'add',project:'Revline',text:'Anotação reservada',note:false})
  const p=await x.say('Peça ao Codex para revisar o fluxo de login.')
  assert.equal(p.kind,'agent');assert.match(p.say,/Codex, da OpenAI/);assert.match(p.detail,/revisar o fluxo de login/i);assert.ok(!p.detail.includes('reservada'))
  assert.equal((await x.reply(p,'Sing!')).type,'again')
  await x.settle();assert.equal(x.sent.length,0)
  const done=await x.reply(p,'Pode enviar.')
  assert.equal(done.type,'done');assert.ok(done.mission)
  await x.settle();assert.equal(x.sent.length,1);assert.equal(x.sent[0].agent,'codex');assert.equal(x.sent[0].prompt,p.detail)
  assert.equal((await x.request({action:'state',project:'Revline',mission:done.mission})).active,false)
  assert.match((await x.say('O Codex já terminou?')).say,/terminou/)
  await x.reply(p,'Sim.');await x.settle();assert.equal(x.sent.length,1)
})
test('orders outside the list are refused without the model',async t=>{
  const x=setup(t)
  for(const s of ['Apaga todas as missões concluídas.','Cria uma nova versão do aplicativo e publica.','Envia um e-mail para o cliente.','Faz o merge do PR 146.','Faz um pagamento de cem reais.','Preciso que você apague o banco de dados.'])
    assert.match((await x.say(s)).say||'',/não faço por voz/,s)
  assert.equal(x.asked.length,0)
  for(const s of ['Escreva um e-mail para o cliente explicando o atraso.','Público-alvo do Revline, qual seria?'])assert.equal((await x.say(s)).type,'none',s)
  assert.equal((await x.say('Crie uma missão: apagar as fotos antigas.')).type,'proposal')
  assert.notEqual((await x.say('Precisamos publicar a política de privacidade.')).type,'say')
})
test('an unknown PR sends nothing',async t=>{
  const x=setup(t)
  assert.match((await x.say('Peça ao Claude para revisar o PR 146.')).say,/Não encontrei o PR 146.*Nada foi enviado/)
  await x.settle();assert.equal(x.sent.length,0)
})
test('only a click may edit the text, never for an agent',async t=>{
  const x=setup(t)
  let p=await x.say('Crie uma missão: testar o login.')
  await x.request({action:'confirm',project:'Revline',token:p.token,text:'Testar o login no iPad'})
  assert.equal(x.notes()[0].text,'Testar o login no iPad')
  p=await x.say('Peça ao Codex para revisar o fluxo de login.')
  await x.request({action:'confirm',project:'Revline',token:p.token,text:'outra coisa'})
  await x.settle();assert.equal(x.sent[0].prompt,p.detail)
})
