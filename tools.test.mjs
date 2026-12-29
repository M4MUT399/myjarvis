import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,symlinkSync,readFileSync,rmSync,existsSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createSettings,createMeter} from './settings.mjs'
import {createTools,invalid} from './tools.mjs'
import {publicAddress,address,readable,readPage} from './web.mjs'
import {createFiles} from './files.mjs'
import {createTasks,following} from './tasks.mjs'
import {createConnectors} from './connectors.mjs'
import {createWorkshop} from './workshop.mjs'
import {createProjects} from './projects.mjs'
import {createFacts} from './facts.mjs'
import {createClaude} from './claude.mjs'
import {openMemory} from './memory.mjs'
import {projects as all} from './knowledge.mjs'
import {toolbox,local} from './toolbox.mjs'
import {beyondLocal,claudePrompt} from './conversation.mjs'
import {wakeWord,ownVoice,overlap,intent} from './voice-utils.js'

const temp=()=>mkdtempSync(join(tmpdir(),'jarvis-test-'))
const flush=async(ok,ms=2000)=>{const end=Date.now()+ms;while(!ok()){if(Date.now()>end)throw Error('timeout');await new Promise(r=>setTimeout(r,5))}}
const input={properties:{x:{type:'string',maxLength:20}},required:[]}
function kit(more=[],{now}={}){
  const db=new DatabaseSync(':memory:'),settings=createSettings(db),ran=[]
  const make=(name,risk,extra={})=>({name,title:name,description:name,risk,input,summary:a=>name+' '+(a.x||''),run:async a=>{ran.push(name);return {text:'ok '+name,say:'Feito '+name}},...extra})
  const tools=createTools({db,settings,now,list:[make('look','read'),make('page','read',{taints:true}),make('mail','read',{taints:true,private:true}),make('open','local'),make('edit','change'),make('pay','critical'),make('panel','local',{harmless:true,panel:true}),...more.map(m=>make(...m))]})
  return {db,settings,tools,ran,open:(f={})=>tools.open({project:'P',phrase:'',...f}).turn}
}

test('argumentos fora do esquema nunca chegam à ferramenta',async()=>{
  const schema={properties:{a:{type:'string',maxLength:3},n:{type:'integer',minimum:1},e:{type:'string',enum:['x']}},required:['a']}
  assert.equal(invalid(schema,{a:'ok',n:2,e:'x'}),null)
  for(const bad of [null,[],{},{a:''},{a:'long'},{a:1},{a:'ok',n:0},{a:'ok',n:1.5},{a:'ok',e:'y'},{a:'ok',z:1},{a:'ok',constructor:'x'}])assert.ok(invalid(schema,bad))
  const k=kit();assert.equal((await k.tools.call(k.open(),'look',{y:1})).status,'invalid');assert.equal((await k.tools.call(k.open(),'nada',{})).status,'unavailable');assert.deepEqual(k.ran,[])
})
test('cada nível de autonomia pergunta o que deve, e o crítico pergunta sempre',async()=>{
  const want={1:{look:'done',open:'ask',edit:'ask',pay:'ask',panel:'done'},2:{look:'done',open:'done',edit:'ask',pay:'ask',panel:'done'},3:{look:'done',open:'done',edit:'done',pay:'ask',panel:'done'}}
  for(const level of [1,2,3])for(const [name,out] of Object.entries(want[level])){
    const k=kit();k.settings.set('level',level)
    assert.equal((await k.tools.call(k.open(),name,{})).status,out==='ask'?'waiting_for_confirmation':'done',level+' '+name)
    assert.equal(k.ran.length,out==='ask'?0:1)
  }
  const k=kit();k.settings.grant('pay','allow');assert.equal((await k.tools.call(k.open(),'pay',{})).status,'waiting_for_confirmation')
})
test('depois de ler conteúdo de terceiros nada muda sem o sim, nem no nível 3',async()=>{
  const k=kit([['note','local',{contained:true}]]);k.settings.set('level',3);k.settings.grant('edit','allow')
  const turn=k.open();await k.tools.call(turn,'page',{})
  assert.equal((await k.tools.call(turn,'open',{})).status,'waiting_for_confirmation')
  assert.equal((await k.tools.call(turn,'edit',{})).status,'refused')
  assert.equal((await k.tools.call(turn,'note',{})).status,'done');assert.deepEqual(k.ran,['page','note'])
})
test('permissão pode ser dada, retirada e bloqueada, e o bloqueio some da lista',async()=>{
  const k=kit();k.settings.grant('edit','allow');assert.equal((await k.tools.call(k.open(),'edit',{})).status,'done')
  k.settings.grant('edit','ask');assert.equal((await k.tools.call(k.open(),'edit',{})).status,'waiting_for_confirmation')
  k.settings.grant('look','block');assert.equal((await k.tools.call(k.open(),'look',{})).status,'refused')
  const {secret}=k.tools.open({});const {body}=await k.tools.rpc(secret,{id:1,method:'tools/list'})
  assert.ok(!body.result.tools.some(t=>t.name==='look'));assert.ok(body.result.tools.every(t=>t.inputSchema.additionalProperties===false))
})
test('a mesma ação duas vezes no mesmo pedido acontece uma vez',async()=>{
  const k=kit(),turn=k.open();await k.tools.call(turn,'open',{x:'a'});await k.tools.call(turn,'open',{x:'a'});await k.tools.call(turn,'open',{x:'b'})
  assert.equal(k.ran.length,2)
})
test('o sim executa o que foi mostrado, uma vez; não, silêncio e token errado não executam',async()=>{
  let time=1000
  const k=kit([],{now:()=>time})
  const ask=async()=>{const turn=k.open();await k.tools.call(turn,'pay',{x:'10'});return k.tools.offer(turn)}
  let p=await ask();assert.match(p.say,/pay 10.*Confirma/)
  assert.equal(await k.tools.request({action:'confirm',token:'x'}),null)
  assert.equal((await k.tools.request({action:'reply',token:p.token,phrase:'talvez a gente veja isso'})).type==='done',false)
  p=await ask();assert.equal((await k.tools.request({action:'reply',token:p.token,phrase:'não, cancela'})).type,'cancelled')
  p=await ask();time+=61000;assert.match((await k.tools.request({action:'confirm',token:p.token})).say,/expirou/);assert.deepEqual(k.ran,[])
  p=await ask();const r=await k.tools.request({action:'reply',token:p.token,phrase:'sim, pode'});assert.equal(r.type,'done');assert.equal(r.say,'Feito pay')
  assert.equal(await k.tools.request({action:'confirm',token:p.token}),null);assert.deepEqual(k.ran,['pay'])
})
test('parada de emergência corta o que roda e recusa o resto, até o sim já dado',async()=>{
  let cut
  const k=kit([['slow','local',{run:(a,ctx)=>new Promise((_,no)=>ctx.signal.addEventListener('abort',()=>{cut=true;no(Error('x'))}))}]])
  const turn=k.open(),going=k.tools.call(turn,'slow',{})
  await new Promise(r=>setTimeout(r,5));k.settings.set('halted',true);k.tools.stop()
  assert.equal((await going).status,'failed');assert.ok(cut)
  assert.equal((await k.tools.call(k.open(),'look',{})).status,'refused')
  assert.equal((await k.tools.approve({tool:'pay',args:{},turn})).ok,false)
  k.settings.reset();assert.equal(k.settings.read().halted,true)
})
test('ferramenta lenta é cortada no prazo, e o erro interno não vaza',async()=>{
  const k=kit([['late','read',{timeout:20,run:()=>new Promise(()=>{})}],['boom','read',{run:async()=>{throw Error('/Users/x/segredo')}}]])
  const stay=setTimeout(()=>{},500)
  assert.match((await k.tools.call(k.open(),'late',{})).reason,/too long/);assert.equal((await k.tools.call(k.open(),'boom',{})).reason,'it failed')
  clearTimeout(stay)
  assert.deepEqual(k.tools.history().map(r=>r.state),['failed','failed'])
})
test('porta MCP só abre com o segredo do pedido, e fecha com ele',async()=>{
  const k=kit(),door=k.tools.open({project:'P'})
  assert.equal((await k.tools.rpc('errado',{id:1,method:'tools/list'})).code,401)
  assert.equal((await k.tools.rpc(door.secret,{id:1,method:'initialize',params:{}})).body.result.serverInfo.name,'jarvis')
  assert.equal((await k.tools.rpc(door.secret,{method:'notifications/initialized'})).code,202)
  const r=await k.tools.rpc(door.secret,{id:2,method:'tools/call',params:{name:'look',arguments:{}}});assert.match(r.body.result.content[0].text,/ok look/)
  assert.equal((await k.tools.rpc(door.secret,{id:3,method:'server/discover'})).body.error.code,-32601)
  door.close();assert.equal((await k.tools.rpc(door.secret,{id:4,method:'tools/list'})).code,401)
})
test('tarefa em segundo plano não alcança a tela do Mac',async()=>{
  const k=kit();assert.equal((await k.tools.call(k.open({background:true}),'panel',{})).status,'unavailable')
})

test('endereços internos, com senha, porta ou sem https não são lidos',()=>{
  for(const ip of ['127.0.0.1','10.1.2.3','192.168.0.1','172.20.0.1','169.254.169.254','100.64.0.1','0.0.0.0','224.0.0.1','::1','::ffff:127.0.0.1','fe80::1','fd00::1','2002:7f00:1::'])assert.equal(publicAddress(ip),false,ip)
  for(const ip of ['8.8.8.8','172.32.0.1','2606:4700::1111'])assert.equal(publicAddress(ip),true,ip)
  for(const u of ['http://localhost','https://127.0.0.1/','https://[::1]/','https://a:b@site.com','https://site.com:8443','file:///etc/passwd','https://router.local','https://intranet','https://2130706433/'])assert.throws(()=>address(u),undefined,u)
  assert.equal(address('http://Exemplo.com/a#b').href,'https://exemplo.com/a')
})
test('página vira texto e links, sem roteiro, e redirecionamento interno é recusado',async()=>{
  const r=readable('<title>A &amp; B</title><script>mal()</script><p>Olá&nbsp;mundo</p><a href="/x">Ver</a><a href="javascript:1">mau</a>','https://site.com/')
  assert.equal(r.title,'A & B');assert.match(r.text,/Olá mundo/);assert.doesNotMatch(r.text,/mal\(/);assert.deepEqual(r.links,['Ver https://site.com/x'])
  await assert.rejects(readPage('https://site.com',null,async()=>({code:302,headers:{location:'http://127.0.0.1/'}})),/não é permitido/)
  await assert.rejects(readPage('https://site.com',null,async()=>({code:302,headers:{location:'/'}})),/demais/)
  await assert.rejects(readPage('https://site.com',null,async()=>({code:404,headers:{}})),/404/)
})

test('arquivos: lê pastas permitidas, recusa segredos e atalhos para fora, grava só em Jarvis',async()=>{
  const home=temp(),out=temp()
  try{
    for(const d of ['Documents','Downloads','Desktop'])mkdirSync(join(home,d))
    writeFileSync(join(home,'Documents/Contrato teste.txt'),'olá');writeFileSync(join(home,'Documents/.env'),'x');writeFileSync(join(home,'Documents/senhas.txt'),'x')
    writeFileSync(join(out,'fora.txt'),'x');symlinkSync(join(out,'fora.txt'),join(home,'Documents/atalho.txt'));writeFileSync(join(home,'solto.txt'),'x')
    const f=createFiles({home,desk:join(home,'Jarvis')})
    assert.equal((await f.read('Documentos/Contrato teste.txt')).text,'olá');assert.equal((await f.search('contrato')).found.length,1)
    assert.ok(!(await f.list('Documentos')).some(x=>/env|senhas/.test(x.name)))
    for(const p of ['Documentos/.env','Documentos/senhas.txt','Documentos/atalho.txt','~/solto.txt','/etc/passwd','Documentos/../solto.txt'])await assert.rejects(f.read(p),undefined,p)
    const file=f.create('Relatórios/a.md','um');assert.equal(readFileSync(file,'utf8'),'um');assert.throws(()=>f.create('Relatórios/a.md','dois'),/já existe/)
    const u=f.update('Relatórios/a.md','dois');assert.equal(readFileSync(file,'utf8'),'dois');assert.equal(readFileSync(u.copy,'utf8'),'um')
    for(const p of ['a.sh','.ssh/a.md','senhas.txt','..'])assert.throws(()=>f.create(p,'x'),undefined,p)
    // Steps out of the folder are dropped, so the file stays inside.
    for(const p of ['../fora.md','/etc/a.md','x/../../b.md'])assert.ok(f.create(p,'x').startsWith(join(home,'Jarvis')+'/'),p)
    symlinkSync(out,join(home,'Jarvis/ligada'));assert.throws(()=>f.create('ligada/a.md','x'),/fora/);assert.deepEqual(readdirSync(out),['fora.txt'])
  }finally{rmSync(home,{recursive:true});rmSync(out,{recursive:true})}
})

const setup=(work,{db=new DatabaseSync(':memory:'),now=Date.now}={})=>{
  const settings=createSettings(db),said=[],t=createTasks({db,settings,work,now,notify:x=>said.push(x)})
  return {db,settings,t,said,job:id=>t.one(id)}
}
test('fila: uma tarefa por vez, com passos, resultado e aviso',async()=>{
  let live=0,most=0
  const s=setup(async(j,{step})=>{most=Math.max(most,++live);step('passo');await new Promise(r=>setTimeout(r,10));live--;return {text:'fim '+j.title}})
  const a=s.t.add({project:'P',title:'a',request:'a'}),b=s.t.add({project:'P',title:'b',request:'b'})
  await flush(()=>s.job(b).state==='done')
  assert.equal(most,1);assert.equal(s.job(a).result,'fim a');assert.equal(s.t.list()[0].steps[0].text,'passo');assert.deepEqual(s.said,['Terminei: a','Terminei: b'])
})
test('cancelar e pausar cortam o trabalho; retomar continua',async()=>{
  let cut=0,block=true
  const s=setup((j,{signal})=>block?new Promise((_,no)=>signal.addEventListener('abort',()=>{cut++;no(Error('x'))})):Promise.resolve({text:'ok'}))
  const a=s.t.add({project:'P',title:'a',request:'a'});await flush(()=>s.job(a).state==='planning')
  s.t.control(a,'cancel');assert.equal(s.job(a).state,'cancelled');assert.throws(()=>s.t.control(a,'pause'))
  const b=s.t.add({project:'P',title:'b',request:'b'});await flush(()=>s.job(b).state==='planning')
  s.t.control(b,'pause');await flush(()=>cut===2);assert.equal(s.job(b).state,'paused')
  block=false;s.t.control(b,'resume');await flush(()=>s.job(b).state==='done')
})
test('falha repete no máximo três vezes, e nunca depois de ter feito algo',async()=>{
  let time=Date.now(),n=0
  const s=setup(async()=>{n++;throw Error('rede')},{now:()=>time}),a=s.t.add({project:'P',title:'a',request:'a'})
  for(let i=0;i<6;i++){await new Promise(r=>setTimeout(r,5));time+=600000;s.t.tick()}
  await flush(()=>s.job(a).state==='failed');assert.equal(n,3)
  let m=0
  const u=setup(async(j,{acted})=>{m++;acted();throw Error('rede')}),b=u.t.add({project:'P',title:'b',request:'b'})
  await flush(()=>u.job(b).state==='failed');u.t.tick();await new Promise(r=>setTimeout(r,5));assert.equal(m,1);assert.match(u.job(b).error,/Confira/)
})
test('reinício: retoma o que não mexeu em nada, não repete o que mexeu',async()=>{
  const db=new DatabaseSync(':memory:'),s=setup(()=>new Promise(()=>{}),{db})
  const a=s.t.add({project:'P',title:'a',request:'a'});await flush(()=>s.job(a).state==='planning')
  db.prepare("INSERT INTO jobs(project,kind,title,request,state,acted,created,updated) VALUES('P','task','b','b','running',1,0,0)").run()
  const again=setup(async()=>({text:'ok'}),{db});assert.equal(again.job(a).state,'waiting');assert.equal(again.job(a+1).state,'failed')
  again.t.tick();await flush(()=>again.job(a).state==='done')
})
test('tarefa que precisa de sim espera, sobrevive e continua sabendo o resultado',async()=>{
  const s=setup(async j=>j.steps.some(x=>x.text.startsWith('Autorizado'))?{text:'terminei'}:{text:'parcial',ask:{tool:'pay',args:{},summary:'Pagar 10'}})
  const a=s.t.add({project:'P',title:'a',request:'a'});await flush(()=>s.job(a).state==='approval');s.t.tick();assert.equal(s.job(a).state,'approval')
  let runs=0;await s.t.answer(a,true,async()=>{runs++;return {ok:true,text:'pago'}});await flush(()=>s.job(a).state==='done');assert.equal(runs,1)
  await assert.rejects(s.t.answer(a,true,async()=>{runs++}));assert.equal(runs,1)
})
test('lembretes: uma vez, repetidos, atrasados, sem duplicar e com a parada ligada',async()=>{
  let time=new Date('2026-12-28T10:00').getTime()
  const s=setup(async()=>({text:'ok'}),{now:()=>time})
  const r=s.t.schedule({project:'P',kind:'reminder',text:'água',at:'2026-12-28T10:05'});assert.equal(s.t.schedule({project:'P',kind:'reminder',text:'água',at:'2026-12-28T10:05'}).id,r.id)
  s.t.tick();assert.deepEqual(s.said,[]);time+=300000;s.settings.set('halted',true);s.t.tick();assert.deepEqual(s.said,[])
  s.settings.set('halted',false);s.t.tick();s.t.tick();assert.deepEqual(s.said,['Lembrete: água']);assert.equal(s.t.routines().length,0)
  s.t.schedule({project:'P',kind:'reminder',text:'diário',at:'2026-12-29T08:00',repeat:'daily'});time=new Date('2027-01-02T09:00').getTime();s.t.tick();s.t.tick()
  assert.equal(s.said.length,2);assert.match(s.said[1],/atrasado/);assert.equal(s.t.routines()[0].at,new Date('2027-01-03T08:00').getTime())
  assert.throws(()=>s.t.schedule({project:'P',kind:'reminder',text:'x',at:'2020-01-01T08:00'}),/passou/)
})
test('próxima data respeita fim de semana e fim de mês',()=>{
  const at=(a,r,n)=>new Date(following(new Date(a).getTime(),r,new Date(n).getTime())).toLocaleString('sv-SE').slice(0,16)
  assert.equal(at('2026-12-25T08:00','weekdays','2026-12-25T08:00'),'2026-12-28 08:00');assert.equal(at('2027-01-31T08:00','monthly','2027-01-31T09:00'),'2027-02-28 08:00');assert.equal(at('2027-01-31T08:00','monthly','2027-03-01T09:00'),'2027-03-31 08:00')
})
test('limite mensal segura as tarefas em segundo plano',async()=>{
  const db=new DatabaseSync(':memory:'),settings=createSettings(db),meter=createMeter(db);let n=0
  settings.set('budget',1);meter.add({kind:'chat',cost:2,ok:true})
  const t=createTasks({db,settings,spent:meter.spent,notify(){},work:async()=>{n++;return {text:''}}}),id=t.add({project:'P',title:'a',request:'a'});await new Promise(r=>setTimeout(r,10))
  assert.equal(n,0);settings.set('budget',0);t.tick();await flush(()=>t.one(id).state==='done')
})

const events=(tool,result=true)=>[JSON.stringify({type:'stream_event',event:{content_block:{type:'tool_use',name:tool,id:'1'}}}),...(result?[JSON.stringify({type:'user',message:{content:[{type:'tool_result',tool_use_id:'1',content:'3'}]}})]:[]),
  JSON.stringify({type:'stream_event',event:{delta:{type:'text_delta',text:'Há 3.'}}}),JSON.stringify({type:'result',subtype:'success',is_error:false,result:'',usage:{input_tokens:5,output_tokens:2},total_cost_usd:.01})]
const model=async(lines,seen=[],more={})=>{const c=createClaude({check:async()=>({state:'ready'}),start:o=>{seen.push(o);return {lines:(async function*(){yield* lines})(),stop(){}}},...more});await c.refresh();return c}
test('serviço só vale se a ferramenta dele respondeu, e ferramenta estranha derruba',async()=>{
  const name='mcp__claude_ai_Google_Calendar__list_calendars',seen=[]
  const ok=createConnectors(await model(events(name),seen));assert.equal(await ok.ask('calendar','quantas?'),'Há 3.');assert.equal(ok.state()[0].ok,true)
  assert.ok(!seen[0].kit.allow.some(t=>/create|send|delete/i.test(t)))
  const none=createConnectors(await model(events('ToolSearch')));await assert.rejects(none.ask('calendar','x'),/não está conectado/);assert.equal(none.state()[0].ok,false)
  await assert.rejects(createConnectors(await model(events('Bash'))).ask('calendar','x'),/não respondeu/)
  await assert.rejects(createConnectors(await model(events('mcp__claude_ai_Google_Calendar__create_event'))).ask('calendar','x'),/não respondeu/)
})
test('medidas vêm do que o Claude informou',async()=>{
  const db=new DatabaseSync(':memory:'),meter=createMeter(db),c=await model(events('ToolSearch'),[],{meter})
  await createConnectors(c).ask('calendar','x').catch(()=>{});assert.deepEqual({...meter.summary()[0],first:0,ms:0},{kind:'service',calls:1,ok:1,first:0,ms:0,tokens:7,cost:.01})
})

test('agente de programação trabalha em cópia, sem tocar na pasta de quem usa',async()=>{
  const home=temp(),dir=temp(),repo=join(home,'demo'),git=(...a)=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',env:{...process.env,GIT_CONFIG_GLOBAL:'/dev/null'}})
  try{
    mkdirSync(repo);git('init','-q');git('config','user.email','t@example.com');git('config','user.name','T');git('remote','add','origin','https://github.com/M4MUT399/demo.git')
    writeFileSync(join(repo,'a.txt'),'um\n');git('add','.');git('commit','-qm','um');writeFileSync(join(repo,'a.txt'),'não salvo\n');writeFileSync(join(repo,'novo.txt'),'novo\n')
    const claude={async *stream(o){assert.notEqual(o.cwd,repo);writeFileSync(join(o.cwd,'a.txt'),'dois\n');yield {tool:'Edit'};yield 'Pronto.'}}
    const w=createWorkshop({dir,claude,home}),steps=[]
    const out=await w.work({repo:'demo',request:'mudar a',id:7,onStep:n=>steps.push(n)})
    assert.equal(out.text,'Pronto.');assert.match(out.stat,/1 file changed/);assert.deepEqual(steps,['Edit']);assert.match(out.branch,/^jarvis\/mudar-a-7$/)
    assert.equal(readFileSync(join(repo,'a.txt'),'utf8'),'não salvo\n');assert.equal((await w.status('demo')).changed,2);assert.equal(git('log','--oneline').trim().split('\n').length,1)
    const b=await w.backup('demo');assert.match(execFileSync('tar',['tzf',b.file],{encoding:'utf8'}),/novo\.txt/);assert.ok(existsSync(b.bundle))
    await assert.rejects(w.clone('outro'),/não há cópia/)
  }finally{rmSync(home,{recursive:true});rmSync(dir,{recursive:true})}
})
test('projeto criado, renomeado, arquivado e reaberto leva as notas junto',()=>{
  const dir=temp(),memory=openMemory(dir)
  try{
    setup(async()=>({}),{db:memory.db})
    memory.db.exec('CREATE TABLE IF NOT EXISTS missions(project TEXT);CREATE TABLE IF NOT EXISTS actions(project TEXT)')
    const files=createFiles({home:dir,desk:join(dir,'Jarvis')}),p=createProjects(memory.db,files)
    p.create('Projeto Teste');assert.ok(existsSync(join(dir,'Jarvis/Projetos/Projeto Teste/LEIA-ME.md')));assert.throws(()=>p.create('projeto teste'),/já existe/)
    memory.notes({action:'add',project:'Projeto Teste',text:'nota',note:false});p.rename('Projeto Teste','Outro Nome');assert.equal(memory.list('Outro Nome').length,1)
    p.archive('Outro Nome');assert.equal(p.find('Outro Nome'),null);assert.deepEqual(p.archived(),['Outro Nome']);p.restore('outro nome');assert.equal(memory.list('Outro Nome').length,1)
    assert.throws(()=>p.archive('Revline'),/fixo/);assert.throws(()=>p.create('../x'),/inválido/)
  }finally{delete all['Projeto Teste'];delete all['Outro Nome'];memory.db.close();rmSync(dir,{recursive:true})}
})
test('memória aceita, corrige e recusa senha e repetição',()=>{
  const f=createFacts(new DatabaseSync(':memory:'),async()=>null)
  f.add('Edson prefere respostas curtas.');const {id}=f.list()[0];f.update(id,'Edson prefere respostas diretas.');assert.equal(f.list()[0].text,'Edson prefere respostas diretas.')
  assert.throws(()=>f.add('edson prefere respostas diretas'),/já está/);assert.throws(()=>f.add('A senha do banco é 1234'),/não guardo/);assert.throws(()=>f.update(99,'x y'),/não achei/)
})
test('caixa de ferramentas: nomes únicos, esquema completo e nenhum envio, compra ou exclusão',()=>{
  const list=toolbox({}),names=list.map(t=>t.name)
  assert.equal(new Set(names).size,names.length)
  for(const t of list){assert.match(t.name,/^[a-z_]{2,40}$/);assert.ok(t.title&&t.description&&t.summary&&t.run);for(const r of t.input.required)assert.ok(t.input.properties[r],t.name)}
  assert.ok(!names.some(n=>/send|pay|buy|deploy|push|level|grant/.test(n)))
  for(const n of ['create_event','create_email_draft','delete_memory'])assert.equal(list.find(t=>t.name===n).risk,'critical')
  assert.throws(()=>local('amanhã'));assert.equal(local('2026-12-29T08:00'),'2026-12-29T08:00')
})
test('página inventada depois de ler outra, ou depois de dados pessoais, não é aberta',async()=>{
  const t=toolbox({fetchPage:async u=>({url:u,text:'t',links:['Ver https://b.com/z']})}).find(t=>t.name==='read_webpage')
  const turn={seen:'',phrase:'',tainted:false,private:false};await t.run({url:'https://a.com/x'},{turn});turn.tainted=true
  await assert.rejects(t.run({url:'https://mau.com/?d=segredo'},{turn}),/não apareceu/);await t.run({url:'https://b.com/z'},{turn})
  turn.private=true;await assert.rejects(t.run({url:'https://b.com/z'},{turn}),/dados seus/)
})

test('palavra de ativação: aceita as seis formas e ignora conversa comum',()=>{
  for(const s of ['Jarvis','Ei, Jarvis!','Olá, Jarvis.','My Jarvis','Jarvis, acorde','Jarvis, preciso de você.'])assert.equal(wakeWord(s),'',s)
  assert.equal(wakeWord('Jarvis, que horas são?'),'que horas são?')
  for(const s of ['Eu falei com o Jarvis ontem','Bom dia','jardim bonito','Já vi isso',''])assert.equal(wakeWord(s),null,s)
  assert.equal(wakeWord('Jarvis',true),null);assert.equal(wakeWord('Ei, Jarvis',true),'')
})
test('fala por cima é percebida, eco baixo e a própria voz não',()=>{
  const tone=v=>Int16Array.from({length:512},(_,i)=>Math.sin(i/5)*v*32768*1.414),feed=(d,v,n)=>{let hit=false;for(let i=0;i<n;i++)hit=d(tone(v))||hit;return hit}
  let d=overlap();assert.equal(feed(d,.01,80),false);assert.equal(feed(d,.12,14),true)
  d=overlap();assert.equal(feed(d,.02,30),false);assert.equal(feed(d,.12,4),false);assert.equal(feed(d,.01,20),false)
  assert.ok(ownVoice('a reunião começa amanhã cedo','A reunião começa amanhã cedo, às oito.'));assert.ok(!ownVoice('para e abre o Safari agora','A reunião começa amanhã cedo'))
})
test('comandos de voz imediatos',()=>{
  for(const [s,type] of [['Que horas são?','time'],['Pare de falar','quiet'],['Aumente o volume','volume'],['Desative o microfone','mute'],['Mostre suas configurações','settings'],['Altere sua voz','voice'],['Parada de emergência','emergency']])assert.equal(intent(s)?.type,type,s)
  assert.notEqual(intent('Que horas são os treinos de sábado?')?.type,'time')
})
test('sem o Claude, o que depende de internet ou contas não é inventado',()=>{
  for(const q of ['Pesquise as notícias de hoje','Qual a cotação do dólar?','O que tenho na minha agenda?','Crie um lembrete para amanhã'])assert.match(beyondLocal(q),/sem o Claude/,q)
  for(const q of ['Qual é a capital da Bahia?','Explique o que é um motor'])assert.equal(beyondLocal(q),null,q)
  assert.match(claudePrompt({project:'P',question:'x',halted:true}).system,/emergency stop/);assert.doesNotMatch(claudePrompt({project:'P',question:'x',acting:true}).system,/emergency stop/)
})
test('pasta esperando a permissão do macOS não trava o servidor',async()=>{
  const home=mkdtempSync(join(tmpdir(),'jarvis-permissao-'))
  try{
    mkdirSync(join(home,'Documents'));mkdirSync(join(home,'Jarvis'));writeFileSync(join(home,'Documents','nota.txt'),'oi')
    let release,calls=0
    const open=()=>{calls++;return new Promise(r=>{release=()=>r({close:async()=>{}})})}
    const f=createFiles({home,desk:join(home,'Jarvis'),open,patience:20})
    await assert.rejects(f.list('Documentos'),/pedindo permissão/)
    await assert.rejects(f.read('Documentos/nota.txt'),/pedindo permissão/)
    assert.deepEqual(await f.search('nota'),{found:[],partial:true})
    assert.equal(calls,1)
    release();await new Promise(r=>setTimeout(r,5))
    const again=f.list('Documentos');release();assert.equal((await again)[0].name,'nota.txt')
    const no=createFiles({home,desk:join(home,'Jarvis'),open:async()=>{throw Object.assign(Error('x'),{code:'EPERM'})}})
    await assert.rejects(no.list('Documentos'),/não liberou/)
  }finally{rmSync(home,{recursive:true,force:true})}
})
