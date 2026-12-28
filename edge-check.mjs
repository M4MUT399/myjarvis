// Pinned, reviewed modules only. Never load code selected by a PR, the UI or an agent.
import {createHash} from 'node:crypto'
import {stripTypeScriptTypes} from 'node:module'
import {createContext,Script} from 'node:vm'
import assert from 'node:assert/strict'

export const modules={
  quota:['ac05936eeb0c74ad36ff14d7816f0109529b184b','9774abb030ee0971bd2cfd85decbb7215f7ee31541a17f7dbeff5abaae1a6621'],
  adapter:['901237fc8584a6a4cae759b9605f155f97221e24','292b2783c3e7adc6ce07880bd42768e0167a73c8bb3c586acbe3a0b9f973bb88'],
  translate:['829662534f0b8064e23d98bede7c548e800a56cf','417ce83b0f92ea35a194df5c11afb30fd53fc8eff48cdff33c1557931714a64b'],
  maps:['20741d3346596ff6a7b469f2ce42a02d21417cb0','be5bd352ed2c6670d83c240317119cee22acc4ccef8bb63b6022910d6189c354'],
  tts:['f0839a18382c6b2042907749c25dba36036a597a','de74f5716a16bfd9b099edbd05b1b600383d35cfe610332ac6e724911c3dc330']
}

export async function loadSources(api){
  const result={}
  await Promise.all(Object.entries(modules).map(async ([key,[id,digest]])=>{
    const file=await api('git/blobs/'+id)
    if(file.encoding!=='base64'||file.sha!==id)throw Error('source')
    const bytes=Buffer.from(file.content,'base64')
    if(createHash('sha256').update(bytes).digest('hex')!==digest)throw Error('source')
    result[key]=bytes.toString('utf8')
  }))
  return result
}

// Supply only the imports needed by the pinned TypeScript, with local substitutes
// for Supabase, Deno and HTTP. The integrity check, not the VM, is the trust boundary.
function handler(name,sources,client,fetch){
  let serve
  const context=createContext({
    Deno:{env:{get:()=> 'fixture'},serve:fn=>{serve=fn}},
    createClient:()=>client,console:{error(){throw Error('unexpected fallback')}},
    crypto,URL,TextEncoder,Response,Blob,atob,btoa,fetch
  },{codeGeneration:{strings:false,wasm:false}})
  for(const id of ['quota','adapter',...(name==='maps'?['translate']:[]),name]){
    const source=sources[id]
    if(createHash('sha256').update(source).digest('hex')!==modules[id][1])throw Error('source')
    const js=stripTypeScriptTypes(source)
      .replace(/^import\s*\{[^}]*\}\s*from\s*"[^"]+";/gm,'')
      .replace(/^export\s+/gm,'')
    new Script(js,{filename:id+'.ts'}).runInContext(context,{timeout:2000})
  }
  return async payload=>{
    const request=new Request('https://fixture.invalid/',{method:'POST',
      headers:{'x-forwarded-for':'192.0.2.1'},body:JSON.stringify(payload)})
    const response=await serve(request)
    return {status:response.status,data:await response.json()}
  }
}

export async function checkEdges(sources,query){
  const storage=new Map(),calls={maps:0,tts:0}
  const bucket={
    download:async key=>({data:storage.get(key)}),
    upload:async(key,file)=>storage.set(key,file)
  }
  const client={storage:{from:()=>bucket},rpc:async(name,args)=>{
    const {p_chave:key,p_recurso:resource,p_unidades:n,p_teto_minuto:m,p_teto_dia:d}=args
    assert.equal(name,'consumir_limite_de_uso')
    assert(['ip:192.0.2.1','anon'].includes(key))
    assert(['maps','tts','tts_sintese'].includes(resource))
    assert([n,m,d].every(x=>Number.isSafeInteger(x)&&x>0&&x<=1000000))
    const data=await query("set role service_role; select public.consumir_limite_de_uso('"+key+"','"+resource+"',"+[n,m,d].join(',')+");")
    return {data}
  }}
  const mock=async url=>{
    const host=new URL(url).hostname
    if(host==='places.googleapis.com'){
      calls.maps++
      return Response.json({suggestions:[{placePrediction:{placeId:'fixture',text:{text:'Orlando'}}}]})
    }
    assert.equal(host,'api.elevenlabs.io')
    calls.tts++
    return new Response(Uint8Array.of(1,2,3))
  }
  const counters=async resource=>query("select coalesce(sum(usados),0) from interno.limite_de_uso where chave='ip:192.0.2.1' and recurso='"+resource+"' and janela='dia';")
  const exhaust=async(resource,limit)=>query("update interno.limite_de_uso set usados="+limit+" where chave='ip:192.0.2.1' and janela='dia' and recurso='"+resource+"';")
  try{
    const maps=handler('maps',sources,client,mock)
    const payload={action:'autocomplete',input:'Orlando'}
    const first=await maps(payload)
    assert.equal(first.status,200)
    assert.equal(first.data.predictions[0].place_id,'fixture')
    assert.equal(await counters('maps'),'1')
    await exhaust('maps',300)
    const blocked=await maps(payload)
    assert.equal(blocked.status,200)
    assert.equal(blocked.data.status,'OVER_QUERY_LIMIT')
    assert.equal(calls.maps,1)
  }catch{throw Error('maps')}
  try{
    const tts=handler('tts',sources,client,mock)
    const first=await tts({text:'Teste'})
    assert.equal(first.status,200)
    assert.equal(first.data.cached,false)
    const cached=await tts({text:'Teste'})
    assert.equal(cached.data.cached,true)
    assert.equal(first.data.audio,cached.data.audio)
    assert.equal(await counters('tts_sintese'),'5')
    assert.equal(await counters('tts'),'2')
    await exhaust('tts_sintese',15000)
    const blocked=await tts({text:'Outra frase'})
    assert.equal(blocked.status,429)
    assert.equal(blocked.data.motivo,'dia')
    assert.equal(calls.tts,1)
  }catch{throw Error('tts')}
  return {maps:true,tts:true,mockCalls:calls}
}
