let currentRoute=location.pathname+location.search,openingDeepLink=false;
function boardPath(id){return id==='mine'?'/my-tasks':id===0?'/board/no-project':data.projects.find(p=>p.id===id)?.public_id?'/board/'+data.projects.find(p=>p.id===id).public_id:'/'}
function setBoardUrl(id,replace=false){let url=boardPath(id);if(location.pathname+location.search!==url)history[replace?'replaceState':'pushState'](null,'',url);currentRoute=url}
function isTaskPath(path){return /^\/t\//.test(path)||/^\/board\/[^/]+\/task\//.test(path)}
function selectProject(id){let changed=active!==id;active=id;filter='';boardView='board';statsType='';setBoardUrl(id);render();let board=$('#board'),project=data.projects.find(p=>p.id===id),loading=project&&projectFilters(project).completion==='done'||id==='mine'&&mineIncludeDone||id===0&&orphanDone;if(loading&&board)board.innerHTML='<p role="status">Cargando tareas…</p>';refresh().then(updated=>{if(updated&&changed&&active===id)$('#board')?.classList.add('view-appear')}).catch(err=>{if(active===id&&loading&&board?.isConnected)board.innerHTML='<p role="alert">No se pudieron cargar las tareas. Vuelve a abrir el tablero.</p>';toast(err.message)})}
function setBoardView(view){closeStatusMenu();endListDrag();let changed=boardView!==view;boardView=view;render();if(changed)$('#board')?.classList.add('view-appear')}
function taskContextProjects(task){
  if(!task.has_projects)return [];
  return [...new Set([...task.placements.map(x=>x.project_id),...(task.inherited_project_ids||[])])].filter(id=>data.projects.some(p=>p.id===id));
}
function taskPath(task){let projects=taskContextProjects(task),project=projects.includes(active)?active:(projects[0]??0);return boardPath(project)+'/task/'+task.public_id}
function taskLink(task){return new URL(taskPath(task),location.origin).href}
function setTaskUrl(task,replace=false){let url=taskPath(task),sameTask=isTaskPath(location.pathname)&&location.pathname.toLowerCase().endsWith('/'+task.public_id.toLowerCase());if(location.pathname+location.search!==url)history[replace||sameTask?'replaceState':'pushState'](active==='mine'?{returnTo:'mine'}:null,'',url);currentRoute=url}
async function copyTaskLink(id){
  let task=data.tasks.find(t=>t.id===id);if(!task?.public_id)return toast('El enlace no está disponible');let url=taskLink(task);
  try{if(!navigator.clipboard?.writeText)throw Error('Portapapeles no disponible');await navigator.clipboard.writeText(url)}
  catch(e){let field=document.createElement('textarea');field.value=url;field.style.cssText='position:fixed;left:-10000px;top:0';document.body.appendChild(field);field.select();let ok=false;try{ok=document.execCommand('copy')}catch{}field.remove();if(!ok)return toast('No se pudo copiar el enlace')}
  toast('Enlace copiado');
}
async function openDeepLink(){
  if(location.pathname==='/'){setBoardUrl(active,true);render();return}
  if(location.pathname==='/my-tasks'){active='mine';boardView='board';render();await refresh();currentRoute=location.pathname+location.search;return}
  let taskMatch=location.pathname.match(/^\/board\/([^/]+)\/task\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  let legacyMatch=location.pathname.match(/^\/t\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  if(taskMatch||legacyMatch){
    let task=data.tasks.find(t=>t.public_id?.toLowerCase()===(taskMatch?taskMatch[2]:legacyMatch[1]).toLowerCase());
    if(!task){let path=location.pathname,request=++dataRequest,epoch=mutationEpoch;try{let snapshot=await api('data?task_id='+encodeURIComponent(taskMatch?taskMatch[2]:legacyMatch[1]));if(request!==dataRequest||epoch!==mutationEpoch||path!==location.pathname)return;data=snapshot;task=data.tasks.find(t=>t.public_id?.toLowerCase()===(taskMatch?taskMatch[2]:legacyMatch[1]).toLowerCase())}catch(err){toast(err.message);return}}
    if(!task){setBoardUrl(active,true);toast('Tarea no encontrada o sin acceso');return}
    let projects=taskContextProjects(task),raw=taskMatch?taskMatch[1]:new URLSearchParams(location.search).get('project');
    let requested=raw==='no-project'?0:raw&&/^\d+$/.test(raw)?Number(raw):data.projects.find(p=>p.public_id?.toLowerCase()===raw?.toLowerCase())?.id;
    let valid=requested===0?!task.has_projects:requested!=null&&projects.includes(requested);
    active=history.state?.returnTo==='mine'?'mine':valid?requested:(projects[0]??0);boardView='board';filter='';render();
    openingDeepLink=true;try{await openTask(task.id);if(data.projects.find(p=>p.id===active)&&projectFilters(data.projects.find(p=>p.id===active)).completion==='done')await refresh()}finally{openingDeepLink=false}
    if(raw&&!valid)toast('El tablero del enlace no está disponible; se abrió la tarea en una vista accesible');
    currentRoute=location.pathname+location.search;return;
  }
  let boardMatch=location.pathname.match(/^\/board\/([^/]+)$/i);
  if(boardMatch){
    let value=boardMatch[1].toLowerCase(),project=data.projects.find(p=>p.public_id?.toLowerCase()===value);
    if(value==='no-project'||project){active=project?.id??0;boardView='board';filter='';statsType='';render();await refresh()}
    else{setBoardUrl(active,true);toast('Tablero no encontrado o sin acceso')}
    currentRoute=location.pathname+location.search;return;
  }
}
window.addEventListener('popstate',async()=>{if(!data)return;if(!await closeModal(false,false,true)){history.pushState(null,'',currentRoute);return}taskId=null;await openDeepLink();if(location.pathname==='/'){setBoardUrl(active,true);render()}currentRoute=location.pathname+location.search});

