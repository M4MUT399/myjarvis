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
const modules=new Map(['panel.js','reader.js','sources.js'].map(name=>['/'+name,readFileSync(new URL('./'+name,import.meta.url))]))
const html=readFileSync(new URL('./index.html',import.meta.url))
const dir=homedir()+'/.myjarvis'
const memory=openMemory(dir)
const repositories=Object.values(projects).flat()
let snapshot=repositories.map(memory.cached).filter(Boolean)
let refresh,busy=false,queue,checks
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
  let models=null
  try{
    const res=await fetch('http://127.0.0.1:11434/api/tags',{redirect:'error',signal:AbortSignal.timeout(2200)})
    models=(await res.json()).models.map(m=>m.name)
  }catch{}
  return {load:loadavg()[0],free:freemem(),ram:totalmem(),disk:disk.bavail*disk.bsize,models}
}
function buildPlan(raw,refs,en){
  const plan=JSON.parse(raw).plan
  if(!Array.isArray(plan)||plan.length!==3)throw Error('Unexpected plan')
  return plan.map((item,i)=>{
    if(!Number.isInteger(item.id)||!refs[item.id-1]||typeof item.action!=='string'||!item.action.trim())throw Error('Invalid citation')
    return (i+1)+'. '+item.action+' ['+item.id+'] · '+refs[item.id-1]
  }).join('\n\n')
}
async function chat({project,action,question,en,semantic,analysis},send){
  if(!Object.hasOwn(projects,project))return send({},400)
  if(action==='history')return send(memory.history(project))
  if(busy||queue.localBusy())return send({},429)
  if(action==='clear'){memory.clear(project);return send([])}
  if(action!=='ask'||typeof question!=='string'||!question.trim()||question.length>1500)return send({},400)
  busy=true
  try{
    const rows=snapshot.filter(r=>projects[project].includes(r.repo))
    if(analysis&&!rows.some(r=>!r.error&&!r.empty))return send({},409)
    const evidence=await retrieve(rows,question,semantic===true)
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
  }catch(error){return send({},error.message==='model'?424:502)}
  finally{busy=false}
}
async function post(req,send){
  let input=''
  req.setEncoding('utf8')
  for await(const chunk of req){
    input+=chunk
    if(input.length>(req.url==='/notes'?6000000:16000))return send({},413)
  }
  const data=JSON.parse(input)
  if(req.url==='/services'&&Object.hasOwn(projects,data.project))return send(await inspect(data.project,snapshot,config(dir)))
  if(req.url==='/source'&&Object.hasOwn(projects,data.project)){
    try{return send(await readSource(snapshot.filter(r=>projects[data.project].includes(r.repo)),data.focus))}
    catch{return send({},409)}
  }
  if(req.url==='/missions'){
    try{return send(await queue.request(data))}
    catch(error){
      const code=['full','expired','consent','snapshot','source','pending','outdated','noPatch','patch','range','unavailable'].includes(error.message)?error.message:'invalid'
      return send({error:code},400)
    }
  }
  if(req.url==='/notes')return send(memory.notes(data))
  if(req.url==='/chat')return chat(data,send)
  send({},404)
}
createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
  const send=(value,code=200)=>{
    res.writeHead(code,{'Content-Type':'application/json'})
    res.end(JSON.stringify(value))
  }
  // Allow links to the dashboard, never cross-site calls to its data APIs.
  const documentNavigation = req.method==='GET' && req.url.split('?')[0]==='/' &&
    req.headers['sec-fetch-mode']==='navigate' && req.headers['sec-fetch-dest']==='document'
  if(req.headers.host!=='127.0.0.1:4310'|| (!documentNavigation &&
    ![undefined,'none','same-origin'].includes(req.headers['sec-fetch-site']))) return send({},403)
  if(req.method==='POST' && req.headers.origin==='http://127.0.0.1:4310' && req.headers['x-jarvis']==='1')return post(req,send).catch(()=>send({},400))
  if(req.method!=='GET')return send({},403)
  if(req.url.split('?')[0]==='/'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
    return res.end(html)
  }
  if(req.url==='/favicon.ico'){res.writeHead(204);return res.end()}
  if(req.url==='/day'&&req.headers['x-jarvis']==='1'){
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',dateStyle:'short'})
    const now=Date.now()
    const rows=memory.db.prepare(`SELECT m.project,m.id,m.created,r.agent,r.state,r.tokens
      FROM missions m JOIN runs r ON r.mission=m.id WHERE m.created>=? ORDER BY m.id,r.id`).all(now-26*3600000)
    return send(rows.filter(r=>date.format(r.created)===date.format(now)))
  }
  if(req.url==='/daily'&&req.headers['x-jarvis']==='1')return send(daily(memory.db,snapshot))
  if(req.url==='/report'&&req.headers['x-jarvis']==='1')return send(report(memory.db,snapshot))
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
  queue=createQueue(memory.db,()=>snapshot,undefined,()=>busy)
  console.log('MyJarvis 0.7 → http://127.0.0.1:4310')
})
