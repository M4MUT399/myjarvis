import {projects} from './knowledge.mjs'
import {simple} from './voice-utils.js'

// Projects Edson creates by asking. They have tasks, decisions and a folder in
// ~/Jarvis, but no GitHub repository. The four fixed ones cannot be changed here.
const fixed=new Set(Object.keys(projects))
const plain=text=>Object.assign(Error(text),{plain:true})
export function createProjects(db,files){
  db.exec('CREATE TABLE IF NOT EXISTS own_projects(name TEXT PRIMARY KEY, created INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0)')
  for(const r of db.prepare('SELECT name FROM own_projects WHERE archived=0 ORDER BY created').all())projects[r.name]=[]
  const find=name=>{
    const s=simple(name).replaceAll(' ',''),all=Object.keys(projects)
    return all.find(p=>simple(p).replaceAll(' ','')===s)||all.find(p=>s.length>3&&simple(p).replaceAll(' ','').includes(s))||null
  }
  const own=name=>{
    const p=find(name)
    if(!p)throw plain('não achei esse projeto')
    if(fixed.has(p))throw plain(p+' é um projeto fixo do painel e não muda por aqui')
    return p
  }
  const valid=name=>{
    const n=name.replace(/\s+/g,' ').trim()
    if(!/^[\p{L}\p{N}][\p{L}\p{N} _-]{1,39}$/u.test(n))throw plain('nome de projeto inválido')
    if(find(n)&&simple(find(n))===simple(n)||db.prepare('SELECT name FROM own_projects').all().some(r=>simple(r.name)===simple(n)))throw plain('já existe um projeto com esse nome')
    return n
  }
  return {find,
    list:()=>Object.entries(projects).map(([name,repos])=>({name,repos,own:!fixed.has(name)})),
    archived:()=>db.prepare('SELECT name FROM own_projects WHERE archived=1').all().map(r=>r.name),
    create(name){
      const n=valid(name)
      if(Object.keys(projects).length>=12)throw plain('já há doze projetos abertos')
      const file=files.create('Projetos/'+n+'/LEIA-ME.md','# '+n+'\n\nCriado pelo Jarvis em '+new Date().toLocaleDateString('pt-BR')+'.\n')
      db.prepare('INSERT INTO own_projects(name,created) VALUES(?,?)').run(n,Date.now())
      projects[n]=[]
      return {name:n,file}
    },
    rename(from,to){
      const p=own(from),n=valid(to)
      db.exec('BEGIN IMMEDIATE')
      try{
        for(const [table,column] of [['own_projects','name'],['notes','project'],['turns','project'],['missions','project'],['actions','project'],['jobs','project'],['routines','project']])
          db.prepare('UPDATE '+table+' SET '+column+'=? WHERE '+column+'=?').run(n,p)
        db.exec('COMMIT')
      }catch(e){db.exec('ROLLBACK');throw e}
      projects[n]=projects[p];delete projects[p]
      return {from:p,name:n}
    },
    archive(name){
      const p=own(name)
      db.prepare('UPDATE own_projects SET archived=1 WHERE name=?').run(p)
      delete projects[p]
      return p
    },
    restore(name){
      const r=db.prepare('SELECT name FROM own_projects WHERE archived=1').all().find(r=>simple(r.name)===simple(name))
      if(!r)throw plain('não achei esse projeto arquivado')
      db.prepare('UPDATE own_projects SET archived=0 WHERE name=?').run(r.name)
      projects[r.name]=[]
      return r.name
    }}
}
