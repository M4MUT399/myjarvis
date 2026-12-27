import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync,rmSync,writeFileSync,chmodSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {inventory,excerpt,expandFiles,readSource,retrieve,sharedPaths} from './knowledge.mjs'
import {sourceText,sanitize,citations} from './evidence.mjs'
import {createQueue} from './missions.mjs'
import {openMemory} from './memory.mjs'
import {daily,orlando} from './daily.mjs'
import {config,inspect} from './services.mjs'

const when=Date.parse('2026-12-26T23:00Z')
const body='-- header\nset search_path to public, extensions, pg_temp;\npassword=BAD'
const file={path:'supabase/migrations/191_mask.sql',mode:'100644',type:'blob',size:Buffer.byteLength(body),
  sha:createHash('sha1').update('blob '+Buffer.byteLength(body)+'\0'+body).digest('hex')}
const row={repo:'revline',sha:'0'.repeat(40),at:when,index:inventory([file]),prs:1,issues:0,sources:[],overlap:[],
  items:[{type:'PR',number:120,title:'Expiry',base:'main',files:[],description:'x '.repeat(2500)+'Já aplicada em produção'}],
  merged:[{type:'PR',number:144,title:'Mask',base:'main',mergedAt:new Date(when).toISOString(),description:'Merged note'}]}
const target={repo:row.repo,sha:row.sha,at:when,path:file.path}
function dbFor(t){
  const dir=mkdtempSync(join(tmpdir(),'jarvis-check-'))
  const mem=openMemory(dir)
  t.after(()=>{mem.db.close();rmSync(dir,{recursive:true,force:true})})
  return {...mem,dir}
}
test('Sanitized text is pinned to the observed blob and explicit line limits',async()=>{
  const api=async()=>({encoding:'base64',content:Buffer.from(body).toString('base64')})
  const r=await readSource([row],target,api)
  assert.doesNotMatch(r.body,/BAD/)
  assert.match(sourceText(r,{from:2,to:2},100),/L2 set search_path.*extensions/)
  assert.throws(()=>sourceText(r,{from:4},50),/range/)
  assert.throws(()=>sourceText(r,{},5),/range/)
  await assert.rejects(readSource([row],{...target,at:1},api),/snapshot/)
  await assert.rejects(readSource([row],{...target,path:'../.env'},api),/unavailable/)
  await assert.rejects(readSource([row],target,()=>({encoding:'base64',content:'AAAA'})),/outdated/)
  assert.doesNotMatch(sanitize('-----BEGIN PRIVATE KEY-----\nbad\n-----END PRIVATE KEY-----'),/bad/)
  assert.match(excerpt('a.sql',body),/L2 set search_path/)
})
test('Merged evidence and late production reports survive compact retrieval',async()=>{
  const index=await retrieve([row],'#120 #144')
  assert.match(index.text,/1\/1/)
  assert.match(index.text,/144 MERGED/)
  assert.match(index.text,/Já aplicada em produção/)
  assert.match(index.text,/shortened/)
  const m=await readSource([row],{...target,number:144})
  assert.match(m.label,/MERGED/)
  assert.match((await readSource([row],{...target,number:120})).body,/Já aplicada/)
})
test('More than 100 filenames, shared paths and partial failures',async()=>{
  const pull={number:145,changedFiles:101,headRefOid:'a',files:{nodes:[{path:'a'}]}}
  const response=url=>url.includes('/files?')?
    Array.from({length:url.endsWith('page=1')?100:1},(_,i)=>({filename:url.endsWith('page=1')?i+'.js':'feed.tsx'})):
    {state:'open',head:{sha:'a'},base:{sha:'b'}}
  const result=await expandFiles('revline',pull,response)
  assert.equal(result.partial,false)
  assert.deepEqual(sharedPaths([{...result,number:145},{number:109,files:[{path:'feed.tsx'}]}]),[{path:'feed.tsx',ids:[145,109]}])
  assert((await expandFiles('revline',pull,()=>{throw Error()})).partial)
})
test('Check supplied citations, preserve ranges and flag hallucinations',()=>{
  const input='[1] revline/PR #2\n[G1] revline/PR #3\n[R9] go-xl/PR #22'
  const checks=citations(input,'[1] [G1–G3] [R9] [1]',['revline'])
  assert.deepEqual(checks.map(x=>!!x.line),[true,true,false,false,false])
})
test('Preview isolates memory, selected source, approvals and saved references',async t=>{
  const mem=dbFor(t)
  mem.notes({action:'add',project:'Revline',note:true,text:'Architecture'})
  mem.notes({action:'add',project:'Goxl',note:true,text:'Other'})
  const {request}=createQueue(mem.db,()=>[row],async()=>({answer:'Read [F1] and [G55]'}))
  const args={action:'preview',project:'Revline',task:'Review',agents:['codex'],sources:true}
  assert.doesNotMatch((await request(args)).prompt,/Architecture/)
  const focus={...target,number:144}
  await assert.rejects(request({...args,focus,project:'Goxl'}),/snapshot/)
  const draft=await request({...args,focus,memory:true})
  assert.match(draft.prompt,/Architecture/)
  assert.match(draft.prompt,/\[F1\]/)
  assert.doesNotMatch(draft.prompt,/Other/)
  const approve={action:'approve',token:draft.token,project:'Revline'}
  await assert.rejects(request(approve),/consent/)
  await request({...approve,external:true})
  for(let i=0;i<100;i++){
    if(!(await request({project:'Revline',action:'history'})).total)break
    await new Promise(resolve=>setTimeout(resolve,5))
  }
  await new Promise(resolve=>setImmediate(resolve))
  const h=await request({project:'Revline',action:'history'})
  assert.deepEqual(h.rows[0].runs[0].checks.map(c=>!!c.line),[true,false])
})
test('Daily comparison survives same-day refresh and changes at Orlando midnight',t=>{
  const mem=dbFor(t)
  createQueue(mem.db,()=>[])
  mem.save(row)
  const after=Date.parse('2026-12-27T05:30Z')
  assert.equal(orlando(when),orlando(after-3600000))
  const next={...row,at:after,items:[{type:'PR',number:122}]}
  mem.save(next);mem.save(next)
  const summary=daily(mem.db,[next],after)
  assert.equal(summary.projects.length,4)
  const r=summary.projects[0].repos[0]
  assert.deepEqual(r.added,[122]);assert.deepEqual(r.removed,[120])
  assert.equal(summary.projects[1].repos[0].status,'stale')
})
test('Metadata adapters isolate credentials and strip private response fields',async t=>{
  const {dir}=dbFor(t)
  const token='example-private'
  const cfg={Revline:{supabase:{repo:'revline',ref:'a'.repeat(20),token},vercel:{projectId:'prj_123',token}}}
  const path=dir+'/services.json'
  writeFileSync(path,JSON.stringify(cfg),{mode:0o600})
  let count=0
  const result=await inspect('Revline',[row],config(dir),async(url,opts)=>{
    count++
    assert.equal(opts.redirect,'error')
    assert.equal(opts.headers.Authorization,'Bearer '+token)
    if(url.includes('/query/read-only')){
      assert.match(JSON.parse(opts.body).query,/^select .*information_schema.tables/)
      return Response.json([{table_type:'VIEW',total:3}])
    }
    assert(!opts.body)
    if(url.includes('api.vercel.com/v7/deployments?'))return Response.json({deployments:[{projectId:'prj_123',readyState:'READY',url:token}]})
    return Response.json([{version:'180',name:token}])
  })
  assert.equal(count,3)
  assert.equal(result.supabase.structure.views,3)
  assert.deepEqual(result.supabase.comparison.filesOnly,['191'])
  assert.equal(result.vercel[0].state,'READY')
  assert(!JSON.stringify(result).includes(token))
  chmodSync(path,0o644)
  assert.equal(config(dir),null)
  const denied=await inspect('Revline',[row],cfg,()=>{throw Error(token)})
  assert.equal(denied.vercel.error,'access')
  assert(!JSON.stringify(denied).includes(token))
})
test('Architecture stays scoped and consensus flags references missing from approved inputs',async t=>{
  const mem=dbFor(t)
  const {request}=createQueue(mem.db,()=>[row],async()=>({answer:'test [1] [999]'}))
  mem.notes({action:'add',project:'Revline',text:'Expo Router',architecture:true})
  assert(mem.list('Revline')[0].architecture)
  const project='Revline'
  const draft=await request({project,task:'check',action:'preview',agents:['codex','claude'],memory:true,sources:true})
  assert.match(draft.prompt,/Architecture · Expo Router/)
  await request({action:'approve',project,external:true,token:draft.token})
  for(let i=0;i<100;i++){
    if(!(await request({project,action:'history'})).total)break
    await new Promise(resolve=>setTimeout(resolve,5))
  }
  await new Promise(resolve=>setImmediate(resolve))
  const summary=await request({project,action:'preview',sourceId:1,agents:['claude']})
  assert.match(summary.prompt,/unregistered citations: \[999\]/)
  assert.doesNotMatch(summary.prompt,/unregistered citations: \[1\]/)
})
