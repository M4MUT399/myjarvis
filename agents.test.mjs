import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {probe,generateLocal,execute} from './agents.mjs'
import {createQueue} from './missions.mjs'
const sample=[{repo:'revline',at:1,sha:'abcdef',index:{paths:[],tests:[],workflows:[],migrations:[]},sources:[],items:[],overlap:[]},{repo:'go-xl',empty:true}]
const task={project:'Revline',task:'Compare',agents:['codex','claude'],sources:true,action:'preview'}
const approve={action:'approve',project:'Revline',external:true}
const history={action:'history',project:'Revline'}
function setup(t,run){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  return {db,...createQueue(db,()=>sample,run)}
}
async function idle(request){
  for(let n=0;n<100;n++){
    const h=await request(history)
    if(!h.total){await delay(8);return h.rows}
    await delay(5)
  }
  throw Error('Queue stalled')
}
test('CLI probes return only state and version',async()=>{
  const cli=async(name,args)=>({stdout:args[0]==='--version'?'2.1.341':JSON.stringify({loggedIn:true,authMethod:'claude.ai',apiProvider:'firstParty',email:'sensitive'}),stderr:''})
  assert.deepEqual(await probe('claude',cli),{version:'2.1.341',state:'ready'})
  assert.equal((await probe('codex',cli)).state,'login')
  assert.equal((await probe('claude',async()=>{throw Error('missing')})).state,'missing')
})
test('CLI prompts are piped as data, flags stay read-only, JSON events are filtered',async()=>{
  const task='--help $(pwd) ; command'
  for(const name of ['codex','claude']){
    const run=async(agent,args,input)=>{
      if(!input)return {stdout:args[0]==='--version'?'1.2.3':agent==='codex'?'Logged in using ChatGPT':'{"loggedIn":true,"authMethod":"claude.ai","apiProvider":"firstParty"}'}
      assert.equal(input,task)
      assert(!args.includes(task))
      assert(args.includes(agent==='codex'?'read-only':'--tools'))
      const usage={input_tokens:10,output_tokens:20}
      return {stdout:agent==='codex'?[{type:'item.completed',item:{type:'agent_message',text:'ok'}},{type:'turn.completed',usage}].map(x=>JSON.stringify(x)).join('\n'):JSON.stringify({type:'result',result:'ok',usage})}
    }
    const result=await execute(name,task,false,new AbortController().signal,run)
    assert.equal(result.tokens,30)
    assert.equal(result.answer,'ok')
  }
})
test('No external dispatch without exact approval, no cross-project context, no replay',async t=>{
  const seen=[]
  const {request}=setup(t,async(name,prompt)=>{seen.push(prompt);return {answer:name}})
  const d=await request(task)
  assert(d.prompt.includes('revline/GitHub')&&!d.prompt.includes('go-xl'))
  assert(!(await request({...task,sources:false})).prompt.includes('revline/GitHub'))
  await assert.rejects(request({...approve,token:d.token,external:false}),/consent/)
  await assert.rejects(request({...approve,token:d.token,project:'Goxl'}),/expired/)
  await assert.rejects(request({...task,agents:['sh']}),/input/)
  assert.equal(seen.length,0)
  await request({...approve,token:d.token,task:'ignored',agents:['qwen']})
  await assert.rejects(request({...approve,token:d.token}),/expired/)
  const rows=await idle(request)
  assert.deepEqual(seen,[d.prompt,d.prompt])
  assert.deepEqual(rows[0].runs.map(r=>r.state),['done','done'])
  assert.equal((await request({...history,project:'Goxl'})).rows.length,0)
})
test('Serialized priority, cancellation and error isolation',async t=>{
  let active=0
  const seen=[]
  const {request}=setup(t,async name=>{
    assert.equal(active++,0)
    seen.push(name)
    await delay(10)
    active--
    if(name==='claude')throw Error('login')
    return {answer:name}
  })
  const d=await request(task)
  const h=await request({...approve,token:d.token})
  const next=await request({...task,priority:1,agents:['claude','qwen']})
  await request({...approve,token:next.token})
  const id=h.rows[0].runs[1].id
  await request({action:'cancel',id,project:'Revline'})
  const rows=await idle(request)
  assert.deepEqual(seen,['claude','qwen','codex'])
  assert.deepEqual(rows.flatMap(x=>x.runs.map(y=>y.state)),['failed','done','done','cancelled'])
})
test('Restart interrupts pending jobs and does not replay them',async t=>{
  const {db}=setup(t,async()=>assert.fail('unexpected call'))
  db.exec("INSERT INTO missions VALUES(1,'Revline','q','prompt',0,0,0);INSERT INTO runs(mission,agent,state) VALUES(1,'codex','running'),(1,'claude','queued')")
  const queue=createQueue(db,()=>sample,async()=>assert.fail('unexpected call'))
  assert((await queue.request(history)).rows[0].runs.every(r=>r.state==='interrupted'))
})
test('Qwen continues once, detects further truncation and retains failed continuations',async()=>{
  for(const end of ['length','stop','fail']){
    let calls=0
    const result=await generateLocal({messages:[{role:'system',content:'rules'},{role:'user',content:'question'}]},false,null,async(url,options)=>{
      const body=JSON.parse(options.body)
      assert.equal(body.options.num_predict,3072)
      if(++calls===2&&end==='fail')throw Error('offline')
      return Response.json({message:{content:calls===1?'abc':'def'},done_reason:calls===1?'length':end})
    })
    assert.equal(calls,2)
    assert.equal(result.partial,end!=='stop')
    assert(result.answer.startsWith('abc'))
    if(end==='stop')assert.equal(result.answer,'abcdef')
  }
})
test('Reject missing GitHub evidence and non-subscription CLI sessions',async t=>{
  const {request}=setup(t,async()=>assert.fail())
  await assert.rejects(request({...task,project:'Goxl'}),/snapshot/)
  const run=async()=>({stdout:'{"loggedIn":true,"authMethod":"api_key","apiProvider":"thirdParty"}'})
  assert.equal((await probe('claude',run)).state,'login')
})
