import test from 'node:test'
import assert from 'node:assert/strict'
import {guided} from './flow.js'
import {eligible,base,branch,originalPath,candidate} from './pilot.mjs'
import {publish} from './draft.mjs'
import {development} from './development.mjs'

const project='Revline',version='172',auditId=2
const audit={id:auditId,project,repo:'revline',sha:base,at:Date.now(),indexedAt:Date.now(),
  files:[{version,path:originalPath,unread:false}]}
const draft={digest:'p',files:[{path:'supabase/migrations/192_example.sql',content:'sample'}],title:'test',body:'example'}
const run=(agent,mission,prior,patch)=>({agent,mission,prior,patch,state:'done',answer:'ok'})
const chain=[run('claude',8,7),run('codex',7,6),run('qwen',6)]

test('Guide follows the same chain and only reuses reviews of the current proposal',()=>{
  assert.deepEqual(guided(chain).steps,[6,7,8])
  assert.equal(guided(chain,draft).next,'codex')
  const reviews=[run('claude',10,9,'p'),run('codex',9,6,'p'),...chain]
  assert.deepEqual(guided(reviews,draft).steps,[6,9,10])
  assert.equal(guided([{...reviews[0],state:'partial'},...reviews.slice(1)],draft).next,'claude')
  assert.equal(guided([{state:'running'},...reviews],draft).busy,true)
  assert.equal(guided([run('claude',12,7,'p'),...reviews.slice(1)],draft).next,'claude')
})

test('Pilot is pinned to one project, revision and file',()=>{
  assert.equal(eligible(audit),true)
  for(const change of [{project:'Goxl'},{repo:'revline-legal'},{sha:'x'},{files:[]}]){
    assert.equal(eligible({...audit,...change}),false)
  }
  assert.throws(()=>candidate('select 1'),/source/)
})

test('Untrusted inputs cannot select SQL or the target and stale audits cannot start',async()=>{
  let reads=0
  const board={resolve:()=>({a:audit,history:[audit]}),read:()=>({runs:chain})}
  const dev=development(board,()=>[{repo:'revline',sha:base}],{fetchOriginal:async()=>{reads++;return 'untrusted'}})
  const input={action:'prepare',project,auditId,version}
  await assert.rejects(dev.request({...input,project:'2MT'}),/scope/)
  await assert.rejects(dev.request({...input,version:'178'}),/scope/)
  await assert.rejects(dev.request({...input,auditId:1}),/scope/)
  assert.equal(reads,0)
  await assert.rejects(dev.request(input),/source/)
  const stale=development(board,()=>[{repo:'revline',sha:'changed'}])
  await assert.rejects(stale.request(input),/stale/)
})

function mockGit({head=base,used=false,exists=false}={}){
  const calls=[]
  const commit='a'.repeat(40),tree='b'.repeat(40)
  async function api(path,data){
    calls.push({path,data})
    if(path==='git/ref/heads/main')return {object:{sha:head}}
    if(path==='git/commits/'+base)return {tree:{sha:'root'}}
    if(path==='git/trees/root?recursive=1')return {tree:[{path:used?draft.files[0].path:originalPath}]}
    if(path.startsWith('git/matching-refs/'))return exists?[{ref:'refs/heads/'+branch,object:{sha:commit}}]:[]
    if(path==='git/trees')return {sha:tree}
    if(path==='git/commits/'+commit)return {tree:{sha:'wrong'},parents:[{sha:base}]}
    if(path==='git/commits')return {sha:commit}
    if(path==='git/refs')return {}
    if(path.startsWith('pulls?'))return []
    if(path==='git/ref/heads/'+branch)return {object:{sha:commit}}
    if(path==='pulls')return {number:123,head:{sha:commit}}
    throw Error(path)
  }
  return {calls,api}
}
test('Never update an existing branch, reuse a version or publish against changed main',async()=>{
  for(const [settings,reason] of [[{head:'new'},/stale/],[{used:true},/path/],[{exists:true},/branch/]]){
    const {api,calls}=mockGit(settings)
    await assert.rejects(publish(draft,api),reason)
    assert.equal(calls.some(c=>c.path==='git/refs'||c.path==='pulls'),false)
  }
})
test('GitHub request creates a new branch and draft only',async()=>{
  const {api,calls}=mockGit()
  assert.equal(await publish(draft,api),'https://github.com/M4MUT399/revline/pull/123')
  const writes=calls.filter(c=>c.data)
  assert.deepEqual(writes.map(c=>c.path),['git/trees','git/commits','git/refs','pulls'])
  assert.equal(writes[2].data.ref,'refs/heads/'+branch)
  assert.equal(writes[3].data.draft,true)
  assert.equal(writes[3].data.base,'main')
})
