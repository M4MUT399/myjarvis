import {createHash} from 'node:crypto'
import {base,branch,candidate,target} from './pilot.mjs'
import {github,original} from './draft.mjs'
import {isolated} from './isolated.mjs'
import {loadSources} from './edge-check.mjs'

export const head='8dcd9d1b17d9f85bef13937c3ced306ffba5e4df'
const number=147
const suite=1
const files=[
  ['scripts/sql/limite_de_uso_192.test.sql','707ba5c9404adce95ed34c4b9ae983393e74e4f3'],
  ['supabase/migrations/192_limite_de_uso_atomico.sql','6c2049657c0e1726281f008897022c768e9ced5c']
]

export function checkStatus(runs,status){
  if(!Array.isArray(runs?.check_runs)||runs.total_count!==runs.check_runs.length||
    !Number.isInteger(status?.total_count))return 'unknown'
  const results=runs.check_runs.map(r=>r.status==='completed'?r.conclusion:'pending')
  if(status.total_count)results.push(status.state)
  if(!results.length)return 'none'
  if(results.some(x=>['failure','error','cancelled','action_required','timed_out','startup_failure'].includes(x)))return 'failed'
  return results.every(x=>x==='success')?'passed':'pending'
}

export async function inspectPR(api=github){
  const [pr,main,changes]=await Promise.all([api('pulls/147'),api('git/ref/heads/main'),api('pulls/147/files')])
  const matches=pr.number===number&&pr.head?.repo?.full_name===target&&pr.base?.repo?.full_name===target&&
    pr.head.ref===branch&&pr.head.sha===head&&pr.base.ref==='main'&&pr.base.sha===base&&main.object?.sha===base&&
    pr.commits===1&&pr.changed_files===2&&changes.length===2&&files.every(([path,id])=>
      changes.some(f=>f.filename===path&&f.sha===id&&f.status==='added'))
  const state=pr.merged?'merged':pr.state!=='open'?'closed':pr.draft?'draft':'open'
  let ci='unknown'
  if(matches){
    const [checks,status]=await Promise.all([api('commits/'+head+'/check-runs?per_page=100').catch(()=>null),
      api('commits/'+head+'/status').catch(()=>null)])
    ci=checkStatus(checks,status)
  }
  return {number,head:pr.head?.sha,base:pr.base?.sha,main:main.object?.sha,state,ci,matches:!!matches,
    ready:!!matches&&pr.state==='open'&&!pr.merged,at:Date.now()}
}

function confirmFiles(source){
  for(const f of candidate(source).files){
    const id=createHash('sha1').update('blob '+Buffer.byteLength(f.content)+'\0').update(f.content).digest('hex')
    if(!files.some(([path,hash])=>f.path===path&&id===hash))throw Error('source')
  }
}

export function staging(db,{api=github,run=isolated}={}){
  db.exec(`CREATE TABLE IF NOT EXISTS staging_runs(
    id INTEGER PRIMARY KEY, repo TEXT, pr INTEGER, base TEXT, head TEXT, suite INTEGER,
    started INTEGER, ended INTEGER, result TEXT NOT NULL)`)
  const history=()=>db.prepare(`SELECT id,base,head,suite,started,ended,result FROM staging_runs
    WHERE repo=? AND pr=? ORDER BY id DESC LIMIT 12`).all(target,number)
    .map(row=>({...row,result:JSON.parse(row.result)}))
  let busy=false
  async function request({project,action}){
    if(project!=='Revline'||!['history','inspect','run'].includes(action))throw Error('scope')
    if(action==='history')return {history:history(),busy}
    if(busy)throw Error('busy')
    busy=true
    try{
      let pr=await inspectPR(api)
      if(action==='inspect'||!pr.ready)return {pr,history:history()}
      const started=Date.now()
      let result
      try{
        const source=await original(api)
        confirmFiles(source)
        const edges=await loadSources(api)
        const checks=await run(source,{edges})
        if(!['baseline','regression','roles','guard','maps','tts','rollback','reapply'].every(k=>checks[k]===true)||
          checks.accepted!==3||checks.refused!==5)throw Error('incomplete')
        pr=await inspectPR(api)
        if(!pr.ready)throw Error('changed')
        result={ok:true,checks}
      }catch(e){
        const codes=['postgres','guard','baseline','parallel','roles','maps','tts','rollback','shutdown','source','github','changed','startup']
        result={ok:false,reason:codes.includes(e.message)?e.message:'failed'}
        if(result.reason==='github')pr=null
      }
      db.prepare('INSERT INTO staging_runs(repo,pr,base,head,suite,started,ended,result) VALUES(?,?,?,?,?,?,?,?)')
        .run(target,number,base,head,suite,started,Date.now(),JSON.stringify(result))
      db.prepare('DELETE FROM staging_runs WHERE repo=? AND pr=? AND id NOT IN (SELECT id FROM staging_runs WHERE repo=? AND pr=? ORDER BY id DESC LIMIT 12)')
        .run(target,number,target,number)
      return {pr,history:history()}
    }finally{busy=false}
  }
  return {request}
}
