import {createInterface} from 'node:readline/promises'
import {homedir} from 'node:os'
import {mkdirSync,renameSync,writeFileSync} from 'node:fs'
import {Writable} from 'node:stream'
import {config} from './services.mjs'
import {projects} from './knowledge.mjs'
if(!process.stdin.isTTY)throw Error('Use o Terminal interativo do Mac.')
process.umask(0o077)
const dir=homedir()+'/.myjarvis'
mkdirSync(dir,{recursive:true,mode:0o700})
const settings=config(dir)
if(!settings)throw Error('Confira o conteúdo e a permissão 600 de ~/.myjarvis/services.json')
let muted=false
const output=new Writable({write(chunk,enc,cb){if(!muted)process.stdout.write(chunk);cb()}})
const rl=createInterface({input:process.stdin,output,terminal:true,historySize:0})
async function choose(label,options){
  console.log(label)
  options.forEach((item,i)=>console.log((i+1)+' · '+item))
  const answer=options[Number(await rl.question('Número > '))-1]
  if(!answer)throw Error('Opção inválida.')
  return answer
}
try{
  const project=await choose('Qual projeto?',Object.keys(projects))
  const key=await choose('Qual serviço?',['supabase','vercel'])
  settings[project]??={}
  const entry={}
  if(settings[project][key]){
    const action=await choose('Conexão existente',['Cancelar','Substituir','Remover'])
    if(action==='Cancelar')process.exit(0)
    if(action==='Remover')delete settings[project][key]
    else settings[project][key]=entry
  }else settings[project][key]=entry
  if(settings[project][key]){
    if(key==='supabase'){
      entry.repo=await choose('Repositório das migrações',projects[project])
      entry.ref=(await rl.question('Project Ref do Supabase > ')).trim()
      if(!/^[a-z]{20}$/.test(entry.ref))throw Error('Referência inválida.')
    }else{
      entry.projectId=(await rl.question('Project ID da Vercel (prj_…) > ')).trim()
      entry.teamId=(await rl.question('Team ID (team_… ou Enter para conta pessoal) > ')).trim()
      if(!/^prj_[A-Za-z0-9]+$/.test(entry.projectId)||entry.teamId&&!/^team_[A-Za-z0-9]+$/.test(entry.teamId))throw Error('ID inválido.')
    }
    console.log('Use um token de acesso com o menor escopo possível. Ele será salvo em ~/.myjarvis/services.json (texto local, modo 600).')
    console.log('Cole o token de '+key+' e pressione Enter. Entrada oculta. Ctrl+C cancela.')
    muted=true
    entry.token=(await rl.question('')).trim()
    muted=false
    if(!entry.token)throw Error('Token vazio.')
  }
  const file=dir+'/services.json'
  const tmp=file+'.'+process.pid
  writeFileSync(tmp,JSON.stringify(settings,null,2),{mode:0o600,flag:'wx'})
  renameSync(tmp,file)
  console.log('Configuração salva. No painel, abra Supabase · Vercel e clique em Consultar serviços.')
}finally{rl.close()}
