import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {recentRuns,usage} from './telemetry.mjs'
test('CPU percentage is a sample, unavailable on counter reset or identical readings',()=>{
  assert.equal(usage([40,50],[60,150]),20)
  assert.equal(usage([40,50],[40,60]),0)
  assert.equal(usage([40,50],[20,30]),null)
  assert.equal(usage([40,50],[40,50]),null)
})
test('Activity is limited, chronological, read only, preserving missing token data and excluding answer and task text',()=>{
  const db=new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE missions(id INTEGER,project TEXT,task TEXT);
    CREATE TABLE runs(id INTEGER,mission INTEGER,ended INTEGER,agent TEXT,state TEXT,tokens INTEGER, answer TEXT);
    INSERT INTO missions VALUES(1,'Revline','private');`)
  assert.deepEqual(recentRuns(db),[])
  const add=db.prepare("INSERT INTO runs VALUES(?,1,?,'codex',?,?,'private')")
  for(let i=1;i<=62;i++)add.run(i,i,'done',i)
  add.run(63,63,'partial',null)
  add.run(64,64,'running',1)
  add.run(65,65,'failed',1)
  const data=recentRuns(db)
  assert.equal(data.length,60)
  assert.equal(data[0].id,4)
  assert.equal(data.at(-1).id,63)
  assert.equal(data.at(-1).tokens,null)
  assert(!JSON.stringify(data).includes('private'))
  db.close()
})
