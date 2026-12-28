import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openMemory} from './memory.mjs'
import {inventory,excerpt,retrieve,sharedPaths} from './knowledge.mjs'

test('Expo Router, auth, tests and migrations take precedence over template',()=>{
  const paths=['app/_layout.tsx','App.tsx','app/(auth)/login.tsx','__tests__/a.test.ts','supabase/migrations/1.sql','.github/workflows/check.yml','node_modules/a.js','.env','secret.json']
  const index=inventory(paths.map(path=>({type:'blob',path,size:120})))
  assert.deepEqual(index.paths,paths.slice(0,6))
  assert.deepEqual(index.tests,[paths[3]])
  assert.deepEqual(index.migrations,[paths[4]])
  assert.deepEqual(index.workflows,[paths[5]])
  assert(!index.selected.includes('App.tsx'))
  assert.match(excerpt(paths[0],'\n'.repeat(220)+'supabase.auth.getSession()'),/L221 supabase.auth.getSession/)
  assert(!excerpt('README.md','password=hidden').includes('hidden'))
})
test('Shared paths indicate overlap',()=>{
  assert.deepEqual(sharedPaths([136,122].map(number=>({number,files:[{path:'eas.json'}]}))),[{ids:[136,122],path:'eas.json'}])
})
test('Text retrieval works without model and ranks relevant files',async()=>{
  const row={repo:'revline',sha:'deadbeef',at:1,index:inventory([]),sources:[{path:'app/login.tsx',text:'supabase.auth.signInWithOAuth'}],overlap:[],items:[],issues:1,prs:2}
  const result=await retrieve([row],'autenticação')
  assert.match(result.text,/login.tsx/)
  assert.equal(result.mode,'text')
  assert.equal((await retrieve([],'foo')).refs.length,0)
})
test('SQLite migration is idempotent, scoped and survives restarts',t=>{
  const dir=mkdtempSync(join(tmpdir(),'myjarvis-'))
  let mem=openMemory(dir)
  t.after(()=>{mem.db.close();rmSync(dir,{recursive:true,force:true})})
  const legacy={Revline:[{text:'T',done:true},{text:'D',note:true}]}
  const req={action:'import',legacy}
  const [a,b]=mem.notes(req).Revline
  assert(a.done&&b.note)
  assert.equal(mem.notes(req).Revline.length,2)
  mem.notes({action:'delete',project:'Goxl',id:a.id})
  assert.equal(mem.list('Revline').length,2)
  mem.notes({action:'delete',project:'Revline',id:a.id})
  mem.record('Revline','q','a',{refs:['r'],mode:'text'})
  mem.save({repo:'revline',at:2})
  mem.db.close()
  mem=openMemory(dir)
  assert(readdirSync(dir).some(x=>x.endsWith('.sqlite')&&x.startsWith('backup-')))
  assert.equal(mem.notes(req).Revline.length,1)
  assert.equal(mem.cached('revline').at,2)
  assert.equal(mem.history('Goxl').length,0)
  assert.equal(mem.history('Revline')[0].answer,'a')
  mem.clear('Revline')
  assert.equal(mem.history('Revline').length,0)
})

test('Redaction preserves unrelated Expo entry point and OAuth call names',()=>{
  const pkg=JSON.stringify({main:'expo-router/entry',scripts:{'check:secrets':'do-not-export'},dependencies:{expo:'~54'}})
  const result=excerpt('package.json',pkg)
  assert.match(result,/expo-router\/entry/)
  assert.match(result,/expo@~54/)
  assert(!result.includes('do-not-export'))
  assert.match(excerpt('login.tsx','supabase.auth.signInWithOAuth()\nsupabase.auth.signInWithIdToken()'),/signInWithOAuth/)
})

test('Optional embeddings fall back locally when Ollama has no model',async t=>{
  const original=global.fetch
  t.after(()=>{global.fetch=original})
  global.fetch=async()=>new Response(null,{status:404})
  const result=await retrieve([{repo:'revline',empty:true}],'a',true)
  assert.equal(result.mode,'fallback')
  assert.match(result.text,/revline/)
})

test('PR inventory shows opening dates and never passes the snapshot date as one',async()=>{
  const pr=(number,created)=>({type:'PR',number,title:'Ajuste na tela inicial',created,files:[]})
  const row={repo:'revline',sha:'deadbeef',at:Date.parse('2026-12-28T01:00:00Z'),index:inventory([]),sources:[],overlap:[],issues:0,prs:2,
    items:[pr(146,'2026-12-20T10:00:00Z'),pr(98)]}
  const {text}=await retrieve([row],'quais PRs?',false,2300)
  assert.match(text,/#146 OPEN since 2026-12-20/)
  assert.match(text,/#98 OPEN Ajuste/)
  assert.match(text,/opening dates unknown for 1/)
  assert.match(text,/snapshot 2026-12-28/)
})
test('The spoken inventory fits thirteen PRs',async()=>{
  const items=Array.from({length:13},(_,i)=>({type:'PR',number:100+i,title:'Título de tamanho comum para um PR',created:'2026-12-20T10:00:00Z',files:[]}))
  const {text}=await retrieve([{repo:'revline',sha:'a',at:1,index:inventory([]),sources:[],overlap:[],items,merged:[],issues:0,prs:13}],'PRs',false,2300)
  assert.match(text,/13\/13/)
})
