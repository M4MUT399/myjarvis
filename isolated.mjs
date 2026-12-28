import {mkdtemp,access,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {checkEdges} from './edge-check.mjs'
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
export async function isolated(source,{edges,binDir}={}){
  const proposal=candidate(source)
  const bin=binDir??await binaries()
  const root=await mkdtemp('/tmp/myjarvis-pg-')
  const data=join(root,'db')
  function run(program,args,sql=''){
    return new Promise((resolve,reject)=>{
      const child=execFile(join(bin,program),args,{
        cwd:root,env:{HOME:root,LC_ALL:'C',PATH:bin+':/usr/bin:/bin'},
        timeout:45000,maxBuffer:262144
      },(err,out,stderr)=>{
        if(err){
          const reason=stderr.includes('consumo parcial')?'partial':stderr.includes('192: confirme')?'guard':'fixture'
          return reject(Error(reason))
        }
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
    await control('-l',join(root,'server.log'),'-o',"-c listen_addresses='' -c unix_socket_directories="+root+" -c unix_socket_permissions=0700 -c statement_timeout=10000",'start').catch(async()=>{
      // A timeout may leave a running server. Preserve its directory unless shutdown is confirmed.
      started=await access(join(data,'postmaster.pid')).then(()=>true,()=>false)
      throw Error('startup')
    })
    started=true
    await query('create role anon; create role authenticated; create role service_role;')
    // Synthetic fixture in an empty instance only. Never invoke a connected Supabase endpoint.
    const [migration,test]=proposal.files
    const refused=()=>query(migration.content).then(()=>false,e=>e.message==='guard')
    if(edges&&!await refused())throw Error('guard')
    await query(source)
    const signature="public.consumir_limite_de_uso(text,text,integer,integer,integer)"
    const definition=()=>query("select pg_get_functiondef(oid),proacl from pg_proc where oid='"+signature+"'::regprocedure;")
    const prior=edges?await definition():null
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
    const outcome={baseline:true,regression:true,roles:true,accepted:3,refused:5}
    if(!edges)return outcome
    if(!await refused())throw Error('guard')
    const minutes=await query("select sum(usados) from interno.limite_de_uso where chave='parallel' and janela='minuto';")
    if(minutes!=='3')throw Error('parallel')
    const services=await checkEdges(edges,query)
    // Rehearse restoring only the previous function. No table drops or history edits.
    const counters=()=>query('select row_to_json(l) from interno.limite_de_uso l order by chave,recurso,janela,inicio;')
    const rows=await counters()
    const old=source.split('\n').slice(77,141).join('\n')
    await query('begin;\n'+old+'\ncommit;').catch(()=>{throw Error('rollback')})
    if(await definition()!==prior||await counters()!==rows)throw Error('rollback')
    await query(migration.content)
    await query(test.content)
    if(await counters()!==rows)throw Error('rollback')
    return {...outcome,...services,guard:true,rollback:true,reapply:true}
  }finally{
    // Never remove a cluster if shutdown could not be confirmed.
    if(started)await control('-m','fast','stop').catch(()=>{throw Error('shutdown')})
    await rm(root,{recursive:true,force:true})
  }
}
