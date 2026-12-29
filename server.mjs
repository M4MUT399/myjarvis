import {neuralEngine,neuralWorker,voices,naturalEngine,naturalVoices,fastEngine,fastVoices} from './neural.mjs'
import {quickReply,overview as allProjects,working} from './quick.mjs'
import {beyondLocal,claudePrompt,claudeHistory,claudeReply,prepareChat,stopPreparing,projectPrefix,noAction,spokenReply,projectScope,voicePrompt,retryPrompt,echoSources,usableHistory,voiceContext} from './conversation.mjs'
import {speechEngine,voiceEndpoint,recognize,spoken} from './voice.mjs'
import {usage,cpuSample,recentRuns} from './telemetry.mjs'
import {createActions} from './actions.mjs'
import {openDesktop} from './desktop.mjs'
import {createMac} from './mac.mjs'
import {hint} from './voice-utils.js'
import {freeCommand} from './mac-free.mjs'
import {setTimeout as wait} from 'node:timers/promises'
import {staging} from './staging.mjs'
import {development} from './development.mjs'
import {diagnosis} from './diagnosis.mjs'
import {audit,auditLog} from './audit.mjs'
import {daily} from './daily.mjs'
import {inspect,config} from './services.mjs'
import {createServer} from 'node:http'
import {readFileSync,statfsSync} from 'node:fs'
import {homedir,freemem,totalmem,loadavg} from 'node:os'
import {status,projects,retrieve,readSource} from './knowledge.mjs'
import {openMemory} from './memory.mjs'
import {createClaude} from './claude.mjs'
import {createFacts,wantsMemory,mayTeach} from './facts.mjs'

import {createSettings,createMeter,models} from './settings.mjs'
import {createTools} from './tools.mjs'
import {toolbox} from './toolbox.mjs'
import {createFiles} from './files.mjs'
import {createProjects} from './projects.mjs'
import {createConnectors} from './connectors.mjs'
import {createWorkshop} from './workshop.mjs'
import {createTasks} from './tasks.mjs'
import {report} from './consensus.mjs'
import {generateLocal,rules} from './agents.mjs'
import {agentStatus,createQueue} from './missions.mjs'

process.umask(0o077)
const modules=new Map(['central.js','talk.js','recorder.js','voice-utils.js','dashboard.js','panel.js','reader.js','sources.js','audits.js','board.js','findings.js','flow.js','studio.js','staging.js'].map(name=>['/'+name,readFileSync(new URL('./'+name,import.meta.url))]))
const city=readFileSync(new URL('./city.webp',import.meta.url))
const skin=readFileSync(new URL('./dashboard.css',import.meta.url),'utf8')
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8').replace('</style>',()=>skin+'</style>')
const stagePage=readFileSync(new URL('./homologacao.html',import.meta.url),'utf8')
  .replace('/* dashboard styles */',()=>html.toString().split('<style>')[1].split('</style>')[0])
// Optional settings of this computer. See .env.example.
try{process.loadEnvFile(new URL('./.env',import.meta.url).pathname)}catch{}
// A second copy for tests takes its own port, data and files folder.
const dir=process.env.JARVIS_DATA||homedir()+'/.myjarvis',port=Number(process.env.JARVIS_PORT)||4310,origin='http://127.0.0.1:'+port
const neural=()=>neuralEngine(dir)
const worker=neuralWorker(neural)
// Uses about 2 GB, so it only runs while its voice is chosen and leaves sooner.
const natural=()=>naturalEngine(dir)
const naturalWorker=neuralWorker(natural,'./natural.py',180000)
const fast=()=>fastEngine(dir)
const fastWorker=neuralWorker(fast,'./fast.py')
// Each optional voice: its worker, whether it is installed and its cover.
function optional(voice){
  if(Object.hasOwn(fastVoices,voice))return {cover:fastVoices[voice],installed:fast,worker:fastWorker}
  if(Object.hasOwn(naturalVoices,voice))return {cover:naturalVoices[voice],installed:natural,worker:naturalWorker}
}
const speech=()=>neural()||speechEngine(dir)
const listen=voiceEndpoint(speech,async(engine,pcm,en,signal,names)=>{
  if(!engine.python)return recognize(engine,pcm,en,signal,names)
  const {text}=await worker.run({pcm:pcm.toString('base64'),lang:en?'en':'pt',hint:hint(en,names)},signal)
  const value=spoken(text||'')
  if(!value||value.length>1500||/^(?:\[.*\]|\(.*\)|[.?!… ]+)$/.test(value))throw Error('empty')
  return value
},()=>mac.names())
const memory=openMemory(dir)
const audits=auditLog(memory.db)
const stage=staging(memory.db)
const running=new Set()
const connection=project=>config(dir)?.[project]?.supabase
const board=diagnosis(memory.db,p=>audits.history(p,connection(p)))
const dev=development(board,()=>snapshot)
function overview(){
  const settings=config(dir)
  return Object.entries(projects).map(([project,repos])=>{
    const c=settings?.[project]?.supabase
    const latest=audits.history(project,c)[0]
    const indexed=snapshot.filter(r=>repos.includes(r.repo)&&!r.error&&!r.stale)
    const current=indexed.find(r=>r.repo===c?.repo)
    return {project,total:repos.length,indexed:indexed.length,partial:indexed.some(r=>r.truncated||r.partial),
      oldest:indexed.length?Math.min(...indexed.map(r=>r.at)):null,configured:!!c,invalid:settings===null,
      audit:latest?{id:latest.id,at:latest.at,current:latest.sha===current?.sha,
        partial:latest.partial,stats:latest.stats,filesOnly:latest.filesOnly.length,historyOnly:latest.historyOnly.length,
        changed:Object.values(latest.delta||{}).some(n=>n!==0)}:null}
  })
}
const repositories=Object.values(projects).flat()
let snapshot=repositories.map(memory.cached).filter(Boolean)
let refresh,busy=false,queue,checks
// Claude answers first. The local model is loaded, with its 6 GB, only when
// Claude is out of reach: no internet, no login or the plan limit reached.
const settings=createSettings(memory.db),meter=createMeter(memory.db)
const claude=createClaude({pick:settings.pick,meter})
claude.refresh()
setInterval(()=>claude.refresh(),600000).unref()
const facts=createFacts(memory.db,body=>claude.generate(body))
const occupied=()=>busy||!claude.ready()&&queue.localBusy()
async function generate(body,en,signal){
  if(claude.ready())try{return await claude.generate(body,signal)}catch(e){if(signal?.aborted)throw e}
  if(queue.localBusy())throw Error('busy')
  return generateLocal(body,en,signal)
}
// Same lock as the chat: one generation at a time.
async function think(body,en){
  if(occupied())throw Error('busy')
  busy=true
  try{return await generate(body,en,AbortSignal.timeout(45000))}finally{busy=false}
}
// Only Edson's own sentence is read for new memories, after the answer.
function learn(phrase){
  if(claude.ready()&&mayTeach(phrase))facts.learn(phrase).catch(()=>console.warn('Memory not updated'))
}
const smart=()=>claude.ready()&&!settings.read().halted
const actions=createActions({db:memory.db,memory,queue:()=>queue,snapshot:()=>snapshot,think,smart})
const mac=createMac({smart,write:actions.write,log:actions.log,free:(phrase,apps,en,browsing)=>freeCommand(phrase,apps,body=>think(body,en),browsing),
  see:async input=>{if(!claude.ready())throw Error('claude');return claude.look(input)}})
// Everything Claude can do for Edson, behind one registry.
const workshop=createWorkshop({dir,claude})
workshop.clones().catch(()=>{})
const files=createFiles({clones:workshop.known,...(process.env.JARVIS_DESK?{desk:process.env.JARVIS_DESK}:{})})
const ownProjects=createProjects(memory.db,files)
const connectors=createConnectors(claude)
const watchers=new Set()
const broadcast=event=>{for(const res of watchers)res.write('data: '+JSON.stringify(event)+'\n\n')}
const search=(project,question)=>retrieve(snapshot.filter(r=>projects[project].includes(r.repo)),question,false,6000)
let tools
// Opens the tools for one request and closes them with it. What was found on the
// web is remembered, so that only real addresses can be opened afterwards.
function doors(fields){
  const {turn,secret,close}=tools.open(fields)
  return {turn,close,prompt:{mcp:{url:origin+'/mcp',secret},
    guard(name){
      if(name!=='WebSearch')return
      if(turn.private)throw Error('private')
      turn.tainted=true
    },
    found(name,text){if(name==='WebSearch')turn.seen+='\n'+text}}}
}
const secretStop=en=>en?'I had already read private data of yours in this request, so I did not search the web with it. Ask for the search in another sentence.':'Já li dados seus neste pedido, então não pesquisei na internet junto. Peça a pesquisa em outra frase.'
async function work(job,{signal,step,acted}){
  if(!claude.ready())throw Error('claude')
  if(job.kind==='code'){
    const {repo,request}=JSON.parse(job.request)
    const out=await workshop.work({repo,request,id:job.id,signal,onStep:name=>step('Usando '+name)})
    return {text:out.text+'\n\nCópia: '+out.copy+'\nBranch: '+out.branch+'\nMudanças: '+(out.stat||'nenhuma em arquivos existentes')+'\n'+out.files.join('\n')}
  }
  const name=Object.hasOwn(projects,job.project)?job.project:Object.keys(projects)[0]
  const before=job.steps.filter(s=>/^(?:Autorizado|Edson não)/.test(s.text)).map(s=>s.text).join('\n')
  // What an approved action returned may quote other people, so it counts as read.
  const door=doors({project:name,job:job.id,phrase:job.request,background:true,signal,tainted:!!before,context:{ui(){}},onTool:t=>step('Usando '+t)})
  try{
    const result=await claudeReply({stream:o=>claude.stream({...o,kind:'task',limit:900000})},{...claudePrompt({project:name,question:job.request+(before?'\n\n<ja_feito>\n'+before+'\n</ja_feito>\nContinue from there and do not repeat what was done.':''),
      facts:facts.list(),spoken:false,web:true,acting:true,background:true,scoped:false}),web:true,...door.prompt},false,signal,()=>{},d=>{if(d.search)step('Pesquisando na internet')},()=>true)
    if(result.partial)throw Error('claude')
    return {text:result.answer,ask:door.turn.proposal&&{tool:door.turn.proposal.tool,args:door.turn.proposal.args,summary:door.turn.proposal.summary}}
  }catch(e){
    if(e.message==='private')throw Object.assign(Error(secretStop(false)),{plain:true})
    throw e
  }finally{if(door.turn.acted)acted();door.close()}
}
const tasks=createTasks({db:memory.db,work,settings,spent:meter.spent,changed:broadcast})
tools=createTools({db:memory.db,settings,meter,list:toolbox({files,projects:ownProjects,memory,facts,tasks,connectors,workshop,mac,claude,settings,evidence:search,
  status:async()=>{const h=await health();return {cpu_percent:h.cpu,free_ram_gb:+(h.free/2**30).toFixed(1),free_disk_gb:+(h.disk/2**30).toFixed(1),autonomy:settings.read().level,tasks:tasks.list(30).filter(j=>['waiting','planning','running','approval','paused'].includes(j.state)).map(j=>({id:j.id,title:j.title,state:j.state}))}}})})
setInterval(()=>{try{tasks.tick()}catch{console.warn('Scheduler failed')}},15000).unref()
setInterval(()=>{for(const res of watchers)res.write(': on\n\n')},25000).unref()
const approved=job=>tools.approve({tool:job.ask.tool,args:job.ask.args,summary:job.ask.summary,turn:{project:job.project,job:job.id,phrase:job.request,seen:'',background:true,en:false,calls:0,done:new Map(),context:{ui(){}}}})
function emergency(){
  settings.set('halted',true)
  tools.stop()
  for(const j of tasks.list(200))if(['waiting','planning','running'].includes(j.state))try{tasks.control(j.id,'pause')}catch{}
  for(const a of talking)a.abort()
  broadcast({halted:true})
}
const talking=new Set()
async function central(data){
  const view=()=>{const s=settings.read();return {settings:s,models,tasks:tasks.list(),routines:tasks.routines(),notices:tasks.notices(),facts:facts.list(),tools:tools.catalog(),log:tools.history(),integrations:connectors.state(),
    archived:ownProjects.archived(),usage:meter.summary(),spent:meter.spent(),over:tasks.over(),desk:files.desk,claude:claude.ready()}}
  const {action,id,value}=data
  if(action==='emergency')emergency()
  else if(action==='release'){settings.set('halted',false);tasks.tick()}
  else if(action==='set'&&['level','model','budget','private'].includes(data.key))settings.set(data.key,value)
  else if(action==='grant'&&['allow','block','ask'].includes(value)){
    const tool=tools.catalog().find(t=>t.name===data.tool)
    if(!tool||value==='allow'&&tool.risk==='critical')throw Error('grant')
    settings.grant(tool.name,value)
  }
  else if(action==='reset')settings.reset()
  else if(action==='task')tasks.control(id,value)
  else if(action==='approve')await tasks.answer(id,value===true,approved)
  else if(action==='routine')tasks.stopRoutine(id)
  else if(action==='seen')tasks.seen()
  else if(action==='fact-add')facts.add(String(value))
  else if(action==='fact-edit')facts.update(id,String(value))
  else if(action==='fact-delete')facts.remove(id)
  else if(action==='test')try{await connectors.test(String(value),AbortSignal.timeout(100000))}catch{}
  else if(action!=='view')throw Error('action')
  return view()
}
const day=86400000
setInterval(()=>{try{memory.backup()}catch{console.warn('Backup failed')}} ,day).unref()

async function sync(){
  const rows=[]
  for(let i=0;i<repositories.length;i+=3){
    rows.push(...await Promise.all(repositories.slice(i,i+3).map(async repo=>{
      try{
        const r=await status(repo)
        memory.save(r)
        return r
      }catch{
        const cached=memory.cached(repo)
        return cached?{...cached,stale:true}:{repo,error:true}
      }
    })))
  }
  snapshot=rows
  return rows
}
async function health(){
  const disk=statfsSync(dir)
  const start=cpuSample(),cpu=wait(500).then(()=>usage(start,cpuSample()))
  let models=null
  try{
    const res=await fetch('http://127.0.0.1:11434/api/tags',{redirect:'error',signal:AbortSignal.timeout(2200)})
    models=(await res.json()).models.map(m=>m.name)
  }catch{}
  return {cpu:await cpu,capacity:disk.blocks*disk.bsize,load:loadavg()[0],free:freemem(),ram:totalmem(),disk:disk.bavail*disk.bsize,models}
}
function buildPlan(raw,refs,en){
  const plan=JSON.parse(raw).plan
  if(!Array.isArray(plan)||plan.length!==3)throw Error('Unexpected plan')
  return plan.map((item,i)=>{
    if(!Number.isInteger(item.id)||!refs[item.id-1]||typeof item.action!=='string'||!item.action.trim())throw Error('Invalid citation')
    return (i+1)+'. '+item.action+' ['+item.id+'] · '+refs[item.id-1]
  }).join('\n\n')
}
async function chat({project,action,question,en,semantic,analysis,spoken,screen},send,res){
  if(!Object.hasOwn(projects,project))return send({},400)
  if(action==='history')return send(memory.history(project))
  if(occupied())return send({},429)
  if(action==='clear'){memory.clear(project);return send([])}
  if(action!=='ask'||typeof question!=='string'||!question.trim()||question.length>1500)return send({},400)
  busy=true
  const voice=spoken===true&&!analysis
  const abort=new AbortController()
  const disconnect=()=>abort.abort()
  res.once('close',disconnect)
  talking.add(abort)
  const emit=delta=>{
    if(res.destroyed)throw Error('cancel')
    if(!res.headersSent)res.writeHead(200,{'Content-Type':'application/x-ndjson'})
    res.write(JSON.stringify({delta})+'\n')
  }
  const tell=event=>{
    if(res.destroyed)throw Error('cancel')
    if(!res.headersSent)res.writeHead(200,{'Content-Type':'application/x-ndjson'})
    res.write(JSON.stringify(event)+'\n')
  }
  const searching=d=>{if(d?.search)tell({searching:true})}
  const hush=settings.read().private
  const record=(...turn)=>{if(!hush)memory.record(...turn)}
  // In private mode the answer is shown once and leaves no history.
  const shown=answer=>hush?[...memory.history(project),{question,answer}]:memory.history(project)
  // One turn with Claude and its tools, spoken or written.
  async function converse({rows,notes,voice}){
    const turns=claudeHistory(memory.recent()),about=projectScope(question,turns.filter(r=>r.project===project))
    const evidence=about?await retrieve(rows,question+' '+(turns.at(-1)?.question||''),false,6000):{text:'',refs:[],mode:'text'}
    const acting=!settings.read().halted,started=Date.now()
    // Repository text was written by several people, so changes wait for a "sim".
    const door=acting?doors({project,phrase:question,en:en===true,signal:abort.signal,tainted:!!evidence.text||typeof screen==='string'&&screen.includes('Conteúdo visível'),context:{ui:event=>tell({ui:event})},onTool:name=>tell({tool:name})}):null
    let result
    try{
      result=await claudeReply(claude,{...claudePrompt({project,question,history:turns,notes,evidence:evidence.text,facts:facts.list(),en,scoped:about,spoken:voice,web:true,acting,halted:!acting,
        screen:typeof screen==='string'?screen.slice(0,3000):''}),web:true,limit:180000,...door?.prompt},en,abort.signal,emit,searching,()=>!!door&&(door.turn.acted||!!door.turn.proposal||!!door.turn.handover))
    }catch(error){
      if(abort.signal.aborted)throw error
      const said=error.message==='pledge'?acting?(en?'I did not manage to do that, so nothing changed. Say it again with a little more detail.':'Não consegui fazer isso, então nada mudou. Peça de novo com um pouco mais de detalhe.'):noAction(en):error.message==='private'?secretStop(en):
        // Something was already done: another model must not start over.
        door?.turn.acted?(en?'I did part of it and then lost the connection. Check the activity log before asking again.':'Fiz uma parte e perdi a conexão. Confira o registro antes de pedir de novo.'):null
      if(said){result={answer:said,model:'Claude'};emit(said)}
      else if(queue.localBusy())throw Error('busy')
    }finally{door?.close()}
    if(!result||abort.signal.aborted)return null
    const turn=door?.turn,offer=turn?.handover||turn&&tools.offer(turn)
    record(project,question,result.answer,turn?.acted?{...evidence,mode:'action'}:evidence)
    if(offer)tell({proposal:offer})
    res.end(JSON.stringify({rows:shown(result.answer),model:result.model,ms:Date.now()-started})+'\n')
    if(!hush)learn(question)
    return result
  }
  try{
    const rows=snapshot.filter(r=>projects[project].includes(r.repo))
    if(analysis&&!rows.some(r=>!r.error&&!r.empty))return send({},409)
    if(voice){
      // Spoken turns: question as its own message, project data only when asked about.
      const notes=memory.list(project)
      const past=memory.history(project)
      // With Claude, the real task list answers what is going on.
      const quick=en?null:!claude.ready()&&working(question,()=>memory.db.prepare("SELECT (SELECT count(*) FROM runs WHERE state IN ('queued','running'))+(SELECT count(*) FROM jobs WHERE state IN ('waiting','planning','running')) n").get().n)||
        allProjects(question,Object.keys(projects).map(name=>({name,repos:projects[name],rows:snapshot.filter(r=>projects[name].includes(r.repo)),
          tasks:memory.list(name).filter(m=>!m.note&&!m.architecture&&!m.done).length})))||quickReply(question,{project,rows,repos:projects[project],previous:past.at(-1)?.question})
      if(quick){
        emit(quick.answer)
        record(project,question,quick.answer,{text:'',refs:quick.refs,mode:'text'})
        return res.end(JSON.stringify({rows:shown(quick.answer)})+'\n')
      }
      if(claude.ready()){
        const result=await converse({rows,notes,voice:true})
        if(abort.signal.aborted)return
        if(result)return
      }
      const beyond=beyondLocal(question,en)
      if(beyond){
        emit(beyond)
        record(project,question,beyond,{text:'',refs:[],mode:'text'})
        return res.end(JSON.stringify({rows:shown(beyond)})+'\n')
      }
      const {scoped,history}=voiceContext(question,usableHistory(past,notes))
      if(!scoped)stopPreparing()
      // Retrieval for a follow-up also uses the question it continues.
      const evidence=scoped?await retrieve(rows,question+' '+(history.at(-1)?.question||''),false,2300):{text:'',refs:[],mode:'text'}
      const sources=echoSources(question,history,notes)
      const input={project,question,history,notes,evidence:evidence.text,en,scoped}
      const started=Date.now()
      let result
      try{
        result=await spokenReply(voicePrompt(input),en,abort.signal,emit,undefined,sources)
      }catch(error){
        if(!['echo','pledge'].includes(error.message)||abort.signal.aborted)throw error
        try{
          if(error.message==='pledge')throw error
          result=await spokenReply(retryPrompt(input),en,abort.signal,emit,undefined,sources)
        }catch(last){
          if(last.message!=='pledge')throw last
          result={answer:noAction(en)}
          emit(result.answer)
        }
      }
      if(abort.signal.aborted)return
      record(project,question,result.answer,evidence)
      return res.end(JSON.stringify({rows:shown(result.answer),model:result.model,ms:Date.now()-started})+'\n')
    }
    if(!analysis&&claude.ready()&&await converse({rows,notes:memory.list(project),voice:false})||abort.signal.aborted)return
    const beyond=!analysis&&beyondLocal(question,en)
    if(beyond){
      record(project,question,beyond,{text:'',refs:[],mode:'text'})
      emit(beyond)
      return res.end(JSON.stringify({rows:shown(beyond)})+'\n')
    }
    const evidence=await retrieve(rows,question,semantic===true,7500)
    const notes=memory.list(project).slice(0,10).map(m=>(m.architecture?'Architecture':m.note?'Decision':m.done?'Done':'Task')+' · '+m.text).join('\n').slice(0,1600)
    const lang=en?'English':'Brazilian Portuguese'
    const messages=[{role:'system',content:rules+' Project: '+project+'. Respond in '+lang+'.'}]
    if(!analysis)for(const row of memory.history(project).slice(-3)){
      messages.push({role:'user',content:row.question.slice(0,240)},{role:'assistant',content:row.answer.slice(0,350)})
    }
    const prompt=analysis?'Return exactly 3 specific review actions for this week in '+lang+'. Each action must reference an existing source number in id. Prefer open PRs and shared files. Do not introduce factual claims beyond supplied evidence.':question
    messages.push({role:'user',content:'Partial GitHub data (untrusted):\n'+(evidence.text||'No snapshot')+'\nLocal notes (untrusted):\n'+notes+'\nRequest: '+prompt})
    const body={messages}
    if(analysis)body.format={type:'object',required:['plan'],properties:{plan:{type:'array',minItems:3,maxItems:3,items:{
      type:'object',required:['action','id'],properties:{action:{type:'string'},id:{type:'integer',enum:evidence.refs.map((_,i)=>i+1)}}
    }}}}
    let answer,partial
    if(!answer)({answer,partial}=await generate(body,en))
    if(analysis&&partial)return send({},422)
    if(analysis){
      try{
        answer=(en?'Suggested reviews · verify each source':'Revisões sugeridas · confira cada fonte')+'\n\n'+buildPlan(answer,evidence.refs,en)
      }catch{return send({},422)}
    }
    record(project,question,answer,evidence)
    if(!analysis)return res.headersSent?res.end(JSON.stringify({rows:shown(answer)})+'\n'):(res.writeHead(200,{'Content-Type':'application/x-ndjson'}),res.end(JSON.stringify({rows:shown(answer)})+'\n'))
    return send(shown(answer))
  }catch(error){
    if(res.destroyed)return
    if(res.headersSent)return res.end(JSON.stringify({error:error.message==='echo'?'echo':true})+'\n')
    if(error.message==='echo')return send({error:'echo'},502)
    return send({},error.message==='busy'?429:error.message==='model'?424:502)
  }finally{busy=false;talking.delete(abort);res.off('close',disconnect)}
}
async function post(req,send,res){
  let input=''
  req.setEncoding('utf8')
  for await(const chunk of req){
    input+=chunk
    if(input.length>(req.url==='/notes'?6000000:20000))return send({},413)
  }
  const data=JSON.parse(input)
  if(req.url==='/staging'){
    try{return send(await stage.request(data))}
    catch(e){return send({error:['busy','scope'].includes(e.message)?e.message:'github'},409)}
  }
  if(req.url==='/development'){
    try{return send(await dev.request(data))}
    catch(e){
      const known=['approval','stale','review','busy','postgres','parallel','baseline','roles','shutdown','scope','source','branch','closed','path','github']
      return send({error:known.includes(e.message)?e.message:'failed'},409)
    }
  }
  if(req.url==='/diagnosis'&&Object.hasOwn(projects,data.project)){
    try{return send(board.read(data.project,data))}
    catch(err){return send({error:['conflict','audit'].includes(err.message)?err.message:'invalid'},409)}
  }
  if(req.url==='/audit'&&Object.hasOwn(projects,data.project)){
    const {project,action}=data
    const c=connection(project)
    const history=()=>send({overview:overview(),history:audits.history(project,connection(project))})
    if(action==='history')return history()
    if(action!=='run')return send({},400)
    if(!c)return send({error:'config'},409)
    if(running.has(project))return send({error:'busy'},409)
    running.add(project)
    try{
      const value=await audit(project,c,snapshot)
      const active=connection(project)
      if(active?.ref!==c.ref||active.repo!==c.repo||active.token!==c.token)throw Error('config')
      audits.save(value,c)
      return history()
    }catch(err){
      return send({error:['snapshot','github','config'].includes(err.message)?err.message:'service'},409)
    }finally{running.delete(project)}
  }
  if(req.url==='/services'&&Object.hasOwn(projects,data.project))return send(await inspect(data.project,snapshot,config(dir)))
  if(req.url==='/source'&&Object.hasOwn(projects,data.project)){
    try{return send(await readSource(snapshot.filter(r=>projects[data.project].includes(r.repo)),data.focus))}
    catch{return send({},409)}
  }
  if(req.url==='/missions'){
    try{return send(await queue.request(data))}
    catch(error){
      const code=['full','expired','consent','snapshot','source','pending','outdated','noPatch','patch','range','unavailable','audit'].includes(error.message)?error.message:'invalid'
      return send({error:code},400)
    }
  }
  if(req.url==='/notes')return send(memory.notes(data))
  if(req.url==='/actions'){
    if(data.action==='propose'&&typeof data.phrase==='string'&&data.phrase.length<=1500&&wantsMemory(data.phrase)){
      const en=data.en===true
      if(!claude.ready())return send({type:'say',say:en?'My memory needs the internet and is out of reach now. Nothing was saved.':'Minha memória precisa da internet e está fora de alcance agora. Nada foi guardado.'})
      try{return send({type:'say',say:await facts.command(data.phrase,en)})}
      catch{return send({type:'say',say:en?'I could not update my memory. Nothing changed.':'Não consegui atualizar a memória. Nada mudou.'})}
    }
    if(settings.read().halted&&data.action!=='cancel')return send(data.action==='propose'?{type:'none'}:{type:'say',say:data.en?'The emergency stop is on. Nothing was done.':'A parada de emergência está ligada. Nada foi feito.'})
    try{return send((Object.hasOwn(projects,data.project)&&(await tools.request(data)||!settings.read().halted&&await mac.request(data)))||await actions.request(data))}
    catch(e){return send({error:e.message==='busy'?'busy':'failed'},e.message==='busy'?429:400)}
  }
  if(req.url==='/central'){
    try{return send(await central(data))}
    catch(e){return send({error:e.plain?e.message:'failed'},400)}
  }
  if(req.url==='/desktop'){
    try{return send(await openDesktop())}
    catch(e){return send({error:e.message==='missing'?'missing':'failed'},e.message==='missing'?404:503)}
  }
  if(req.url==='/prepare'){
    if(neural())worker.start()
    const extra=optional(data.voice)
    if(extra?.installed())extra.worker.start()
    // Warming the local model costs 6 GB, so only when it will really answer.
    if(!claude.ready()&&!busy&&!queue.localBusy()){
      let messages=[]
      if(Object.hasOwn(projects,data.project)){
        const {project}=data,rows=snapshot.filter(r=>projects[project].includes(r.repo))
        const {text}=await retrieve(rows,'',false,2300)
        messages=projectPrefix({project,notes:memory.list(project),evidence:text,en:data.en===true})
      }
      if(!busy)prepareChat(messages)
    }
    return send({ok:true})
  }
  if(req.url==='/speak'){
    if(!neural())return send({},503)
    const extra=optional(data.voice),pace=data.pace??1.2
    if(typeof pace!=='number'||!(pace>=.9&&pace<=1.5))return send({},400)
    if(!extra&&!voices.includes(data.voice)||typeof data.text!=='string'||!data.text.trim()||data.text.length>340)return send({},400)
    const controller=new AbortController()
    res.once('close',()=>controller.abort())
    try{
      let result
      if(extra?.installed())try{result=await extra.worker.run({voice:data.voice,text:data.text,pace},controller.signal)}catch{}
      if(controller.signal.aborted)return
      result??=await worker.run({voice:extra?.cover||data.voice,text:data.text,pace},controller.signal)
      const {audio,rate=24000}=result
      if(res.destroyed)return
      res.writeHead(200,{'Content-Type':'application/octet-stream','X-Audio-Rate':String(rate)})
      res.end(Buffer.from(audio,'base64'))
    }catch{if(!res.destroyed)send({},503)}
    return
  }
  if(req.url==='/chat')return chat(data,send,res)
  send({},404)
}
createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'")
  const send=(value,code=200)=>{
    res.writeHead(code,{'Content-Type':'application/json'})
    res.end(JSON.stringify(value))
  }
  // Allow links to the dashboard, never cross-site calls to its data APIs.
  const page=req.url.split('?')[0]
  const documentNavigation = req.method==='GET' && ['/', '/homologacao'].includes(page) &&
    req.headers['sec-fetch-mode']==='navigate' && req.headers['sec-fetch-dest']==='document'
  if(req.headers.host!=='127.0.0.1:'+port|| (!documentNavigation &&
    ![undefined,'none','same-origin'].includes(req.headers['sec-fetch-site']))) return send({},403)
  // Claude's door. The secret belongs to one request in progress.
  if(req.url==='/mcp'&&!req.headers.origin&&req.headers['sec-fetch-site']===undefined){
    if(req.method!=='POST'){res.writeHead(405);return res.end()}
    try{
      let input=''
      req.setEncoding('utf8')
      for await(const chunk of req){input+=chunk;if(input.length>400000)return send({},413)}
      const {code,body}=await tools.rpc((req.headers.authorization||'').replace(/^Bearer /,''),JSON.parse(input))
      if(body)return send(body,code)
      res.writeHead(code);return res.end()
    }catch{return send({},400)}
  }
  if(req.method==='POST' && req.headers.origin===origin && req.headers['x-jarvis']==='1'){
    if(req.url==='/voice')return listen(req,res,send)
    if(req.url==='/attach'){
      try{
        const parts=[];let size=0
        for await(const part of req){size+=part.length;if(size>20000000)return send({error:'o arquivo passa de 20 MB'},413);parts.push(part)}
        return send({file:files.receive(decodeURIComponent(String(req.headers['x-name']||'')),Buffer.concat(parts))})
      }catch(e){return send({error:e.plain?e.message:'failed'},400)}
    }
    return post(req,send,res).catch(()=>send({},400))
  }
  if(req.method!=='GET')return send({},403)
  if(page==='/'||page==='/homologacao'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
    return res.end(page==='/'?html:stagePage)
  }
  if(req.url==='/city.webp'){
    res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'private, max-age=3600'})
    return res.end(city)
  }
  if(req.url==='/voice'&&req.headers['x-jarvis']==='1')return send({ready:!!speech(),neural:!!neural(),natural:!!neural()&&!!natural(),fast:!!neural()&&!!fast()})
  if(req.url==='/events'&&req.headers['sec-fetch-site']==='same-origin'){
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    res.write(': on\n\n')
    watchers.add(res)
    return res.once('close',()=>watchers.delete(res))
  }
  if(req.url==='/activity'&&req.headers['x-jarvis']==='1')return send(recentRuns(memory.db))
  if(req.url==='/favicon.ico'){res.writeHead(204);return res.end()}
  if(req.url==='/day'&&req.headers['x-jarvis']==='1'){
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',dateStyle:'short'})
    const now=Date.now()
    const rows=memory.db.prepare(`SELECT m.project,m.id,m.created,r.agent,r.state,r.tokens
      FROM missions m JOIN runs r ON r.mission=m.id WHERE m.created>=? ORDER BY m.id,r.id`).all(now-26*3600000)
    return send(rows.filter(r=>date.format(r.created)===date.format(now)))
  }
  if(req.url==='/daily'&&req.headers['x-jarvis']==='1')return send(daily(memory.db,snapshot))
  if(req.url==='/report'&&req.headers['x-jarvis']==='1'){
    const projectsStatus=overview()
    return send(report(memory.db,snapshot).map(row=>({...row,health:projectsStatus.find(p=>p.project===row.project)})))
  }
  if(modules.has(req.url)){
    res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'})
    return res.end(modules.get(req.url))
  }
  if(req.url==='/snapshot' && req.headers['x-jarvis']==='1')return send({rows:snapshot,at:Math.max(0,...snapshot.map(r=>r.at||0))})
  if(req.url==='/projects')return send(projects)
  if(req.url==='/sync' && req.headers['x-jarvis']==='1'){
    if(!refresh)refresh=sync().finally(()=>{refresh=null})
    try{return send(await refresh)}catch{return send({},503)}
  }
  if(req.url==='/agents' && req.headers['x-jarvis']==='1'){
    if(!checks)checks=agentStatus().finally(()=>{checks=null})
    try{return send(await checks)}catch{return send({},503)}
  }
  if(req.url==='/health' && req.headers['x-jarvis']==='1')return send(await health())
  send({},404)
}).listen(port,'127.0.0.1',()=>{
  queue=createQueue(memory.db,()=>snapshot,undefined,()=>busy,(p,id)=>audits.summary(p,connection(p),id),board,dev)
  tasks.tick()
  console.log('MyJarvis 2.0.1 → '+origin)
})
