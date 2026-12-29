import {hint,leaked,repair,voiced,looping} from './voice-utils.js'
import {accessSync,constants,lstatSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {join} from 'node:path'

export const maxSamples=16000*40
export function speechEngine(dir){
  const model=join(dir,'ggml-small.bin')
  try{
    const info=lstatSync(model)
    if(!info.isFile()||info.size!==487601967)return null
    accessSync(model,constants.R_OK)
  }catch{return null}
  for(const root of ['/opt/homebrew','/usr/local']){
    for(const sub of ['bin','opt/whisper.cpp/bin','opt/whisper-cpp/bin']){
      const file=join(root,sub,'whisper-cli')
      try{accessSync(file,constants.X_OK);return {file,model}}catch{}
    }
  }
  return null
}

// Only raw mono 16 kHz signed little-endian PCM is accepted. No filenames from clients.
export function wave(pcm){
  if(pcm.length<8000||pcm.length>maxSamples*2||pcm.length%2)throw Error('audio')
  const h=Buffer.alloc(44)
  h.write('RIFF');h.writeUInt32LE(pcm.length+36,4);h.write('WAVEfmt ',8)
  h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22)
  h.writeUInt32LE(16000,24);h.writeUInt32LE(32000,28)
  h.writeUInt16LE(2,32);h.writeUInt16LE(16,34)
  h.write('data',36);h.writeUInt32LE(pcm.length,40)
  return Buffer.concat([h,pcm])
}
// Whisper marks sounds in brackets, such as [Música]. Nobody said those words.
export const spoken=out=>out.replace(/\[[^\]]*\]/g,' ').replace(/\s+/g,' ').trim()
export function recognize({file,model},pcm,en,signal,names){
  const input=wave(pcm)
  return new Promise((resolve,reject)=>{
    const args=['-m',model,'-l',en?'en':'pt','-nt','-np','-t','4','-of','/dev/null','--prompt',hint(en,names),'-f','-']
    const child=execFile(file,args,{timeout:90000,signal,maxBuffer:131072,
      env:{PATH:'/usr/bin:/bin',HOME:process.env.HOME,LANG:'en_US.UTF-8',TMPDIR:process.env.TMPDIR}},
      (err,out)=>{
        if(err)return reject(Error('transcription'))
        const text=spoken(out)
        if(!text||text.length>1500||/^(?:\[.*\]|\(.*\)|[.?!… ]+)$/.test(text))return reject(Error('empty'))
        resolve(text)
      })
    child.stdin.on('error',()=>{})
    child.stdin.end(input)
  })
}
export function voiceEndpoint(engine,transcribe=recognize,names=()=>[]){
  let occupied=false
  return async(req,res,send)=>{
    const tool=engine()
    if(!tool)return send({error:'setup'},503)
    if(occupied)return send({error:'busy'},429)
    if(req.headers['content-type']!=='application/octet-stream')return send({error:'audio'},415)
    const size=Number(req.headers['content-length'])
    if(!Number.isInteger(size)||size<8000||size>maxSamples*2||size%2)return send({error:'audio'},413)
    occupied=true
    const controller=new AbortController()
    const cancel=()=>controller.abort()
    res.once('close',cancel)
    const timer=setTimeout(()=>req.destroy(),12000)
    try{
      const parts=[]
      let n=0
      for await(const part of req){
        n+=part.length
        if(n>size)return send({error:'audio'},413)
        parts.push(part)
      }
      clearTimeout(timer)
      if(n!==size)return send({error:'audio'},400)
      const pcm=Buffer.concat(parts)
      // Whisper invents looping sentences from silence: never run it on one.
      if(!voiced(new Int16Array(new Uint8Array(pcm).buffer)))throw Error('empty')
      const en=req.headers['x-jarvis-language']==='en'
      const heard=await transcribe(tool,pcm,en,controller.signal,names()),text=en?heard:repair(heard)
      if(looping(text)||leaked(text))throw Error('empty')
      if(!controller.signal.aborted)send({text})
    }catch(e){
      if(!controller.signal.aborted)send({error:e.message==='empty'?'empty':'transcription'},422)
    }finally{
      occupied=false
      clearTimeout(timer)
      res.off('close',cancel)
    }
  }
}
