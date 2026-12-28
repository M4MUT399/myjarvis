import test from 'node:test'
import assert from 'node:assert/strict'
import {openDesktop,app} from './desktop.mjs'

test('opens only the fixed app, with no caller input',async()=>{
  const calls=[]
  assert.deepEqual(await openDesktop(async(...a)=>{calls.push(a)},()=>true),{ok:true})
  assert.deepEqual(calls[0].slice(0,2),['/usr/bin/open',['-a',app]])
})
test('reports a missing app without running anything',async()=>{
  await assert.rejects(openDesktop(async()=>assert.fail('ran'),()=>false),/missing/)
})
