import test from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openMemory} from './memory.mjs'
import {projects} from './knowledge.mjs'
import {checkBackup,diagnose} from './configurar.mjs'
function folder(t){
  const path=mkdtempSync(join(tmpdir(),'jarvis-setup-'))
  t.after(()=>rmSync(path,{recursive:true,force:true}))
  return path
}
test('Setup makes a verified snapshot of a new SQLite DB and never replaces an existing copy',async t=>{
  const dir=folder(t)
  const db=openMemory(dir).db
  t.after(()=>db.close())
  const dest=join(dir,'backup-'+new Date().toISOString().slice(0,10)+'.sqlite')
  await checkBackup(dir)
  const original=readFileSync(dest)
  db.exec('CREATE TABLE example(id INTEGER)')
  await checkBackup(dir)
  assert.deepEqual(readFileSync(dest),original)
  writeFileSync(dest,'bad')
  await assert.rejects(checkBackup(dir))
  assert.equal(readFileSync(dest,'utf8'),'bad')
})
const ready={state:'ready'}
const result={id:2,head:'a',base:'b',suite:1,result:{ok:true}}
const rows=Object.values(projects).flat().map(repo=>({repo,sha:'a'}))
const fixtures={
  '/health':{models:['nomic-embed-text:latest']},
  '/agents':{qwen:ready,codex:ready,claude:ready},
  '/sync':rows,
  history:{history:[{id:1}],busy:false},
  run:{history:[result],pr:{ready:true,head:'a',base:'b'}}
}
const mock=changes=>async(path,data)=>({...fixtures,...changes})[data?.action??path]
const options={copy:async()=>{},log:()=>{}}
test('Setup only reads fixed status/sync routes and runs the guarded pilot, without exposing private fields',async t=>{
  const dir=folder(t)
  writeFileSync(join(dir,'services.json'),JSON.stringify({Revline:{supabase:{token:'fake-private'}}}),{mode:0o600})
  const calls=[]
  const lines=await diagnose(async(path,data)=>{
    calls.push([path,data])
    return mock({'/sync':rows.map(r=>({...r,label:'fake-private'}))})(path,data)
  },dir,options)
  assert.deepEqual(calls,[['/health',undefined],['/agents',undefined],['/sync',undefined],
    ['/staging',{project:'Revline',action:'history'}],['/staging',{project:'Revline',action:'run'}]].map(([p,v])=>[p,v??null]))
  assert(!lines.join().includes('fake-private'))
  assert(!lines.some(l=>l.startsWith('PENDENTE')))
  assert(lines.some(l=>l.includes('4/4')))
})
test('Setup rejects old success, changed base and partial or stale repositories',async t=>{
  const dir=folder(t)
  for(const last of [{...result,id:1},{...result,base:'different'}]){
    const lines=await diagnose(mock({run:{...fixtures.run,history:[last]},'/sync':rows.map(r=>({...r,stale:true}))}),dir,options)
    assert.equal(lines.filter(l=>l.startsWith('PENDENTE')).length,5)
  }
})
test('Bad backup stops setup and a busy stage prevents concurrent runs',async t=>{
  const dir=folder(t)
  const calls=[]
  const api=async(path,data)=>{calls.push(data?.action||path);return mock({history:{busy:true}})(path,data)}
  await diagnose(api,dir,{log:()=>{}})
  assert.deepEqual(calls,[])
  await diagnose(api,dir,options)
  assert(!calls.includes('run'))
})
