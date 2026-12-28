import {spawn} from 'node:child_process'
import {accessSync,constants,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'

export const voices=['pm_alex','pf_dora','pm_santa']
// The optional natural voices, each with the quick voice that covers for it.
export const naturalVoices={cb_masculina:'pm_alex',cb_feminina:'pf_dora'}
export const fastVoices={st_masculina:'pm_alex',st_feminina:'pf_dora'}
export function fastEngine(dir){
  const python=join(dir,'voice-lab','env','bin','python'),root=join(dir,'voice-lab','supertonic-3')
  try{
    accessSync(python,constants.X_OK)
    for(const [name,size] of [['vector_estimator.onnx',256534781],['vocoder.onnx',101424195],['text_encoder.onnx',36416150],['duration_predictor.onnx',3700147]]){
      const info=lstatSync(join(root,'onnx',name))
      if(!info.isFile()||info.size!==size)return null
    }
    return {python,dir}
  }catch{return null}
}
export function naturalEngine(dir){
  const python=join(dir,'voice-lab','env','bin','python'),root=join(dir,'voice-lab','chatterbox-rapida')
  try{
    accessSync(python,constants.X_OK)
    for(const [name,size] of [['model.safetensors',963769524],['masculina.safetensors',75276],['feminina.safetensors',75276]]){
      const info=lstatSync(join(root,name))
      if(!info.isFile()||info.size!==size)return null
    }
    return {python,dir}
  }catch{return null}
}
export function neuralEngine(dir){
  const python=join(dir,'voice-env','bin','python')
  try{
    accessSync(python,constants.X_OK)
    for(const [name,size] of [['ggml-base.bin',147951465],['kokoro-v1.0.onnx',325505369],['voices-v1.0.bin',28214398]]){
      const info=lstatSync(join(dir,name))
      if(!info.isFile()||info.size!==size)return null
    }
    return {python,dir}
  }catch{return null}
}

// A single serialized local worker shares the two models across turns.
export function neuralWorker(config,script='./speech.py',rest=600000){
  let child,timer,active
  const queue=[]
  function stop(){
    clearTimeout(timer)
    const old=child
    child=null
    old?.kill()
    active?.reject(Error('transcription'))
    active=null
    for(const item of queue.splice(0))item.reject(Error('busy'))
  }
  function idle(){
    clearTimeout(timer)
    timer=setTimeout(stop,rest)
    timer.unref()
  }
  function start(){
    if(child)return
    const {python,dir}=config()
    const file=fileURLToPath(new URL(script,import.meta.url))
    const p=child=spawn(python,['-I','-u',file,dir],{stdio:['pipe','pipe','ignore'],
      env:{HOME:process.env.HOME,PATH:'/usr/bin:/bin',TMPDIR:process.env.TMPDIR,LANG:'en_US.UTF-8',OPENBLAS_NUM_THREADS:'1'}})
    const died=()=>{if(p===child)stop()}
    p.once('error',died)
    p.once('close',died)
    p.stdin.on('error',died)
    createInterface({input:p.stdout}).on('line',line=>{
      if(child!==p||!active)return
      let result
      try{result=JSON.parse(line)}catch{return stop()}
      if(result.error)active.reject(Error('transcription'))
      else active.resolve(result)
      active=null
      next()
    })
    idle()
  }
  function next(){
    if(active)return
    clearTimeout(timer)
    while(queue.length){
      const item=queue.shift()
      if(item.signal?.aborted){item.reject(Error('cancel'));continue}
      active=item
      timer=setTimeout(stop,60000)
      child.stdin.write(JSON.stringify(item.request)+'\n')
      return
    }
    idle()
  }
  function run(request,signal){
    return new Promise((resolve,reject)=>{
      if(queue.length>=4||signal?.aborted)return reject(Error('busy'))
      start()
      queue.push({request,signal,resolve,reject})
      next()
    })
  }
  return {start,stop,run}
}
