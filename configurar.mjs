import {DatabaseSync,backup} from 'node:sqlite'
import {linkSync,lstatSync,mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {projects} from './knowledge.mjs'
import {config} from './services.mjs'

function verifyFile(file){
  const info=lstatSync(file)
  if(!info.isFile()||info.uid!==process.getuid()||info.size===0)throw Error('file')
  const db=new DatabaseSync(file,{readOnly:true})
  try{
    if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok'||
       !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='turns'").get())throw Error('sqlite')
  }finally{db.close()}
}
export async function checkBackup(dir){
  const file=join(dir,'chat.sqlite')
  const dest=join(dir,'backup-'+new Date().toISOString().slice(0,10)+'.sqlite')
  verifyFile(file)
  try{verifyFile(dest);return}catch(e){if(e.code!=='ENOENT')throw e}
  const db=new DatabaseSync(file,{readOnly:true})
  const folder=mkdtempSync(join(dir,'.setup-'))
  const tmp=join(folder,'copy.sqlite')
  try{
    await backup(db,tmp)
    verifyFile(tmp)
    try{linkSync(tmp,dest)}catch(e){if(e.code!=='EEXIST')throw e}
    verifyFile(dest)
  }finally{
    db.close()
    try{unlinkSync(tmp)}catch{}
    try{rmdirSync(folder)}catch{}
  }
}

async function startLocal(api){
  // Only for this Terminal session. Never install a login item or download models.
  const env={OLLAMA_HOST:'127.0.0.1:11434',OLLAMA_NO_CLOUD:'1'}
  for(const name of ['HOME','USER','PATH','TMPDIR','LANG','OLLAMA_MODELS']){
    if(process.env[name])env[name]=process.env[name]
  }
  const child=spawn('ollama',['serve'],{stdio:'ignore',env})
  let failed=false
  child.on('error',()=>{failed=true})
  for(let i=0;i<10&&!failed&&child.exitCode===null;i++){
    await wait(650)
    const health=await api('/health',null,6000)
    if(Array.isArray(health.models)){
      console.log('Ollama local disponível. Deixe o Terminal aberto.')
      return health
    }
  }
  return {}
}

export async function diagnose(api,dir,{start=startLocal,copy=checkBackup,log=console.log}={}){
  const lines=[]
  const add=(state,label)=>{const line=state+' · '+label;lines.push(line);log(line)}
  const check=(ok,label,fix)=>add(ok?'OK':'PENDENTE',ok?label:label+' — '+fix)
  try{await copy(dir);add('OK','SQLite e cópia do dia verificados')}
  catch{
    add('PENDENTE','Confira chat.sqlite e o backup na pasta ~/.myjarvis antes de sincronizar.')
    return lines
  }
  let health,agents
  try{
    health=await api('/health',null,6000)
    if(health.models===null)health=await start(api)
  }catch{}
  try{agents=await api('/agents',null,30000)}catch{}
  check(agents?.qwen?.state==='ready','Qwen3 8B',Array.isArray(health?.models)?'ollama pull qwen3:8b':'abra o Ollama e tente de novo')
  const embed=Array.isArray(health?.models)&&health.models.includes('nomic-embed-text:latest')
  if(!embed)add('OPCIONAL','Busca semântica — confira ollama list e nomic-embed-text')
  else add('OK','Modelo de busca semântica instalado')
  for(const [id,label,login] of [['codex','Codex','codex login'],['claude','Claude Code','claude auth login']]){
    const state=agents?.[id]?.state
    check(state==='ready',label+' · sessão',state==='login'?login:'confira '+id+' --version e o PATH do painel')
  }
  const settings=config(dir)
  if(!settings)add('PENDENTE','Confira formato e permissões de ~/.myjarvis/services.json')
  else for(const key of ['supabase','vercel']){
    const count=Object.keys(projects).filter(p=>settings[p]?.[key]?.token).length
    add('OPCIONAL',(key==='supabase'?'Supabase':'Vercel')+' · '+count+' de 4 projetos com token salvo, acesso não testado')
  }
  log('Atualizando os quatro projetos pelo GitHub…')
  let rows
  try{rows=await api('/sync',null,240000)}catch{}
  for(const [name,repos] of Object.entries(projects)){
    const fresh=repos.map(repo=>Array.isArray(rows)&&rows.find(r=>r?.repo===repo))
      .filter(r=>r&&!r.error&&!r.stale&&(r.sha||r.empty))
    const partial=fresh.some(r=>r.truncated||r.partial)
    const label=name+' · '+fresh.length+'/'+repos.length+' repositórios atualizados'
    check(fresh.length===repos.length&&!partial,label,fresh.length<repos.length?'confira gh auth status e o acesso ao projeto':'índice parcial, confira as fontes')
  }
  log('Conferindo o PR #147 e testando em PostgreSQL descartável…')
  try{
    const data={project:'Revline'}
    const before=await api('/staging',{...data,action:'history'},5000)
    if(before.busy!==false||!Array.isArray(before.history)){
      add('PENDENTE','Central ocupada ou indisponível. Aguarde e consulte o histórico.')
      return lines
    }
    // The server checks pinned commits and file hashes before running the isolated suite.
    const result=await api('/staging',{...data,action:'run'},240000)
    const last=result.history?.[0]
    const fresh=Number.isSafeInteger(last?.id)&&last.id>(before.history[0]?.id??0)
    if(fresh&&result.pr?.ready&&result.pr.head===last.head&&result.pr.base===last.base&&
      last.suite===1&&last.result?.ok===true)add('OK','Revline #147 · homologação isolada com provedores simulados')
    else if(fresh&&last.result?.reason==='postgres')add('PENDENTE','PostgreSQL local — brew install postgresql@17')
    else add('PENDENTE','PR #147 sem nova aprovação local. Confira o estado do PR e o histórico na Central.')
  }catch{add('PENDENTE','Consulte o histórico da Central e confira gh auth status antes de repetir.')}
  return lines
}

export async function configure(api){
  const dir=join(homedir(),'.myjarvis')
  const lines=await diagnose(api,dir)
  const pending=lines.filter(l=>l.startsWith('PENDENTE')).length
  const summary=pending?'Pendências para conferir · '+pending:'Verificações principais concluídas'
  const name='configuracao-'+Date.now()+'.txt'
  writeFileSync(join(dir,name),['MyJarvis · '+new Date().toISOString(),summary,'',...lines,
    '','Painel http://127.0.0.1:4310/','Central http://127.0.0.1:4310/homologacao',''].join('\n'),{flag:'wx',mode:0o600})
  console.log('\n'+summary+'\nRelatório salvo em ~/.myjarvis/'+name)
}
