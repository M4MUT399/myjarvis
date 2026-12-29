import {readdirSync,realpathSync,statSync,lstatSync,existsSync,mkdirSync,readFileSync,writeFileSync,copyFileSync} from 'node:fs'
import {opendir} from 'node:fs/promises'
import {join,relative,basename,extname,dirname,sep,isAbsolute} from 'node:path'
import {homedir} from 'node:os'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {simple} from './voice-utils.js'

// Files Jarvis may see: the usual folders and the local clones. It writes only in
// ~/Jarvis, and what it replaces is copied first. Nothing here deletes.
const exec=promisify(execFile)
const plain=text=>Object.assign(Error(text),{plain:true})
const hidden=/(?:^|\/)(?:\.[^/]*|node_modules|Library)(?:\/|$)/
const secret=/(?:^|[\/._ -])(?:env|credentials?|credenciais|secrets?|segredos?|senhas?|passwords?|tokens?|id_rsa|id_ed25519|apikeys?|keychain)(?:[\/._ -]|$)|\.(?:pem|key|p8|p12|pfx|kdbx|keystore|jks|mobileprovision)$/i
const written=new Set(['.md','.txt','.csv','.json','.html','.css','.js','.mjs','.ts','.tsx','.jsx','.py','.sql','.yml','.yaml','.svg'])
export const safeName=path=>!hidden.test('/'+path)&&!secret.test(path)

export function createFiles({home=homedir(),clones=()=>[],desk=join(homedir(),'Jarvis'),run=exec,now=()=>new Date(),open=opendir,patience=2500}={}){
  const roots=()=>[...['Documents','Downloads','Desktop'].map(n=>({name:{Documents:'Documentos',Downloads:'Downloads',Desktop:'Mesa'}[n],dir:join(home,n)})),
    {name:'Jarvis',dir:desk},...clones().map(c=>({name:c.repo,dir:c.dir}))].filter(r=>existsSync(r.dir))
  const inside=(dir,file)=>{const r=relative(dir,file);return !!r&&!r.startsWith('..'+sep)&&r!=='..'&&!isAbsolute(r)}
  // The real path decides, so a link cannot lead out of the allowed folders.
  function allowed(path){
    let file
    const full=path.startsWith('~/')?join(home,path.slice(2)):isAbsolute(path)?path:null
    const tries=full?[full]:roots().flatMap(r=>[join(r.dir,path),...(simple(path.split('/')[0])===simple(r.name)?[join(r.dir,...path.split('/').slice(1))]:[])])
    const found=tries.find(existsSync)
    if(!found)throw plain('não achei esse arquivo')
    try{file=realpathSync(found)}catch(e){throw plain(e.code==='EPERM'?'o macOS não liberou essa pasta':'não achei esse arquivo')}
    const root=roots().find(r=>{const real=realpathSync(r.dir);return file===real||inside(real,file)})
    if(!root||!safeName(relative(realpathSync(root.dir),file)))throw plain('esse arquivo fica fora do meu alcance')
    return {file,root}
  }
  const denied=e=>e.code==='EPERM'||e.code==='EACCES'?plain('o macOS não liberou essa pasta para o Jarvis. Ligue o Node em Ajustes, Privacidade e Segurança, Arquivos e Pastas'):e
  // The first time a folder is opened, macOS holds the call until the person
  // answers its permission window. A synchronous read would freeze the whole
  // server meanwhile, so an asynchronous one asks first, one folder at a time.
  let asking=null
  async function reachable(dir){
    if(asking)return 'waiting'
    const probe=asking=open(dir).then(d=>d.close()).then(()=>'yes',e=>e.code==='EPERM'||e.code==='EACCES'?'no':'yes').finally(()=>{asking=null})
    let timer
    const late=new Promise(r=>{timer=setTimeout(r,patience,'waiting')})
    try{return await Promise.race([probe,late])}finally{clearTimeout(timer)}
  }
  async function enter(root){
    const state=await reachable(root.dir)
    if(state==='waiting')throw plain('o macOS está pedindo permissão para abrir uma pasta. Responda à janela na tela do Mac e peça de novo')
    if(state==='no')throw denied({code:'EPERM'})
  }
  async function list(path){
    if(!path)return roots().map(r=>({name:r.name,path:r.dir,folder:true}))
    const {file,root}=allowed(path)
    await enter(root)
    try{
      return readdirSync(file,{withFileTypes:true}).filter(d=>safeName(d.name)).map(d=>{
        const s=lstatSync(join(file,d.name))
        return {name:d.name,folder:d.isDirectory(),bytes:s.size,changed:s.mtime.toISOString().slice(0,16)}
      }).sort((a,b)=>b.changed.localeCompare(a.changed)).slice(0,80)
    }catch(e){throw denied(e)}
  }
  async function search(query,root){
    const words=simple(query).split(' ').filter(Boolean),out=[]
    let seen=0,refused=false
    if(!words.length)throw plain('faltou o nome')
    const places=[]
    if(root){const a=allowed(root);await enter(a.root);places.push(a.file)}
    else for(const r of roots())if(await reachable(r.dir)==='yes')places.push(r.dir);else refused=true
    const walk=(dir,depth)=>{
      let items
      try{items=readdirSync(dir,{withFileTypes:true})}catch{refused=true;return}
      for(const d of items){
        if(++seen>60000)return
        if(!safeName(d.name))continue
        const file=join(dir,d.name),key=simple(d.name)
        if(words.every(w=>key.includes(w)))try{out.push({path:file,folder:d.isDirectory(),changed:lstatSync(file).mtime.toISOString().slice(0,16)})}catch{}
        if(d.isDirectory()&&depth<6)walk(file,depth+1)
      }
    }
    for(const dir of places)walk(dir,0)
    return {found:out.sort((a,b)=>b.changed.localeCompare(a.changed)).slice(0,30),partial:seen>60000||refused}
  }
  async function read(path){
    const {file,root}=allowed(path)
    await enter(root)
    let s
    try{s=statSync(file)}catch(e){throw denied(e)}
    if(!s.isFile())throw plain('isso é uma pasta')
    if(s.size>20000000)throw plain('o arquivo passa de 20 MB')
    const kind=extname(file).toLowerCase()
    try{
      if(kind==='.pdf')return {file,kind:'pdf',data:readFileSync(file).toString('base64')}
      const image={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'}[kind]
      if(image)return {file,kind:'image',type:image,data:readFileSync(file).toString('base64')}
      if(['.docx','.doc','.rtf','.odt','.pages'].includes(kind)){
        const {stdout}=await run('/usr/bin/textutil',['-convert','txt','-stdout','--',file],{timeout:20000,maxBuffer:20000000})
        return {file,kind:'text',text:stdout}
      }
      const raw=readFileSync(file)
      if(raw.subarray(0,4000).includes(0))throw plain('não sei ler esse tipo de arquivo')
      return {file,kind:'text',text:raw.toString('utf8')}
    }catch(e){throw denied(e)}
  }
  function place(name){
    const parts=name.split('/').map(p=>p.normalize('NFC').replace(/[^\p{L}\p{N} ._()-]/gu,'').trim()).filter(p=>p&&!/^\.+$/.test(p))
    if(!parts.length||parts.length>5)throw plain('nome de arquivo inválido')
    if(!extname(parts.at(-1)))parts[parts.length-1]+='.md'
    if(!written.has(extname(parts.at(-1)).toLowerCase())||!safeName(parts.join('/')))throw plain('não crio esse tipo de arquivo')
    mkdirSync(desk,{recursive:true,mode:0o700})
    const file=join(desk,...parts)
    // Every existing step must be a real folder inside ~/Jarvis.
    for(let d=dirname(file);inside(desk,d);d=dirname(d))if(existsSync(d)&&!inside(realpathSync(desk),realpathSync(d)))throw plain('essa pasta aponta para fora')
    if(existsSync(file)&&lstatSync(file).isSymbolicLink())throw plain('esse arquivo aponta para fora')
    return file
  }
  function create(name,text){
    const file=place(name)
    mkdirSync(dirname(file),{recursive:true,mode:0o700})
    try{writeFileSync(file,text,{flag:'wx',mode:0o600})}catch(e){throw e.code==='EEXIST'?plain('já existe um arquivo com esse nome'):e}
    if(readFileSync(file,'utf8')!==text)throw plain('o arquivo não foi gravado por inteiro')
    return file
  }
  // A document Edson attached in the panel. Its bytes are kept as they came.
  function receive(name,data){
    const clean=basename(name).normalize('NFC').replace(/[^\p{L}\p{N} ._()-]/gu,'').trim().slice(-120),kind=extname(clean).toLowerCase()
    if(!/^\.(?:pdf|png|jpe?g|webp|gif|docx?|rtf|odt|txt|md|csv|json)$/.test(kind)||!safeName(clean))throw plain('não leio esse tipo de arquivo')
    if(!data.length)throw plain('o arquivo está vazio')
    const folder=dirname(place('Recebidos/x.txt'))
    mkdirSync(folder,{recursive:true,mode:0o700})
    for(let n=0;n<1000;n++){
      const file=join(folder,n?clean.slice(0,-kind.length)+' ('+n+')'+kind:clean)
      try{writeFileSync(file,data,{flag:'wx',mode:0o600});return file}catch(e){if(e.code!=='EEXIST')throw e}
    }
    throw plain('há cópias demais desse arquivo')
  }
  function update(name,text){
    const given=name.startsWith('~/')?join(home,name.slice(2)):name
    const file=place(isAbsolute(given)?(inside(desk,given)?relative(desk,given):'../'):given)
    if(!existsSync(file))throw plain('esse arquivo não existe em Jarvis')
    const copies=join(desk,'.versoes')
    mkdirSync(copies,{recursive:true,mode:0o700})
    const copy=join(copies,now().toISOString().replace(/[:.]/g,'-')+' '+basename(file))
    copyFileSync(file,copy)
    writeFileSync(file,text,{mode:0o600})
    return {file,copy}
  }
  return {list,search,read,create,update,receive,desk}
}
