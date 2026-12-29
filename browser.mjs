import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

// Closing the tab in front and moving a browser window to another display. The
// small app in mac-app/ has no step for these, and changing it would drop its
// two permissions, so the browser is asked directly. macOS shows one window per
// browser the first time (Settings, Privacy and Security, Automation).
// The script is fixed. Only the names below and a word of a short list go in.
const names={safari:'Safari','google chrome':'Google Chrome','brave browser':'Brave Browser','microsoft edge':'Microsoft Edge'}
const targets=['main','second','other']
export const script=`ObjC.import('AppKit')
function run([op,name,to,port]){
  const out=o=>JSON.stringify(o)
  const app=Application(name)
  if(!app.running())return out({error:'notab'})
  const win=app.windows().find(w=>{try{return w.visible()&&!!(name==='Safari'?w.currentTab():w.activeTab())}catch(e){if(e.errorNumber===-1743)throw e;return false}})
  if(!win)return out({error:'notab'})
  if(op==='close'){
    const tab=name==='Safari'?win.currentTab():win.activeTab(),count=win.tabs.length
    // Closing the panel would cut this conversation in the middle.
    const url=String(tab.url()||'')
    if(['http://127.0.0.1:','http://localhost:'].some(h=>(url+'/').startsWith(h+port+'/')))return out({error:'panel'})
    const id=win.id()
    tab.close()
    for(let i=0;i<10;i++){
      delay(.1)
      let left=0
      try{left=app.windows.byId(id).tabs.length}catch(e){}
      if(left<count)return out({done:true})
    }
    return out({error:'open'})
  }
  // macOS counts from the bottom of the main display, browsers from its top.
  const list=$.NSScreen.screens.js,high=list[0].frame.size.height
  const area=(s,k)=>{const f=s[k];return {x:f.origin.x,y:high-f.origin.y-f.size.height,width:f.size.width,height:f.size.height}}
  if(list.length<2)return out({error:'single'})
  const b=win.bounds(),cx=b.x+b.width/2,cy=b.y+b.height/2
  const inside=(s,x,y)=>{const f=area(s,'frame');return x>=f.x&&x<f.x+f.width&&y>=f.y&&y<f.y+f.height}
  const here=Math.max(0,list.findIndex(s=>inside(s,cx,cy)))
  const next=to==='main'?0:to==='second'?1:here===0?1:0
  if(next===here)return out({done:true,already:true})
  const v=area(list[next],'visibleFrame')
  const width=Math.min(b.width,v.width),height=Math.min(b.height,v.height)
  win.bounds={x:Math.round(v.x+(v.width-width)/2),y:Math.round(v.y+(v.height-height)/2),width:Math.round(width),height:Math.round(height)}
  delay(.4)
  const n=win.bounds()
  if(inside(list[next],n.x+n.width/2,n.y+n.height/2))return out({done:true})
  // macOS lets no window into a display that shows a full-screen app. What
  // stayed goes back to where it was.
  win.bounds=b
  return out({error:'stuck'})
}`
export const createBrowser=({run=promisify(execFile),port=Number(process.env.JARVIS_PORT)||4310}={})=>async(op,key,to='other')=>{
  const name=Object.hasOwn(names,key)&&names[key]
  if(!name||!['close','move'].includes(op)||!targets.includes(to))throw Error('browser')
  let out
  try{out=(await run('/usr/bin/osascript',['-l','JavaScript','-e',script,op,name,to,String(port)],{timeout:25000})).stdout}
  // -1743: he said no before. Killed: the macOS question is still on the screen.
  catch(e){throw Error(e.killed?'asking':/-1743/.test(e.stderr||e.message)?'automation':'failed')}
  const answer=JSON.parse(out)
  if(answer.error)throw Error(answer.error)
  return answer
}
