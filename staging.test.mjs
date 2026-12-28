import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {base,branch,blob,proposalPath,testPath,target} from './pilot.mjs'
import {checkStatus,head,inspectPR,staging} from './staging.mjs'
import {loadSources} from './edge-check.mjs'

const files=[
  {filename:proposalPath,status:'added',sha:'6c2049657c0e1726281f008897022c768e9ced5c'},
  {filename:testPath,status:'added',sha:'707ba5c9404adce95ed34c4b9ae983393e74e4f3'}
]
const repo={full_name:target}
const pr={number:147,state:'open',merged:false,draft:true,commits:1,changed_files:2,
  head:{ref:branch,sha:head,repo},base:{ref:'main',sha:base,repo}}
function mock({pull=pr,main=base,changes=files}={}){
  return async(path,body)=>{
    assert.equal(body,undefined)
    if(path==='pulls/147')return pull
    if(path==='pulls/147/files')return changes
    if(path==='git/ref/heads/main')return {object:{sha:main}}
    if(path==='commits/'+head+'/check-runs?per_page=100')return {total_count:0,check_runs:[]}
    if(path==='commits/'+head+'/status')return {total_count:0,state:'pending'}
    if(path==='git/blobs/'+blob)return {sha:blob,encoding:'base64',content:'YWJj'}
    throw Error(path)
  }
}
test('Draft 147 with exact base, head and two reviewed files is eligible for rehearsal only',async()=>{
  const state=await inspectPR(mock())
  assert.equal(state.ready,true)
  assert.equal(state.state,'draft')
  assert.equal(state.ci,'none')
  for(const change of [
    {main:'other'},{pull:{...pr,head:{...pr.head,sha:'other'}}},
    {pull:{...pr,head:{...pr.head,repo:{full_name:'other'}}}},
    {pull:{...pr,merged:true,state:'closed'}},{pull:{...pr,state:'closed'}},
    {changes:[files[0]]},{changes:[...files,files[0]]},
    {changes:[files[0],{...files[1],sha:'abc'}]}
  ])assert.equal((await inspectPR(mock(change))).ready,false)
})
test('Missing, incomplete and skipped checks do not count as successful CI',()=>{
  const none={total_count:0}
  const runs=(...values)=>({total_count:values.length,check_runs:values.map(conclusion=>({status:'completed',conclusion}))})
  assert.equal(checkStatus(null,none),'unknown')
  assert.equal(checkStatus({...runs(),total_count:200},none),'unknown')
  assert.equal(checkStatus(runs('success','skipped'),none),'pending')
  assert.equal(checkStatus(runs('success'),{total_count:1,state:'failure'}),'failed')
  assert.equal(checkStatus(runs('success'),none),'passed')
})
test('Handlers must match the pinned bytes before execution',async()=>{
  await assert.rejects(loadSources(async path=>({sha:path.split('/').at(-1),encoding:'base64',content:'YWJj'})),/source/)
})
test('No writes or test execution for wrong scope, changed head or invalid fixture',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const input={project:'Revline',action:'run'}
  let executions=0
  const run=async()=>{executions++}
  const blocked=staging(db,{api:mock({main:'other'}),run})
  await assert.rejects(blocked.request({...input,project:'Goxl'}),/scope/)
  await assert.rejects(blocked.request({...input,action:'publish'}),/scope/)
  assert.equal((await blocked.request(input)).pr.ready,false)
  const stage=staging(db,{api:mock(),run})
  for(let i=0;i<13;i++)await stage.request(input)
  const {history}=await staging(db).request({...input,action:'history'})
  assert.equal(executions,0)
  assert.equal(history.length,12)
  assert.deepEqual(history[0].result,{ok:false,reason:'source'})
  assert.equal(history[0].id,13)
})
test('Concurrent requests cannot run another cluster',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const stage=staging(db,{api:mock()})
  const input={project:'Revline',action:'run'}
  const first=stage.request(input)
  await assert.rejects(stage.request(input),/busy/)
  await first
  assert.equal((await stage.request({...input,action:'history'})).busy,false)
})
