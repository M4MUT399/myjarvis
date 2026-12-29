import {track} from './daily.mjs'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {mkdirSync,existsSync,readdirSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {projects} from './knowledge.mjs'

export function openMemory(dir){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file=join(dir,'chat.sqlite')
  const existed=existsSync(file)
  const db=new DatabaseSync(file)
  db.exec('PRAGMA busy_timeout=4000')
  function backup(){
    const name='backup-'+new Date().toISOString().slice(0,10)+'.sqlite'
    const dest=join(dir,name)
    if(!existsSync(dest))db.prepare('VACUUM INTO ?').run(dest)
    const backups=readdirSync(dir).filter(f=>/^backup-\d{4}-\d\d-\d\d\.sqlite$/.test(f)).sort()
    for(const old of backups.slice(0,-7))unlinkSync(join(dir,old))
    return name
  }
  if(existed)backup()
  db.exec(`
    CREATE TABLE IF NOT EXISTS turns(id INTEGER PRIMARY KEY, project TEXT, question TEXT, answer TEXT);
    CREATE TABLE IF NOT EXISTS citations(turn_id INTEGER PRIMARY KEY, refs TEXT, mode TEXT);
    CREATE TABLE IF NOT EXISTS snapshots(repo TEXT PRIMARY KEY, payload TEXT);
    CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, project TEXT, text TEXT, note INTEGER, done INTEGER);
    CREATE TABLE IF NOT EXISTS daily_index(repo TEXT,day TEXT,at INTEGER,sha TEXT,open TEXT,PRIMARY KEY(repo,day));
    CREATE TABLE IF NOT EXISTS imports(digest TEXT PRIMARY KEY);
  `)
  if(!db.prepare('PRAGMA table_info(turns)').all().some(c=>c.name==='at'))db.exec('ALTER TABLE turns ADD COLUMN at INTEGER')
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE')
    try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  }
  function list(p){
    return db.prepare('SELECT id,text,note,done FROM notes WHERE project=? ORDER BY id DESC').all(p)
      .map(m=>({...m,architecture:m.note===2,note:!!m.note,done:!!m.done}))
  }
  const insert=db.prepare('INSERT INTO notes(project,text,note,done) VALUES(?,?,?,?)')
  function notes({action,project:p,legacy,id,text,note,done,architecture}){
    if(action==='list'){}
    else if(action==='import'){
      transaction(()=>{
        for(const project of Object.keys(projects)){
          const rows=legacy?.[project]??[]
          if(!Array.isArray(rows))throw Error('Invalid legacy data')
          for(const [index,m] of rows.slice().reverse().entries()){
            if(typeof m.text!=='string'||m.text.length>500)throw Error('Invalid legacy note')
            const digest=createHash('sha256').update(JSON.stringify([project,index,m.text,!!m.note])).digest('hex')
            if(db.prepare('INSERT OR IGNORE INTO imports VALUES(?)').run(digest).changes)
              insert.run(project,m.text,+!!m.note,+!!m.done)
          }
        }
      })
    }else{
      if(!Object.hasOwn(projects,p))throw Error('Invalid project')
      if(action==='add'&&typeof text==='string'&&text.trim()&&text.length<=500)insert.run(p,text.trim(),architecture===true?2:+!!note,0)
      else if(action==='toggle'&&typeof done==='boolean')db.prepare('UPDATE notes SET done=? WHERE project=? AND id=? AND note=0').run(+done,p,id)
      else if(action==='delete')db.prepare('DELETE FROM notes WHERE project=? AND id=?').run(p,id)
      else throw Error('Invalid action')
    }
    return Object.fromEntries(Object.keys(projects).map(name=>[name,list(name)]))
  }
  return {db,backup,notes,list,
    history:p=>db.prepare('SELECT question,answer,refs,mode FROM turns LEFT JOIN citations ON id=turn_id WHERE project=? ORDER BY id DESC LIMIT 20').all(p).reverse(),
    // The latest turns of every project: one person, one conversation.
    recent:(limit=40)=>db.prepare('SELECT project,question,answer,mode FROM turns LEFT JOIN citations ON id=turn_id ORDER BY id DESC LIMIT ?').all(limit).reverse(),
    search:(since,limit)=>db.prepare('SELECT project,question,answer,at FROM turns WHERE coalesce(at,0)>=? ORDER BY id DESC LIMIT ?').all(since,limit),
    clear:p=>transaction(()=>{
      db.prepare('DELETE FROM citations WHERE turn_id IN (SELECT id FROM turns WHERE project=?)').run(p)
      db.prepare('DELETE FROM turns WHERE project=?').run(p)
    }),
    record:(p,q,a,{refs,mode})=>transaction(()=>{
      const {lastInsertRowid}=db.prepare('INSERT INTO turns(project,question,answer,at) VALUES(?,?,?,?)').run(p,q,a,Date.now())
      db.prepare('INSERT INTO citations VALUES(?,?,?)').run(lastInsertRowid,JSON.stringify(refs),mode)
    }),
    save:r=>transaction(()=>{
      const prior=db.prepare('SELECT payload FROM snapshots WHERE repo=?').get(r.repo)
      if(prior)track(db,JSON.parse(prior.payload))
      track(db,r)
      db.prepare('INSERT OR REPLACE INTO snapshots VALUES(?,?)').run(r.repo,JSON.stringify(r))
    }),
    cached:repo=>JSON.parse(db.prepare('SELECT payload FROM snapshots WHERE repo=?').get(repo)?.payload||'null')
  }
}
