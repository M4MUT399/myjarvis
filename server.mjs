import {neuralEngine,neuralWorker,voices,naturalEngine,naturalVoices,fastEngine,fastVoices} from './neural.mjs'
import {quickReply,overview as allProjects,working} from './quick.mjs'
import {prepareChat,stopPreparing,projectPrefix,noAction,spokenReply,voicePrompt,retryPrompt,echoSources,usableHistory,voiceContext} from './conversation.mjs'
import {speechEngine,voiceEndpoint,recognize} from './voice.mjs'
import {usage,cpuSample,recentRuns} from './telemetry.mjs'
import {createActions} from './actions.mjs'
import {openDesktop} from './desktop.mjs'
import {createMac} from './mac.mjs'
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

import {report} from './consensus.mjs'
import {generateLocal,rules} from './agents.mjs'
import {agentStatus,createQueue} from './missions.mjs'

process.umask(0o077)
const modules=new Map(['talk.js','recorder.js','voice-utils.js','dashboard.js','panel.js','reader.js','sources.js','audits.js','board.js','findings.js','flow.js','studio.js','staging.js'].map(name=>['/'+name,readFileSync(new URL('./'+name,import.meta.url))]))
const city=readFileSync(new URL('./city.webp',import.meta.url))
const skin=readFileSync(new URL('./dashboard.css',import.meta.url),'utf8')
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8').replace('</style>',()=>skin+'</style>')
const stagePage=readFileSync(new URL('./homologacao.html',import.meta.url),'utf8')
  .replace('/* dashboard styles */',()=>html.toString().split('<style>')[1].split('</style>')[0])
const dir=homedir()+'/.myjarvis'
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
const listen=voiceEndpoint(speech,async(engine,pcm,en,signal)=>{
  if(!engine.python)return recognize(engine,pcm,en,signal)
  const {text}=await worker.run({pcm:pcm.toString('base64'),lang:en?'en':'pt'},signal)
  const value=text?.replace(/\s+/g,' ').trim()
  if(!value||value==='Jarvis, Revline, Goxl, My Harborly e 2MT.'||value.length>1500||/^(?:\[.*\]|\(.*\)|[.?!… ]+)$/.test(value))throw Error('empty')
  return value
})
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
const actions=createActions({db:memory.db,memory,queue:()=>queue,snapshot:()=>snapshot,
  // Same lock as the chat: one local generation at a time on this Mac.
  async think(body,en){
    if(busy||queue.localBusy())throw Error('busy')
    busy=true
    try{return await generateLocal(body,en,AbortSignal.timeout(45000))}finally{busy=false}
  }})
const mac=createMac({write:actions.write,log:actions.log})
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
async function chat({project,action,question,en,semantic,analysis,spoken},send,res){
  if(!Object.hasOwn(projects,project))return send({},400)
  if(action==='history')return send(memory.history(project))
  if(busy||queue.localBusy())return send({},429)
  if(action==='clear'){memory.clear(project);return send([])}
  if(action!=='ask'||typeof question!=='string'||!question.trim()||question.length>1500)return send({},400)
  busy=true
  const voice=spoken===true&&!analysis
  const abort=new AbortController()
  const disconnect=()=>abort.abort()
  if(voice)res.once('close',disconnect)
  const emit=delta=>{
    if(res.destroyed)throw Error('cancel')
    if(!res.headersSent)res.writeHead(200,{'Content-Type':'application/x-ndjson'})
    res.write(JSON.stringify({delta})+'\n')
  }
  try{
    const rows=snapshot.filter(r=>projects[project].includes(r.repo))
    if(analysis&&!rows.some(r=>!r.error&&!r.empty))return send({},409)
    if(voice){
      // Spoken turns: question as its own message, project data only when asked about.
      const notes=memory.list(project)
      const past=memory.history(project)
      const quick=en?null:working(question,()=>memory.db.prepare("SELECT count(*) n FROM runs WHERE state IN ('queued','running')").get().n)||
        allProjects(question,Object.keys(projects).map(name=>({name,repos:projects[name],rows:snapshot.filter(r=>projects[name].includes(r.repo)),
          tasks:memory.list(name).filter(m=>!m.note&&!m.architecture&&!m.done).length})))||quickReply(question,{project,rows,repos:projects[project],previous:past.at(-1)?.question})
      if(quick){
        emit(quick.answer)
        memory.record(project,question,quick.answer,{text:'',refs:quick.refs,mode:'text'})
        return res.end(JSON.stringify({rows:memory.history(project)})+'\n')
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
      memory.record(project,question,result.answer,evidence)
      return res.end(JSON.stringify({rows:memory.history(project),model:result.model,ms:Date.now()-started})+'\n')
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
    let {answer,partial}=await generateLocal(body,en)
    if(analysis&&partial)return send({},422)
    if(analysis){
      try{
        answer=(en?'Suggested reviews · verify each source':'Revisões sugeridas · confira cada fonte')+'\n\n'+buildPlan(answer,evidence.refs,en)
      }catch{return send({},422)}
    }
    memory.record(project,question,answer,evidence)
    return send(memory.history(project))
  }catch(error){
    if(res.destroyed)return
    if(res.headersSent)return res.end(JSON.stringify({error:error.message==='echo'?'echo':true})+'\n')
    if(error.message==='echo')return send({error:'echo'},502)
    return send({},error.message==='model'?424:502)
  }finally{busy=false;res.off('close',disconnect)}
}
async function post(req,send,res){
  let input=''
  req.setEncoding('utf8')
  for await(const chunk of req){
    input+=chunk
    if(input.length>(req.url==='/notes'?6000000:16000))return send({},413)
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
    try{return send((Object.hasOwn(projects,data.project)&&await mac.request(data))||await actions.request(data))}
    catch(e){return send({error:e.message==='busy'?'busy':'failed'},e.message==='busy'?429:400)}
  }
  if(req.url==='/desktop'){
    try{return send(await openDesktop())}
    catch(e){return send({error:e.message==='missing'?'missing':'failed'},e.message==='missing'?404:503)}
  }
  if(req.url==='/prepare'){
    if(neural())worker.start()
    const extra=optional(data.voice)
    if(extra?.installed())extra.worker.start()
    if(!busy&&!queue.localBusy()){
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
  if(req.headers.host!=='127.0.0.1:4310'|| (!documentNavigation &&
    ![undefined,'none','same-origin'].includes(req.headers['sec-fetch-site']))) return send({},403)
  if(req.method==='POST' && req.headers.origin==='http://127.0.0.1:4310' && req.headers['x-jarvis']==='1'){
    if(req.url==='/voice')return listen(req,res,send)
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
}).listen(4310,'127.0.0.1',()=>{
  queue=createQueue(memory.db,()=>snapshot,undefined,()=>busy,(p,id)=>audits.summary(p,connection(p),id),board,dev)
  console.log('MyJarvis 1.6.0 → http://127.0.0.1:4310')
})
