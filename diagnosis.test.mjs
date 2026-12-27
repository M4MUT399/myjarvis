import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {auditLog} from './audit.mjs'
import {createQueue} from './missions.mjs'
import {diagnosis} from './diagnosis.mjs'
import {findings} from './findings.js'

const project='Revline'
const c={repo:'revline',ref:'a'.repeat(20),token:'never-share'}
const file=(version,recorded,state,key='public.example()')=>({version,recorded,methods:[{state,key}],skipped:0,unread:false})
const input={project,repo:c.repo,sha:'f'.repeat(40),at:10,indexedAt:5,files:[
  file('191',false,'same'),file('180',true,'different'),file('180',true,'unknown'),
  file('178',false,'different','public.is_current_user_pro()'),file('172',false,'unknown','public.consumir_limite_de_uso(text)'),
  file('171',true,'older'),file('170',true,'same'),{...file('169',true,'same'),skipped:2}],historyOnly:['186']}
const ref={auditId:1,version:'172'}
const read={action:'read',...ref}
const save={...read,action:'save',note:'local-only decision',state:'reviewed',revision:0}
const preview={action:'preview',project,diagnosis:ref,agents:['qwen']}
function setup(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const log=auditLog(db)
  const settings={...c}
  log.save(input,c)
  const get=p=>log.history(p,settings)
  const board=diagnosis(db,get)
  const calls=[]
  const run=async(agent,prompt)=>{calls.push({agent,prompt});return {answer:'Test opinion [D1]'}}
  const queue=createQueue(db,()=>[],run,undefined,null,board)
  return {db,settings,log,get,board,calls,request:queue.request}
}
test('Rank one case per migration, with history-only and incomplete readings',()=>{
  const items=findings(input)
  assert.deepEqual(items.map(x=>[x.version,x.priority]),[['172',1],['178',1],['180',2],['169',3],['186',3],['191',3]])
  assert.equal(items[2].unknown,1)
  assert.equal(items[2].different,1)
  assert.equal(items[4].origin,'history')
  assert.equal(items[5].same,1)
})
test('Decision persistence, isolation, conflict handling and previous review',t=>{
  const {db,settings,log,get,board}=setup(t)
  assert.throws(()=>board.read(project,{...save,note:' '}),/invalid/)
  assert.throws(()=>board.read(project,{...save,state:'applied'}),/invalid/)
  assert.throws(()=>board.read(project,{...save,version:'170'}),/audit/)
  assert.throws(()=>board.read('Goxl',save),/audit/)
  board.read(project,save)
  assert.throws(()=>board.read(project,save),/conflict/)
  assert.equal(diagnosis(db,get).read(project,read).decision.note,save.note)
  const second=log.save(input,c)
  const now=board.read(project,{...read,auditId:second.id})
  assert.equal(now.decision.state,'open')
  assert.equal(now.previous.note,save.note)
  settings.ref='b'.repeat(20)
  assert.throws(()=>board.read(project,read),/audit/)
})
test('Only explicit, completed same-case handoffs are eligible and external approval is required',async t=>{
  const {request,board,calls}=setup(t)
  board.read(project,save)
  const initial=await request(preview)
  assert.doesNotMatch(initial.prompt,/never-share|public\.|local-only|Test opinion/)
  assert.match(initial.prompt,/version 172/)
  assert.equal(initial.priority,1)
  assert.equal(calls.length,0)
  await request({project,action:'approve',token:initial.token})
  await new Promise(resolve=>setImmediate(resolve))
  await new Promise(resolve=>setImmediate(resolve))
  const [run]=board.read(project,read).runs
  assert.equal(run.state,'done')
  const handoff={...preview,agents:['codex'],diagnosis:{...ref,prior:run.mission}}
  await assert.rejects(request({...handoff,diagnosis:{...handoff.diagnosis,version:'178'}}),/audit/)
  await assert.rejects(request({...handoff,project:'Goxl'}),/audit/)
  const draft=await request(handoff)
  assert.match(draft.prompt,/Test opinion/)
  assert.doesNotMatch((await request({...preview,agents:['claude']})).prompt,/Test opinion/)
  await assert.rejects(request({project,action:'approve',token:draft.token}),/consent/)
  assert.equal(calls.length,1)
  await request({project,action:'approve',token:draft.token,external:true})
  await new Promise(resolve=>setImmediate(resolve))
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(board.read(project,read).runs[0].prior,run.mission)
  assert.equal(calls.length,2)
})
test('A changed connection invalidates approval and rolls back the entire mission',async t=>{
  const {settings,request,db}=setup(t)
  const draft=await request(preview)
  settings.ref='b'.repeat(20)
  await assert.rejects(request({action:'approve',project,token:draft.token}),/audit/)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM missions').get().n,0)
})
test('Audit rotation removes case notes and links while keeping approved mission history',async t=>{
  const {db,board,request,log}=setup(t)
  board.read(project,save)
  const draft=await request(preview)
  await request({action:'approve',project,token:draft.token})
  await new Promise(resolve=>setImmediate(resolve))
  await new Promise(resolve=>setImmediate(resolve))
  for(let i=0;i<12;i++)log.save(input,c)
  for(const table of ['decisions','investigations'])assert.equal(db.prepare('SELECT COUNT(*) n FROM '+table).get().n,0)
  assert.equal((await request({action:'history',project})).rows.length,1)
})
