import {createHash} from 'node:crypto'
import {projects} from './knowledge.mjs'
import {request,database} from './services.mjs'
import {scan,compare} from './migrations.mjs'

// Fixed read-only queries. No app rows, SQL bodies or policy expressions leave Postgres.
export const functionsQuery="SELECT n.nspname || '.' || p.proname AS name, pg_catalog.oidvectortypes(p.proargtypes) AS args, pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8')),'hex') AS body_hash FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','interno') AND p.prokind='f' AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_depend d WHERE d.classid='pg_catalog.pg_proc'::pg_catalog.regclass AND d.objid=p.oid AND d.deptype='e')"
export const accessQuery="WITH relations AS (SELECT c.oid,c.relkind,c.relrowsecurity,c.reloptions,c.relacl FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v')), grants AS (SELECT r.rolname,a.privilege_type FROM relations c CROSS JOIN LATERAL pg_catalog.aclexplode(c.relacl) a JOIN pg_catalog.pg_roles r ON r.oid=a.grantee WHERE r.rolname IN ('anon','authenticated','service_role')) SELECT count(*) FILTER (WHERE relkind IN ('r','p')) AS tables, count(*) FILTER (WHERE relrowsecurity) AS rls, count(*) FILTER (WHERE relkind='v') AS views, count(*) FILTER (WHERE relkind='v' AND 'security_invoker=true'=ANY(reloptions)) AS invoker, (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname='public') AS policies, (SELECT count(*) FROM grants WHERE rolname='anon') AS anon, (SELECT count(*) FROM grants WHERE rolname='authenticated') AS authenticated, (SELECT count(*) FROM grants WHERE rolname='service_role') AS service FROM relations"
const measures=['tables','rls','views','invoker','policies','anon','authenticated','service']
function counters(result){
  const row=result?.[0]
  if(!row||!measures.every(k=>/^\d+$/.test(row[k])&&Number.isSafeInteger(+row[k])))return null
  return Object.fromEntries(measures.map(k=>[k,+row[k]]))
}
function target(c){
  return createHash('sha256').update(c.repo+'/'+c.ref).digest('hex')
}
export async function audit(project,c,snapshot,{api,fetcher=fetch}={}){
  if(!c||!Object.hasOwn(projects,project)||!projects[project].includes(c.repo)||!/^([a-z]{20})$/.test(c.ref))throw Error('config')
  const row=snapshot.find(r=>r.repo===c.repo)
  if(!row?.index?.readable||row.truncated||row.stale||row.error||!/^[a-f0-9]{40}$/.test(row.sha))throw Error('snapshot')
  const history=await database(c,project,snapshot,fetcher)
  const url='https://api.supabase.com/v1/projects/'+c.ref+'/database/query/read-only'
  const installed=await request(fetcher,url,c.token,functionsQuery)
  if(!Array.isArray(installed)||!installed.every(x=>typeof x?.name==='string'&&typeof x.args==='string'&&
    (x.body_hash===null||/^[a-f0-9]{64}$/.test(x.body_hash))))throw Error('service')
  const access=counters(await request(fetcher,url,c.token,accessQuery).catch(()=>null))
  const files=compare(await scan(row,api),installed,history.versions)
  const stats={same:0,different:0,unknown:0,older:0,skipped:0,unread:0}
  for(const file of files){
    for(const fn of file.methods)stats[fn.state]++
    stats.skipped+=file.skipped
    if(file.unread)stats.unread++
  }
  const {filesOnly,historyOnly}=history.comparison
  const partial=!access||!!(stats.unread||stats.skipped||stats.unknown)||!files.length
  return {project,at:Date.now(),repo:row.repo,sha:row.sha,indexedAt:row.at,access,stats,files,
    recorded:history.versions.length,filesOnly,historyOnly,partial}
}

export function auditLog(db){
  db.exec('CREATE TABLE IF NOT EXISTS audits(id INTEGER PRIMARY KEY, project TEXT NOT NULL, target TEXT NOT NULL, payload TEXT NOT NULL); CREATE INDEX IF NOT EXISTS audits_project ON audits(project,target,id)')
  const previous=db.prepare('SELECT id,payload FROM audits WHERE project=? AND target=? ORDER BY id DESC LIMIT 12')
  function history(project,c){
    if(!c)return []
    return previous.all(project,target(c)).map(x=>({...JSON.parse(x.payload),id:x.id}))
  }
  function save(result,c){
    const key=target(c)
    const last=history(result.project,c).find(x=>x.access)
    if(last&&result.access){
      result.since=last.at
      result.delta=Object.fromEntries(measures.map(k=>[k,result.access[k]-last.access[k]]))
    }
    const info=db.prepare('INSERT INTO audits(project,target,payload) VALUES(?,?,?)').run(result.project,key,JSON.stringify(result))
    db.prepare('DELETE FROM audits WHERE project=? AND target=? AND id NOT IN (SELECT id FROM audits WHERE project=? AND target=? ORDER BY id DESC LIMIT 12)').run(result.project,key,result.project,key)
    return {...result,id:info.lastInsertRowid}
  }
  function summary(project,c,id){
    const a=history(project,c).find(x=>x.id===id)
    if(!a)throw Error('audit')
    const {same,different,unknown,skipped,unread}=a.stats
    const short=values=>values.slice(0,20).join(',')+(values.length>20?' …':'')
    const absent=a.files.filter(f=>!f.recorded&&f.methods.some(m=>m.state==='same')).map(f=>f.version)
    const lines=[
      a.repo+'/Supabase · local metadata audit #'+a.id+' at '+new Date(a.at).toISOString()+' vs '+a.sha+' indexed '+new Date(a.indexedAt).toISOString()+'. '+(a.partial?'Partial. ':'')+'Body comparison only, not migration or deployment proof.',
      a.repo+'/SQL · latest parsed definitions: '+same+' same, '+different+' differing, '+unknown+' unresolved, '+skipped+' unsupported, '+unread+' files unread. Versions without history with at least one matching body: '+(short(absent)||'—'),
      a.repo+'/History · '+a.recorded+' recorded. Files only: '+(short(a.filesOnly)||'—')+'. History only: '+(short(a.historyOnly)||'—')+'. Never infer that migrations must be reapplied.'
    ]
    if(a.access)lines.push(a.repo+'/public · aggregate metadata, not effective access: '+JSON.stringify(a.access))
    return lines.map((line,i)=>'[D'+(i+1)+'] '+line).join('\n')
  }
  return {history,save,summary}
}
