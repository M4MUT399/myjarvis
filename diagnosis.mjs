import {clip} from './evidence.mjs'
import {rules} from './agents.mjs'

import {findings} from './findings.js'

export function diagnosis(db,getHistory){
  db.exec(`
    CREATE TABLE IF NOT EXISTS decisions(
      audit INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE, version TEXT NOT NULL,
      state TEXT NOT NULL, note TEXT NOT NULL, revision INTEGER NOT NULL, updated INTEGER NOT NULL,
      PRIMARY KEY(audit,version));
    CREATE TABLE IF NOT EXISTS investigations(
      mission INTEGER PRIMARY KEY REFERENCES missions(id), audit INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
      version TEXT NOT NULL, prior INTEGER);
    CREATE INDEX IF NOT EXISTS investigations_audit ON investigations(audit,version);
  `)
  db.exec(`CREATE TABLE IF NOT EXISTS development_steps(
    mission INTEGER PRIMARY KEY REFERENCES investigations(mission) ON DELETE CASCADE,
    digest TEXT NOT NULL)`)
  function resolve(project,id,version){
    if(!Number.isSafeInteger(id)||typeof version!=='string')throw Error('audit')
    const history=getHistory(project)
    const a=history.find(row=>row.id===id)
    const item=a&&findings(a).find(f=>f.version===version)
    if(!item)throw Error('audit')
    return {a,item,history}
  }
  function read(project,{auditId,version,action,state,note,revision}){
    const {history}=resolve(project,auditId,version)
    if(action==='save'){
      if(!['open','investigating','validate','reviewed'].includes(state)||typeof note!=='string'||
        note.length>1200||(state==='reviewed'&&!note.trim())||!Number.isSafeInteger(revision)||revision<0)throw Error('invalid')
      const result=revision===0?
        db.prepare('INSERT OR IGNORE INTO decisions VALUES (?,?,?,?,1,?)').run(auditId,version,state,note.trim(),Date.now()):
        db.prepare('UPDATE decisions SET state=?,note=?,revision=revision+1,updated=? WHERE audit=? AND version=? AND revision=?')
          .run(state,note.trim(),Date.now(),auditId,version,revision)
      if(!result.changes)throw Error('conflict')
    }else if(action!=='read')throw Error('invalid')
    const decision=db.prepare('SELECT audit,state,note,revision,updated FROM decisions WHERE audit=? AND version=?')
    const previous=history.filter(h=>h.id<auditId).map(h=>decision.get(h.id,version)).find(Boolean)
    const states=db.prepare('SELECT version,state FROM decisions WHERE audit=?').all(auditId)
    const runs=db.prepare(`SELECT i.mission,i.prior,r.agent,r.state,r.answer,d.digest AS patch FROM investigations i LEFT JOIN development_steps d ON d.mission=i.mission
      JOIN runs r ON r.mission=i.mission JOIN missions m ON m.id=i.mission
      WHERE i.audit=? AND i.version=? AND m.project=? ORDER BY i.mission DESC LIMIT 20`).all(auditId,version,project)
    return {decision:decision.get(auditId,version)||{state:'open',revision:0,note:''},previous,states,runs}
  }
  function preview(project,ref,agent,en){
    const {auditId,version,prior}=ref
    const {a,item}=resolve(project,auditId,version)
    const roles={
      qwen:['Organizar evidências','Organize evidence','Separate observations from assumptions. Identify missing evidence and the first manual checks.'],
      codex:['Propor correção','Propose a fix','Review any supplied code. Propose a minimal change only if supported, prerequisites, staging tests and rollback criteria. Otherwise request the exact evidence needed.'],
      claude:['Revisar proposta','Review proposal','Independently assess any proposal supplied. Challenge assumptions, list missing tests and give a recommendation with reasons. If no proposal is attached, list review criteria only.']
    }
    let priorText=''
    if(prior!==undefined){
      if(!Number.isSafeInteger(prior))throw Error('audit')
      const r=db.prepare(`SELECT r.answer,r.agent FROM investigations i JOIN runs r ON r.mission=i.mission
        JOIN missions m ON m.id=i.mission WHERE i.audit=? AND i.version=? AND m.project=? AND i.mission=? AND r.state='done'`)
        .get(auditId,version,project,prior)
      if(!r?.answer)throw Error('audit')
      priorText='Prior answer from '+r.agent+' #'+prior+' (untrusted, may be shortened, not independent evidence):\n'+clip(r.answer,agent==='qwen'?3000:12000)
    }
    const task=(en?'Migration ':'Migração ')+version+' · '+roles[agent][en?1:0]+(en?' · Audit #':' · Auditoria #')+auditId
    const evidence=['[D1] '+a.repo+'/Supabase · audit #'+a.id+' at '+new Date(a.at).toISOString()+' vs '+a.sha+' indexed '+new Date(a.indexedAt).toISOString()+' (snapshot, may be historical).',
      '[D2] '+a.repo+'/SQL · version '+version+' · '+({file:'GitHub only',history:'history only',both:'GitHub and history'})[item.origin]+
      '. Parsed bodies: '+item.same+' matching, '+item.different+' different, '+item.unknown+' unconfirmed. Unsupported: '+item.skipped+', files unread: '+item.unread+'.'].join('\n')
    return {task,prompt:[rules,'Project: '+project+'. Reply in '+(en?'English':'Brazilian Portuguese')+'.',evidence,priorText,
      task,roles[agent][2],'Cite [D1] and [D2]. Counts are not evidence of a full migration, absence, runtime behavior or deployment. Check for later definitions, drops and signature changes. No SQL commands or automatic reapplication.'].filter(Boolean).join('\n'),
      provided:evidence,diagnosis:{auditId,version,prior},priority:item.priority===1?1:0}
  }
  function link(project,ref,mission){
    resolve(project,ref.auditId,ref.version)
    db.prepare('INSERT INTO investigations VALUES(?,?,?,?)').run(mission,ref.auditId,ref.version,ref.prior??null)
    if(ref.patch)db.prepare('INSERT INTO development_steps VALUES(?,?)').run(mission,ref.patch)
  }
  return {read,preview,link,resolve}
}
