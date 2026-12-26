import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const run = promisify(execFile)
const html = readFileSync(new URL('./index.html',import.meta.url))
const projects = {
  Revline:['revline','revline-legal'],
  Goxl:['go-xl'],
  'My Harborly':['harborly'],
  '2MT':['2mt-commerce','2mt-sistema','2mt-atendimento','2mt']
}

async function status(repo){
  try {
    const {stdout}=await run('gh',['api','--method','GET','repos/M4MUT399/'+repo],
      {timeout:12000,env:{...process.env,GH_HOST:'github.com'}})
    const data=JSON.parse(stdout)
    return {repo,pushed:data.pushed_at,open:data.open_issues_count}
  } catch {return {repo,error:true}}
}

createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
  const send=(value,code=200)=>{
    res.writeHead(code,{'Content-Type':'application/json'})
    res.end(JSON.stringify(value))
  }
  if(req.headers.host!=='127.0.0.1:4310'||req.method!=='GET'||
    ![undefined,'none','same-origin'].includes(req.headers['sec-fetch-site'])) return send({},403)
  if(req.url==='/'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
    return res.end(html)
  }
  if(req.url==='/projects')return send(projects)
  if(req.url==='/sync' && req.headers['x-jarvis']==='1'){
    return send(await Promise.all(Object.values(projects).flat().map(status)))
  }
  send({},404)
}).listen(4310,'127.0.0.1',()=>console.log('MyJarvis → http://127.0.0.1:4310'))
