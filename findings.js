// One investigation per version, including multiple files with the same prefix.
export function findings(a){
  const map=new Map()
  function entry(version,origin){
    if(!map.has(version))map.set(version,{version,origin,same:0,different:0,unknown:0,skipped:0,unread:0})
    return map.get(version)
  }
  for(const f of a.files){
    const item=entry(f.version,f.recorded?'both':'file')
    // Review hints for known Revline work. Never infer deployment or close a case from a name.
    if(a.repo==='revline'){
      if(f.methods.some(m=>m.key.startsWith('public.consumir_limite_de_uso(')))item.topic='usage'
      if(f.methods.some(m=>m.key==='public.is_current_user_pro()'&&m.state!=='older'))item.topic='pro'
    }
    item.unread+=Number(f.unread)
    item.skipped+=f.skipped
    for(const {state} of f.methods)if(['same','different','unknown'].includes(state))item[state]++
  }
  for(const version of a.historyOnly)entry(version,'history')
  const list=[]
  for(const item of map.values()){
    const mismatch=item.different+item.unknown>0
    if(!mismatch&&item.origin==='both'&&!item.unread&&!item.skipped)continue
    item.priority=mismatch?(item.origin==='file'?1:2):3
    list.push(item)
  }
  const rank={usage:1,pro:2}
  return list.sort((a,b)=>a.priority-b.priority||(rank[a.topic]||3)-(rank[b.topic]||3)||
    a.version.localeCompare(b.version,'en',{numeric:true}))
}

