import {execFileSync,spawn} from 'node:child_process'
import {realpathSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {setTimeout as wait} from 'node:timers/promises'

const root=realpathSync(fileURLToPath(new URL('.',import.meta.url)))
const page='http://127.0.0.1:4310/homologacao'
const service='gui/'+process.getuid()+'/local.myjarvis.dashboard'
const run=(file,args)=>execFileSync(file,args,{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:8000}).trim()
function optional(file,args){
  try{return run(file,args)}catch{return ''}
}
function listener(){
  const list=optional('/usr/sbin/lsof',['-nP','-iTCP:4310','-sTCP:LISTEN','-Fp'])
  const pids=[...new Set([...list.matchAll(/^p([0-9]+)$/gm)].map(x=>Number(x[1])))]
  if(pids.length>1)throw Error('Mais de um processo na porta 4310. Nenhum foi encerrado.')
  return pids[0]
}
export function matchesServer({cmd,cwd,uid},directory,owner){
  if(owner!==uid)return false
  const entry=cmd.trim().match(/^(?:\S+\/)?node\s+(.+)$/)?.[1]
  return entry===join(directory,'server.mjs')||
    (cwd===directory&&['server.mjs','./server.mjs'].includes(entry))
}
function verifyServer(pid){
  const cmd=optional('/bin/ps',['-ww','-p',String(pid),'-o','command='])
  const uid=optional('/bin/ps',['-p',String(pid),'-o','uid='])
  const cwd=optional('/usr/sbin/lsof',['-a','-p',String(pid),'-d','cwd','-Fn']).split('\n').find(s=>s.startsWith('n'))?.slice(1)
  if(!matchesServer({cmd,cwd,uid},root,String(process.getuid())))throw Error('Não consegui confirmar que a porta 4310 pertence a este MyJarvis. Nenhum processo foi encerrado.')
}
async function request(path,data,timeout=3000){
  const r=await fetch(new URL(path,page),{signal:AbortSignal.timeout(timeout),redirect:'error',
    headers:{'X-Jarvis':'1',Origin:new URL(page).origin,'Content-Type':'application/json'},
    ...(data?{method:'POST',body:JSON.stringify(data)}:{})})
  if(!r.ok)throw Error('O servidor local não respondeu como esperado.')
  return r
}
async function ready(current=false){
  try{
    const r=await request('/homologacao')
    const html=await r.text()
    return r.headers.get('content-type')?.includes('text/html')&&html.includes('id="stagePilotPage"')&&
      (!current||html.includes('Revline · 1.6.0'))
  }catch{return false}
}
export async function idle(query=request){
  const data={project:'Revline',action:'history'}
  const queue=await (await query('/missions',data)).json()
  if(queue.total!==0)throw Error('Há missões em andamento. Abra o atalho quando terminarem.')
  const dashboard=await (await query('/')).text()
  if(!dashboard.includes('MyJarvis')||!dashboard.includes('id="diagnosis"'))throw Error('Versão do painel não identificada. O servidor foi preservado.')
  if(dashboard.includes('id="staging"')){
    const stage=await (await query('/staging',data)).json()
    if(stage.busy!==false)throw Error('Há uma homologação em andamento. Tente novamente quando terminar.')
  }
}
function openPage(){
  console.log('Central de Homologação · '+page)
  run('/usr/bin/open',[page])
}
async function main(){
  const setup=process.argv[2]==='--configurar'
  const dashboard=process.argv[2]==='--painel'
  async function finish(){
    if(setup){
      const id=listener()
      if(!id)throw Error('Não consegui identificar o painel local.')
      verifyServer(id)
      await idle()
      const {configure}=await import('./configurar.mjs')
      await configure(async (path,data,ms)=>(await request(path,data,ms)).json())
    }
    if(dashboard){
      const url=new URL('/',page).href
      console.log('MyJarvis · '+url)
      run('/usr/bin/open',[url])
    }else openPage()
  }
  if(process.platform!=='darwin')throw Error('Este atalho é para macOS.')
  process.chdir(root)
  const pid=listener()
  if(pid)verifyServer(pid)
  const running=await ready(setup||dashboard)
  if(running&&!setup)return finish()
  console.log('Verificando os arquivos e executando os testes antes de iniciar…')
  execFileSync(process.execPath,['--test','--test-isolation=none',...readdirSync(root).filter(f=>f.endsWith('.test.mjs')||f==='test.mjs')],{stdio:'inherit'})
  if(running)return finish()
  const job=optional('/bin/launchctl',['print',service])
  if(job&&!job.includes(join(root,'server.mjs')))throw Error('A inicialização automática aponta para outra pasta.')
  const jobPid=Number(job.match(/^\s*pid = (\d+)\s*$/m)?.[1])
  if(jobPid&&jobPid!==pid)throw Error('O MyJarvis está iniciando. Tente novamente em instantes.')
  if(pid){
    await idle()
    if(listener()!==pid)throw Error('O processo mudou. Tente abrir novamente.')
    verifyServer(pid)
    // Only stop a matching idle server started manually from this checkout.
    if(!jobPid){
      process.kill(pid,'SIGTERM')
      for(let i=0;i<40&&listener();i++)await wait(150)
      if(listener())throw Error('A porta 4310 continua ocupada. Não iniciei outra cópia.')
    }
  }
  let child
  if(job){
    run('/bin/launchctl',['kickstart',...(jobPid?['-k']:[]),service])
  }else{
    if(listener())throw Error('A porta 4310 está ocupada.')
    console.log('Mantenha esta janela aberta enquanto estiver usando o MyJarvis.')
    child=spawn(process.execPath,['server.mjs'],{stdio:'inherit'})
  }
  for(let i=0;i<60;i++){
    await wait(200)
    if(await ready(setup||dashboard))return finish()
    if(child&&child.exitCode!==null)break
  }
  throw Error('A página da Central não respondeu. Confira as mensagens acima.')
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(e=>{console.error('MyJarvis — '+e.message);process.exitCode=1})
}
