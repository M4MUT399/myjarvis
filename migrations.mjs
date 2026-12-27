import {createHash} from 'node:crypto'
import {gh,projects} from './knowledge.mjs'
import {readable} from './evidence.mjs'

// Only compare supported, schema-qualified definitions. Never execute repository SQL.
const hash=text=>createHash('sha256').update(text).digest('hex')
const aliases={int:'integer',int4:'integer',int8:'bigint',int2:'smallint',float8:'double precision',
  float4:'real',bool:'boolean',timestamptz:'timestamp with time zone',timestamp:'timestamp without time zone',
  varchar:'character varying',decimal:'numeric'}
const types=new Set(('text|double precision|real|boolean|integer|smallint|bigint|date|timestamp with time zone|timestamp without time zone|numeric|character varying|uuid|json|jsonb|time without time zone|interval|bytea|oid|inet|citext|geography|geometry').split('|'))
function typeName(arg){
  let value=arg.replace(/\s+(?:default\b|=).*$/,'').replace(/^(?:in|inout|variadic)\s+/,'').trim()
  for(let i=0;i<2;i++){
    const arr=value.endsWith('[]')?'[]':''
    const base=value.replace(/\[\]$/,'').replace(/^(?:pg_catalog|extensions|public)\./,'')
    const key=Object.hasOwn(aliases,base)?aliases[base]:base
    if(types.has(key))return key+arr
    value=value.replace(/^[a-z_]\w*\s+/,'')
  }
  return null
}
function signature(args){
  if(!args.trim())return ''
  const list=args.split(',').map(arg=>arg.trim()).filter(arg=>!/^out\s/.test(arg)).map(typeName)
  return list.includes(null)?null:list.join(', ')
}

// Skip comments, quoted strings, dollar bodies and DO blocks at the statement level.
export function definitions(sql){
  const found=[]
  let skipped=0,statement='',line=1,start=null
  const tokens=/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|\$([A-Za-z_]\w*|)\$[\s\S]*?\$\1\$|;|[^'"$;/-]+|[\s\S]/g
  for(const [token,tag] of sql.matchAll(tokens)){
    if(start===null&&token.trim()&&!/^(?:--|\/\*)/.test(token))start=line+(token.match(/^\s*/)[0].match(/\n/g)||[]).length
    line+=(token.match(/\n/g)||[]).length
    if(token===';'){
      if(/^\s*create\s+(?:or\s+replace\s+)?function\b/i.test(statement))skipped++
      statement=''
      start=null
    }else if(/^(?:--|\/\*)/.test(token))statement+=' '
    else if(tag!==undefined){
      const stmt=statement.trim().toLowerCase().replace(/\s+/g,' ')
      const m=stmt.match(/^create (?:or replace )?function (public|interno)\.([a-z_]\w*)\s*\(([^()]*)\)\s+returns\b.*\bas$/)
      const args=m?signature(m[3]):null
      if(m&&args!==null){
        const len=tag.length+2
        found.push({name:m[1]+'.'+m[2],args,line:start,hash:hash(token.slice(len,-len))})
        statement=' '
      }else statement+=' ? '
    }else statement+=/^['"]/.test(token)?' ? ':token
  }
  return {found,skipped}
}

const idOf=f=>f.name+'('+f.args+')'
export function compare(files,installed,versions){
  const deployed=new Map()
  for(const fn of installed){
    const args=signature(fn.args)
    if(args===null)continue
    const id=idOf({name:fn.name,args})
    if(deployed.has(id))deployed.set(id,null)
    else deployed.set(id,fn.body_hash)
  }
  // Newest indexed definition per supported signature, not a replay of migration history.
  const seen=new Set()
  return files.map(({path,version,found,skipped,unread})=>{
    const methods=(found||[]).slice().reverse().map(f=>{
      const key=idOf(f)
      const value=deployed.get(key)
      const state=seen.has(key)?'older':!value?'unknown':value===f.hash?'same':'different'
      seen.add(key)
      return {key,line:f.line,state}
    }).reverse()
    return {path,version,recorded:versions.includes(version),methods,unread:!!unread,skipped:skipped||0}
  })
}
export async function scan(row,api=gh){
  if(!Object.values(projects).flat().includes(row.repo)||!row.index?.readable||row.truncated||row.stale)throw Error('snapshot')
  const tree=new Map(row.index.readable.map(f=>[f.path,f]))
  const files=[]
  let total=0
  for(const path of row.index.migrations){
    const match=path.match(/(?:^|\/)supabase\/migrations\/(\d+).*\.sql$/i)
    if(match)files.push({path,version:match[1],unread:true})
  }
  files.sort((a,b)=>b.version.localeCompare(a.version,'en',{numeric:true}))
  const candidates=files.filter(f=>{
    const blob=tree.get(f.path)
    if(!blob||!readable(blob)||total+blob.size>12000000)return false
    total+=blob.size
    return true
  }).slice(0,300)
  let failures=0
  for(let i=0;i<candidates.length&&failures<2;i+=15){
    const group=candidates.slice(i,i+15)
    // The object IDs are from a previously indexed tree, never from browser input.
    const fields=group.map((f,j)=>'f'+j+':object(oid:"'+tree.get(f.path).sha+'"){...on Blob{oid text}}')
    const query='query($repo:String!){repository(owner:"M4MUT399",name:$repo){'+fields.join(' ')+'}}'
    let blobs
    try{
      blobs=(await api('graphql','-f','query='+query,'-f','repo='+row.repo)).data.repository
      if(!blobs)throw Error()
    }catch{failures++;continue}
    for(const [j,item] of group.entries()){
      const blob=blobs['f'+j], meta=tree.get(item.path)
      if(typeof blob?.text!=='string'||blob.oid!==meta.sha||Buffer.byteLength(blob.text)!==meta.size)continue
      const actual=createHash('sha1').update('blob '+meta.size+'\0').update(blob.text).digest('hex')
      if(actual!==meta.sha)continue
      Object.assign(item,definitions(blob.text),{unread:false})
    }
  }
  if(files.length&&!files.some(f=>!f.unread))throw Error('github')
  return files
}
