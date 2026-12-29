import {readPage,address} from './web.mjs'
import {grounded} from './actions.mjs'
import {simple} from './voice-utils.js'
import {folders} from './mac.mjs'
import {repeats} from './tasks.mjs'
import {services} from './connectors.mjs'

// What each tool really does. Descriptions are for Claude, `title` is for the
// panel and `summary` is the exact action Edson hears before a "sim".
const plain=text=>Object.assign(Error(text),{plain:true})
const str=(description,maxLength=300,more={})=>({type:'string',description,maxLength,...more})
const int=description=>({type:'integer',description,minimum:1})
const input=(properties={},required=Object.keys(properties))=>({type:'object',properties,required})
const text=value=>({text:typeof value==='string'?value:JSON.stringify(value)})
const when=ms=>new Date(ms).toLocaleString('pt-BR',{weekday:'long',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})
const each={none:'',hourly:', a cada hora',daily:', todos os dias',weekdays:', de segunda a sexta',weekly:', toda semana',monthly:', todo mês'}
// Said by him, so it is his order. Otherwise the words came from the model.
const his=(value,turn)=>grounded(value,turn.phrase||'')?'local':'change'

export function toolbox({files,projects,memory,facts,tasks,connectors,workshop,mac,claude,evidence,status,settings,fetchPage=readPage}){
  const project=(args,ctx)=>{
    if(!args.project)return ctx.project
    const p=projects.find(args.project)
    if(!p)throw plain('não achei o projeto '+args.project)
    return p
  }
  const where={project:str('Project name. Leave out for the open project.',60)}
  const hands=async(command,ctx)=>{
    const r=await mac.act(command,{project:ctx.project,en:ctx.en,question:command.question})
    if(r?.type==='proposal'){ctx.turn.handover=r;return text('Not done yet: '+r.say)}
    if(r?.type!=='done')throw plain(r?.say||'o Mac não respondeu')
    return {text:r.say,say:r.say}
  }
  const app=name=>{const a=name?mac.find(name):null;if(name&&!a)throw plain('não achei o aplicativo '+name);return a||undefined}
  const at={app:str('App name. Leave out for the one used last.',60)}
  const job=id=>tasks.one(id)?.title||'tarefa '+id
  return [
    // Looking
    {name:'get_status',title:'Ver o estado do sistema',risk:'read',description:'State of this Mac and of Jarvis: memory, disk, tasks running, autonomy level.',input:input(),summary:()=>'Ver o estado do sistema',run:async()=>text(await status())},
    {name:'list_projects',title:'Listar projetos',risk:'read',description:'All projects with repositories, open tasks and local copies on this Mac.',input:input(),summary:()=>'Listar projetos',
      run:async()=>{const local=await workshop.clones();return text(projects.list().map(p=>({...p,open_tasks:memory.list(p.name).filter(n=>!n.note&&!n.done).length,local:local.filter(c=>p.repos.includes(c.repo)).map(c=>c.repo)})))}},
    {name:'get_project_context',title:'Ler o contexto de um projeto',risk:'read',taints:true,description:'Tasks, decisions and recent GitHub data (PRs, issues, files) of one project, for questions about its progress, problems or history.',
      input:input({...where,question:str('What you want to know',400)},['question']),summary:a=>'Consultar o projeto '+(a.project||'aberto'),timeout:60000,
      run:async(a,ctx)=>{const p=project(a,ctx);return text({project:p,notes:memory.list(p).slice(0,40).map(n=>({id:n.id,kind:n.architecture?'architecture':n.note?'decision':'task',done:n.done,text:n.text})),github:(await evidence(p,a.question)).text||'none'})}},
    {name:'git_status',title:'Ver mudanças no código local',risk:'read',description:'Branch, unsaved changes and last commits of a local repository.',input:input({repo:str('Repository name',60)}),summary:a=>'Ver mudanças em '+a.repo,run:async a=>text(await workshop.status(a.repo))},
    {name:'search_memory',title:'Buscar na memória e nas conversas',risk:'read',description:'Search saved memories and all past conversations, such as "what did we do yesterday" or "that idea about pricing". Leave query empty and set days to list recent turns.',
      input:input({query:str('Words to find',120),days:int('Only the last N days')},[]),summary:a=>'Buscar na memória: '+(a.query||'recentes'),
      run:async a=>{
        const words=simple(a.query||'').split(' ').filter(w=>w.length>2),hit=t=>!words.length||words.some(w=>simple(t).includes(w))
        const since=a.days?Date.now()-a.days*86400000:0
        return text({memories:facts.list().filter(f=>hit(f.text)),conversations:memory.search(since,400).filter(r=>hit(r.question+' '+r.answer)).slice(0,20).map(r=>({project:r.project,when:r.at?new Date(r.at).toLocaleString('sv-SE'):'date unknown',edson:r.question.slice(0,300),jarvis:r.answer.slice(0,400)}))})}},
    {name:'list_files',title:'Listar arquivos',risk:'read',private:true,taints:true,description:'List one folder (Documentos, Downloads, Mesa, Jarvis or a repository name, optionally with subfolders). Leave path out for the list of folders.',input:input({path:str('Folder',400)},[]),summary:a=>'Listar '+(a.path||'as pastas'),run:async a=>text(await files.list(a.path))},
    {name:'search_files',title:'Procurar arquivos pelo nome',risk:'read',private:true,taints:true,description:'Find files and folders by words of their name, newest first.',input:input({name:str('Words of the name',120),folder:str('Only inside this folder',400)},['name']),summary:a=>'Procurar '+a.name,run:async a=>text(await files.search(a.name,a.folder))},
    {name:'read_file',title:'Ler arquivo de texto',risk:'read',private:true,taints:true,description:'Read a text or code file. For PDF, images or a question about a document use analyze_document.',input:input({path:str('Path from list_files or search_files',600)}),summary:a=>'Ler '+a.path,
      run:async a=>{const f=await files.read(a.path);if(f.kind!=='text')throw plain('use analyze_document para esse tipo de arquivo');return text({file:f.file,text:f.text.slice(0,24000),cut:f.text.length>24000})}},
    {name:'analyze_document',title:'Analisar documento ou imagem',risk:'read',private:true,taints:true,timeout:100000,description:'Answer a question about a PDF, image, Word or text file: summary, dates, values, what a picture shows.',input:input({path:str('Path from list_files or search_files',600),question:str('What to find out',600)}),summary:a=>'Analisar '+a.path,
      run:async(a,ctx)=>{const f=await files.read(a.path);return text({file:f.file,answer:await claude.document(f,a.question,ctx.en,ctx.signal)})}},
    {name:'read_webpage',title:'Ler página da internet',risk:'read',taints:true,description:'Open one public web page and read its text and links. After a search or another page, only addresses that appeared there or that he said can be opened.',input:input({url:str('Full address',1500)}),summary:a=>'Ler a página '+a.url.slice(0,200),
      run:async(a,ctx)=>{
        const url=address(a.url),{turn}=ctx
        // An address made up by the model could carry private words out.
        const given=turn.seen.includes(url.href)||turn.seen.includes(url.href.replace(/\/$/,''))||url.pathname==='/'&&!url.search
        if(turn.private)throw plain('já li dados seus neste pedido, então não abro páginas junto. Peça em outra frase')
        if(turn.tainted&&!given&&!simple(turn.phrase||'').includes(simple(url.hostname)))throw plain('esse endereço não apareceu na busca nem no pedido')
        const page=await fetchPage(url.href,ctx.signal)
        turn.seen+='\n'+page.url+'\n'+page.links.join('\n')
        return text(page)}},
    {name:'use_service',title:'Consultar Agenda, Gmail, Drive e Notion',risk:'read',private:true,taints:true,timeout:110000,description:'Ask a question about his Google Calendar, Gmail, Google Drive or Notion. Reading only. Takes 5 to 20 seconds.',input:input({service:str('Service',20,{enum:Object.keys(services)}),question:str('A complete question with dates, names and what to return',600)}),summary:a=>'Consultar '+services[a.service].title,
      run:async(a,ctx)=>text(await connectors.ask(a.service,a.question,ctx.signal,ctx.en))},
    {name:'list_integrations',title:'Ver integrações',risk:'read',description:'Which outside services exist and when each one last answered.',input:input(),summary:()=>'Ver integrações',run:async()=>text(connectors.state())},
    {name:'list_tasks',title:'Ver tarefas e lembretes',risk:'read',description:'Background tasks with state and progress, plus active reminders and routines. For "o que você está fazendo", "mostre o progresso".',input:input(),summary:()=>'Ver tarefas e lembretes',
      run:async()=>text({background:tasks.list(12).map(j=>({id:j.id,title:j.title,state:j.state,last_step:j.steps.at(-1)?.text,result:j.result?.slice(0,900),error:j.error,waiting_for:j.ask})),reminders:tasks.routines().map(r=>({id:r.id,kind:r.kind,text:r.text,next:when(r.at),repeat:r.repeat}))})},
    {name:'get_settings',title:'Ver configurações',risk:'read',description:'Current autonomy level, model, monthly limit and private mode. He changes these in the panel only.',input:input(),summary:()=>'Ver configurações',run:async()=>{const {grants,...s}=settings.read();return text(s)}},
    {name:'look_at_screen',title:'Olhar a janela de um app',risk:'read',private:true,taints:true,panel:true,timeout:60000,description:'Look at the window of an app and answer a question about it.',input:input({...at,question:str('What to look for',300)},['question']),summary:a=>'Olhar a tela'+(a.app?' de '+a.app:''),
      run:async(a,ctx)=>{const r=await mac.act({action:'look',app:app(a.app),question:a.question},{project:ctx.project,en:ctx.en});return text(r.say)}},
    // This Mac
    {name:'open_website',title:'Abrir site no navegador',risk:'local',panel:true,description:'Open a site in his own browser, with his sign-ins: YouTube, Gmail, a search page, any address. To read a page yourself use read_webpage.',input:input({url:str('Address. For a search use the search address of the site.',1500)}),summary:a=>'Abrir '+a.url.slice(0,200)+' no navegador',run:(a,ctx)=>hands({action:'site',url:address(a.url)},ctx)},
    {name:'open_app',title:'Abrir aplicativo ou pasta',risk:'local',panel:true,description:'Open an installed app, or one of the folders Downloads, Documentos, Mesa, Imagens, Filmes.',input:input({name:str('App or folder',60)}),summary:a=>'Abrir '+a.name,
      run:(a,ctx)=>{const f=folders[simple(a.name)];return hands(f?{action:'folder',name:f,said:a.name}:{action:'open',app:app(a.name)},ctx)}},
    {name:'new_tab',title:'Abrir nova aba',risk:'local',panel:true,harmless:true,description:'Open an empty tab in the browser.',input:input(at,[]),summary:()=>'Abrir uma nova aba',run:(a,ctx)=>hands({action:'tab',app:app(a.app)},ctx)},
    {name:'close_tab',title:'Fechar a aba da frente',risk:(a,turn)=>/\b(?:fech|clos)\w*/.test(simple(turn.phrase||''))?'local':'change',panel:true,description:'Close the tab in front in Safari or Chrome, only when he asks. It cannot quit an app or close all tabs.',input:input(at,[]),summary:a=>'Fechar a aba da frente'+(a.app?' em '+a.app:''),run:(a,ctx)=>hands({action:'close',app:app(a.app)},ctx)},
    {name:'move_window',title:'Levar o navegador para outra tela',risk:'local',panel:true,harmless:true,description:'Move the window of Safari or Chrome, with all its tabs, to another display.',input:input({to:str('Display',10,{enum:['main','second','other']}),...at},['to']),summary:()=>'Levar o navegador para outra tela',run:(a,ctx)=>hands({action:'move',to:a.to,app:app(a.app)},ctx)},
    {name:'scroll_page',title:'Rolar a janela',risk:'local',panel:true,description:'Scroll a window by one step.',input:input({direction:str('Direction',4,{enum:['down','up']}),...at},['direction']),summary:()=>'Rolar a tela',run:(a,ctx)=>hands({action:'scroll',dy:a.direction==='up'?-600:600,app:app(a.app)},ctx)},
    {name:'click_element',title:'Clicar em botão ou link',risk:(a,turn)=>his(a.name,turn),panel:true,description:'Click one button or link by its visible name. Buttons that buy, send, publish, delete or accept are refused.',input:input({name:str('Visible name',80),...at},['name']),summary:a=>'Clicar em '+a.name+(a.app?' em '+a.app:''),run:(a,ctx)=>hands({action:'click',name:a.name,app:app(a.app)},ctx)},
    {name:'type_text',title:'Digitar no campo ativo',risk:(a,turn)=>his(a.text,turn),panel:true,description:'Type one line in the field that is active, without pressing Enter. Never passwords, codes or card numbers.',input:input({text:str('Text',500),...at},['text']),summary:a=>'Digitar: '+a.text,run:(a,ctx)=>hands({action:'type',text:a.text,app:app(a.app)},ctx)},
    // The panel itself
    {name:'open_project',title:'Trocar o projeto aberto',risk:'local',panel:true,harmless:true,description:'Switch the panel to a project.',input:input({project:str('Project',60)}),summary:a=>'Abrir o projeto '+a.project,run:async(a,ctx)=>{const p=project(a,ctx);ctx.ui({project:p});return text('Opened '+p)}},
    {name:'show_panel',title:'Mostrar parte do painel',risk:'local',panel:true,harmless:true,description:'Show a part of the panel to him.',input:input({section:str('Section',20,{enum:['tasks','notices','memory','permissions','integrations','voice','log','missions','agents','github','audit']})}),summary:a=>'Mostrar '+a.section,run:async(a,ctx)=>{ctx.ui({show:a.section});return text('Shown')}},
    {name:'adjust_voice',title:'Ajustar a voz do Jarvis',risk:'local',panel:true,harmless:true,description:'Change how Jarvis itself sounds or listens.',input:input({change:str('Change',20,{enum:['slower','faster','louder','quieter','male','female','mute_microphone','wake_word_on','wake_word_off']})}),summary:a=>'Ajustar a voz: '+a.change,run:async(a,ctx)=>{ctx.ui({voice:a.change});return text('Applied from the next sentence on')}},
    // Memory
    {name:'save_memory',title:'Guardar na memória',risk:(a,turn)=>his(a.fact,turn),description:'Keep a lasting fact or preference about him, as one sentence in the third person in Portuguese. Only what he said himself.',input:input({fact:str('Fact',240)}),summary:a=>'Guardar na memória: '+a.fact,run:async a=>{const f=facts.add(a.fact);return {text:'Saved: '+f,say:'Guardei: '+f}}},
    {name:'update_memory',title:'Corrigir uma memória',risk:'change',description:'Correct a saved memory. Get its id from search_memory.',input:input({id:int('Memory id'),fact:str('New text',240)}),summary:a=>'Trocar a memória "'+(facts.list().find(f=>f.id===a.id)?.text||'?')+'" por "'+a.fact+'"',run:async a=>{facts.update(a.id,a.fact);return {text:'Updated',say:'Memória corrigida.'}}},
    {name:'delete_memory',title:'Esquecer uma memória',risk:'critical',description:'Forget one saved memory for good. Get its id from search_memory.',input:input({id:int('Memory id')}),summary:a=>'Esquecer: '+(facts.list().find(f=>f.id===a.id)?.text||'memória '+a.id),run:async a=>{if(!facts.remove(a.id))throw plain('não achei essa memória');return {text:'Forgotten',say:'Esqueci.'}}},
    // Work
    {name:'create_task',title:'Criar missão no projeto',risk:'change',description:'Add a task to the list of a project, for Edson or the team to do. Not for work you should do yourself.',input:input({text:str('Task',500),...where},['text']),summary:(a,t)=>'Criar a missão em '+(a.project||t.project)+': '+a.text,run:async(a,ctx)=>{const p=project(a,ctx);memory.notes({action:'add',project:p,text:a.text,note:false});ctx.ui({notes:true});return {text:'Created in '+p,say:'Missão criada.'}}},
    {name:'complete_task',title:'Concluir missão',risk:'change',description:'Mark a project task as done. Get its id from get_project_context.',input:input({id:int('Task id'),...where},['id']),summary:(a,t)=>'Concluir a missão: '+(memory.list(projects.find(a.project||t.project)||t.project).find(n=>n.id===a.id)?.text||a.id),
      run:async(a,ctx)=>{const p=project(a,ctx);if(!memory.list(p).some(n=>n.id===a.id&&!n.note&&!n.done))throw plain('não achei essa missão aberta');memory.notes({action:'toggle',project:p,id:a.id,done:true});ctx.ui({notes:true});return {text:'Done',say:'Missão concluída.'}}},
    {name:'record_decision',title:'Registrar decisão',risk:'change',description:'Record a decision taken in a project.',input:input({text:str('Decision',500),...where},['text']),summary:(a,t)=>'Registrar a decisão em '+(a.project||t.project)+': '+a.text,run:async(a,ctx)=>{memory.notes({action:'add',project:project(a,ctx),text:a.text,note:true});ctx.ui({notes:true});return {text:'Recorded',say:'Decisão registrada.'}}},
    {name:'create_file',title:'Criar arquivo',risk:'local',contained:true,description:'Create a new text file in his Jarvis folder: report, draft, list, table (.csv), page (.html). Write the full final content.',input:input({name:str('Name with extension, optionally with folders, such as Relatórios/Semana.md',160),content:str('Full content',60000)}),summary:a=>'Criar o arquivo '+a.name+' na pasta Jarvis',run:async a=>{const f=files.create(a.name,a.content);return {text:'Created '+f,say:'Arquivo criado na pasta Jarvis.'}}},
    {name:'update_file',title:'Alterar arquivo da pasta Jarvis',risk:'change',description:'Replace the content of a file in the Jarvis folder. The old version is kept.',input:input({name:str('Path inside the Jarvis folder',300),content:str('Full new content',60000)}),summary:a=>'Alterar o arquivo '+a.name+', guardando a versão atual',run:async a=>{const f=files.update(a.name,a.content);return {text:'Updated '+f.file+'; old version in '+f.copy,say:'Arquivo alterado. Guardei a versão anterior.'}}},
    {name:'create_project',title:'Criar projeto',risk:'local',description:'Create a project in the panel with a folder of its own.',input:input({name:str('Name',40)}),summary:a=>'Criar o projeto '+a.name,run:async(a,ctx)=>{const p=projects.create(a.name);ctx.ui({reload:true});return {text:'Created '+p.name+' at '+p.file,say:'Projeto '+p.name+' criado.'}}},
    {name:'rename_project',title:'Renomear projeto',risk:'change',description:'Rename a project that he created here.',input:input({project:str('Current name',60),name:str('New name',40)}),summary:a=>'Renomear o projeto '+a.project+' para '+a.name,run:async(a,ctx)=>{const r=projects.rename(a.project,a.name);ctx.ui({reload:true});return {text:'Renamed',say:'Agora ele se chama '+r.name+'.'}}},
    {name:'archive_project',title:'Arquivar ou reabrir projeto',risk:'change',description:'Archive a project that he created here, or bring it back. Nothing is deleted.',input:input({project:str('Project',60),restore:{type:'boolean',description:'true to bring it back'}},['project']),summary:a=>(a.restore?'Reabrir':'Arquivar')+' o projeto '+a.project,run:async(a,ctx)=>{const p=a.restore?projects.restore(a.project):projects.archive(a.project);ctx.ui({reload:true});return {text:'Done',say:'Projeto '+p+(a.restore?' reaberto.':' arquivado.')}}},
    {name:'backup_project',title:'Fazer cópia de segurança do código',risk:'local',timeout:180000,description:'Save a full copy (files and history) of a local repository on this Mac.',input:input({repo:str('Repository',60)}),summary:a=>'Fazer uma cópia de '+a.repo,run:async a=>{const b=await workshop.backup(a.repo);return {text:'Saved '+b.files+' files: '+b.file+' and history: '+b.bundle,say:'Cópia feita.'}}},
    // Later and in the background
    {name:'create_reminder',title:'Criar lembrete',risk:'local',description:'Remind him at a time, once or repeating. Work out the exact local date and time from the current one.',input:input({text:str('What to remind',300),at:str('Local time as YYYY-MM-DDTHH:MM',19),repeat:str('Repetition',10,{enum:repeats})},['text','at']),summary:a=>'Criar o lembrete "'+a.text+'" para '+when(new Date(a.at))+each[a.repeat||'none'],
      run:async(a,ctx)=>{const r=tasks.schedule({project:ctx.project,kind:'reminder',text:a.text,at:local(a.at),repeat:a.repeat});return {text:'Reminder '+r.id+' set for '+when(r.at)+each[a.repeat||'none'],say:'Lembrete criado para '+when(r.at)+'.'}}},
    {name:'schedule_task',title:'Agendar rotina',risk:'change',description:'Have Jarvis do a task by itself later or repeatedly, such as "every day at 8 tell me my agenda" or "every Monday write a report". It runs without him, so write the request complete and self-contained. For "tell me when the price drops", schedule a repeated check that compares and reports.',input:input({request:str('Complete request',1500),at:str('First run, local time as YYYY-MM-DDTHH:MM',19),repeat:str('Repetition',10,{enum:repeats})},['request','at','repeat']),summary:a=>'Agendar para '+when(new Date(a.at))+each[a.repeat]+': '+a.request,
      run:async(a,ctx)=>{const r=tasks.schedule({project:ctx.project,kind:'task',text:a.request,at:local(a.at),repeat:a.repeat});return {text:'Routine '+r.id+' first runs '+when(r.at),say:'Agendado para '+when(r.at)+'.'}}},
    {name:'start_background_task',title:'Começar tarefa em segundo plano',risk:'local',description:'Start longer work with several steps (research, comparison, report) that goes on while he does other things. He is told when it ends. Write the request complete and self-contained.',input:input({title:str('Short title',100),request:str('Complete request with every detail',3000),...where},['title','request']),summary:a=>'Começar em segundo plano: '+a.title,
      run:async(a,ctx)=>{const id=tasks.add({project:project(a,ctx),title:a.title,request:a.request});return {text:'Started as task '+id,say:'Comecei. Aviso quando terminar.'}}},
    {name:'code_task',title:'Programar em uma cópia do projeto',risk:'change',description:'Have the programming agent read, fix, improve or test the code of a local repository, in a separate copy on its own branch. Nothing is committed, pushed or deployed.',input:input({repo:str('Repository',60),request:str('Complete technical request',3000)}),summary:a=>'Programar em uma cópia de '+a.repo+': '+a.request.slice(0,300),
      run:async(a,ctx)=>{const c=await workshop.clone(a.repo),owner=projects.list().find(p=>p.repos.includes(c.repo))?.name||ctx.project,id=tasks.add({project:owner,kind:'code',title:c.repo+': '+a.request.slice(0,80),request:JSON.stringify({repo:c.repo,request:a.request})});return {text:'Started as task '+id,say:'O agente de programação começou. Aviso quando terminar.'}}},
    {name:'control_task',title:'Pausar, retomar ou cancelar tarefa',risk:'local',description:'Cancel, pause, resume or retry a background task. Get its id from list_tasks.',input:input({id:int('Task id'),action:str('Action',10,{enum:['cancel','pause','resume','retry']})}),summary:a=>({cancel:'Cancelar',pause:'Pausar',resume:'Retomar',retry:'Repetir'}[a.action])+': '+job(a.id),run:async a=>{const j=tasks.control(a.id,a.action);return {text:'Now '+j.state,say:'Feito.'}}},
    {name:'cancel_reminder',title:'Cancelar lembrete ou rotina',risk:'local',description:'Turn off a reminder or routine. Get its id from list_tasks.',input:input({id:int('Reminder id')}),summary:a=>'Cancelar: '+(tasks.routines().find(r=>r.id===a.id)?.text||'lembrete '+a.id),run:async a=>{if(!tasks.stopRoutine(a.id))throw plain('não achei esse lembrete');return {text:'Cancelled',say:'Cancelado.'}}},
    // Outside
    {name:'create_event',title:'Criar evento na Google Agenda',risk:'critical',timeout:110000,description:'Put an event in his Google Calendar, without guests. For a simple reminder use create_reminder.',input:input({title:str('Title',150),start:str('Local start YYYY-MM-DDTHH:MM',19),end:str('Local end YYYY-MM-DDTHH:MM',19),place:str('Place',200)},['title','start','end']),summary:a=>'Criar na Google Agenda "'+a.title+'", '+when(new Date(a.start)),
      run:async(a,ctx)=>{local(a.start);local(a.end);const r=await connectors.write('calendar',a,ctx.signal,ctx.en);return {text:r,say:r}}},
    {name:'create_email_draft',title:'Criar rascunho no Gmail',risk:'critical',timeout:110000,description:'Write a draft in his Gmail. It is never sent: he reviews and sends it himself.',input:input({to:str('Address he said or that you found in his mail',200),subject:str('Subject',200),body:str('Full text',6000)},['subject','body']),summary:a=>'Criar um rascunho no Gmail'+(a.to?' para '+a.to:'')+', assunto "'+a.subject+'"',
      run:async(a,ctx)=>{const r=await connectors.write('gmail',a,ctx.signal,ctx.en);return {text:r,say:r}}}
  ]
}
export function local(value){
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(value)||!Number.isFinite(new Date(value).getTime()))throw plain('a data não está clara')
  return value
}
