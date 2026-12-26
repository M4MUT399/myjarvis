// Run with the same Node, gh and PATH used by the interactive dashboard.
import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,existsSync,unlinkSync} from 'node:fs'
import {homedir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

if(process.platform!=='darwin')throw Error('macOS only')
const label='local.myjarvis.dashboard'
const domain='gui/'+process.getuid()
const folder=join(homedir(),'Library/LaunchAgents')
const path=join(folder,label+'.plist')
const log=join(homedir(),'.myjarvis')
const launch=(...args)=>execFileSync('/bin/launchctl',args,{stdio:'pipe'})
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const server=fileURLToPath(new URL('./server.mjs',import.meta.url))
const mode=process.argv[2]
if(!['install','remove','restart'].includes(mode))throw Error('node login.mjs install | remove | restart')
if(mode==='restart'){
  launch('kickstart','-k',domain+'/'+label)
}else{
  if(existsSync(path)){
    let loaded=false
    try{launch('print',domain+'/'+label);loaded=true}catch{}
    if(loaded)launch('bootout',domain+'/'+label)
  }
  if(mode==='remove'){
    if(existsSync(path))unlinkSync(path)
  }else{
    mkdirSync(folder,{recursive:true})
    mkdirSync(log,{recursive:true,mode:0o700})
    const plist=`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>${xml(server)}</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(process.env.PATH)}</string></dict>
<key>RunAtLoad</key><true/>
<key>StandardErrorPath</key><string>${xml(log)}/startup.log</string>
</dict></plist>`
    writeFileSync(path,plist,{mode:0o600})
    execFileSync('/usr/bin/plutil',['-lint',path])
    launch('bootstrap',domain,path)
  }
}
console.log(mode==='remove'?'Inicialização removida':'MyJarvis · http://127.0.0.1:4310')
