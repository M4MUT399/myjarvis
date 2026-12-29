import {randomUUID} from 'node:crypto'
import {simple} from './voice-utils.js'

// Turns one confirmed request into steps for the small app that touches the Mac
// (mac-app/main.swift). Only one target is held, it can be used once, and every
// step checks again that the same window and the same control are still there.
const fail=code=>Object.assign(Error(code),{code})
// The exact name wins. Otherwise only a single control may contain the words.
export function choose(controls,name){
  const said=simple(name)
  const exact=controls.filter(c=>simple(c.name)===said)
  const near=exact.length?exact:controls.filter(c=>(' '+simple(c.name)+' ').includes(' '+said+' '))
  if(near.length>1)return single(near)||(()=>{throw fail('many')})()
  return near[0]
}
// A shop draws one product as several links with the same name: the card, the
// photo and the title. They count as one only when the biggest is as tall as a
// picture and the others lie on it or right under it. Rows of "Edit" do not.
function single(list){
  const size=c=>c.width*c.height,name=simple(list[0].name)
  if(list.some(c=>c.role!=='link'||simple(c.name)!==name))return null
  const [big,...rest]=[...list].sort((a,b)=>size(b)-size(a))
  const on=c=>{const x=c.x+c.width/2,y=c.y+c.height/2;return x>=big.x&&x<=big.x+big.width&&y>=big.y&&y<=big.y+big.height+60}
  return big.height>=80&&rest.every(on)?rest.at(-1):null
}

// Short names of links, from the top of the page down. "SHOP ALL" is written the
// way it is said, since the recognizer copies the style it is given.
export function linkNames(controls,most=14,size=220){
  const out=[],used=new Set()
  let total=0
  for(const c of controls.filter(c=>c.role==='link').sort((a,b)=>a.y-b.y||a.x-b.x)){
    let name=c.name.replace(/\s+/g,' ').trim()
    const key=simple(name)
    if(key.length<3||name.length>30||!/^[\p{L}\p{N}][\p{L}\p{N} &'’-]*$/u.test(name)||used.has(key))continue
    if(name===name.toUpperCase())name=name.toLowerCase().replace(/(^|\s)\p{L}/gu,m=>m.toUpperCase())
    if(out.length>=most||total+name.length>size)break
    used.add(key);out.push(name);total+=name.length+2
  }
  return out
}
export function createHands({hand,front,open,delay,risk}){
  let held=null,moving=0
  async function forward(app){
    let now=await front()
    if(now.file!==app){
      await open(app)
      for(let i=0;i<40&&now.file!==app;i++){await delay(150);now=await front()}
      if(now.file!==app)throw fail('front')
      moving=Date.now()+900
    }
    return now.pid
  }
  // Changing Spaces is animated. A picture or a pointer used meanwhile would
  // miss, but reading and pressing controls by name does not need to wait.
  async function settle(){
    const left=moving-Date.now()
    moving=0
    if(left>0)await delay(left)
  }
  async function focus(pid){
    for(let i=0;i<8;i++){
      const now=await hand('focus',{pid})
      if(now)return now
      await delay(150)
    }
    throw fail('window')
  }
  const refuse=name=>{if(risk(name))throw fail('risky')}
  async function need(kind='access'){
    if((await hand('state'))[kind])return
    // Puts the app in the list in System Settings, where Edson turns it on.
    await hand('ask')
    throw fail(kind)
  }
  const hold=value=>{held={token:randomUUID(),...value};return held.token}
  function take(token,kind){
    const h=held
    held=null
    if(!h||h.token!==token||h.kind!==kind)throw fail('expired')
    return h
  }
  // Only the window that was asked about is photographed, never the rest.
  async function capture(pid){
    await need('screen')
    await settle()
    return hand('capture',{pid})
  }
  const at=(frame,x,y)=>({x:frame.x+x*frame.width/1000,y:frame.y+y*frame.height/1000})
  const middle=c=>({x:c.x+c.width/2,y:c.y+c.height/2})
  const ops={
    async hello(){const {access,screen}=await hand('state');return {access,screen}},
    async find({app,name}){
      await need();refuse(name)
      const pid=await forward(app)
      let list
      for(let i=0;i<4&&!list;i++){list=await hand('snapshot',{pid});if(!list)await delay(200)}
      // A window too big to read in full could hide a second control of that name.
      const control=list&&!list.partial&&choose(list.controls,name)
      if(control){
        refuse(control.name)
        return {token:hold({kind:'click',app,pid,control}),name:control.name,guess:false}
      }
      const view=await capture(pid)
      const spot=choose(await hand('words',{capture:view.capture,name}),name)
      if(!spot)throw fail('missing')
      refuse(spot.name)
      const {x,y}=at(view.frame,spot.x,spot.y)
      // A named control under that point is a fact. It overrules the request.
      const under=list?.controls.find(c=>x>=c.x&&y>=c.y&&x<=c.x+c.width&&y<=c.y+c.height)
      if(under)refuse(under.name)
      const image=await hand('patch',{capture:view.capture,x:spot.x,y:spot.y})
      return {token:hold({kind:'click',app,pid,view,spot}),name:under?.name||name,guess:true,image}
    },
    async click({token}){
      const h=take(token,'click')
      await need()
      if(await forward(h.app)!==h.pid)throw fail('changed')
      if(h.view){
        await settle()
        if(!await hand('still',{capture:h.view.capture,x:h.spot.x,y:h.spot.y}))throw fail('changed')
        await hand('click',{pid:h.pid,...at(h.view.frame,h.spot.x,h.spot.y)})
        return {done:true}
      }
      if(h.control.role==='button'){
        const answer=await hand('press',{control:h.control.id})
        if(answer!==true&&answer!=='sent')throw fail('changed')
        return {done:true,unsure:answer==='sent'}
      }
      await settle()
      if(!await hand('matches',{control:h.control.id}))throw fail('changed')
      await hand('click',{pid:h.pid,...middle(h.control)})
      return {done:true}
    },
    async field({app}){
      await need()
      const pid=await forward(app),now=await focus(pid)
      if((await hand('state')).secure)throw fail('secret')
      if(!now.field)throw fail('field')
      return {token:hold({kind:'type',app,pid,window:now.window,field:now.field.id})}
    },
    async type({token,text}){
      const h=take(token,'type')
      await need()
      if(typeof text!=='string'||!text||text.length>500||/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text))throw fail('text')
      if(await forward(h.app)!==h.pid)throw fail('changed')
      if((await hand('state')).secure)throw fail('secret')
      const now=await focus(h.pid)
      if(now.window!==h.window||now.field?.id!==h.field)throw fail('changed')
      await hand('type',{pid:h.pid,text})
      return {done:true}
    },
    async scroll({app,dy}){
      await need()
      const pid=await forward(app)
      await settle()
      await hand('scroll',{pid,dy:dy>0?600:-600,...middle((await focus(pid)).frame)})
      return {done:true}
    },
    // The only shortcut there is, and it is fixed in the app itself.
    async tab({app}){
      await need()
      const pid=await forward(app)
      await settle()
      await hand('tab',{pid})
      return {done:true}
    },
    async look({app}){
      await need()
      const pid=await forward(app),view=await capture(pid)
      return {image:await hand('picture',{capture:view.capture})}
    },
    // Link names of the page in front, for the speech recognizer. It never brings
    // an app forward and keeps nothing: another app in front means no answer.
    async names({app}){
      const now=await front()
      if(now.file!==app)return {names:null}
      const list=await hand('snapshot',{pid:now.pid})
      return {names:list?linkNames(list.controls):null}
    },
    async drop(){held=null;return {}}
  }
  return {async run(op,data={}){
    if(!Object.hasOwn(ops,op))throw fail('op')
    return ops[op](data)
  }}
}
