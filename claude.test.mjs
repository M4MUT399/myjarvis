import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createClaude,transcript,tools} from './claude.mjs'
import {createFacts,wantsMemory,mayTeach} from './facts.mjs'
import {claudePrompt,claudeReply,claudeHistory} from './conversation.mjs'

const text=t=>JSON.stringify({type:'stream_event',event:{delta:{type:'text_delta',text:t}}})
const end=(extra={})=>JSON.stringify({type:'result',subtype:'success',is_error:false,result:'',...extra})
const fake=(lines,seen=[])=>input=>{
  seen.push(input)
  return {lines:(async function*(){for(const l of lines){if(l instanceof Error)throw l;yield l}})(),stop(){}}
}
const up=async(lines,seen,more={})=>{const c=createClaude({start:fake(lines,seen),check:async()=>({state:'ready'}),...more});await c.refresh();return c}
const signal=()=>new AbortController().signal

test('Claude só responde com login ativo, e a fala sai em partes',async()=>{
  assert.equal(createClaude({check:async()=>({state:'login'})}).ready(),false)
  const c=await up([text('Brasília é a capital do Brasil desde 1960, planejada por Lúcio Costa.'),text(' Fica no Centro-Oeste.'),end()]),out=[]
  assert.ok(c.ready())
  const r=await claudeReply(c,{system:'s',content:'c'},false,signal(),x=>out.push(x))
  assert.equal(out.length,2);assert.equal(r.answer,out.join(''));assert.equal(r.model,'Claude')
})
test('limite do plano ou queda não vira resposta e abre caminho para o Qwen por um minuto',async()=>{
  let time=0
  for(const lines of [[end({is_error:true,result:'limit'})],[],[Error('offline')]]){
    time=0
    const c=await up(lines,[],{now:()=>time}),out=[]
    await assert.rejects(claudeReply(c,{},false,signal(),x=>out.push(x)),/claude/)
    assert.deepEqual(out,[]);assert.equal(c.ready(),false)
    time=60001;assert.equal(c.ready(),true)
  }
})
test('queda no meio da fala avisa, sem recomeçar',async()=>{
  const c=await up([text('Uma frase longa o bastante para já ter começado a ser falada em voz alta. '),Error('offline')]),out=[]
  const r=await claudeReply(c,{},false,signal(),x=>out.push(x))
  assert.equal(r.partial,true);assert.match(out.at(-1),/incompleta/)
})
test('promessa de ação é barrada antes de qualquer som',async()=>{
  const c=await up([text('Vou abrir o Safari agora.'),end()]),out=[]
  await assert.rejects(claudeReply(c,{},false,signal(),x=>out.push(x)),/pledge/)
  assert.deepEqual(out,[])
  assert.equal(claudeHistory([{answer:'Abri o Safari.'},{answer:'Brasília.'}]).length,1)
})
test('classificação usa esquema e a foto vai como imagem, sem ferramentas',async()=>{
  const seen=[],c=await up([end({structured_output:{action:'none'}})],seen)
  assert.deepEqual(JSON.parse((await c.generate({format:{type:'object'},messages:[{role:'system',content:'s'},{role:'user',content:'u'}]})).answer),{action:'none'})
  assert.equal(seen[0].system,'s');assert.equal(seen[0].content,'u')
  const eyes=[],l=await up([text('Um gráfico.'),end()],eyes)
  assert.equal(await l.look({image:'data:image/jpeg;base64,AAAA',question:'O que é?'}),'Um gráfico.')
  assert.equal(eyes[0].content[0].source.data,'AAAA')
  assert.match(transcript([{role:'user',content:'a'},{role:'assistant',content:'b'},{role:'user',content:'c'}]),/Edson: a\nJarvis: b[\s\S]*c$/)
})
test('a conversa leva memória e turnos anteriores; dados do projeto só quando o assunto é ele',()=>{
  const base={project:'Goxl',question:'E aí?',facts:[{text:'Edson prefere respostas curtas.'}],history:[{project:'Revline',question:'Oi',answer:'Olá'}],notes:[{text:'nota x'}],evidence:'PR 9'}
  const off=claudePrompt({...base,scoped:false}),on=claudePrompt({...base,scoped:true})
  assert.match(off.content,/respostas curtas[\s\S]*\[Revline\] Edson: Oi/)
  assert.ok(!off.content.includes('nota x')&&!off.content.includes('PR 9'))
  assert.ok(on.content.includes('nota x')&&on.content.includes('PR 9')&&!on.system.includes('nota x'))
})

test('pedidos de memória não se confundem com missões, perguntas nem comandos',()=>{
  for(const p of ['Lembre que eu prefiro café sem açúcar','Jarvis, guarda isso: meu voo é sexta','Esqueça que eu gosto de café','Não esqueça que a reunião é às dez'])assert.ok(wantsMemory(p),p)
  for(const p of ['Me lembra de revisar o PR 147','Você lembra do que eu falei?','Lembra quando abrimos o site?','Esquece','Esquece isso','Abra o Safari'])assert.ok(!wantsMemory(p),p)
  assert.ok(mayTeach('Meu sócio se chama João'));assert.ok(!mayTeach('Qual é meu nome?'));assert.ok(!mayTeach('Quanto é 7 + 5'))
})
function facts(...answers){
  const db=new DatabaseSync(':memory:'),asked=[]
  return {asked,f:createFacts(db,async b=>{asked.push(b);return {answer:JSON.stringify(answers.shift())}})}
}
test('guarda, troca e esquece só o que existe, e diz só o que mudou',async()=>{
  const {f}=facts({add:['Edson prefere café.'],forget:[]},{add:['Edson prefere chá.'],forget:[1,99]},{add:['Edson prefere chá.'],forget:[]},{add:[],forget:[1]})
  assert.match(await f.command('Lembre que prefiro café'),/^Guardei: Edson prefere café/)
  assert.match(await f.command('Lembre que agora prefiro chá'),/Esqueci: .*café.*Guardei: .*chá/)
  assert.match(await f.command('Lembre que prefiro chá'),/Não mudei nada/)
  await f.command('Esqueça o chá')
  assert.equal(f.list().length,0)
})
test('senha, documento e número de conta não saem do Mac nem entram na memória',async()=>{
  const {f,asked}=facts({add:['A senha dele é x.'],forget:[]})
  assert.match(await f.command('Lembre que minha senha é abacate'),/não guardo/)
  await f.command('Lembre que meu CPF é 123.456.789-00')
  assert.equal(asked.length,0)
  await f.learn('Meu cachorro é o Rex')
  assert.equal(f.list().length,0)
})

const lookup=JSON.stringify({type:'stream_event',event:{type:'content_block_start',content_block:{type:'tool_use',name:'WebSearch'}}})
test('só a conversa por voz recebe a busca na web, e nenhuma outra ferramenta',async()=>{
  assert.deepEqual(tools(true),['--tools','WebSearch','--allowedTools','WebSearch'])
  assert.deepEqual(tools(),['--tools',''])
  const seen=[],c=await up([end({structured_output:{a:1}})],seen)
  await c.generate({format:{type:'object'},messages:[{role:'user',content:'u'}]})
  assert.equal(seen[0].web,false)
  const base={project:'Goxl',question:'E aí?'}
  assert.match(claudePrompt(base).system,/You have no internet/)
  const web=claudePrompt({...base,web:true}).system
  assert.match(web,/You can search the web/);assert.doesNotMatch(web,/You have no internet,/)
})
test('a busca avisa a tela, descarta o que veio antes dela e respeita o limite',async()=>{
  const seen=[],c=await up([text('Vou verificar.'),lookup,text('O campeão foi Marc Márquez, segundo o site da MotoGP.'),end()],seen),out=[]
  let told=0
  const r=await claudeReply(c,{web:true},false,signal(),x=>out.push(x),()=>told++)
  assert.equal(seen[0].web,true);assert.equal(told,1)
  assert.equal(r.answer,'O campeão foi Marc Márquez, segundo o site da MotoGP.');assert.equal(out.join(''),r.answer)
  const loop=await up([lookup,lookup,lookup,lookup,lookup,text('x'),end()])
  await assert.rejects(claudeReply(loop,{web:true},false,signal(),()=>{}),/claude/)
})
