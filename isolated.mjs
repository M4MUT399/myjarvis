import {mkdtemp,access,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {candidate} from './pilot.mjs'

async function binaries(){
  for(const root of ['/opt/homebrew/opt','/usr/local/opt','/usr/lib/postgresql']){
    for(const version of ['17','16','18','15','14']){
      const dir=join(root,root.startsWith('/usr/lib/')?version:'postgresql@'+version,'bin')
      try{
        await Promise.all(['initdb','pg_ctl','psql'].map(name=>access(join(dir,name),1)))
        return dir
      }catch{}
    }
  }
  throw Error('postgres')
}

// Only a new local cluster, private Unix socket, no TCP, no inherited PG* or service credentials.
export async function isolated(source){
  const proposal=candidate(source)
  const bin=await binaries()
  const root=await mkdtemp('/tmp/myjarvis-pg-')
  const data=join(root,'db')
  function run(program,args,sql=''){
    return new Promise((resolve,reject)=>{
      const child=execFile(join(bin,program),args,{
        cwd:root,env:{HOME:root,LC_ALL:'C',PATH:bin+':/usr/bin:/bin'},
        timeout:45000,maxBuffer:262144
      },(err,out,stderr)=>{
        if(err)return reject(Error(stderr.includes('consumo parcial')?'partial':'fixture'))
        resolve(out.trim())
      })
      child.stdin.on('error',()=>{})
      child.stdin.end(sql)
    })
  }
  const control=(...args)=>run('pg_ctl',['-D',data,'-w','-t','25',...args])
  const query=sql=>run('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-h',root,'-p','5432','-U','postgres','-d','postgres'],sql)
  let started=false
  try{
    await run('initdb',['--no-sync','--no-locale','-E','UTF8','-U','postgres','-D',data,'--auth-local=trust','--auth-host=reject'])
    started=true
    await control('-l',join(root,'server.log'),'-o',"-c listen_addresses='' -c unix_socket_directories="+root+" -c unix_socket_permissions=0700 -c statement_timeout=10000",'start')
    await query('create role anon; create role authenticated; create role service_role;')
    // Synthetic fixture in an empty instance only. Never invoke a connected Supabase endpoint.
    await query(source)
    const [migration,test]=proposal.files
    const before=await query(test.content).then(()=>false,e=>e.message==='partial')
    if(!before)throw Error('baseline')
    await query(migration.content)
    await query(test.content)
    const permissions=await query("select has_function_privilege('service_role','public.consumir_limite_de_uso(text,text,integer,integer,integer)','execute'),has_function_privilege('anon','public.consumir_limite_de_uso(text,text,integer,integer,integer)','execute'),has_function_privilege('authenticated','public.consumir_limite_de_uso(text,text,integer,integer,integer)','execute');")
    if(permissions!=='t|f|f')throw Error('roles')
    const results=await Promise.allSettled(Array.from({length:8},()=>query(
      "set role service_role; select public.consumir_limite_de_uso('parallel','sample',1,100,3);")))
    const used=await query("select usados from interno.limite_de_uso where chave='parallel' and janela='dia';")
    if(used!=='3'||results.filter(r=>r.value==='ok').length!==3||results.filter(r=>r.value==='dia').length!==5)
      throw Error('parallel')
    return {baseline:true,regression:true,roles:true,accepted:3,refused:5}
  }finally{
    // Never remove a cluster if shutdown could not be confirmed.
    if(started)await control('-m','fast','stop').catch(()=>{throw Error('shutdown')})
    await rm(root,{recursive:true,force:true})
  }
}
