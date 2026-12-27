import {lstatSync,readFileSync} from 'node:fs'
import {projects} from './knowledge.mjs'

export function config(dir){
  const path=dir+'/services.json'
  try{
    const info=lstatSync(path)
    if(!info.isFile()||info.uid!==process.getuid()||(info.mode&0o077)||info.size>50000)return null
    const parsed=JSON.parse(readFileSync(path,'utf8'))
    return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:null
  }catch(e){return e.code==='ENOENT'?{}:null}
}

// No browser-supplied SQL, targets or credentials. The result never enters an agent prompt.
const schemaQuery="select table_type, count(*)::int as total from information_schema.tables where table_schema = 'public' group by table_type"
export async function request(fetcher,url,token,query){
  if(typeof token!=='string'||!token.trim())throw Error('config')
  const options={headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(12000)}
  if(query){
    options.method='POST'
    options.headers['Content-Type']='application/json'
    options.body=JSON.stringify({query,disable_statement_timeout:false})
  }
  const response=await fetcher(url,options)
  if(!response.ok)throw Error('service')
  return response.json()
}
export async function database(c,project,snapshot,fetcher){
  if(!/^[a-z]{20}$/.test(c.ref)||!projects[project].includes(c.repo))throw Error('config')
  const url='https://api.supabase.com/v1/projects/'+c.ref+'/database/'
  const history=await request(fetcher,url+'migrations',c.token)
  if(!Array.isArray(history)||history.some(m=>!/^\d+$/.test(m.version)))throw Error('history')
  const versions=new Set(history.map(m=>String(m.version)))
  const row=snapshot.find(r=>r.repo===c.repo&&r.index&&!r.stale&&!r.truncated)
  const files=new Set(row?.index.migrations.map(p=>p.match(/(?:^|\/)supabase\/migrations\/(\d+).*\.sql$/i)?.[1]).filter(Boolean))
  const comparison=row?{repo:c.repo,sha:row.sha.slice(0,8),
    filesOnly:[...files].filter(v=>!versions.has(v)),historyOnly:[...versions].filter(v=>!files.has(v))}:null
  let structure=null
  try{
    const result=await request(fetcher,url+'query/read-only',c.token,schemaQuery)
    if(Array.isArray(result)&&result.every(x=>Number.isInteger(Number(x.total)))){
      const count=type=>Number(result.find(x=>x.table_type===type)?.total||0)
      structure={tables:count('BASE TABLE'),views:count('VIEW')}
    }
  }catch{} // Metadata access is optional and may have a different scope.
  return {versions:[...versions],comparison,structure}
}
async function deployments(c,fetcher){
  if(!/^prj_[A-Za-z0-9]+$/.test(c.projectId)||c.teamId&&!/^team_[A-Za-z0-9]+$/.test(c.teamId))throw Error('config')
  const params=new URLSearchParams({limit:'5',projectId:c.projectId})
  if(c.teamId)params.set('teamId',c.teamId)
  const result=await request(fetcher,'https://api.vercel.com/v7/deployments?'+params,c.token)
  if(!Array.isArray(result.deployments))throw Error('response')
  return result.deployments.slice(0,5).map(d=>{
    if(d.projectId!==c.projectId)throw Error('project')
    const state=d.readyState||d.state
    return {state:['READY','ERROR','BUILDING','INITIALIZING','CANCELED','QUEUED','BLOCKED','DELETED'].includes(state)?state:'UNKNOWN',
      target:d.target==='production'?'production':d.target==null?'preview':'other',
      at:Number(d.createdAt||d.created)||null}
  })
}
export async function inspect(project,snapshot,settings,fetcher=fetch){
  if(!Object.hasOwn(projects,project)||settings===null)return {error:'config'}
  const c=settings[project]||{}
  const result={at:Date.now()}
  await Promise.all(['supabase','vercel'].map(async name=>{
    if(!c[name])return
    try{
      result[name]=name==='supabase'?await database(c[name],project,snapshot,fetcher):await deployments(c[name],fetcher)
    }catch(e){result[name]={error:e.message==='config'?'config':'access'}}
  }))
  return result
}
