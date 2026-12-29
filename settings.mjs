// Choices that belong to the server: how much Jarvis may do alone, which model
// thinks and how much the month may cost. Sound settings stay in the browser,
// since they depend on its devices. Only the panel writes here, never the model.
export const models={auto:'Automático','claude-opus-5-6':'Opus 5.6','claude-sonnet-5-6':'Sonnet 5.6','claude-haiku-5-5':'Haiku 5.5','claude-fable-5-2':'Fable 5.2'}
const auto={chat:['claude-opus-5-6','low'],task:['claude-opus-5-6','medium'],code:['claude-opus-5-6','medium'],document:['claude-opus-5-6','low'],
  service:['claude-sonnet-5-6','low'],short:['claude-sonnet-5-6','low']}
const defaults={level:2,model:'auto',budget:0,private:false,halted:false,grants:{}}
const checks={level:v=>[1,2,3].includes(v),model:v=>Object.hasOwn(models,v),budget:v=>Number.isFinite(v)&&v>=0&&v<=10000,
  private:v=>typeof v==='boolean',halted:v=>typeof v==='boolean',
  grants:v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.entries(v).every(([k,x])=>/^[a-z_]{2,40}$/.test(k)&&['allow','block'].includes(x))}
export function createSettings(db){
  db.exec('CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  const read=()=>{
    const out=structuredClone(defaults)
    for(const {key,value} of db.prepare('SELECT key,value FROM settings').all()){
      try{const v=JSON.parse(value);if(checks[key]?.(v))out[key]=v}catch{}
    }
    return out
  }
  function set(key,value){
    if(!Object.hasOwn(checks,key)||!checks[key](value))throw Error('setting')
    db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(key,JSON.stringify(value))
    return read()
  }
  return {read,set,
    grant(tool,value){
      const grants={...read().grants}
      if(value==='ask')delete grants[tool];else grants[tool]=value
      return set('grants',grants)
    },
    reset(){db.prepare("DELETE FROM settings WHERE key NOT IN ('halted')").run();return read()},
    pick(kind){
      const [model,effort]=auto[kind]||auto.chat,chosen=read().model
      return {model:chosen==='auto'?model:chosen,effort}
    }}
}
// Real measurements only: what the Claude Code CLI reports at the end of a call.
// The cost is what the same tokens would cost on the API; the plan is not billed.
export function createMeter(db,now=Date.now){
  db.exec('CREATE TABLE IF NOT EXISTS meter(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, model TEXT, first INTEGER, ms INTEGER, tokens INTEGER, cost REAL, ok INTEGER NOT NULL)')
  const month=()=>{const d=new Date(now());return new Date(d.getFullYear(),d.getMonth(),1).getTime()}
  return {
    add({kind,model,first=null,ms=null,tokens=null,cost=null,ok}){
      db.prepare('INSERT INTO meter(at,kind,model,first,ms,tokens,cost,ok) VALUES(?,?,?,?,?,?,?,?)').run(now(),kind,model??null,first,ms,tokens,cost,+!!ok)
    },
    spent:()=>db.prepare('SELECT coalesce(sum(cost),0) n FROM meter WHERE at>=?').get(month()).n,
    summary:()=>db.prepare('SELECT kind,count(*) calls,sum(ok) ok,round(avg(first)) first,round(avg(ms)) ms,sum(tokens) tokens,sum(cost) cost FROM meter WHERE at>=? GROUP BY kind ORDER BY calls DESC').all(month())}
}
