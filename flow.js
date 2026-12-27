// A completed opinion about a previous patch cannot count as a review of this patch.
export function guided(runs,pilot){
  const done=runs.filter(r=>r.state==='done'&&r.answer?.trim())
  const steps=[]
  for(const agent of ['qwen','codex','claude']){
    const prior=steps.at(-1)?.mission
    const step=done.find(r=>r.agent===agent&&(agent==='qwen'||(r.prior===prior&&(!pilot||r.patch===pilot.digest))))
    if(!step)break
    steps.push(step)
  }
  const busy=runs.some(r=>['running','queued'].includes(r.state))
  return {steps:steps.map(r=>r.mission),busy,next:['qwen','codex','claude'][steps.length]||null}
}
