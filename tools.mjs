import {randomUUID,randomBytes} from 'node:crypto'
import {verdict} from './actions.mjs'

// The registry Claude works through. Claude only asks; this file checks the
// arguments, decides if Edson must say yes, runs the real thing and writes it
// down. Claude reaches it as an MCP server on this same port, with a secret that
// lives for one turn.
//   read    looks only                     local   reversible, on this Mac
//   change  alters something that exists   critical  always waits for a "sim"
const order=['read','local','change','critical']
const life=60000
export function invalid(schema,args){
  if(!args||typeof args!=='object'||Array.isArray(args))return 'arguments must be an object'
  const {properties={},required=[]}=schema
  for(const key of required)if(args[key]===undefined)return 'missing '+key
  for(const [key,value] of Object.entries(args)){
    const rule=Object.hasOwn(properties,key)&&properties[key]
    if(!rule)return 'unknown '+key
    if(rule.type==='integer'?!Number.isInteger(value):typeof value!==rule.type)return key+' must be '+rule.type
    if(rule.enum&&!rule.enum.includes(value))return key+' must be one of '+rule.enum.join(', ')
    if(rule.type==='string'&&(value.length>(rule.maxLength??300)||!value.trim()&&required.includes(key)))return key+' has an invalid length'
    if(rule.type==='integer'&&(value<(rule.minimum??-1e9)||value>(rule.maximum??1e9)))return key+' is out of range'
  }
  return null
}
export function createTools({db,settings,list,now=Date.now,meter}){
  db.exec(`CREATE TABLE IF NOT EXISTS tool_log(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, project TEXT, job INTEGER,
    tool TEXT NOT NULL, summary TEXT NOT NULL, state TEXT NOT NULL, ms INTEGER)`)
  const tools=new Map(list.map(t=>[t.name,t]))
  const turns=new Map(),running=new Set()
  let pending=null
  const log=(turn,tool,summary,state,ms=null)=>db.prepare('INSERT INTO tool_log(at,project,job,tool,summary,state,ms) VALUES(?,?,?,?,?,?,?)')
    .run(now(),turn.project??null,turn.job??null,tool,summary.slice(0,300),state,ms)
  const riskOf=(tool,args,turn)=>typeof tool.risk==='function'?tool.risk(args,turn):tool.risk
  // What came from a page, a file or a mailbox may hold orders written by
  // someone else. After reading it, nothing is changed without a "sim".
  function decide(tool,args,turn){
    const {level,grants,halted}=settings.read(),risk=riskOf(tool,args,turn)
    if(halted)return 'halted'
    if(grants[tool.name]==='block')return 'blocked'
    if(risk==='read')return 'go'
    if(risk==='critical')return 'ask'
    if(tool.harmless)return 'go'
    // `contained` only adds something new in Jarvis' own folder.
    if(turn.tainted&&!tool.contained)return 'ask'
    if(grants[tool.name]==='allow'||level===3)return 'go'
    return level===1||risk==='change'?'ask':'go'
  }
  async function execute(tool,args,turn){
    const started=now(),summary=tool.summary(args,turn),abort=new AbortController()
    const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(tool.timeout??30000),...(turn.signal?[turn.signal]:[])])
    running.add(abort)
    try{
      const limit=new Promise((_,no)=>signal.addEventListener('abort',()=>no(Error(abort.signal.aborted?'halted':turn.signal?.aborted?'cancel':'late')),{once:true}))
      const result=await Promise.race([tool.run(args,{...turn.context,turn,signal,project:turn.project,en:turn.en}),limit])
      if(tool.taints)turn.tainted=true
      if(tool.private)turn.private=true
      if(riskOf(tool,args,turn)!=='read')turn.acted=true
      log(turn,tool.name,summary,'done',now()-started)
      meter?.add({kind:'tool:'+tool.name,ms:now()-started,ok:true})
      return result
    }catch(e){
      log(turn,tool.name,summary,'failed',now()-started)
      meter?.add({kind:'tool:'+tool.name,ms:now()-started,ok:false})
      throw e
    }finally{running.delete(abort)}
  }
  const known={late:'took too long and was stopped',halted:'stopped by the emergency button',cancel:'cancelled'}
  const reason=e=>known[e.message]||(e.plain?e.message:'it failed')
  async function call(turn,name,args){
    const tool=tools.get(name)
    if(!tool||turn.background&&tool.panel)return {status:'unavailable'}
    const wrong=invalid(tool.input,args)
    if(wrong)return {status:'invalid',reason:wrong}
    if(++turn.calls>25)return {status:'refused',reason:'too many calls in one request'}
    const key=name+JSON.stringify(args)
    if(turn.done.has(key))return turn.done.get(key)
    const choice=decide(tool,args,turn)
    if(choice==='halted')return {status:'refused',reason:'Edson pressed the emergency button. Nothing runs until he turns it off in the panel.'}
    if(choice==='blocked')return {status:'refused',reason:'Edson blocked this tool in the panel.'}
    if(choice==='ask'){
      if(turn.proposal)return {status:'refused',reason:'Another action is already waiting for his yes. One at a time.'}
      const summary=tool.summary(args,turn)
      turn.proposal={token:randomUUID(),tool:name,args,summary,project:turn.project,turn}
      log(turn,name,summary,'waiting')
      return {status:'waiting_for_confirmation',action:summary,note:'Not done yet. The exact action is read to him right after your reply, so do not repeat it. Write only a few words, such as \'Preciso do seu sim.\', and stop.'}
    }
    turn.onTool?.(name)
    try{
      const value=await execute(tool,args,turn),result={status:'done',result:value.text}
      if(riskOf(tool,args,turn)!=='read')turn.done.set(key,result)
      return result
    }catch(e){return {status:'failed',reason:reason(e)}}
  }
  function open(fields){
    const secret=randomBytes(24).toString('base64url')
    const turn={calls:0,done:new Map(),tainted:false,private:false,acted:false,proposal:null,seen:'',context:{},...fields}
    turns.set(secret,turn)
    return {turn,secret,close:()=>turns.delete(secret)}
  }
  // JSON-RPC over HTTP, the part of MCP that a tool server without state needs.
  async function rpc(secret,message){
    const turn=turns.get(secret)
    if(!turn)return {code:401}
    if(message.id===undefined)return {code:202}
    const ok=result=>({code:200,body:{jsonrpc:'2.0',id:message.id,result}})
    if(message.method==='initialize')return ok({protocolVersion:message.params?.protocolVersion||'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'jarvis',version:'2.0'}})
    if(message.method==='ping')return ok({})
    if(message.method==='tools/list'){
      const {grants}=settings.read()
      return ok({tools:[...tools.values()].filter(t=>grants[t.name]!=='block'&&!(turn.background&&t.panel))
        .map(t=>({name:t.name,description:t.description,inputSchema:{type:'object',additionalProperties:false,...t.input}}))})
    }
    if(message.method==='tools/call'){
      const result=await call(turn,message.params?.name,message.params?.arguments??{})
      return ok({content:[{type:'text',text:JSON.stringify(result)}],isError:!['done','waiting_for_confirmation'].includes(result.status)})
    }
    return {code:200,body:{jsonrpc:'2.0',id:message.id,error:{code:-32601,message:'Method not found'}}}
  }
  // Runs exactly what was shown, with the arguments kept here since then.
  async function approve(p){
    const tool=tools.get(p.tool),en=p.turn.en
    if(!tool)throw Error('tool')
    if(settings.read().halted)return {ok:false,say:en?'The emergency stop is on. Nothing was done.':'A parada de emergência está ligada. Nada foi feito.'}
    // The request that asked is over, so what the panel must show goes along here.
    const ui=[]
    try{
      const value=await execute(tool,p.args,{...p.turn,signal:undefined,tainted:false,context:{...p.turn.context,ui:e=>ui.push(e)}})
      return {ok:true,say:value.say||(en?'Done.':'Feito.'),text:value.text,ui}
    }catch(e){return {ok:false,say:(en?'It did not work: ':'Não deu certo: ')+(e.plain?e.message:en?'the action failed.':'a ação falhou.')+(en?' Check before trying again.':' Confira antes de repetir.')}}
  }
  function offer(turn){
    const p=turn.proposal
    if(!p)return null
    pending={...p,expires:now()+life}
    return {type:'proposal',tool:p.tool,kind:'tool',token:p.token,project:p.project,text:p.summary,detail:p.summary,editable:false,ms:life,say:p.summary+(turn.en?'. Confirm? Say: yes, confirm.':'. Confirma? Diga: sim, pode.')}
  }
  async function request({action,token,phrase,en}){
    if(action==='propose'){pending=null;return null}
    if(!pending||pending.token!==token)return null
    const p=pending,valid=p.expires>now(),expired={type:'say',say:en?'That proposal expired. Nothing was done.':'Essa proposta expirou. Nada foi feito.'}
    const run=async()=>{const r=await approve(p);return {type:'done',kind:'tool',say:r.say,ui:r.ui}}
    if(action==='cancel'){pending=null;log(p.turn,p.tool,p.summary,'refused');return {type:'cancelled'}}
    if(action==='confirm'){pending=null;return valid?run():expired}
    if(action!=='reply'||typeof phrase!=='string')return null
    const answer=verdict(phrase)
    if(answer==='unclear'&&valid)return {type:'again',say:en?'Say yes, confirm. Or say no.':'Não entendi. Diga: sim, pode. Ou diga: não, cancela.'}
    pending=null
    if(answer==='yes')return valid?run():expired
    log(p.turn,p.tool,p.summary,'refused')
    if(answer==='no')return {type:'cancelled',say:en?'Cancelled. Nothing was done.':'Cancelado. Nada foi feito.'}
    return {type:'other'}
  }
  return {open,rpc,call,offer,approve,request,
    stop(){pending=null;for(const a of running)a.abort()},
    history:(limit=60)=>db.prepare('SELECT at,project,job,tool,summary,state,ms FROM tool_log ORDER BY id DESC LIMIT ?').all(limit),
    catalog:()=>{
      const {grants}=settings.read()
      return [...tools.values()].map(t=>({name:t.name,title:t.title,risk:typeof t.risk==='function'?'change':t.risk,grant:grants[t.name]||'ask'})).sort((a,b)=>order.indexOf(a.risk)-order.indexOf(b.risk))
    }}
}
