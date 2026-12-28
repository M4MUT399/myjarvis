import test from 'node:test'
import assert from 'node:assert/strict'
import {matchesServer,idle} from './abrir-central.mjs'
const cwd='/Users/test/myjarvis'
const owner='501'
const matches=opts=>matchesServer({cwd,uid:owner,cmd:'node server.mjs',...opts},cwd,owner)
test('Launcher recognizes the local dashboard and its LaunchAgent',()=>{
  assert(matches({}))
  assert(matches({cmd:'/opt/homebrew/bin/node ./server.mjs'}))
  assert(matches({cwd:'/',cmd:'/opt/homebrew/opt/node@24/bin/node '+cwd+'/server.mjs'}))
})
test('Launcher leaves unrelated servers, other users and ambiguous commands alone',()=>{
  for(const opts of [{cwd:'/'},{uid:'502'},{cmd:'node /tmp/server.mjs'},{cmd:'node server.mjs other'},{cmd:'deno server.mjs'},{cmd:''}])assert(!matches(opts))
})
const dashboard='MyJarvis <article id="diagnosis"></article>'
const mock=(total,busy,html=dashboard+'<article id="staging"></article>')=>
  async (path,data)=>{
    if(path==='/')return new Response(html)
    assert.deepEqual(data,{project:'Revline',action:'history'})
    if(path==='/missions')return Response.json({total})
    assert.equal(path,'/staging')
    return Response.json({busy})
  }
test('Launcher checks both an old dashboard and the version with staging',async()=>{
  await idle(mock(0,undefined,dashboard))
  await idle(mock(0,false))
})
test('Launcher aborts for active work, missing state and unidentified dashboards',async()=>{
  await assert.rejects(idle(mock(1,false)),/missões/)
  await assert.rejects(idle(mock(undefined,false)),/missões/)
  await assert.rejects(idle(mock(0,true)),/homologação/)
  await assert.rejects(idle(mock(0,undefined)),/homologação/)
  await assert.rejects(idle(mock(0,false,'Not a dashboard')),/preservado/)
})
