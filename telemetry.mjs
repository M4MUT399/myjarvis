import {cpus} from 'node:os'
export function cpuSample(){
  const totals=cpus().reduce(([busy,all],{times:t})=>{
    const active=t.user+t.nice+t.sys+t.irq
    return [busy+active,all+active+t.idle]
  },[0,0])
  return totals
}
export function usage(start,end){
  const elapsed=end[1]-start[1],busy=end[0]-start[0]
  return elapsed>0&&busy>=0&&busy<=elapsed?Math.round(busy*100/elapsed):null
}
// SQLite values only. No requests to agents, no mission text or output.
export function recentRuns(db){
  return db.prepare(`SELECT r.id, r.mission, r.ended, r.agent, r.tokens, m.project
    FROM runs r JOIN missions m ON m.id=r.mission
    WHERE r.ended IS NOT NULL AND r.state IN ('done','partial')
    ORDER BY r.ended DESC, r.id DESC LIMIT 60`).all().reverse()
}
