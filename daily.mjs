import {projects} from './knowledge.mjs'
const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'})
export const orlando=ms=>date.format(ms)
export function track(db,row){
  if(!row.at||row.stale||row.error||!row.items||row.prs!==row.items.filter(p=>p.type==='PR').length)return
  db.prepare('INSERT OR REPLACE INTO daily_index VALUES(?,?,?,?,?)').run(row.repo,orlando(row.at),row.at,row.sha||'',
    JSON.stringify(row.items.filter(p=>p.type==='PR').map(p=>p.number)))
}
export function daily(db,snapshot,now=Date.now()){
  const day=orlando(now)
  const prev=db.prepare('SELECT * FROM daily_index WHERE repo=? AND day<? ORDER BY at DESC LIMIT 1')
  const runs=db.prepare('SELECT m.project,r.state,r.ended FROM runs r JOIN missions m ON m.id=r.mission WHERE r.ended>=?')
    .all(now-26*3600000).filter(r=>orlando(r.ended)===day)
  const notes=db.prepare('SELECT text FROM notes WHERE project=? AND done=0 AND note=0 ORDER BY id DESC LIMIT 3')
  return {day,projects:Object.entries(projects).map(([project,repos])=>{
    const activity=runs.filter(x=>x.project===project)
    return {project,done:activity.filter(x=>x.state==='done').length,
      failed:activity.filter(x=>['failed','partial','interrupted'].includes(x.state)).length,
      pending:notes.all(project).map(x=>x.text),
      repos:repos.map(repo=>{
        const r=snapshot.find(x=>x.repo===repo)
        if(!r?.at||r.stale||r.error||orlando(r.at)!==day)return {repo,status:'stale',at:r?.at}
        const open=r.items.filter(p=>p.type==='PR').map(p=>p.number)
        const baseline=prev.get(repo,day)
        const result={repo,at:r.at,open:r.prs,shared:r.overlap.length,
          merged:(r.merged||[]).filter(p=>orlando(Date.parse(p.mergedAt))===day).map(p=>p.number)}
        if(r.truncated||r.partial||open.length!==r.prs)result.status='partial'
        else if(!baseline)result.status='initial'
        else{
          const old=JSON.parse(baseline.open)
          Object.assign(result,{status:'ok',since:baseline.day,changed:baseline.sha!==(r.sha||''),
            added:open.filter(n=>!old.includes(n)),removed:old.filter(n=>!open.includes(n))})
        }
        return result
      })}
  })}
}
