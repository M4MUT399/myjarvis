const $=s=>document.querySelector(s)
const icons={
 home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 pulse:'M2 12h5l3-8 4 16 3-8h5',
 pr:'M6 8v8 M9 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M9 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M21 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M18 16V9q0-4-4-4h-2m3-3-3 3 3 3',
 db:'M21 6c0 4-18 4-18 0s18-4 18 0v12c0 4-18 4-18 0V6 M3 12c0 4 18 4 18 0',
 bot:'M12 7V3M10 3h4M2 12v3m20-3v3M7 7h10q3 0 3 3v7q0 3-3 3H7q-3 0-3-3v-7q0-3 3-3ZM9 12v3m6-3v3',
 file:'M5 3h10l4 4v14H5z M14 3v5h5 M9 12h6m-6 4h6',
 list:'m3 6 2 2 3-4m-5 9 2 2 3-4M11 6h10m-10 7h10M4 20h17',
 chat:'M4 18q-1-1-1-4V8q0-5 5-5h8q5 0 5 5v6q0 5-5 5H9l-6 3zM8 10h8m-8 4h4',
 sync:'M20 9a8.6 8.6 0 0 0-15-3L3 9m0-6v6h6m-5 6a8.6 8.6 0 0 0 15 3l2-3m0 6v-6h-6',
 pause:'M9 6v12m6-12v12',play:'m7 5 11 7-11 7z',
 pin:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 arrow:'M6 18 18 6 M6 6h12v12',download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
 chart:'M4 19v-7m6 7V4m6 15V9m5 10V6',cpu:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
 day:'M3 6h18v15H3zM7 3v6m10-6v6M3 11h18M8 16h3'
}
const svg=body=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'+body+'</svg>'
const icon=name=>svg('<path d="'+icons[name]+'"/>')
const mark=svg('<path stroke="none" fill="currentColor" d="M3 4h19l-2 4H1zm10 6h5l-4 8q-1 2-4 2H1l2-4h7z"/>')
const badges=[
 svg('<path fill="currentColor" stroke="none" d="M5 4h14c6 0 5 9-2 11l3 5h-6l-5-8h6q3 0 3-3H2zM4 12h4l-4 8H0z"/>'),
 svg('<path stroke-width="3" d="M19 6a9 9 0 1 0 1 11M14 12h8l-3 8"/><path stroke-width="2" d="M2 10h7m-8 4h6"/>'),
 svg('<circle cx="12" cy="5" r="3"/><path stroke-width="2.2" d="M12 8v13M8 11h8M3 14q1 6 9 7 8-1 9-7M2 17l1-3 3 1m12 0 3-1 1 3"/>'),
 svg('<path fill="currentColor" stroke="none" d="M6 5h17l-6 14h-4l4-10h-2l-4 10H7l4-10H9L5 19H0z"/>')
]
const repeat=(n,body)=>Array.from({length:n},(_,i)=>body(i)).join('')
const agentIcons=[
 svg(repeat(3,i=>'<path transform="rotate('+120*i+' 12 12)" stroke-width="1.7" d="m12 1 4 7h5l-2 4h-6l-3-6z"/>')),
 svg('<path stroke-width="2.1" d="M8 5C2 5 0 15 6 17q3 5 9 2c8 0 9-11 3-13Q14 0 8 5zM8 9l3 3-3 3m5 0h3"/>'),
 svg(repeat(13,i=>'<path transform="rotate('+360*i/13+' 12 12)" stroke-width="2" d="M12 12 11 '+(i%2?2:1)+'"/>'))
]
const agents=['qwen','codex','claude']
const titles=['Qwen3 8B','Codex','Claude Code']
const accents=['#43bdff','#aa88ff','#29e2cd','#ff994e']
const timeZone='America/New_York'
const fmt=n=>new Intl.NumberFormat(document.documentElement.lang).format(n)
function label(el,text){el.title=text;el.setAttribute('aria-label',text)}
function button(parent,html,click){
  const el=document.createElement('button')
  el.innerHTML=html;el.onclick=click;parent.append(el);return el
}
function wires(){
  const host=$('#network'),box=host.getBoundingClientRect()
  if(!box.width)return
  const width=box.width,h=box.height,c=width/2,y=$('#core').getBoundingClientRect().top-box.top+$('#core').offsetHeight/2
  const glow='<defs><filter id="light" x="-50%" y="-100%" width="200%" height="300%"><feGaussianBlur stdDeviation="3.2"/></filter></defs>'
  const nodes=[...document.querySelectorAll('#agentsMap button, #projectTabs button')]
  host.innerHTML=glow+nodes.map((el,i)=>{
    const top=i<3,r=el.getBoundingClientRect(),x=r.left-box.left+r.width/2
    const a=top?r.bottom-box.top:h,b=top?y-20:y+20
    const color=top?['#9380ff','#3bccff','#ffa476'][i]:accents[i-3]
    const path='M'+x+' '+a+' C'+x+' '+(a*.34+b*.66)+' '+c+' '+(a*.68+b*.32)+' '+c+' '+b
    return '<g style="color:'+color+';--lag:-'+i*.42+'s"><path d="'+path+'" stroke="currentColor" opacity=".65" stroke-width="6" filter="url(#light)"/><path d="'+path+'" stroke="currentColor" stroke-width="1.6"/><path class="ray" pathLength="100" d="'+path+'" stroke="#eefeff" stroke-width="2"/><circle cx="'+x+'" cy="'+a+'" r="3" fill="white" stroke="currentColor" stroke-width="2"/></g>'
  }).join('')
}
// Mammut Face, built as a vector so the eye cutouts and tusks stay sharp at every scale.
function mammut(id){
  return `<svg class="mammut" aria-hidden="true" viewBox="230 65 580 580">
    <defs>
      <linearGradient id="${id}" x1=".28" y1="0" x2=".62" y2="1">
        <stop stop-color="#f0ffff"/><stop offset=".22" stop-color="#76f6ff"/><stop offset=".5" stop-color="#22caff"/><stop offset=".79" stop-color="#178aff"/><stop offset="1" stop-color="#61e4ff"/>
      </linearGradient>
    </defs>
    <path fill-rule="evenodd" fill="url(#${id})" stroke="#a0f6ff" stroke-width="4" stroke-linejoin="round" d="
      M249 88 L381 77 L520 188 L659 77 L791 88 L715 220 C693 264 700 295 690 324 L640 377 L613 320 L646 433 L612 418 L599 476 L555 368 L520 494 L485 368 L441 476 L428 418 L394 433 L427 320 L400 377 L350 324 C340 295 347 264 325 220 Z
      M378 194 L423 254 L416 270 L432 294 L486 294 Z M662 194 L617 254 L624 270 L608 294 L554 294 Z
      M424 428 L433 472 Q409 518 389 565 Q434 564 504 553 L320 631 Q353 542 395 442 Z
      M616 428 L607 472 Q631 518 651 565 Q606 564 536 553 L720 631 Q687 542 645 442 Z"/>
    <path fill="#02172d" d="M378 194 L423 254 L416 270 L432 294 L486 294 Z M662 194 L617 254 L624 270 L608 294 L554 294 Z"/>
  </svg>`
}
export function orbit(id='face-blue'){
  return '<svg class="rings" viewBox="-100 -100 200 200" fill="none" aria-hidden="true">'+
    '<g class="dial"><circle r="94" stroke="#61ceff" stroke-dasharray="1 4.9" stroke-width="3"/><circle r="88" stroke="#8fefff" stroke-width="1" stroke-dasharray="48 10 18 5 35 25"/><circle r="82" stroke="#0aaeff" stroke-width="4" stroke-dasharray="34 100 65 50 56 49 15 145"/><circle r="76" stroke="#97eaff" stroke-width=".8"/></g>'+
    '<g class="coil">'+repeat(15,i=>'<ellipse rx="74" ry="61" stroke="#48d8ff" stroke-opacity=".53" stroke-width=".9" transform="rotate('+i*12+')"/>')+
    '</g><circle r="59" stroke="#95f9ff" stroke-width="2"/><circle r="55" stroke="#45cfff" stroke-width=".8" stroke-dasharray="2 3"/></svg>'+mammut(id)
}
function meter(value,title,color,detail){
  const n=Number.isFinite(value)?Math.max(0,Math.min(100,Math.round(value))):null
  return '<div><div class="dialBox" style="--tint:'+color+'"><svg viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="45" pathLength="100"/><circle cx="52" cy="52" r="45" pathLength="100" stroke-dasharray="'+(n||0)+' 100"/><circle cx="52" cy="52" r="37" pathLength="100" stroke-dasharray=".3 1.7"/></svg><b>'+(n===null?'—':n+'<small>%</small>')+'</b></div><b>'+title+'</b><small>'+detail+'</small></div>'
}
export function dashboard({t,headers,projects}){
  const rail=$('#rail'),map=$('#agentsMap'),core=$('#core')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let paused=localStorage.jarvisMotion?localStorage.jarvisMotion==='off':reduced.matches
  const jump=id=>$(id).scrollIntoView({behavior:paused?'instant':'smooth',block:'start'})
  const links=[
    ['#mast','home','Visão geral','Overview'],
    ['#instruments','pulse','Atividade e sistema','Activity and system'],
    ['#staging','pr','Homologação','Staging'],
    ['#auditPanel','db','Auditoria e diagnóstico','Audit and diagnostics'],
    ['#center','bot','Central de agentes','Agent center'],
    ['#evidence','file','Evidências','Evidence'],
    ['#tasks','list','Missões e decisões','Missions and decisions'],
    ['#assistant','chat','Chat com Jarvis','Chat with Jarvis']
  ]
  button(rail,mark,()=>jump('#mast')).id='brandIcon'
  const shortcuts=links.map(([id,key])=>button(rail,icon(key),()=>jump(id)))
  function active(){
    const seen=links.map(([id])=>$(id).getBoundingClientRect().top)
    let index=seen.findLastIndex(top=>top<=Math.min(200,innerHeight*.24))
    if(innerHeight+scrollY>=document.documentElement.scrollHeight-3)index=links.length-1
    shortcuts.forEach((el,i)=>el.classList.toggle('chosen',i===Math.max(index,0)))
  }
  window.addEventListener('scroll',active,{passive:true})
  const stage=document.createElement('a')
  stage.id='openStage';stage.href='/homologacao';stage.target='_blank';stage.rel='noopener'
  $('#lang').before(stage)
  core.innerHTML=orbit()
  const mist=document.createElement('div')
  mist.id='mist'
  mist.innerHTML=repeat(58,i=>'<span style="left:'+((i*83)%100)+'%;top:'+((i*43)%105)+'%;animation-delay:-'+(i*.51%7)+'s"></span>')
  $('#sky').after(mist)
  core.onclick=()=>$('#voiceOpen').click()
  function motion(){
    document.body.classList.toggle('still',paused)
    $('#motion').innerHTML=icon(paused?'play':'pause')
    label($('#motion'),paused?t('Ativar animações','Play animations'):t('Pausar animações','Pause animations'))
  }
  $('#motion').onclick=()=>{paused=!paused;localStorage.jarvisMotion=paused?'off':'on';motion()}
  for(const [i,key] of agents.entries()){
    const el=button(map,agentIcons[i]+'<span><b>'+titles[i]+'</b><small></small></span>',()=>{
      jump('#center');$('#targets input[value="'+key+'"]').focus({preventScroll:true})
    })
    const source=$('#status-'+key)
    const state=()=>{
      el.dataset.signal=source.dataset.state||'checking'
      el.querySelector('small').textContent=source.textContent.split(' · ')[0]||'…'
      el.title=source.textContent
    }
    new MutationObserver(state).observe(source,{childList:true,attributes:true});state()
  }
  new ResizeObserver(wires).observe($('#scene'))
  const clock=()=>{
    const now=new Date(),lang=document.documentElement.lang
    const stamp=opts=>now.toLocaleString(lang,{timeZone,...opts})
    $('#clock').innerHTML=icon('pin')+'Orlando, FL <span>'+stamp({day:'2-digit',month:'short'})+'</span><b>'+stamp({hour:'2-digit',minute:'2-digit',hourCycle:'h23'})+'</b>'
  }
  setInterval(clock,15000)
  let activity=null,last,at
  function plot(){
    const host=$('#plot')
    host.replaceChildren()
    const count=Number($('#period').value)||20
    const rows=(activity||[]).slice(-count)
    const known=rows.filter(r=>Number.isFinite(r.tokens))
    const total=known.reduce((n,r)=>n+r.tokens,0)
    $('#volume').innerHTML='<b>'+(known.length?fmt(total):'—')+'</b> '+t('tokens informados','reported tokens')+'<span></span>'
    const info=$('#volume span')
    if(!known.length){
      host.className='empty'
      host.textContent=activity===null?t('Histórico indisponível','History unavailable'):t('Sem consumo registrado neste histórico.','No usage reported for these runs.')
      return
    }
    host.className=''
    const max=Math.max(...known.map(r=>r.tokens),1)
    const W=600,H=90,dx=W/rows.length
    const points=rows.map((r,i)=>[(i+.5)*dx,Number.isFinite(r.tokens)?H-80*r.tokens/max:null])
    const parts=[]
    for(const [x,y] of points){
      if(y===null){parts.push([]);continue}
      if(!parts.length)parts.push([])
      parts.at(-1).push([x,y])
    }
    const curves=parts.filter(p=>p.length).map(p=>{
      const d='M'+p.join(' L')
      return '<path d="'+d+'V94H'+p[0][0]+'Z" fill="url(#sea)"/><path d="'+d+'" fill="none" stroke="#25c6ff" stroke-width="2" vector-effect="non-scaling-stroke"/>'
    }).join('')
    host.innerHTML='<svg viewBox="0 0 600 96" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="sea" x2="0" y2="1"><stop stop-color="#038eff" stop-opacity=".59"/><stop offset="1" stop-color="#029eff" stop-opacity=".02"/></linearGradient></defs>'+curves+'</svg>'
    for(const value of [0,1,2]){
      const tick=document.createElement('small')
      tick.textContent=new Intl.NumberFormat(document.documentElement.lang,{notation:'compact',maximumFractionDigits:1}).format(max*value/2)
      tick.style.top=(90-40*value)+'px'
      host.append(tick)
    }
    const norm=()=>info.textContent=known.length+'/'+rows.length+t(' com dados',' reported')
    norm()
    rows.forEach((r,i)=>{
      const [,y]=points[i]
      const date=new Date(r.ended).toLocaleString(document.documentElement.lang,{timeZone,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
      const hint=date+' · '+r.project+' · '+(titles[agents.indexOf(r.agent)]||'—')+' #'+r.mission+' · '+(y===null?'—':fmt(r.tokens))+' tokens'
      const el=document.createElement('span')
      el.tabIndex=0;el.setAttribute('role','img');el.setAttribute('aria-label',hint)
      el.style.cssText='left:'+i*100/rows.length+'%;width:'+100/rows.length+'%;--y:'+(y??93)*100/96+'%'
      el.className=y===null?'absent':'point'
      el.onpointerenter=el.onfocus=()=>{info.textContent=hint;info.classList.add('reading')}
      el.onpointerleave=el.onblur=()=>{norm();info.classList.remove('reading')}
      host.append(el)
    })
    const axis=document.createElement('div')
    for(const i of [...new Set([0,Math.floor(rows.length/2),rows.length-1])]){
      const l=document.createElement('small');l.textContent='#'+rows[i].mission+' · '+(titles[agents.indexOf(rows[i].agent)]||'—');axis.append(l)
    }
    host.append(axis)
  }
  $('#period').onchange=plot
  async function history(){
    try{
      const res=await fetch('/activity',{headers})
      if(!res.ok)throw Error()
      activity=await res.json()
    }catch{activity=null}
    plot()
  }
  function gauges(){
    const mem=last?.ram,disk=last?.capacity
    const units=n=>(n/1073741824).toFixed(1)+' GiB'
    const free=n=>units(n)+t(' livres',' free')
    $('#local').textContent=last?t('Sistema online','System online'):last===null?t('Sem conexão','Disconnected'):t('Conectando','Connecting')
    $('#local').classList.toggle('up',!!last)
    $('#machineStamp').textContent=last?at.toLocaleTimeString(document.documentElement.lang,{timeZone,hourCycle:'h23'}):'—'
    $('#meters').innerHTML=meter(last?.cpu,'CPU','#36cdff',last?t('Carga ','Load ')+last.load.toFixed(2):'—')+
      meter(mem?100*(1-last.free/mem):null,t('Memória','Memory'),'#a683ff',mem?free(last.free):'—')+
      meter(disk?100*(1-last.disk/disk):null,t('Disco','Disk'),'#32e9ce',disk?free(last.disk):'—')
  }
  function render(current,data,stats,loaded,select){
    motion();clock();gauges()
    links.forEach(([,key,pt,en],i)=>label(shortcuts[i],t(pt,en)))
    label($('#brandIcon'),'MyJarvis · 2.0.0')
    label(core,t('Conversar com Jarvis','Chat with Jarvis'))
    label(stage,t('Central de Homologação','Staging center'))
    stage.innerHTML=icon('pr')+'<span>'+t('Homologação','Staging')+'</span>'+icon('arrow')
    $('#sync').innerHTML=icon('sync')+'<span>'+t('Atualizar GitHub','Refresh GitHub')+'</span>'
    label($('#sync'),t('Atualizar GitHub','Refresh GitHub'))
    $('#desktopOpen').innerHTML=icon('cpu')+'<span>'+t('Controlar Mac','Control Mac')+'</span>'
    label($('#desktopOpen'),t('Pedir as permissões para controlar o Mac','Ask for the permissions to control this Mac'))
    $('#brief').innerHTML=icon('download')+t('Baixar resumo','Download brief')
    $('#projectName').textContent=current
    $('#actTitle').innerHTML=icon('chart')+t('Atividade dos agentes','Agent activity')
    $('#machineTitle').innerHTML=icon('cpu')+t('Sistema local','Local system')
    const period=$('#period')
    const n=period.value||'20'
    period.replaceChildren(...[10,20,60].map(v=>new Option(t('Últimas ','Last ')+v+t(' execuções',' runs'),v)))
    period.value=n;period.ariaLabel=t('Execuções recentes','Recent runs')
    plot()
    const nav=$('#projectTabs')
    nav.replaceChildren()
    Object.entries(projects).forEach(([name,repos],i)=>{
      const rows=repos.map(repo=>stats.find(r=>r.repo===repo))
      const prs=rows.every(r=>r&&!r.stale&&!r.error&&Number.isInteger(r.prs))?rows.reduce((n,r)=>n+r.prs,0):'—'
      const todo=loaded?data[name].filter(m=>!m.note&&!m.done).length:'—'
      const b=button(nav,'<span class="pbrand"><i>'+(badges[i]||name.slice(0,2).toUpperCase())+'</i><b></b>'+icon('arrow')+'</span><span class="counts"></span>',()=>{
        select(name)
        const active=$('#projectTabs button.active')
        active.focus({preventScroll:true})
        jump('#workspace')
      })
      b.style.setProperty('--tone',accents[i%accents.length]);b.classList.toggle('active',current===name)
      b.setAttribute('aria-pressed',current===name)
      b.querySelector('b').textContent=name
      b.querySelector('.counts').innerHTML=[[repos.length,t(repos.length===1?'Repositório':'Repositórios',repos.length===1?'Repository':'Repositories')],[prs,t('PRs abertos','Open PRs')],[todo,t('Pendentes','Pending')]].map(([value,key])=>'<span><b>'+value+'</b><small>'+key+'</small></span>').join('')
    })
    requestAnimationFrame(()=>{wires();active()})
  }
  return {render,health(value){last=value;at=new Date();gauges();history()},actions(){
    $('#daily').insertAdjacentHTML('afterbegin',icon('day'))
    $('#report').insertAdjacentHTML('afterbegin',icon('file'))
  }}
}
