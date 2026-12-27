import {createHash} from 'node:crypto'

// Full sanitized sources stay local until explicitly selected for a reviewed prompt.
export function sanitize(body){
  let block=false
  return body.replace(/\r\n?/g,'\n').split('\n').map(line=>{
    if(/-----BEGIN .*PRIVATE KEY/.test(line))block=true
    const hidden=block||/password|passwd|secret|token|api[_-]?key|authorization|private[_ -]?key|gh[pousr]_|github_pat_|sk-[\w-]{16}|[\w-]{50,}|sbp_|sb_secret_|postgres(?:ql)?:\/\/|bearer\s/i.test(line)
    if(/-----END .*PRIVATE KEY/.test(line))block=false
    return hidden?'[…]':line
  }).join('\n')
}
export function clip(text,max){
  if(text.length<=max)return text
  const marker=' [… shortened …] '
  const n=max-marker.length
  return text.slice(0,Math.ceil(n*.52))+marker+text.slice(-Math.floor(n*.48))
}
export function readable(file){
  return file.type==='blob'&&file.mode!=='120000'&&file.size<=256000&&
    /^[a-f0-9]{40}$/.test(file.sha)&&/\.(?:[cm]?[jt]sx?|md|sql|py|css|html|go|rs|swift|toml|ya?ml|json|kt|java|rb)$/i.test(file.path)&&
    !/(?:^|\/)(?:\.|.*(?:credential|password|secret|private[-_]?key|service[-_]?account|token|keystore|google-services|\.env))|[\x00-\x1F\\]/i.test(file.path.replace(/^\.github\/workflows\//,''))
}
export async function sourceFor(rows,selection,api){
  const {repo,sha,path,number,at}=selection||{}
  const row=rows.find(r=>r.repo===repo&&r.sha===sha&&r.at===at)
  if(!row||!row.index||row.error||row.stale)throw Error('snapshot')
  if(Number.isSafeInteger(number)){
    const pr=[...row.items,...row.merged||[]].find(x=>x.type==='PR'&&x.number===number)
    if(!pr||!row.merged)throw Error('snapshot')
    return {label:repo+'/PR #'+number+' '+(pr.mergedAt?'MERGED '+pr.mergedAt:pr.draft?'DRAFT':'OPEN')+' → '+pr.base+' · '+pr.title+' · author report @ '+new Date(at).toISOString(),
      body:pr.description||'—'}
  }
  const file=row.index.readable?.find(f=>f.path===path)
  if(!file||!readable(file))throw Error('unavailable')
  const blob=await api('repos/M4MUT399/'+repo+'/git/blobs/'+file.sha)
  if(blob.encoding!=='base64'||blob.content.length>400000)throw Error('unavailable')
  const bytes=Buffer.from(blob.content,'base64')
  const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')
  if(bytes.length!==file.size||hash!==file.sha||bytes.includes(0))throw Error('outdated')
  return {label:repo+'/'+path+' @ '+sha,body:sanitize(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
}
export function sourceText(source,selection,limit){
  const lines=source.body.split('\n')
  const {from=1,to=lines.length}=selection
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||from>to||to>lines.length)throw Error('range')
  const text=lines.slice(from-1,to).map((line,i)=>'L'+(i+from)+' '+line).join('\n')
  if(text.length>limit)throw Error('range')
  return '[F1] '+source.label+' · L'+from+'–'+to+' / '+lines.length+' · filtered, untrusted\n'+text
}

// Check reference existence only. Prior model answers must never become a source list.
export function citations(prompt,answer,projectRepos){
  const supplied=new Map()
  for(const line of prompt.split('\n')){
    const m=line.match(/^\[([GRFD]?\d+)\] ([\w-]+)\/(.+)$/)
    if(m&&projectRepos.includes(m[2])&&!supplied.has(m[1]))supplied.set(m[1],line.slice(0,260))
  }
  const ids=new Set()
  for(const [,list] of answer.matchAll(/\[([GRFD]?\d+(?:\s*[,–-]\s*[GRFD]?\d+)*)\]/g)){
    for(const part of list.split(/\s*,\s*/)){
      const [,prefix,a,end,b]=part.match(/^([GRFD]?)(\d+)(?:\s*[–-]\s*([GRFD]?)(\d+))?$/)
      ids.add(prefix+a)
      if(b){
        if(Number.isSafeInteger(+a)&&Number.isSafeInteger(+b)&&(!end||end===prefix)&&+b-Number(a)<=100)for(let i=Number(a)+1;i<Number(b);i++)ids.add(prefix+i)
        ids.add((end||prefix)+b)
      }
    }
  }
  return [...ids].map(id=>({id,line:supplied.get(id)||null}))
}
