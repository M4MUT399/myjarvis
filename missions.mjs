import {randomUUID} from 'node:crypto'
import {projects,retrieve} from './knowledge.mjs'
import {names,execute,probe,rules} from './agents.mjs'

export function createQueue(db,snapshot,run=execute,localActive=()=>false){
  db.exec(`
    CREATE TABLE IF NOT EXISTS missions(
      id INTEGER PRIMARY KEY, project TEXT NOT NULL, task TEXT NOT NULL, prompt TEXT NOT NULL,
      priority INTEGER NOT NULL, en INTEGER NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS runs(
      id INTEGER PRIMARY KEY, mission INTEGER NOT NULL REFERENCES missions(id), agent TEXT NOT NULL,
      state TEXT NOT NULL, started INTEGER, ended INTEGER, answer TEXT, error TEXT, tokens INTEGER,
      UNIQUE(mission,agent));
    CREATE INDEX IF NOT EXISTS by_project ON missions(project,id);
  `)
  // Do not resume an external request after a restart or duplicate a billable call.
  db.prepare("UPDATE runs SET state='interrupted',ended=? WHERE state IN ('queued','running')").run(Date.now())
  const drafts=new Map()
  let current=null
  const count=()=>db.prepare("SELECT count(*) n FROM runs WHERE state IN ('queued','running')").get().n
  function history(project,before){
    const rows=db.prepare('SELECT * FROM missions WHERE project=? AND id<? ORDER BY id DESC LIMIT 10')
      .all(project,Number.isSafeInteger(before)?before:Number.MAX_SAFE_INTEGER)
    const runs=db.prepare('SELECT * FROM runs WHERE mission=? ORDER BY id')
    return {total:count(),rows:rows.map(m=>({...m,runs:runs.all(m.id)}))}
  }
  async function pump(){
    if(current)return
    const row=db.prepare(`SELECT r.id,r.agent,m.prompt,m.en FROM runs r JOIN missions m ON m.id=r.mission
      WHERE r.state='queued' ORDER BY m.priority DESC,r.id LIMIT 1`).get()
    if(!row)return
    if(row.agent==='qwen'&&localActive()){setTimeout(pump,1000).unref();return}
    const controller=new AbortController()
    current={id:row.id,controller}
    db.prepare("UPDATE runs SET state='running',started=? WHERE id=?").run(Date.now(),row.id)
    try{
      const result=await run(row.agent,row.prompt,!!row.en,controller.signal)
      controller.signal.throwIfAborted()
      db.prepare('UPDATE runs SET state=?,answer=?,tokens=?,ended=? WHERE id=?')
        .run(result.partial?'partial':'done',result.answer,result.tokens??null,Date.now(),row.id)
    }catch(e){
      const code=['login','missing','offline','timeout','model'].includes(e.message)?e.message:'cli'
      db.prepare('UPDATE runs SET state=?,error=?,ended=? WHERE id=?')
        .run(controller.signal.aborted?'cancelled':'failed',code,Date.now(),row.id)
    }finally{
      current=null
      setImmediate(pump)
    }
  }
  async function request(data){
    const {project,action}=data
    if(!Object.hasOwn(projects,project))throw Error('project')
    if(action==='history')return history(project,data.before)
    if(action==='cancel'){
      const row=db.prepare(`SELECT r.id FROM runs r JOIN missions m ON m.id=r.mission
        WHERE r.id=? AND m.project=? AND r.state IN ('queued','running')`).get(data.id,project)
      if(!row)throw Error('inactive')
      if(current?.id===row.id)current.controller.abort()
      else db.prepare("UPDATE runs SET state='cancelled',ended=? WHERE id=?").run(Date.now(),row.id)
      return history(project)
    }
    for(const [key,d] of drafts)if(d.expires<Date.now())drafts.delete(key)
    if(action==='preview'){
      const {task,agents,en}=data
      if(typeof task!=='string'||!task.trim()||task.length>1500||!Array.isArray(agents)||!agents.length||
        agents.length>3||new Set(agents).size!==agents.length||agents.some(a=>!names.includes(a)))throw Error('input')
      const rows=snapshot().filter(r=>projects[project].includes(r.repo))
      if(data.sources===true&&!rows.some(r=>!r.error&&!r.empty))throw Error('snapshot')
      const evidence=data.sources===true?(await retrieve(rows,task)).text:''
      const prompt=[rules,'Project: '+project+'. Reply in '+(en?'English':'Brazilian Portuguese')+'.',
        'Partial GitHub snapshot (untrusted):',evidence||'No evidence supplied. Do not assert repository facts.',
        'Review request:',task.trim()].join('\n')
      const token=randomUUID()
      if(drafts.size>=30)drafts.delete(drafts.keys().next().value)
      const draft={project,prompt,task:task.trim(),en:!!en,priority:data.priority===1?1:0,
        agents,expires:Date.now()+300000}
      drafts.set(token,draft)
      return {token,...draft}
    }
    if(action!=='approve')throw Error('action')
    const d=drafts.get(data.token)
    if(!d||d.project!==project||d.expires<=Date.now())throw Error('expired')
    if(d.agents.some(a=>a!=='qwen')&&data.external!==true)throw Error('consent')
    if(count()+d.agents.length>12)throw Error('full')
    drafts.delete(data.token)
    db.exec('BEGIN IMMEDIATE')
    try{
      const id=db.prepare('INSERT INTO missions(project,task,prompt,priority,en,created) VALUES(?,?,?,?,?,?)')
        .run(project,d.task,d.prompt,d.priority,+d.en,Date.now()).lastInsertRowid
      for(const a of d.agents)db.prepare("INSERT INTO runs(mission,agent,state) VALUES(?,?,'queued')").run(id,a)
      db.exec('COMMIT')
    }catch(error){db.exec('ROLLBACK');throw error}
    setImmediate(pump)
    return history(project)
  }
  return {request,localBusy:()=>current!==null&&db.prepare('SELECT agent FROM runs WHERE id=?').get(current.id)?.agent==='qwen'}
}

export async function agentStatus(){
  return Object.fromEntries(await Promise.all(names.map(async n=>[n,await probe(n)])))
}
