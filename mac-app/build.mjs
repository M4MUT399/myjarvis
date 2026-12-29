import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {app} from '../desktop.mjs'

// node mac-app/build.mjs
// macOS ties the two permissions to this exact build. So nothing is replaced
// unless the source changed: a new build has to be turned on again in Settings.
const source=fileURLToPath(new URL('./main.swift',import.meta.url))
const plist=`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.myjarvis.mac</string>
<key>CFBundleName</key><string>Controle do Jarvis</string>
<key>CFBundleExecutable</key><string>controle</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSUIElement</key><true/>
</dict></plist>
`
const hash=createHash('sha256').update(readFileSync(source)).update(plist).digest('hex')
const mark=join(app,'Contents/Resources/source.sha256')
if(existsSync(mark)&&readFileSync(mark,'utf8')===hash)console.log('Sem mudanças: '+app)
else{
  const dir=mkdtempSync(join(tmpdir(),'jarvis-build-')),made=join(dir,'app.app')
  try{
    for(const part of ['MacOS','Resources'])mkdirSync(join(made,'Contents',part),{recursive:true})
    writeFileSync(join(made,'Contents/Info.plist'),plist)
    writeFileSync(join(made,'Contents/Resources/source.sha256'),hash)
    execFileSync('/usr/bin/xcrun',['swiftc','-O','-swift-version','5','-o',join(made,'Contents/MacOS/controle'),source],{stdio:'inherit'})
    execFileSync('/usr/bin/codesign',['--force','--sign','-','--options','runtime',made],{stdio:'inherit'})
    mkdirSync(dirname(app),{recursive:true})
    rmSync(app,{recursive:true,force:true})
    renameSync(made,app)
    console.log('Instalado: '+app+'\nLigue-o em Ajustes, Privacidade e Segurança: Acessibilidade e Gravação de Tela.')
  }finally{rmSync(dir,{recursive:true,force:true})}
}
