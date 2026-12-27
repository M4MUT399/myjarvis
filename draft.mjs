import {execFile} from 'node:child_process'
import {target,blob,base,branch,candidate} from './pilot.mjs'

// Fixed repo and API operations. No executable, branch, path, credentials or payload from the browser.
export function github(path,data){
  return new Promise((resolve,reject)=>{
    const args=['api','--hostname','github.com','repos/'+target+'/'+path]
    if(data)args.push('--method','POST','--input','-')
    const child=execFile('gh',args,{timeout:30000,maxBuffer:4000000,
      env:{HOME:process.env.HOME,PATH:process.env.PATH,GH_PROMPT_DISABLED:'1',GH_HOST:'github.com'}},
      (error,out)=>{
        if(error)return reject(Error('github'))
        try{resolve(JSON.parse(out))}catch{reject(Error('github'))}
      })
    child.stdin.on('error',()=>{})
    child.stdin.end(data?JSON.stringify(data):'')
  })
}
export async function original(api=github){
  const res=await api('git/blobs/'+blob)
  if(res.encoding!=='base64'||res.sha!==blob)throw Error('source')
  const sql=Buffer.from(res.content,'base64').toString('utf8')
  candidate(sql)
  return sql
}

export async function publish(proposal,api=github){
  const main=async()=>{
    const head=await api('git/ref/heads/main')
    if(head.object?.sha!==base)throw Error('stale')
  }
  await main()
  const committed=await api('git/commits/'+base)
  const root=committed.tree.sha
  const tree=await api('git/trees/'+root+'?recursive=1')
  if(tree.truncated||!tree.tree?.length||tree.tree.some(t=>
    /^supabase\/migrations\/192(?:\D|$)/.test(t.path)||proposal.files.some(f=>f.path===t.path)))throw Error('path')
  const refs=await api('git/matching-refs/heads/'+branch)
  let commit=refs.find(x=>x.ref==='refs/heads/'+branch)?.object?.sha
  const content=await api('git/trees',{base_tree:root,tree:proposal.files.map(f=>({...f,mode:'100644',type:'blob'}))})
  if(!/^[a-f0-9]{40}$/.test(content.sha))throw Error('github')
  if(commit){
    const existing=await api('git/commits/'+commit)
    if(existing.tree.sha!==content.sha||existing.parents.length!==1||existing.parents[0].sha!==base)throw Error('branch')
  }else{
    const result=await api('git/commits',{message:proposal.title,tree:content.sha,parents:[base]})
    commit=result.sha
    if(!/^[a-f0-9]{40}$/.test(commit))throw Error('github')
    await main()
    await api('git/refs',{ref:'refs/heads/'+branch,sha:commit})
  }
  const prior=await api('pulls?state=all&head=M4MUT399:'+branch+'&base=main')
  await main()
  if((await api('git/ref/heads/'+branch)).object.sha!==commit)throw Error('branch')
  if(prior.length&&!prior.some(p=>p.state==='open'&&p.head.sha===commit))throw Error('closed')
  const pr=prior.find(p=>p.state==='open'&&p.head.sha===commit)||await api('pulls',{
    head:branch,base:'main',title:proposal.title,body:proposal.body,draft:true
  })
  if(!Number.isSafeInteger(pr.number)||pr.head.sha!==commit)throw Error('github')
  return 'https://github.com/'+target+'/pull/'+pr.number
}
