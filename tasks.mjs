import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

// Work that goes on without the page open: background tasks, reminders and
// routines. All of it lives in SQLite, so it survives a restart. One task runs at
// a time. A task that already changed something is never repeated by itself.
export const states=['waiting','planning','running','approval','paused','done','cancelled','failed']
export const repeats=['none','hourly','daily','weekdays','weekly','monthly']
const plain=text=>Object.assign(Error(text),{plain:true})
export function following(at,repeat,now){
  const d=new Date(at)
  for(let i=0;i<100000&&d.getTime()<=now;i++){
    if(repeat==='hourly')d.setTime(d.getTime()+3600000)
    else if(repeat==='monthly'){const day=new Date(at).getDate();d.setDate(1);d.setMonth(d.getMonth()+1);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()))}
    else do d.setDate(d.getDate()+(repeat==='weekly'?7:1));while(repeat==='weekdays'&&[0,6].includes(d.getDay()))
  }
  return d.getTime()
}
export const macNotice=(text,run=promisify(execFile))=>run('/usr/bin/osascript',['-e','on run argv','-e','display notification (item 1 of argv) with title "Jarvis"','-e','end run',text.slice(0,200)],{timeout:8000}).catch(()=>{})

export function createTasks({db,work,settings,spent=()=>0,now=Date.now,notify=macNotice,changed=()=>{}}){
  db.exec(`CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, project TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, request TEXT NOT NULL,
      state TEXT NOT NULL, steps TEXT NOT NULL DEFAULT '[]', result TEXT, error TEXT, tries INTEGER NOT NULL DEFAULT 0, acted INTEGER NOT NULL DEFAULT 0,
      ask TEXT, ready INTEGER NOT NULL DEFAULT 0, routine INTEGER, due INTEGER, created INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE(routine,due));
    CREATE TABLE IF NOT EXISTS routines(id INTEGER PRIMARY KEY, project TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, first INTEGER NOT NULL, repeat TEXT NOT NULL, active INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, text TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0);`)
  const one=id=>db.prepare('SELECT * FROM jobs WHERE id=?').get(id)
  const put=(id,fields)=>{
    const keys=Object.keys(fields)
    db.prepare('UPDATE jobs SET '+keys.map(k=>k+'=?').join(',')+',updated=? WHERE id=?').run(...keys.map(k=>fields[k]),now(),id)
    changed({job:id})
  }
  const step=(id,text)=>{const j=one(id);put(id,{steps:JSON.stringify([...JSON.parse(j.steps),{at:now(),text:text.slice(0,600)}].slice(-80))})}
  function tell(text){
    db.prepare('INSERT INTO notices(at,text) VALUES(?,?)').run(now(),text)
    notify(text)
    changed({notice:text})
  }
  // What was cut by a restart: repeat only if it had changed nothing.
  for(const j of db.prepare("SELECT * FROM jobs WHERE state IN ('planning','running')").all())
    db.prepare('UPDATE jobs SET state=?,error=?,updated=? WHERE id=?').run(j.acted?'failed':'waiting',j.acted?'O Jarvis reiniciou no meio. Parte já tinha sido feita, então não repeti.':null,now(),j.id)
  let current=null
  function add({project,kind='task',title,request,routine=null,due=null}){
    if(db.prepare("SELECT count(*) n FROM jobs WHERE state IN ('waiting','planning','running','approval','paused')").get().n>=30)throw plain('já há trinta tarefas abertas')
    const {changes,lastInsertRowid}=db.prepare('INSERT OR IGNORE INTO jobs(project,kind,title,request,state,routine,due,created,updated) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(project,kind,title.slice(0,120),request,'waiting',routine,due,now(),now())
    if(!changes)return null
    changed({job:Number(lastInsertRowid)})
    queueMicrotask(next)
    return Number(lastInsertRowid)
  }
  const over=()=>{const {budget}=settings.read();return budget>0&&spent()>=budget}
  async function next(){
    if(current||settings.read().halted||over())return
    const j=db.prepare("SELECT * FROM jobs WHERE state='waiting' AND ready<=? ORDER BY id LIMIT 1").get(now())
    if(!j)return
    const abort=new AbortController()
    current={id:j.id,abort}
    put(j.id,{state:'planning',tries:j.tries+1,error:null})
    try{
      const out=await work({...j,steps:JSON.parse(j.steps)},{signal:abort.signal,
        step:text=>{if(one(j.id).state==='planning')put(j.id,{state:'running'});step(j.id,text)},
        acted:()=>put(j.id,{acted:1})})
      if(abort.signal.aborted)return
      if(out.ask){
        put(j.id,{state:'approval',ask:JSON.stringify(out.ask),result:out.text||null})
        tell('A tarefa "'+j.title+'" espera a sua autorização: '+out.ask.summary)
      }else{
        put(j.id,{state:'done',result:out.text,ask:null})
        tell('Terminei: '+j.title)
      }
    }catch(e){
      if(abort.signal.aborted)return
      const now2=one(j.id)
      if(!now2.acted&&now2.tries<3&&!e.plain)put(j.id,{state:'waiting',ready:now()+60000*now2.tries,error:'Falhou e vou tentar de novo.'})
      else{put(j.id,{state:'failed',error:e.plain?e.message:now2.acted?'Parou no meio, depois de já ter feito alguma ação. Confira o que foi feito antes de repetir.':'Não consegui concluir depois de '+now2.tries+' tentativas.'});tell('Não consegui concluir: '+j.title)}
    }finally{current=null;queueMicrotask(next)}
  }
  function halt(id){if(current&&(id===undefined||current.id===id))current.abort.abort()}
  function control(id,action){
    const j=one(id)
    if(!j)throw plain('não achei essa tarefa')
    const open=['waiting','planning','running','approval','paused'].includes(j.state)
    if(action==='cancel'&&open){put(id,{state:'cancelled',ask:null});halt(id)}
    else if(action==='pause'&&['waiting','planning','running'].includes(j.state)){put(id,{state:'paused'});halt(id)}
    else if(action==='resume'&&j.state==='paused'){put(id,{state:'waiting',ready:0});queueMicrotask(next)}
    else if(action==='retry'&&['failed','cancelled'].includes(j.state)){put(id,{state:'waiting',ready:0,tries:0,acted:0});queueMicrotask(next)}
    else throw plain('essa tarefa não está em um estado que permita isso')
    return one(id)
  }
  // `run` does the approved action. The task then goes on, knowing its result.
  async function answer(id,yes,run){
    const j=one(id)
    if(j?.state!=='approval')throw plain('essa tarefa não espera autorização')
    const ask=JSON.parse(j.ask)
    if(!yes){step(id,'Edson não autorizou: '+ask.summary);put(id,{state:'waiting',ask:null,ready:0,tries:0});queueMicrotask(next);return {ok:true}}
    put(id,{state:'running',ask:null,acted:1})
    const r=await run({...j,ask})
    step(id,(r.ok?'Autorizado e feito: ':'Autorizado, mas falhou: ')+ask.summary+'. '+(r.text||r.say))
    if(one(id).state==='running')put(id,{state:'waiting',ready:0,tries:0})
    queueMicrotask(next)
    return r
  }
  function schedule({project,kind,text,at,repeat='none'}){
    const time=new Date(at).getTime()
    if(!Number.isFinite(time))throw plain('a data não está clara')
    if(!repeats.includes(repeat))throw plain('repetição desconhecida')
    if(time<now()-60000&&repeat==='none')throw plain('esse horário já passou')
    if(time>now()+3*366*86400000)throw plain('essa data está longe demais')
    if(db.prepare('SELECT count(*) n FROM routines WHERE active=1').get().n>=100)throw plain('já há cem lembretes ativos')
    const same=db.prepare('SELECT id,at FROM routines WHERE active=1 AND kind=? AND text=? AND first=? AND repeat=?').get(kind,text,time,repeat)
    if(same)return same
    const due=time<=now()&&repeat!=='none'?following(time,repeat,now()):time
    const {lastInsertRowid}=db.prepare('INSERT INTO routines(project,kind,text,at,first,repeat,active) VALUES(?,?,?,?,?,?,1)').run(project,kind,text,due,time,repeat)
    changed({routine:true})
    return {id:Number(lastInsertRowid),at:due}
  }
  function tick(){
    if(settings.read().halted)return
    for(const r of db.prepare('SELECT * FROM routines WHERE active=1 AND at<=? ORDER BY at').all(now())){
      // Moved forward first, so a crash here loses one notice instead of looping.
      if(r.repeat==='none')db.prepare('UPDATE routines SET active=0 WHERE id=?').run(r.id)
      else db.prepare('UPDATE routines SET at=? WHERE id=?').run(following(r.first,r.repeat,now()),r.id)
      const late=now()-r.at>600000?' (atrasado, era para '+new Date(r.at).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})+')':''
      if(r.kind==='reminder')tell('Lembrete'+late+': '+r.text)
      else try{add({project:r.project,title:r.text,request:r.text,routine:r.id,due:r.at})}catch(e){tell('A rotina não começou: '+r.text)}
    }
    next()
  }
  return {add,control,answer,schedule,tick,tell,halt,over,
    list:(limit=40)=>db.prepare('SELECT * FROM jobs ORDER BY id DESC LIMIT ?').all(limit).map(j=>({...j,steps:JSON.parse(j.steps),ask:j.ask&&JSON.parse(j.ask).summary})),
    one,routines:()=>db.prepare('SELECT * FROM routines WHERE active=1 ORDER BY at').all(),
    stopRoutine(id){const ok=db.prepare('UPDATE routines SET active=0 WHERE id=? AND active=1').run(id).changes>0;changed({routine:true});return ok},
    notices:(limit=40)=>db.prepare('SELECT * FROM notices ORDER BY id DESC LIMIT ?').all(limit),
    seen(){db.prepare('UPDATE notices SET seen=1').run()}}
}
