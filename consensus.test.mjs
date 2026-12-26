import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {createQueue} from './missions.mjs'
import {report} from './consensus.mjs'
import {allPulls,patchFor,retrieve,projects} from './knowledge.mjs'

const history={action:'history',project:'Revline'}
const requestFor=(id,agent='codex')=>({...history,action:'preview',sourceId:id,agents:[agent]})
function legacy(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec('CREATE TABLE notes(project TEXT,done INTEGER,note INTEGER)')
  const sent=[]
  const {request}=createQueue(db,()=>[],async (agent,prompt)=>{sent.push({agent,prompt});return {answer:'Synthesis',tokens:45}})
  db.exec(`INSERT INTO missions VALUES(1,'Revline','task','Evidence marked 123',0,0,1);
    INSERT INTO runs(mission,agent,state,answer) VALUES
    (1,'codex','done','Answer A'),(1,'claude','done','Answer B'),(1,'qwen','failed','unusable')`)
  return {db,sent,request}
}
async function finish(request,d){
  await request({...history,action:'approve',token:d.token,external:true})
  for(let i=0;i<100;i++){
    const h=await request(history)
    if(!h.total){await delay(10);return h.rows[0]}
    await delay(5)
  }
  assert.fail('job not finished')
}
test('0.5 mission -> consent -> consensus -> local approval -> independent review',async t=>{
  const {db,sent,request}=legacy(t)
  const d=await request(requestFor(1))
  assert.match(d.prompt,/Answer A/)
  assert.match(d.prompt,/Answer B/)
  assert.match(d.prompt,/Evidence marked 123/)
  assert(!d.prompt.includes('unusable'))
  await assert.rejects(request({...history,action:'approve',token:d.token}),/consent/)
  assert.equal(sent.length,0)
  const result=await finish(request,d)
  assert.equal(result.kind,'consensus')
  assert.equal(sent[0].prompt,d.prompt)
  assert.equal(result.parent,1)
  await request({...history,action:'accept',id:result.id,accepted:true})
  const rows=report(db,[])
  assert.equal(rows.length,Object.keys(projects).length)
  assert(rows[0].latest.accepted)
  assert.equal(rows[0].latest.answer,'Synthesis')
  assert.equal(rows[1].latest,null)
  const check=await request(requestFor(result.id,'claude'))
  assert.match(check.prompt,/CONSENSUS · codex/)
  assert.match(check.prompt,/Answer B/)
  assert.equal((await finish(request,check)).kind,'review')
})
test('Refuse cross-project, single-answer, unfinished or multi-destination synthesis',async t=>{
  const {db,request}=legacy(t)
  await assert.rejects(request({...requestFor(1),project:'2MT'}),/source/)
  await assert.rejects(request({...requestFor(1),agents:['codex','qwen']}),/source/)
  db.exec("UPDATE runs SET state='running' WHERE agent='claude'")
  await assert.rejects(request(requestFor(1)),/pending/)
  db.exec("UPDATE runs SET state='partial' WHERE agent='claude'")
  await assert.rejects(request(requestFor(1)),/source/)
})
test('All PR pages are deduplicated and an invalid cursor cannot loop',async()=>{
  let calls=0
  function page(...args){
    calls++
    const second=args.includes('after=second')
    return {data:{repository:{name:'revline',pullRequests:{
      nodes:(second?[2,3]:[1,2]).map(number=>({number})),pageInfo:{hasNextPage:!second,endCursor:'second'}
    }}}}
  }
  assert.equal((await allPulls('revline',page)).pulls.length,3)
  assert.equal(calls,2)
  await assert.rejects(allPulls('revline',()=>page()),/cursor/)
})
test('Scoped diff, redaction and changed-head check',async()=>{
  const rows=[{repo:'revline',items:[{type:'PR',number:136,oid:'head',changed:2}]}]
  const s={repo:'revline',number:136}
  const api=url=>url.includes('/files?')?[{filename:'.env',patch:'+bad'},{filename:'eas.json',patch:'@@\n+image\n+password=hidden'}]:{state:'open',head:{sha:'head'},base:{sha:'base'}}
  const text=await patchFor(rows,s,1000,api)
  assert.match(text,/image/)
  assert.doesNotMatch(text,/bad|hidden/)
  await assert.rejects(patchFor(rows,{...s,repo:'go-xl'},1000,api),/snapshot/)
  await assert.rejects(patchFor(rows,s,1000,()=>({state:'closed'})),/outdated/)
})
test('Compact inventory includes all eleven IDs alongside deeper context',async()=>{
  const row={repo:'revline',sha:'123',at:1,index:{paths:[],migrations:[],workflows:[],tests:[]},overlap:[],sources:[],
    items:Array.from({length:11},(_,i)=>({type:'PR',number:100+i,title:'Review '+i,files:[],description:'text '.repeat(250)}))}
  const r=await retrieve([row],'#101',false,9200)
  assert.match(r.text,/11\/11/)
  assert(r.text.length<=9200)
  for(const x of row.items)assert(r.text.includes('#'+x.number))
})

test('Review preserves historical GitHub evidence and separates a fresh index',async t=>{
  const {db}=legacy(t)
  const rows=[{repo:'revline',sha:'123',at:1,index:{paths:[],migrations:[],workflows:[],tests:[]},overlap:[],sources:[],items:[]}]
  const {request}=createQueue(db,()=>rows,async()=>({answer:'See [G1]'}))
  const draft=await request({...requestFor(1),sources:true})
  assert.match(draft.prompt,/\[G1\] revline/)
  const result=await finish(request,draft)
  const review=await request({...requestFor(result.id,'claude'),sources:true})
  assert.match(review.prompt,/\[G1\] revline/)
  assert.match(review.prompt,/\[R1\] revline/)
  await assert.rejects(request(requestFor(result.id)),/source/)
})
