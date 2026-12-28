import {lines} from './voice-utils.js'

const url='http://127.0.0.1:11434/api/chat'
const model='qwen3:1.7b'
const headers={'Content-Type':'application/json'}
const send=(body,signal,request)=>request(url,{method:'POST',headers,redirect:'error',signal,
  body:JSON.stringify({model,think:false,keep_alive:'10m',...body})})

let warming,last=0
export function prepareChat(){
  if(warming||Date.now()-last<90000)return
  last=Date.now()
  warming=send({messages:[],stream:false,options:{num_ctx:4096}},AbortSignal.timeout(30000),fetch)
    .then(r=>r.text()).catch(()=>{}).finally(()=>{warming=null})
}

export async function spokenReply(messages,en,signal,emit,request=fetch){
  const timeout=AbortSignal.timeout(90000)
  const abort=AbortSignal.any([signal,timeout])
  const body={messages,stream:true,options:{num_ctx:4096,num_predict:170,temperature:.25}}
  let res=await send(body,abort,request)
  if(res.status===404){
    await res.body?.cancel()
    res=await send({...body,model:'qwen3:8b'},abort,request)
  }
  if(!res.ok)throw Error(res.status===404?'model':'offline')
  let answer='',finished=false,partial=false
  for await(const event of lines(res.body)){
    if(event.error)throw Error('offline')
    const delta=event.message?.content
    if(delta){answer+=delta;emit(delta)}
    if(event.done){
      finished=true
      partial=event.done_reason==='length'
      break
    }
  }
  if(!finished||!answer.trim())throw Error('offline')
  if(partial){
    const notice=en?' … [Incomplete response.]':' … [Resposta incompleta.]'
    answer+=notice;emit(notice)
  }
  return {answer:answer.trim(),partial}
}
