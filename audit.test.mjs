import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {inventory} from './knowledge.mjs'
import {scan,compare,definitions} from './migrations.mjs'
import {audit,auditLog,functionsQuery,accessQuery} from './audit.mjs'
import {citations} from './evidence.mjs'
import {createQueue} from './missions.mjs'
import {healthLabel} from './audits.js'

const c={ref:'a'.repeat(20),token:'token-for-test',repo:'revline'}
const sql="create or replace function public.sample(value double precision, k text default 'a') returns text language sql as $body$select 'body-is-private'$body$;"
const size=Buffer.byteLength(sql)
const sha=createHash('sha1').update('blob '+size+'\0').update(sql).digest('hex')
const row={repo:'revline',sha:'b'.repeat(40),at:Date.now(),index:inventory([{type:'blob',path:'supabase/migrations/191_example.sql',mode:'100644',sha,size}])}
const api=async(...args)=>{
  assert.equal(args[0],'graphql')
  assert(args[2].includes(sha))
  return {data:{repository:{f0:{text:sql,oid:sha}}}}
}
const fn={name:'public.sample',args:'double precision, text',body_hash:createHash('sha256').update("select 'body-is-private'").digest('hex')}
const stats={tables:3,rls:2,views:1,policies:4,invoker:1,anon:7,authenticated:8,service:9}
async function fetcher(url,options){
  assert.equal(options.redirect,'error')
  assert.equal(options.headers.Authorization,'Bearer '+c.token)
  if(url.endsWith('/migrations'))return Response.json([{version:'180'}])
  assert(url.endsWith('/database/query/read-only'))
  const {query}=JSON.parse(options.body)
  if(query===functionsQuery)return Response.json([fn])
  if(query===accessQuery)return Response.json([stats])
  assert.match(query,/^select table_type/i)
  return Response.json([])
}
const run=()=>audit('Revline',c,[row],{api,fetcher})
function local(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  return {db,...auditLog(db)}
}
test('Parse dollar bodies without treating DO blocks, strings or comments as definitions',()=>{
  const input=['-- '+sql,'/* '+sql+' */','DO $$create function public.fake() returns void AS $a$bad$a$;$$;',
    "SELECT 'ignored;';",sql,'create function public.unknown(p product_type) returns boolean as $$true$$ language sql;'].join('\n')
  const {found,skipped}=definitions(input)
  assert.equal(skipped,1)
  assert.deepEqual(found,[{name:fn.name,args:fn.args,hash:fn.body_hash,line:5}])
})
test('Different, earlier, overloaded and unavailable are distinguished',()=>{
  const first=definitions(sql)
  const files=[{...first,version:'191'},{...first,version:'190'}]
  const result=compare(files,[{...fn,body_hash:'f'.repeat(64)}],['190'])
  assert.equal(result[0].methods[0].state,'different')
  assert.equal(result[1].methods[0].state,'older')
  for(const methods of [[],[fn,fn],[{...fn,args:'integer'}],[{...fn,body_hash:null}]])
    assert.equal(compare(files,methods,[])[0].methods[0].state,'unknown')
  assert.equal(compare(files,[fn,{...fn,args:'integer'}],[])[0].methods[0].state,'same')
})
test('Pinned GitHub files only, corrupted and stale data rejected',async()=>{
  await assert.rejects(scan({...row,stale:true},api),/snapshot/)
  await assert.rejects(scan({...row,truncated:true},api),/snapshot/)
  await assert.rejects(scan(row,()=>({data:{repository:{f0:{text:' '.repeat(size),oid:sha}}}})),/github/)
  await assert.rejects(audit('Goxl',c,[row],{api,fetcher}),/config/)
  await assert.rejects(audit('Revline',c,[row],{api,fetcher:async()=>Response.json({}, {status:403})}),/service/)
})
test('A match is not a history entry. No SQL, hashes, credentials or project ref are saved',async()=>{
  const result=await run()
  assert.deepEqual(result.access,stats)
  assert.deepEqual(result.historyOnly,['180'])
  assert.deepEqual(result.filesOnly,['191'])
  assert.equal(result.stats.same,1)
  assert.equal(result.files[0].recorded,false)
  for(const privateValue of [c.ref,c.token,fn.body_hash,'body-is-private'])assert(!JSON.stringify(result).includes(privateValue))
})
test('Missing policy metrics do not become zeros',async()=>{
  const r=await audit('Revline',c,[row],{api,fetcher:(url,o)=>o.body&&JSON.parse(o.body).query===accessQuery?Response.json([]):fetcher(url,o)})
  assert.equal(r.access,null)
  assert(r.partial)
})
test('Audits are scoped by project and binding with 12 results and count deltas',async t=>{
  const log=local(t),data=await run()
  for(let i=0;i<14;i++)log.save({...data,at:i,access:{...stats,policies:i}},c)
  const entries=log.history('Revline',c)
  assert.equal(entries.length,12)
  assert.equal(entries[0].delta.policies,1)
  assert.equal(log.history('Goxl',c).length,0)
  assert.equal(log.history('Revline',{...c,ref:'z'.repeat(20)}).length,0)
  assert.throws(()=>log.summary('Revline',c,1),/audit/)
})
test('Audit summary is opt-in and requires consent before disclosure',async t=>{
  const log=local(t)
  const saved=log.save(await run(),c)
  const {request}=createQueue(log.db,()=>[],undefined,undefined,(p,id)=>log.summary(p,c,id))
  const input={action:'preview',project:'Revline',task:'check',agents:['codex']}
  assert.doesNotMatch((await request(input)).prompt,/\[D1\]/)
  await assert.rejects(request({...input,project:'Goxl',auditId:saved.id}),/audit/)
  const draft=await request({...input,auditId:saved.id})
  assert.match(draft.prompt,/\[D1\] revline\//)
  assert.doesNotMatch(draft.prompt,/body-is-private|public.sample|token-for-test/)
  assert(citations(draft.prompt,'[D1–D3]',['revline']).every(x=>x.line))
  await assert.rejects(request({action:'approve',project:'Revline',token:draft.token}),/consent/)
})
test('Health labels disclose gaps, configuration and stale evidence',()=>{
  const r={indexed:1,total:1,oldest:Date.now(),configured:true,audit:{current:true,at:Date.now(),stats:{different:1}}}
  const t=(a,b)=>b
  assert.match(healthLabel(r,t),/Review/)
  assert.match(healthLabel({...r,configured:false},t),/No Supabase/)
  assert.match(healthLabel({...r,indexed:0},t),/Partial/)
  assert.match(healthLabel({...r,oldest:1},t),/Refresh/)
})
