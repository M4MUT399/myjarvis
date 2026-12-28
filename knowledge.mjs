import {sanitize,clip,readable,sourceFor} from './evidence.mjs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const run=promisify(execFile)

export const projects={
  Revline:['revline','revline-legal'], Goxl:['go-xl'],
  'My Harborly':['harborly'], '2MT':['2mt-commerce','2mt-sistema','2mt-atendimento','2mt']
}
export async function gh(...args){
  const {stdout}=await run('gh',['api',...args],{timeout:24000,maxBuffer:12000000,
    env:{...process.env,GH_HOST:'github.com',GH_PROMPT_DISABLED:'1'}})
  return JSON.parse(stdout)
}
const metadata=`query($repo:String!,$after:String){
  repository(owner:"M4MUT399",name:$repo){
    name isEmpty pushedAt primaryLanguage{name} defaultBranchRef{target{oid}}
    merged:pullRequests(first:15,states:MERGED,orderBy:{field:UPDATED_AT,direction:DESC}){
      nodes{number title mergedAt baseRefName headRefName bodyText mergeCommit{oid}}
    }
    issues(first:8,states:OPEN,orderBy:{field:UPDATED_AT,direction:DESC}){totalCount nodes{number title}}
    pullRequests(first:25,after:$after,states:OPEN,orderBy:{field:UPDATED_AT,direction:DESC}){
      totalCount pageInfo{endCursor hasNextPage} nodes{number title createdAt isDraft headRefOid baseRefName headRefName bodyText changedFiles files(first:100){nodes{path additions deletions}}}
    }
  }
}`
function clean(s,n=420){
  return sanitize(s).replace(/\s+/g,' ').trim().slice(0,n)
}
const safe=path=>!/(^|\/)(\.|node_modules\/|dist\/|vendor\/|coverage\/|build\/)|credential|secrets?|\.pem$|\.key$|password/i.test(path.replace(/^\.github\/workflows\//,''))
export function inventory(tree){
  const paths=tree.filter(f=>f.type==='blob'&&f.mode!=='120000'&&safe(f.path)).map(f=>f.path)
  const tests=paths.filter(p=>/\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$/i.test(p))
  const migrations=paths.filter(p=>/(^|\/)migrations\/.*\.(sql|py|ts|js)$/i.test(p)).sort().reverse()
  const workflows=paths.filter(p=>/^\.github\/workflows\/.*\.ya?ml$/.test(p))
  const docs=paths.filter(p=>/^(docs\/.*|README)\.md$/i.test(p))
  const code=tree.filter(f=>f.size<=150000&&f.type==='blob'&&f.mode!=='120000'&&safe(f.path)).map(f=>f.path)
  const first=rx=>code.filter(p=>rx.test(p)).sort((a,b)=>a.length-b.length)[0]
  const layout=first(/^(app\/)?(src\/)?app\/_layout\.[jt]sx?$/)
  const entry=layout||first(/^(app\/)?(src\/)?app\/page\.[jt]sx?$/)||first(/^(src\/)?(App|main|index)\.(tsx?|jsx?|html|py)$/)
  const selected=[first(/^README\.md$/i),first(/^package\.json$/),first(/^[^/]+\/package\.json$/),
    first(/^(pyproject\.toml|requirements\.txt|Cargo\.toml|go\.mod)$/),entry,
    first(/(^|\/)(login|signin|sign-in)\.[jt]sx?$/i),first(/(^|\/)(auth|supabase)\.[jt]sx?$/i),
    first(/^docs\/.*(architecture|arquitetura|api|overview).*\.md$/i),migrations.find(p=>code.includes(p)),
    tests.find(p=>code.includes(p)),workflows.find(p=>code.includes(p))]
  return {readable:tree.filter(f=>safe(f.path)&&readable(f)).map(({path,type,mode,size,sha})=>({path,type,mode,size,sha})),paths,tests,migrations,workflows,docs,selected:[...new Set(selected.filter(Boolean))]}
}
export function excerpt(path,body){
  if(!body)return ''
  if(path.endsWith('package.json')){
    try{
      const p=JSON.parse(body), deps={...p.dependencies,...p.devDependencies}
      const top=Object.keys(deps).sort((a,b)=>Number(core(b))-Number(core(a)))
      function core(k){return /^(expo|expo-router|react|react-native|next|typescript|@supabase\/supabase-js|react-native-purchases|jest|prisma|vitest)$/.test(k)}
      return clean('main='+ (p.main||'—')+' | scripts: '+Object.keys(p.scripts||{}).map(k=>clean(k,40)).join(', ')+' | '+top.map(k=>clean(k+'@'+deps[k],90)).join(', '),690)
    }catch{return ''}
  }
  const lines=body.split('\n')
  const markers=lines.flatMap((l,i)=>{
    if(/^\s*(?:alter function .*|set )search_path\s*(?:to|=)/i.test(l))return ['L'+(i+1)+' '+clean(l,150)]
    const hits=l.match(/supabase\.auth\.\w+|createClient\(|signInWith\w+|create (?:or replace )?(?:function|table|policy) [\w.]+|\b(?:it|test|describe)\(|npm (?:run )?test/ig)
    return hits?['L'+(i+1)+' '+hits.join(' ')]:[]
  })
  return clean((markers.length?markers.slice(0,7).join('\n')+' | \n':'')+lines.slice(0,30).join('\n'),520)
}
async function filesAt(repo,sha,paths){
  if(!paths.length)return []
  const fields=paths.map((p,i)=>'f'+i+':object(expression:'+JSON.stringify(sha+':'+p)+'){...on Blob{text}}')
  const query='query($repo:String!){repository(owner:"M4MUT399",name:$repo){'+fields.join(' ')+'}}'
  const result=await gh('graphql','-f','query='+query,'-f','repo='+repo)
  return paths.map((path,i)=>({path,text:excerpt(path,result.data.repository['f'+i]?.text)})).filter(x=>x.text)
}
export function sharedPaths(prs){
  const index=new Map()
  for(const pr of prs)for(const file of pr.files){
    if(!index.has(file.path))index.set(file.path,[])
    index.get(file.path).push(pr.number)
  }
  return [...index].filter(([,ids])=>ids.length>1).map(([path,ids])=>({path,ids}))
}
export async function allPulls(repo,api=gh){
  const seen=new Set(),items=new Map()
  let first,cursor
  do{
    const args=['graphql','-f','query='+metadata,'-f','repo='+repo]
    if(cursor)args.push('-f','after='+cursor)
    const result=await api(...args)
    const r=result.data?.repository
    if(!r||r.name.toLowerCase()!==repo||result.errors?.length)throw Error('Repository unavailable')
    first??=r
    const {nodes,pageInfo}=r.pullRequests
    for(const pr of nodes)items.set(pr.number,pr)
    if(!pageInfo.hasNextPage)break
    cursor=pageInfo.endCursor
    if(!cursor||seen.has(cursor))throw Error('Invalid GitHub cursor')
    seen.add(cursor)
  }while(true)
  return {...first,pulls:[...items.values()]}
}

export async function readSource(rows,selection,api=gh){
  if(!Object.values(projects).flat().includes(selection?.repo))throw Error('snapshot')
  return sourceFor(rows,selection,api)
}
export async function expandFiles(repo,x,api=gh){
  const initial=x.files?.nodes||[]
  const result=files=>({files:files.filter(f=>safe(f.path)),partial:files.length!==x.changedFiles})
  if(initial.length===x.changedFiles)return result(initial)
  try{
    const url='repos/M4MUT399/'+repo+'/pulls/'+x.number
    const check=async()=>{
      const pr=await api(url)
      if(pr.state!=='open'||pr.head.sha!==x.headRefOid)throw Error('outdated')
      return pr.base.sha
    }
    const base=await check()
    const all=[]
    for(let i=1;i<=30;i++){
      const page=await api(url+'/files?per_page=100&page='+i)
      for(const {filename:path,additions,deletions} of page)all.push({path,additions,deletions})
      if(page.length<100||all.length>=x.changedFiles)break
    }
    if(await check()!==base)throw Error('outdated')
    return result(all)
  }catch{return {...result(initial),partial:true}}
}
export async function status(repo){
  if(!Object.values(projects).flat().includes(repo))throw Error('Unknown repository')
  const r=await allPulls(repo)
  const issues=r.issues.totalCount, prs=r.pullRequests.totalCount
  const common=x=>({type:'PR',number:x.number,title:clean(x.title,160),
    base:clean(x.baseRefName,90),head:clean(x.headRefName,90),description:sanitize(x.bodyText||'')})
  const pulls=[]
  for(const x of r.pulls)pulls.push({...common(x),created:x.createdAt,draft:x.isDraft,oid:x.headRefOid,
    changed:x.changedFiles,...await expandFiles(repo,x)})
  const merged=r.merged.nodes.map(x=>({...common(x),mergedAt:x.mergedAt,mergeSha:x.mergeCommit?.oid}))
  const items=[...pulls,...r.issues.nodes.map(x=>({type:'Issue',number:x.number,title:clean(x.title,160)}))]
  const sha=r.defaultBranchRef?.target?.oid
  const row={repo,sha,at:Date.now(),empty:r.isEmpty,pushed:r.pushedAt,open:issues+prs,issues,prs,
    language:r.primaryLanguage?.name,items,merged,overlap:sharedPaths(pulls),sources:[]}
  if(!r.isEmpty){
    const tree=await gh('repos/M4MUT399/'+repo+'/git/trees/'+sha+'?recursive=1')
    row.truncated=tree.truncated
    row.index=inventory(tree.tree)
    row.sources=await filesAt(repo,sha,row.index.selected)
    row.partial=row.sources.length<row.index.selected.length||pulls.length!==prs||pulls.some(x=>x.partial)
  }
  return row
}

export function documents(rows){
  const result=[]
  for(const r of rows){
    const add=(source,text,weight)=>result.push({repo:r.repo,source,text,weight})
    if(r.error||r.empty){add('GitHub',r.error?'unavailable':'empty',12);continue}
    const x=r.index
    add('GitHub',[
      r.sha.slice(0,8),'snapshot '+new Date(r.at).toISOString(),r.language,
      r.stale?'STALE snapshot':r.truncated?'partial tree':'filtered tree',x.paths.length+' indexed paths',
      x.tests.length+' test/spec files',x.migrations.length+' migration files',
      x.workflows.length+' workflow files',r.issues+' open issues',r.prs+' open PRs',r.merged?r.merged.length+' recently updated MERGED PRs (sample, not release proof)':'legacy snapshot',r.partial?'partial data':''
    ].join(' · '),18)
    const groups=new Map()
    for(const {ids,path} of r.overlap){
      const key=ids.map(n=>'PR #'+n).join(', ')
      if(!groups.has(key))groups.set(key,[])
      groups.get(key).push(path)
    }
    for(const [key,paths] of groups)add(key,paths.length+' shared file(s), not proof of conflict: '+paths.join(', '),15)
    for(const pr of r.merged||[]){
      add('PR #'+pr.number,'MERGED '+pr.mergedAt+' → '+pr.base+' · '+pr.title+' | author report: '+pr.description.replace(/\s+/g,' '),9)
    }
    for(const x of r.sources){
      const weight=/search_path/i.test(x.text)?16:/package\.json|login\.|_layout\./i.test(x.path)?14:/README|auth\.|supabase\./i.test(x.path)?11:6
      add(x.path,x.text,weight)
    }
    for(const item of r.items){
      const files=item.files?.slice(0,4).map(f=>f.path+' +'+f.additions+' -'+f.deletions).join(', ')
      const details=item.files?(item.draft?'DRAFT':'OPEN')+', '+(item.head||'?')+' → '+(item.base||'unknown')+' · '+item.title+
        ' | reported (unverified): '+(item.description||'—').replace(/\s+/g,' ')+' | files: '+files:item.title
      add(item.type+' #'+item.number,details,item.files?10:8)
    }
  }
  return result
}
function words(s){
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').match(/#\d+|[a-z0-9]{3,}/g)||[]
}
function score(text,terms){
  const set=new Set(words(text))
  return terms.reduce((sum,w)=>sum+(set.has(w)?(w.startsWith('#')?60:5):0),0)
}
const vectors=new Map()
async function embed(input){
  const response=await fetch('http://127.0.0.1:11434/api/embed',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({model:'nomic-embed-text',input,keep_alive:'0s'})
  })
  if(!response.ok)throw Error('No local embedding model')
  const {embeddings}=await response.json()
  if(embeddings?.length!==input.length)throw Error('Incomplete embeddings')
  return embeddings
}
export async function retrieve(rows,question,semantic=false,budget=7500){
  const terms=[...new Set(words(question))]
  if(terms.some(w=>/^(autentic|sessao|entrar)/.test(w)))terms.push('login','auth','getsession')
  if(terms.some(w=>w.startsWith('test')))terms.push('test','jest','spec')
  if(terms.some(w=>w.startsWith('migra')))terms.push('migrations','sql')
  const docs=documents(rows)
  let mode='text'
  if(semantic&&docs.length){
    try{
      const keys=docs.map(d=>'search_document: '+d.repo+' '+d.source+' '+d.text.slice(0,750))
      const missing=keys.filter(k=>!vectors.has(k))
      const [q]=await embed(['search_query: '+question])
      const v=[]
      for(let i=0;i<missing.length;i+=24)v.push(...await embed(missing.slice(i,i+24)))
      if(vectors.size>300){const keep=new Set(keys);for(const k of vectors.keys())if(!keep.has(k))vectors.delete(k)}
      missing.forEach((k,i)=>vectors.set(k,v[i]))
      docs.forEach((d,i)=>{
        const vector=vectors.get(keys[i])
        if(vector)d.weight+=18*vector.reduce((s,x,j)=>s+x*q[j],0)
      })
      mode='semantic'
    }catch{mode='fallback'}
  }
  for(const r of rows){
    const matches=(r.index?.paths||[]).map(p=>[p,score(p,terms)]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1])
    if(matches.length)docs.push({repo:r.repo,source:'paths only',text:matches.slice(0,4).map(x=>x[0]).join(', '),weight:9})
  }
  for(const d of docs)d.rank=d.weight+score(d.source+' '+d.text,terms)
  docs.sort((a,b)=>b.rank-a.rank)
  const ordered=[...docs.filter(d=>d.source==='GitHub'),...docs.filter(d=>d.source!=='GitHub')]
  let text=''
  const refs=[]
  // Reserve room for the PR inventory before ranking deeper excerpts.
  const limit=Math.floor(budget*0.34)
  const pulls=rows.flatMap(r=>(r.items||[]).filter(i=>i.type==='PR').map(i=>({repo:r.repo,...i})))
  const orderedPRs=pulls.sort((a,b)=>score('#'+b.number,terms)-score('#'+a.number,terms))
  if(pulls.length){
    const width=Math.min(126,Math.max(12,Math.floor(limit/pulls.length)-46))
    let used=0
    const undated=pulls.filter(p=>!p.created).length
    for(const pr of orderedPRs){
      const label=pr.repo+'/PR #'+pr.number
      const line='['+(refs.length+1)+'] '+label+' '+(pr.draft?'DRAFT':'OPEN')+(pr.created?' since '+pr.created.slice(0,10):'')+' '+pr.title.slice(0,width)+'\n'
      if(text.length+line.length>limit)break
      text+=line
      refs.push(label)
      used++
    }
    text='Open PR inventory (included / indexed): '+used+'/'+pulls.length+(undated?' · opening dates unknown for '+undated:'')+'\n'+text
  }
  const merged=rows.flatMap(r=>(r.merged||[]).map(p=>({...p,repo:r.repo})))
  const stop=Math.min(text.length+Math.floor(budget*.11),budget)
  for(const pr of merged.sort((a,b)=>score('#'+b.number,terms)-score('#'+a.number,terms))){
    const label=pr.repo+'/PR #'+pr.number
    const line='['+(refs.length+1)+'] '+label+' MERGED '+pr.mergedAt.slice(0,10)+' → '+pr.base+' '+pr.title.slice(0,78)+'\n'
    if(text.length+line.length>stop)break
    text+=line
    refs.push(label)
  }
  for(const d of ordered){
    const label=d.repo+'/'+d.source.replace(/[\r\n]/g,' ')
    const max=budget>=16000?1100:380
    // Preserve deployment notes and conclusions that often fall outside a prefix.
    const highlights=d.text.match(/[^.!?]{0,38}(?:em produção|aplicad[ao]s?|não foi alcançado|production|deploy(?:ed)?|search_path)[^.!?]{0,90}/ig)||[]
    const excerpt=d.text.length>max&&highlights.length?
      clip(d.text,Math.floor(max*.62))+' | … '+clip(highlights.join(' … '),Math.floor(max*.35)):clip(d.text,max)
    const line='['+(refs.length+1)+'] '+label+' — '+excerpt.replace(/[\r\n]/g,' ')+'\n'
    if(text.length+line.length>budget)continue
    text+=line
    refs.push(label)
  }
  return {text,refs,mode}
}

// Fetch only a selected, indexed PR. Verify the head before and after reading.
export async function patchFor(rows,selection,budget,api=gh){
  const {repo,number}=selection||{}
  const row=rows.find(r=>r.repo===repo)
  const pr=row?.items?.find(x=>x.type==='PR'&&x.number===number)
  if(!pr?.oid||!Number.isSafeInteger(number)||!Object.values(projects).flat().includes(repo))throw Error('snapshot')
  const url='repos/M4MUT399/'+repo+'/pulls/'+number
  async function check(){
    const current=await api(url)
    if(current.state!=='open'||current.head?.sha!==pr.oid)throw Error('outdated')
    return current.base?.sha
  }
  const base=await check()
  const parts=[]
  let remaining=budget
  for(let page=1;page<=30&&remaining>160;page++){
    const files=await api(url+'/files?per_page=100&page='+page)
    for(const file of files){
      if(!file.patch||!safe(file.filename)||!safe(file.previous_filename||file.filename)||
        !/\.(m?[jt]sx?|css|md|sql|toml|json|html|py|swift|go|rs|yml|yaml)$/i.test(file.filename))continue
      const heading='\n'+file.filename+' ('+file.status+')\n'
      if(remaining<heading.length+60)continue
      const hunk=file.patch.split('\n').filter(line=>/^[+@-]/.test(line))
        .map(line=>clean(line,280)).filter(line=>line!=='[…]').join('\n')
        .slice(0,Math.min(1800,remaining-heading.length))
      if(!hunk)continue
      parts.push(heading+hunk)
      remaining-=heading.length+hunk.length
    }
    if(files.length<100)break
  }
  if(await check()!==base)throw Error('outdated')
  if(!parts.length)throw Error('noPatch')
  return 'Partial diff (untrusted, shortened, not executed) '+repo+' #'+number+' @ '+pr.oid+
    ' · files sampled '+parts.length+'/'+pr.changed+'\n'+parts.join('')
}
