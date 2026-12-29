const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
console.log('[Flujo] Movimiento reducido:',window.matchMedia('(prefers-reduced-motion: reduce)').matches?'activo':'inactivo');
let data=null, active=null, taskId=null, dragged=null, filter='', typeDraft=null, statusDrag=null, dragPlaceholder=null, dragSource=null, dragOffsetY=0, dragSaving=false;
let dragScrollTimer=null, dragScrollColumn=null, dragScrollY=0;
let taskTab='detalle', boardView='board', statsMonth='', statsType='', statsRequest=0, taskDraft=null;
const cardMotion=new WeakMap();
let columnDrag=null, columnGhost=null, columnSource=null, columnSaving=false;
const columnMotion=new WeakMap();
let dataRequest=0, mutationEpoch=0, pendingMutations=0;
const pendingTaskDrafts=new Map();
async function api(path,body,background=false){if(body){mutationEpoch++;pendingMutations++}try{let r=await fetch('/api/'+path,{method:body?'POST':'GET',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});if(r.status===429){let error=Error('Demasiados intentos. Espera un momento y vuelve a intentarlo.');error.status=429;throw error}let d=await r.json();if(!r.ok){if(!background&&(d.blocked||d.password_change_required||r.status===401)&&taskDraft){clearTimeout(taskDraft.timer);clearTimeout(taskDraft.descriptionTimer);taskDraft.denied=true;taskDraft.status.textContent='Acceso perdido; conserva y copia tu borrador';}else if(!background&&d.blocked)showBlocked();else if(!background&&d.password_change_required)showPasswordChange();let error=Error(d.error||'Ocurrió un error');error.status=r.status;error.conflict=d.conflict;throw error}if(d.disabled_automations?.length)showDisabledAutomations(d.disabled_automations);if(d.executed_automations?.length)showExecutedAutomations(d.executed_automations);return d}finally{if(body){pendingMutations--;mutationEpoch++}}}
let executedAutomationTimer=null,pendingExecutedAutomations=[],shownExecutedAutomations=[];
function showExecutedAutomations(names){
  if(disabledAutomationDialog){pendingExecutedAutomations.push(...names);return}
  shownExecutedAutomations.push(...names);
  let notice=$('#executedAutomationNotice');
  if(!notice){notice=document.createElement('div');notice.id='executedAutomationNotice';notice.setAttribute('role','status');document.body.appendChild(notice)}
  notice.textContent=shownExecutedAutomations.length===1?`⚡ Automatización ejecutada: ${shownExecutedAutomations[0]}`:`⚡ ${shownExecutedAutomations.length} automatizaciones ejecutadas: ${shownExecutedAutomations.join(', ')}`;
  clearTimeout(executedAutomationTimer);executedAutomationTimer=setTimeout(()=>{notice.remove();shownExecutedAutomations=[]},8000);
}
let disabledAutomationQueue=[],disabledAutomationDialog=null;
function disabledAutomationItems(){return disabledAutomationQueue.map(rule=>`<li><strong>${esc(rule.name)}</strong> · ${esc(rule.project_name)}: ${esc(rule.reason)}</li>`).join('')}
function showDisabledAutomations(rules){
  disabledAutomationQueue.push(...rules);
  if(disabledAutomationDialog){disabledAutomationDialog.querySelector('ul').innerHTML=disabledAutomationItems();return}
  let dialog=disabledAutomationDialog=document.createElement('dialog');dialog.className='dialog automation-notice';dialog.setAttribute('aria-labelledby','automationNoticeTitle');
  dialog.innerHTML=`<h2 id="automationNoticeTitle">Automatizaciones desactivadas</h2><p>El cambio se guardó, pero estas reglas dejaron de funcionar y se desactivaron. Revísalas y corrígelas antes de volver a activarlas.</p><ul></ul><div class="dialog-actions"><button type="button" class="primary">Entendido</button></div>`;
  dialog.querySelector('ul').innerHTML=disabledAutomationItems();document.body.appendChild(dialog);dialog.querySelector('button').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialog.remove();disabledAutomationDialog=null;disabledAutomationQueue=[];if(pendingExecutedAutomations.length){let names=pendingExecutedAutomations;pendingExecutedAutomations=[];showExecutedAutomations(names)}});dialog.showModal();dialog.querySelector('button').focus();
}
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('show');setTimeout(()=>$('#toast').classList.remove('show'),3000)}
function setupTaskTitle(input,task){
  let title=document.createElement('textarea');title.className=input.className;title.name=input.name;title.rows=1;title.required=input.required;title.disabled=input.disabled;title.setAttribute('aria-label','Nombre de la tarea');title.value=task.title;
  input.replaceWith(title);
  function resize(){title.style.height='auto';title.style.height=title.scrollHeight+'px'}
  title.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)e.preventDefault()});
  title.addEventListener('input',()=>{
    let original=title.value,lineBreaks=/\r\n|[\r\n\x0b\x0c\x1c-\x1e\u0085\u2028\u2029]/g,clean=original.replace(lineBreaks,' ');
    if(clean!==original){let start=original.slice(0,title.selectionStart).replace(lineBreaks,' ').length,end=original.slice(0,title.selectionEnd).replace(lineBreaks,' ').length;title.value=clean;title.setSelectionRange(start,end)}
    resize();
  });resize();
}
function collapseActivity(list){
  let items=[...list.querySelectorAll(':scope > .activity')];if(items.length<8||list.dataset.expanded==='true')return;
  let hidden=items.slice(4,-1),button=document.createElement('button');button.type='button';button.className='text-button activity-show-previous';button.textContent=`Mostrar ${hidden.length} actualizaciones previas`;
  hidden.forEach(item=>item.hidden=true);hidden[0].before(button);
  button.onclick=()=>{hidden.forEach(item=>item.hidden=false);list.dataset.expanded='true';hidden[0].tabIndex=-1;hidden[0].focus({preventScroll:true});button.remove()};
}
let descriptionCodeCleanup=null;
function modal(html,wide=false){
  descriptionCodeCleanup?.();descriptionCodeCleanup=null;
  closeStatusMenu();
  const container=$('#modal'),replacing=!!container.querySelector('.overlay');
  container.innerHTML=`<div class="overlay${replacing?'':' modal-appear'}"><div class="dialog${wide?' task-dialog':''}">${html}</div></div>`;
  let title=container.querySelector('input.task-title'),task=data?.tasks.find(t=>t.id===taskId);if(title&&task)setupTaskTitle(title,task);
  let activity=container.querySelector('#activityList');if(activity)collapseActivity(activity);
  if(container.querySelector('#taskForm')){let task=data?.tasks.find(t=>t.id===taskId);if(task?.public_id)setTaskUrl(task,openingDeepLink)}
  const overlay=$('#modal .overlay');let startedOnOverlay=false,endedOnOverlay=false;
  overlay.addEventListener('pointerdown',e=>{startedOnOverlay=e.isPrimary&&e.button===0&&e.target===overlay},true);
  overlay.addEventListener('pointerup',e=>{endedOnOverlay=e.isPrimary&&e.button===0&&e.target===overlay},true);
  overlay.addEventListener('click',e=>{if(startedOnOverlay&&endedOnOverlay&&e.target===overlay)closeModal();startedOnOverlay=endedOnOverlay=false});
}
function waitForModalAnimation(element){return new Promise(resolve=>{let timer=setTimeout(finish,240);function finish(e){if(e&&e.target!==element)return;element.removeEventListener('animationend',finish);clearTimeout(timer);resolve()}element.addEventListener('animationend',finish)})}
function updateSyncIndicator(){
  let button=$('#taskSyncIndicator');if(!button)return;
  let drafts=[...pendingTaskDrafts.values()],attention=drafts.some(d=>d.conflict||d.denied||d.retryable===false);
  button.hidden=!drafts.length;button.textContent=attention?'Cambios requieren atención':'Sincronizando cambios';
  button.setAttribute('aria-label',`${button.textContent}: ${drafts.length} ${drafts.length===1?'tarea':'tareas'}`);
}
function syncTaskDraft(draft){
  if(draft.pendingWork||pendingTaskDrafts.get(draft.id)!==draft||draft.conflict||draft.denied||draft.retryable===false)return;
  clearTimeout(draft.retryTimer);
  draft.pendingWork=flushTaskDraft(true,true,draft).then(ok=>{
    draft.pendingWork=null;
    if(pendingTaskDrafts.get(draft.id)!==draft)return;
    if(ok&&!draft.denied){pendingTaskDrafts.delete(draft.id);draft.retryDelay=5000}
    else if(!draft.conflict&&!draft.denied&&draft.retryable!==false){
      let delay=draft.retryDelay||5000;draft.retryDelay=Math.min(delay*2,60000);
      draft.retryTimer=setTimeout(()=>syncTaskDraft(draft),delay);
    }
    updateSyncIndicator();
  }).catch(()=>{draft.pendingWork=null;draft.retryable=false;updateSyncIndicator()});
}
function queueTaskDraft(draft){
  clearTimeout(draft.timer);clearTimeout(draft.descriptionTimer);
  if(!draft.saving&&draft.title.value.trim()===draft.savedTitle&&draft.editor.innerHTML===draft.savedDescription)return;
  pendingTaskDrafts.set(draft.id,draft);updateSyncIndicator();syncTaskDraft(draft);
}
function showPendingTaskDrafts(){
  let dialog=document.createElement('dialog');dialog.className='dialog';dialog.setAttribute('aria-labelledby','pendingTasksTitle');
  dialog.innerHTML=`<div class="dialog-head"><h2 id="pendingTasksTitle">Cambios pendientes</h2><button type="button" aria-label="Cerrar">×</button></div><p class="muted">Los cambios se conservan en esta pestaña. Si necesitan atención, abre la tarea o copia el borrador antes de salir.</p>${[...pendingTaskDrafts.values()].map(d=>`<section class="detail-section"><strong>${esc(d.title.value||'Tarea '+d.id)}</strong><p class="muted">${d.conflict?'Conflicto: abre la tarea para resolverlo.':d.denied||d.retryable===false?'No se pudo guardar: revisa el acceso o copia el borrador.':'Esperando sincronización.'}</p><label>Borrador de descripción<textarea readonly rows="3">${esc(d.editor.innerHTML)}</textarea></label>${data?.tasks.some(t=>t.id===d.id)?`<button type="button" class="outline" data-task="${d.id}">Abrir tarea</button>`:''} <button type="button" class="task-delete" data-discard="${d.id}" ${d.pendingWork?'disabled':''}>Descartar borrador</button></section>`).join('')}`;
  document.body.appendChild(dialog);dialog.querySelector('.dialog-head button').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    let button=e.target.closest('[data-task]');if(button){dialog.close();openTask(Number(button.dataset.task));return}
    button=e.target.closest('[data-discard]');if(!button)return;let id=Number(button.dataset.discard),draft=pendingTaskDrafts.get(id);if(!draft||draft.pendingWork)return;
    let confirmDialog=document.createElement('dialog');confirmDialog.className='dialog confirm-task-delete';confirmDialog.setAttribute('aria-labelledby','discardDraftTitle');
    confirmDialog.innerHTML='<h2 id="discardDraftTitle">¿Descartar borrador?</h2><p>Los cambios pendientes de esta tarea se perderán.</p><div class="dialog-actions"><button type="button" class="outline cancel-button" data-cancel>Cancelar</button><button type="button" class="task-delete" data-confirm>Descartar</button></div>';
    document.body.appendChild(confirmDialog);let cancel=confirmDialog.querySelector('[data-cancel]');cancel.onclick=()=>confirmDialog.close();
    confirmDialog.querySelector('[data-confirm]').onclick=()=>{if(pendingTaskDrafts.get(id)===draft&&!draft.pendingWork){clearTimeout(draft.retryTimer);pendingTaskDrafts.delete(id);updateSyncIndicator()}confirmDialog.close();dialog.close();if(pendingTaskDrafts.size)showPendingTaskDrafts()};
    confirmDialog.addEventListener('close',()=>confirmDialog.remove());confirmDialog.showModal();cancel.focus();
  });
  dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();dialog.querySelector('.dialog-head button').focus();
}
let confirmationDialog=null;
function confirmAction(title,description='',action='Confirmar'){
  if(confirmationDialog)return Promise.resolve(false);
  return new Promise(resolve=>{
    let dialog=document.createElement('dialog'),returnFocus=document.activeElement;confirmationDialog=dialog;
    dialog.className='dialog confirm-task-delete';dialog.setAttribute('aria-labelledby','confirmationTitle');
    dialog.innerHTML=`<h2 id="confirmationTitle">${esc(title)}</h2>${description?`<p>${esc(description)}</p>`:''}<div class="dialog-actions"><button type="button" class="outline cancel-button" data-cancel>Cancelar</button><button type="button" class="task-delete" data-confirm>${esc(action)}</button></div>`;
    document.body.appendChild(dialog);
    dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
    dialog.querySelector('[data-confirm]').onclick=()=>dialog.close('confirm');
    dialog.addEventListener('close',()=>{confirmationDialog=null;dialog.remove();if(returnFocus?.isConnected)returnFocus.focus();resolve(dialog.returnValue==='confirm')});
    dialog.showModal();dialog.querySelector('[data-cancel]').focus();
  });
}
async function closeModal(force=false,animate=!force,fromHistory=false){
  const container=$('#modal'),overlay=container.querySelector('.overlay'),draft=taskDraft;
  const taskOpen=!!overlay?.querySelector('#taskForm');
  if(!force&&automationDraft&&automationProject?.role==='admin'&&overlay?.querySelector('#automationForm')){
    let draft=automationDraft;if(!await confirmAction('¿Descartar los cambios de la automatización?','Los cambios sin guardar se perderán.','Descartar'))return false;
    if(overlay!==container.querySelector('.overlay')||draft!==automationDraft)return false;
  }
  const automationReturn=overlay?.querySelector('.automations')?document.querySelector('.automation-entry'):null;
  if(overlay?.querySelector('.automations'))automationDraft=null;
  if(overlay?.dataset.closing){if(force&&!animate)overlay.remove();return true}
  if(draft&&!force){if(!draft.title.value.trim()){draft.status.textContent='El nombre de la tarea es obligatorio';return false}queueTaskDraft(draft)}
  if(overlay!==container.querySelector('.overlay'))return true;
  if(overlay?.dataset.closing){if(force&&!animate)overlay.remove();return true}
  closeStatusMenu();descriptionCodeCleanup?.();descriptionCodeCleanup=null;if(taskDraft===draft&&draft){clearTimeout(draft.timer);clearTimeout(draft.descriptionTimer);taskDraft=null}
  if(overlay&&animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    overlay.dataset.closing='true';overlay.inert=true;overlay.classList.add('is-closing');
    await waitForModalAnimation(overlay);
  }
  if(overlay?.parentNode===container)overlay.remove();
  else if(!overlay)container.innerHTML='';
  if(taskOpen&&!container.querySelector('#taskForm')){taskId=null;unavailableTaskId=null;if(data&&!fromHistory&&isTaskPath(location.pathname))setBoardUrl(active,true)}
  automationReturn?.focus();
  return true;
}
function descriptionText(t){if(t.description_format!=='html')return t.description;let d=document.createElement('div');d.innerHTML=t.description;return d.textContent||''}
function normalizeSearch(value){return String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es').trim()}
function matchesSearch(t,query){let q=normalizeSearch(query);return !q||normalizeSearch(t.title).includes(q)||normalizeSearch(descriptionText(t)).includes(q)}
function avatar(name,id){let user=data?.users?.find(u=>u.id===id),initials=esc((name||'?').split(' ').map(x=>x[0]).join('').slice(0,2).toUpperCase());return `<span class="avatar">${initials}${user?.avatar_version?`<img src="/api/avatar/${id}?v=${esc(user.avatar_version)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`:''}</span>`}
function icon(name){return ({grid:'▦',home:'⌂',tasks:'☷',people:'♧',plus:'＋',search:'⌕',more:'···'})[name]||name}
let unavailableTaskId=null,completedChildrenParent=null,orphanDone=false,restrictedRecovery=false;
function dataPath(){if(restrictedRecovery)return 'data';let params=new URLSearchParams(),project=data?.projects.find(p=>p.id===active);if(project&&projectFilters(project).completion==='done')params.set('completed_project_id',project.id);if(active===0&&orphanDone)params.set('completed_project_id',0);if(active==='mine'&&mineIncludeDone)params.set('completed_mine','1');if(taskId&&taskId!==unavailableTaskId){params.set('task_id',taskId);if(completedChildrenParent===taskId)params.set('completed_parent_id',taskId)}return 'data'+(params.size?'?'+params:'')}
function beginRestrictedRecovery(message){
  restrictedRecovery=true;completedChildrenParent=null;unavailableTaskId=taskId;
  if(taskDraft){clearTimeout(taskDraft.timer);clearTimeout(taskDraft.descriptionTimer);taskDraft.denied=true;taskDraft.status.textContent=message+'; conserva y copia tu borrador';pendingTaskDrafts.set(taskDraft.id,taskDraft)}
  data={...data,projects:[],tasks:[]};
  document.querySelectorAll('dialog.attachment-viewer').forEach(viewer=>{if(viewer.open)viewer.close();viewer.remove()});
  closeProjectFilters();closeModal(true,false);let app=$('#app');if(app)app.innerHTML='<p role="alert">El acceso cambió. Actualizando la información disponible…</p>'+(pendingTaskDrafts.size?'<button type="button" onclick="showPendingTaskDrafts()">Ver borradores pendientes</button>':'');
  toast(message+'; se actualizará la información disponible');
}
async function fetchData(path,request,epoch,project=active){
  try{return await api(path)}catch(err){
    let params=new URLSearchParams(path.split('?')[1]||''),id=params.get('task_id');
    let restricted=err.status===403&&(params.has('completed_project_id')||params.has('completed_parent_id'));
    let missingTask=err.status===400&&err.message==='Tarea no encontrada'&&id;
    if(data&&(restricted||missingTask)){
      if(request!==dataRequest||epoch!==mutationEpoch||path!==dataPath()||project!==active)return null;
      if(missingTask&&String(taskId)!==id)return null;
      beginRestrictedRecovery(missingTask?'Tarea eliminada o sin acceso':'Acceso cambiado');
      return await api('data');
    }
    throw err;
  }
}
function dataPathMatches(path){if(restrictedRecovery)return true;if(taskId===unavailableTaskId&&taskId){let params=new URLSearchParams(path.split('?')[1]||'');if(params.get('task_id')===String(taskId)){params.delete('task_id');params.delete('completed_parent_id');path='data'+(params.size?'?'+params:'')}}return path===dataPath()}
function finishRestrictedRecovery(){if(!restrictedRecovery)return;let project=data.projects.find(p=>p.id===active);if(project){let filters=projectFilters(project);filters.completion='open';saveProjectFilters(project,filters)}orphanDone=false;mineIncludeDone=false;restrictedRecovery=false}
async function refresh(preserveFilters=false){let request=++dataRequest,epoch=mutationEpoch,path=dataPath(),project=active,next=await fetchData(path,request,epoch,project);if(!next||request!==dataRequest||epoch!==mutationEpoch||!dataPathMatches(path)||project!==active)return false;let previous=active;data=next;if(active!==0&&active!=='mine'&&!data.projects.some(p=>p.id===active))active=data.projects[0]?.id??(data.tasks.some(t=>!t.has_projects&&!t.parent_id)?0:null);finishRestrictedRecovery();if(previous!==null&&previous!==active&&location.pathname.startsWith('/board/')){let task=data.tasks.find(t=>t.id===taskId);if(task&&isTaskPath(location.pathname))setTaskUrl(task,true);else setBoardUrl(active,true)}if((preserveFilters||projectFilterPanel)&&projectFilterPanel&&active===project)renderBoard();else render();return true}
let pollTimer=null,polling=false,pollDelay=5000,versionNotice=false;
function showNewVersion(){if(versionNotice)return;versionNotice=true;let dialog=document.createElement('dialog');dialog.className='dialog';dialog.setAttribute('aria-labelledby','newVersionTitle');dialog.innerHTML='<h2 id="newVersionTitle">Hay una nueva versión</h2><p>Actualizamos la aplicación. Recarga la página para continuar con la versión más reciente.</p><div class="dialog-actions"><button type="button" class="primary">Recargar ahora</button></div>';document.body.appendChild(dialog);dialog.querySelector('button').onclick=()=>location.reload();dialog.addEventListener('cancel',e=>e.preventDefault());dialog.showModal();dialog.querySelector('button').focus()}
function schedulePoll(delay=5000){clearTimeout(pollTimer);if(data&&!document.hidden&&navigator.onLine!==false)pollTimer=setTimeout(poll,delay)}
async function poll(){
  if(polling||!data||document.hidden||navigator.onLine===false)return;
  polling=true;
  try{
    let revision=await api('revision');if(revision.version&&data.version&&revision.version!==data.version){showNewVersion();return}if(revision.revision==null||data.revision==null&&!restrictedRecovery)throw Error('Revisión no disponible');
    if(restrictedRecovery||revision.revision!==data.revision){
      let request=++dataRequest,epoch=mutationEpoch,path=dataPath(),projectId=active,next=await fetchData(path,request,epoch,projectId);
      if(!next)return;
      if(next.revision==null)throw Error('Revisión no disponible');
      if(request!==dataRequest||epoch!==mutationEpoch||!dataPathMatches(path)||projectId!==active||pendingMutations||document.hidden)return;
      let task=next.tasks.find(t=>t.id===taskId),project=next.projects.find(p=>p.id===active);
      if(taskDraft&&(!task||!task.can_edit||project?.role==='viewer')){clearTimeout(taskDraft.timer);clearTimeout(taskDraft.descriptionTimer);taskDraft.denied=true;taskDraft.status.textContent='Sin permiso para guardar; conserva y copia tu borrador'}
      // ponytail: postpone replacing interactive DOM until the user finishes; retry on the next poll.
      if(!restrictedRecovery&&(dragged||listDrag||columnDrag||statusDrag!==null||dragSaving||columnSaving||projectFilterPanel||statusMenu||document.querySelector('dialog[open]')||document.activeElement?.matches('input,textarea,select,[contenteditable="true"]')&&$('#app')?.contains(document.activeElement)))return;
      if(!restrictedRecovery&&$('#modal .overlay')&&!$('#taskForm'))return;
      if(!restrictedRecovery&&$('#task-panel-comentarios .comment-edit-form'))return;
      if(!restrictedRecovery&&taskDraft&&task&&((document.activeElement===taskDraft.title&&task.title_version!==taskDraft.titleVersion)||(document.activeElement===taskDraft.editor&&task.description_version!==taskDraft.descriptionVersion)))return;
      let id=taskId,list=$('#activityList'),commentsPanel=$('#task-panel-comentarios');
      if(!restrictedRecovery&&id&&task&&list&&!commentsPanel?.querySelector('.comment-edit-form')){
        let [history,comments]=await Promise.all([api('history/'+id),api('comments/'+id)]);
        if(request!==dataRequest||epoch!==mutationEpoch||taskId!==id||!list.isConnected)return;
        let commentsList=commentsPanel?.querySelector('.comment, .muted')?.parentElement;
        if(commentsList&&!commentsList.contains(document.activeElement))commentsList.innerHTML=renderComments(comments,!!task.can_edit&&project?.role!=='viewer');
        if(!list.contains(document.activeElement)){list.innerHTML=history.map(h=>`<div class="activity">${avatar(h.actor,h.user_id)}<div><strong>${esc(h.actor)}</strong> ${esc(h.message)}<small>${new Date(h.created_at).toLocaleString('es-CL',{dateStyle:'medium',timeStyle:'short'})}</small></div></div>`).join('');collapseActivity(list)}
      }
      if(request!==dataRequest||epoch!==mutationEpoch)return;
      if(taskDraft&&task&&!taskDraft.denied&&!taskDraft.saving&&!taskDraft.conflict){
        let draft=taskDraft;
        if(draft.title.value.trim()===draft.savedTitle&&document.activeElement!==draft.title){draft.title.value=task.title;draft.savedTitle=task.title;draft.titleVersion=task.title_version}
        if(draft.editor.innerHTML===draft.savedDescription&&document.activeElement!==draft.editor){let temp=document.createElement('div');if(task.description_format==='html')temp.innerHTML=task.description||'';else temp.textContent=task.description||'';draft.editor.innerHTML=temp.innerHTML;draft.savedDescription=temp.innerHTML;draft.descriptionVersion=task.description_version}
      }
      let recovering=restrictedRecovery;data=next;if(active!==0&&active!=='mine'&&!next.projects.some(p=>p.id===active))active=next.projects[0]?.id??0;finishRestrictedRecovery();if(recovering&&active!==projectId&&location.pathname.startsWith('/board/'))setBoardUrl(active,true);render();
    }
    pollDelay=5000;
  }catch(e){pollDelay=Math.min(pollDelay*2,60000)}finally{polling=false;schedulePoll(pollDelay)}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(pollTimer);else schedulePoll(0)});
window.addEventListener('online',()=>{schedulePoll(0);for(let draft of pendingTaskDrafts.values())syncTaskDraft(draft)});
window.addEventListener('offline',()=>clearTimeout(pollTimer));
window.addEventListener('beforeunload',e=>{if(pendingTaskDrafts.size||(taskDraft&&(taskDraft.saving||taskDraft.title.value.trim()!==taskDraft.savedTitle||taskDraft.editor.innerHTML!==taskDraft.savedDescription))){e.preventDefault();e.returnValue=''}});
async function start(){try{let s=await api('session');if(!s.user)return auth(s.needs_setup,s.allow_self_registration);if(s.blocked)return showBlocked();if(s.must_change_password)return showPasswordChange();await refresh();await openDeepLink();if(dataPath().includes('completed_'))await refresh();schedulePoll()}catch(e){toast(e.message)}}
function auth(setup,allowSignup=false,signup=false){
  let creating=setup||signup;
  $('#app').innerHTML=`<div class="auth"><div class="auth-art"><div class="brand light"><span class="brandmark" aria-hidden="true"></span> flujo<span class="brand-dot">.</span></div><div><div class="art-label">UN LUGAR PARA AVANZAR</div><h1>El trabajo fluye<br>mejor en equipo<span>.</span></h1><p>Organiza las ideas, conecta a las personas y lleva cada proyecto hacia adelante.</p><div class="art-cards"><div>✳ <b>Grandes ideas</b><small>Todo empieza por aquí</small></div><div>✓ <b>Mejor trabajo</b><small>Un paso a la vez</small></div></div></div><small>Hecho para los equipos que hacen.</small></div><div class="auth-form"><div class="auth-box"><div class="eyebrow">TU ESPACIO DE TRABAJO</div><h2>${setup?'Comencemos':signup?'Crear cuenta':'Bienvenido de vuelta'}</h2><p>${setup?'Crea la primera cuenta administradora para empezar.':signup?'Crea tu cuenta para ingresar al workspace.':'Ingresa tus datos para continuar con tu trabajo.'}</p><form id="authForm">${creating?'<label>Nombre<input name="name" required autocomplete="name" placeholder="Tu nombre"></label>':''}<label>Usuario<input name="username" required autocomplete="username" placeholder="Tu usuario"></label><label>Contraseña<input name="password" type="password" required minlength="8" autocomplete="${creating?'new-password':'current-password'}" placeholder="Mínimo 8 caracteres"></label>${signup?'<label>Confirmar contraseña<input name="confirm_password" type="password" required minlength="8" autocomplete="new-password"></label>':''}<button class="primary wide">${setup?'Crear workspace':signup?'Crear cuenta':'Iniciar sesión'} <span>→</span></button></form>${allowSignup&&!setup?`<button type="button" class="text-button auth-switch" onclick="auth(false,true,${!signup})">${signup?'Ya tengo una cuenta':'Crear cuenta'}</button>`:''}</div></div></div>`;
  $('#authForm').onsubmit=async e=>{e.preventDefault();let form=e.target,b=Object.fromEntries(new FormData(form));if(signup&&b.password!==b.confirm_password)return toast('Las contraseñas no coinciden');let button=form.querySelector('button');button.disabled=true;try{await api(setup?'setup':signup?'register':'login',b);await start()}catch(err){button.disabled=false;toast(err.message)}}
}
function showPasswordChange(){
  if($('#passwordChangeForm'))return;
  data=null;active=null;closeModal(true);
  $('#app').innerHTML=`<div class="blocked-screen"><div class="blocked-card"><div class="brand"><span class="brandmark" aria-hidden="true"></span> flujo<span class="brand-dot">.</span></div><h1>Cambia tu contraseña</h1><p>Tu cuenta tiene una contraseña temporal. Elige una nueva para acceder al workspace.</p><form id="passwordChangeForm" class="password-change-form"><label>Contraseña temporal<input name="current_password" type="password" required autocomplete="current-password"></label><label>Nueva contraseña<input name="new_password" type="password" required minlength="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres"></label><label>Confirmar nueva contraseña<input name="confirm_password" type="password" required minlength="8" autocomplete="new-password"></label><button class="primary wide">Cambiar contraseña</button></form>${pendingTaskDrafts.size?'<button type="button" class="outline" onclick="showPendingTaskDrafts()">Ver cambios pendientes</button>':''}<button type="button" class="text-button" onclick="logout()">Cerrar sesión</button></div></div>`;
  let form=$('#passwordChangeForm');form.elements.current_password.focus();form.onsubmit=async e=>{e.preventDefault();let b=Object.fromEntries(new FormData(form));if(b.new_password!==b.confirm_password)return toast('Las contraseñas nuevas no coinciden');let button=form.querySelector('button');button.disabled=true;try{await api('password/change',b);await start();toast('Contraseña actualizada')}catch(err){button.disabled=false;toast(err.message)}};
}
function sidebarCollapsed(){try{let value=localStorage.getItem('flujo:sidebar:'+data.user.id);return value===null?window.matchMedia('(max-width:800px)').matches:value==='collapsed'}catch{return window.matchMedia('(max-width:800px)').matches}}
function toggleSidebar(){let sidebar=$('#mainSidebar'),button=$('#sidebarToggle'),collapsed=!sidebar.classList.contains('is-collapsed');sidebar.classList.toggle('is-collapsed',collapsed);button.setAttribute('aria-expanded',String(!collapsed));button.setAttribute('aria-label',collapsed?'Expandir menú':'Ocultar menú');button.dataset.tooltip=collapsed?'Expandir menú':'Ocultar menú';button.textContent=collapsed?'›':'‹';try{localStorage.setItem('flujo:sidebar:'+data.user.id,collapsed?'collapsed':'expanded')}catch{}}
function renderShell(){saveBoardScroll();let p=data.projects.find(x=>x.id===active), orphan=active===0, writable=p&&p.role!=='viewer';let tasks=orphan?data.tasks.filter(t=>!t.has_projects&&!t.parent_id):data.tasks.filter(t=>t.placements.some(x=>x.project_id===active));let count=tasks.length;$('#app').innerHTML=`<div class="shell"><aside id="mainSidebar" class="sidebar ${sidebarCollapsed()?'is-collapsed':''}"><div class="sidebar-top"><div class="brand"><span class="brandmark" aria-hidden="true"></span> flujo<span class="brand-dot">.</span></div><button id="sidebarToggle" class="sidebar-toggle" type="button" aria-controls="mainSidebar" aria-expanded="${!sidebarCollapsed()}" aria-label="${sidebarCollapsed()?'Expandir menú':'Ocultar menú'}" data-tooltip="${sidebarCollapsed()?'Expandir menú':'Ocultar menú'}" onclick="toggleSidebar()">${sidebarCollapsed()?'›':'‹'}</button></div><button type="button" class="workspace" onclick="workspaceSettings()" aria-label="Configurar workspace" data-tooltip="${esc(data.workspace_name)}"><span class="workspace-icon">${esc(data.workspace_name.charAt(0).toUpperCase())}</span><span class="workspace-label"><strong>${esc(data.workspace_name)}</strong><small>Espacio de trabajo</small></span><span class="chevron">⌄</span></button><div class="nav-caption">WORKSPACE</div><button type="button" class="nav-item ${active==='mine'?'selected':''}" onclick="selectProject('mine')" aria-label="Mis tareas" data-tooltip="Mis tareas"><span>${icon('tasks')}</span><span class="nav-label">Mis tareas</span><em>${data.tasks.filter(t=>t.assignee_id===data.user.id&&!taskStatus(t)?.is_done).length}</em></button><button class="nav-item ${orphan?'selected':''}" onclick="selectProject(0)" aria-label="Sin proyecto" data-tooltip="Sin proyecto"><span>${icon('tasks')}</span><span class="nav-label">Sin proyecto</span><em>${data.tasks.filter(t=>!t.has_projects&&!t.parent_id).length}</em></button><div class="nav-caption project-caption">PROYECTOS ${data.user.admin?'<button class="create-project-control" onclick="newProject()" aria-label="Crear proyecto" data-tooltip="Crear proyecto">＋</button>':''}</div>${data.user.admin?'<button class="sidebar-add-project create-project-control" onclick="newProject()" aria-label="Crear proyecto" data-tooltip="Crear proyecto">＋</button>':''}<div class="project-list">${data.projects.map(x=>`<button class="nav-item ${active===x.id?'selected':''}" aria-label="${esc(x.name)}" data-tooltip="${esc(x.name)}" onclick="selectProject(${x.id})"><i style="background:${esc(x.color)}"></i><span class="project-name">${esc(x.name)}</span></button>`).join('')||'<div class="empty-nav">Aún no hay proyectos</div>'}</div><div class="sidebar-bottom"><button type="button" id="taskSyncIndicator" class="task-sync-indicator" aria-live="polite" onclick="showPendingTaskDrafts()" hidden></button><div class="profile"><button type="button" class="profile-control" onclick="editProfile()" aria-label="Mi perfil" data-tooltip="Mi perfil">${avatar(data.user.name,data.user.id)}<span class="profile-info"><strong>${esc(data.user.name)}</strong><small>${data.user.admin?'Admin del workspace':'Miembro'}</small></span></button></div></div></aside><main class="${p||active==='mine'?'board-main':''}"><header class="topbar"><div class="breadcrumb">${esc(data.workspace_name)} <span>/</span> <strong>${esc(active==='mine'?'Mis tareas':orphan?'Sin proyecto':p?.name||'Inicio')}</strong></div><div class="top-actions">${(p||orphan)&&boardView==='board'?`<label class="search top-search"><span aria-hidden="true">⌕</span><input type="search" aria-label="Buscar tareas del tablero por nombre o descripción" placeholder="Buscar en este tablero" value="${esc(filter)}" oninput="filter=this.value; renderBoard()"></label>`:''}<span class="today">${new Intl.DateTimeFormat('es-CL',{day:'numeric',month:'long',year:'numeric'}).format(new Date())}</span><button type="button" class="top-profile-control" onclick="editProfile()" aria-label="Mi perfil">${avatar(data.user.name,data.user.id)}</button></div></header>${active==='mine'?'':!p&&!orphan?`<div class="welcome"><div class="eyebrow">TU ESPACIO DE TRABAJO</div><h1>Todo empieza con un proyecto.</h1><p>Reúne las tareas y a tu equipo en un solo lugar.</p>${data.user.admin?'<button class="primary" onclick="newProject()">＋ Crear proyecto</button>':''}</div>`:`<section class="content ${p?(boardView==='board'?'board-layout':'stats-layout'):''}"><div class="project-heading"><div class="project-heading-main"><div class="project-title-row"><h1>${orphan?'Sin proyecto':esc(p.name)}${p?.role==='admin'?` <button class="project-settings-trigger" type="button" aria-label="Editar tablero" data-tooltip="Editar tablero" onclick="editProject()">⚙</button>`:''}</h1>${p?.role==='viewer'?`<span class="board-readonly"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg><span>Solo tienes acceso para ver este board, no puedes editar, crear ni borrar.</span></span>`:''}</div><p>${orphan?'Tareas que aún no pertenecen a un proyecto.':esc(p.description||'')}</p></div><div class="heading-actions">${orphan&&data.user.admin?'<button class="primary" onclick="newOrphan()">＋ &nbsp; Nueva tarea</button>':''}${p?`<div class="member-stack">${p.members.slice(0,3).map(m=>avatar(m.name,m.id)).join('')}</div>${writable?'<button class="primary" onclick="newTask()">＋ &nbsp; Nueva tarea</button>':''}`:''}</div></div><div class="tabs"><button class="tab ${boardView==='board'?'active':''}" onclick="setBoardView('board')">▦ &nbsp; Tablero</button>${p?.role==='admin'?`<button class="tab ${boardView==='stats'?'active':''}" onclick="setBoardView('stats')">▥ &nbsp; Estadísticas</button>`:''}${boardView==='board'?`<div class="tab-right"><span id="boardCount">${count} ${count===1?'tarea':'tareas'}</span></div>`:''}</div><div id="board" ${p&&boardView==='stats'?'tabindex="0" role="region" aria-label="Contenido de estadísticas"':''}></div></section>`}</main></div>`;updateSyncIndicator();if(p||orphan){if(boardView==='stats'&&p?.role==='admin')renderStats();else renderBoard()}}
const mobileSidebarMedia=window.matchMedia('(max-width:800px)');
function closeMobileSidebar(restoreFocus=false){
  let sidebar=$('#mainSidebar'),trigger=$('#mobileSidebarToggle'),backdrop=$('#mobileSidebarBackdrop'),main=$('.shell>main');
  if(!sidebar||!trigger)return;
  sidebar.classList.remove('mobile-open');sidebar.inert=mobileSidebarMedia.matches;
  if(main)main.inert=false;
  backdrop.hidden=true;trigger.setAttribute('aria-expanded','false');
  if(restoreFocus&&mobileSidebarMedia.matches)trigger.focus();
}
function syncMobileSidebar(){
  let sidebar=$('#mainSidebar'),button=$('#sidebarToggle');
  if(!sidebar||!button)return;
  closeMobileSidebar();
  let collapsed=!mobileSidebarMedia.matches&&sidebarCollapsed();
  sidebar.classList.toggle('is-collapsed',collapsed);
  button.setAttribute('aria-expanded',String(!collapsed));
  button.setAttribute('aria-label',mobileSidebarMedia.matches?'Cerrar menú':collapsed?'Expandir menú':'Ocultar menú');
  button.dataset.tooltip=mobileSidebarMedia.matches?'Cerrar menú':collapsed?'Expandir menú':'Ocultar menú';
  button.textContent=mobileSidebarMedia.matches?'×':collapsed?'›':'‹';
}
function setupMobileSidebar(){
  let sidebar=$('#mainSidebar'),topbar=$('.topbar'),shell=$('.shell'),button=$('#sidebarToggle');
  if(!sidebar||!topbar||!shell)return;
  let trigger=document.createElement('button');trigger.id='mobileSidebarToggle';trigger.className='mobile-sidebar-toggle';trigger.type='button';trigger.setAttribute('aria-label','Abrir menú');trigger.setAttribute('aria-controls','mainSidebar');trigger.setAttribute('aria-expanded','false');trigger.innerHTML='<span class="brandmark" aria-hidden="true"></span>';
  let backdrop=document.createElement('button');backdrop.id='mobileSidebarBackdrop';backdrop.className='mobile-sidebar-backdrop';backdrop.type='button';backdrop.hidden=true;backdrop.tabIndex=-1;backdrop.setAttribute('aria-label','Cerrar menú');
  topbar.prepend(trigger);shell.insertBefore(backdrop,sidebar);
  trigger.onclick=()=>{sidebar.inert=false;sidebar.classList.add('mobile-open');backdrop.hidden=false;trigger.setAttribute('aria-expanded','true');let main=$('.shell>main');if(main)main.inert=true;button.focus()};
  backdrop.onclick=()=>closeMobileSidebar(true);
  button.onclick=()=>mobileSidebarMedia.matches?closeMobileSidebar(true):toggleSidebar();
  sidebar.addEventListener('click',e=>{let clicked=e.target.closest('button');if(mobileSidebarMedia.matches&&clicked&&clicked!==button)closeMobileSidebar()});
  syncMobileSidebar();
}
mobileSidebarMedia.addEventListener('change',syncMobileSidebar);
document.addEventListener('keydown',e=>{
  let sidebar=$('#mainSidebar');
  if(!mobileSidebarMedia.matches||!sidebar?.classList.contains('mobile-open'))return;
  if(e.key==='Escape'){e.preventDefault();closeMobileSidebar(true);return}
  if(e.key!=='Tab')return;
  let items=[...sidebar.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.getClientRects().length);
  if(!items.length)return;
  if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items[items.length-1].focus()}
  else if(!e.shiftKey&&document.activeElement===items[items.length-1]){e.preventDefault();items[0].focus()}
});
function statsDefaultMonth(){let parts=new Intl.DateTimeFormat('en-US',{timeZone:data.stats_timezone||'America/Santiago',year:'numeric',month:'2-digit'}).formatToParts(new Date());return parts.find(x=>x.type==='year').value+'-'+parts.find(x=>x.type==='month').value}
function daysLabel(value){return value==null?'—':new Intl.NumberFormat('es-CL',{maximumFractionDigits:1}).format(value)+' días'}
function elapsedLabel(seconds){if(seconds<60)return 'menos de 1 minuto';if(seconds<3600)return Math.floor(seconds/60)+' min';if(seconds<86400)return new Intl.NumberFormat('es-CL',{maximumFractionDigits:1}).format(seconds/3600)+' h';return daysLabel(seconds/86400)}
function statusDurationLabel(seconds){if(seconds<50*60)return `${Math.round(seconds/60)} min`;let hours=Math.round(seconds/3600),days=Math.floor(hours/24);hours%=24;return [days?`${days} ${days===1?'día':'días'}`:'',hours?`${hours} ${hours===1?'hora':'horas'}`:''].filter(Boolean).join(' ')}
let statsStatusSelection=new Map();
async function renderStats(){
  let board=$('#board'),project=active,request=++statsRequest;if(!board)return;if(!statsMonth)statsMonth=statsDefaultMonth();
  board.innerHTML='<div class="stats-loading">Cargando estadísticas…</div>';
  let params=new URLSearchParams({project_id:project,month:statsMonth});if(statsType)params.set('type_id',statsType);
  try{
    let report=await api('analytics?'+params.toString());if(request!==statsRequest||active!==project||boardView!=='stats'||board!==$('#board'))return;
    let maxWeek=Math.max(1,...report.weeks.flatMap(w=>[w.created,w.completed])),maxBucket=Math.max(1,...report.durations.map(x=>x.count));
    let formatter=new Intl.DateTimeFormat('es-CL',{dateStyle:'long',timeZone:report.timezone}),started=formatter.format(new Date(report.started_at)),identityStarted=formatter.format(new Date(report.identity_started_at));
    board.innerHTML=`<div class="stats-page"><div class="stats-intro"><div><h2>Estadísticas del tablero</h2><p>Actividad mensual y tiempo de resolución de las tareas.</p></div><div class="stats-filters"><label>Mes<input type="month" value="${esc(statsMonth)}" onchange="if(this.value){statsMonth=this.value;renderStats()}"></label><label>Tipo de tarea<select onchange="statsType=this.value;renderStats()"><option value="">Todos los tipos</option>${report.types.map(t=>`<option value="${t.id}" ${String(t.id)===statsType?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label></div></div><div class="stats-kpis"><div class="kpi"><span>Tareas creadas</span><strong>${report.totals.created}</strong><small>Durante el mes</small></div><div class="kpi"><span>Finalizaciones</span><strong>${report.totals.completed}</strong><small>Eventos durante el mes</small></div><div class="kpi"><span>Tiempo promedio</span><strong>${daysLabel(report.average_days)}</strong><small>${report.duration_count} ${report.duration_count===1?'finalización medida':'finalizaciones medidas'}</small></div><div class="kpi"><span>Tiempo mediano</span><strong>${daysLabel(report.median_days)}</strong><small>Desde la creación</small></div><div class="kpi"><span>Reaperturas</span><strong>${report.totals.reopened}</strong><small>Vuelven a estar en curso</small></div></div><div class="stats-charts"><section class="stats-chart"><h3>Actividad durante el mes</h3><p>Creaciones y finalizaciones por período de días</p><div class="chart-legend"><span><i class="legend-created"></i>Creadas</span><span><i class="legend-completed"></i>Finalizaciones</span></div><div class="week-chart">${report.weeks.map(w=>`<div class="week-group"><div class="bar-pair"><div class="chart-bar created" style="height:${w.created/maxWeek*100}%" title="${w.created} creadas" aria-label="${w.created} creadas"><span>${w.created}</span></div><div class="chart-bar completed" style="height:${w.completed/maxWeek*100}%" title="${w.completed} finalizaciones" aria-label="${w.completed} finalizaciones"><span>${w.completed}</span></div></div><small>${esc(w.label)}</small></div>`).join('')}</div></section><section class="stats-chart"><h3>Tiempo hasta finalizar</h3><p>Distribución de las finalizaciones medidas</p><div class="duration-chart">${report.durations.map(d=>`<div class="duration-row"><span>${esc(d.label)}</span><div class="duration-track"><div class="duration-fill" style="width:${d.count/maxBucket*100}%"></div></div><strong>${d.count}</strong></div>`).join('')}</div></section></div><section class="stats-chart stats-people"><h3>Desglose por persona</h3><p>Creaciones por autor y finalizaciones según el responsable asignado en ese momento.</p><div class="stats-table-wrap"><table class="stats-table"><thead><tr><th scope="col">Persona</th><th scope="col">Tareas creadas</th><th scope="col">Finalizaciones asignadas</th><th scope="col">Tiempo promedio</th></tr></thead><tbody>${report.people.length?report.people.map(person=>`<tr><th scope="row">${esc(person.name)}</th><td>${person.created}</td><td>${person.completed}</td><td>${daysLabel(person.average_days)}${person.duration_count?`<small>${person.duration_count} ${person.duration_count===1?'finalización medida':'finalizaciones medidas'}</small>`:''}</td></tr>`).join(''):'<tr><td colspan="4" class="stats-empty">No hay actividad para los filtros seleccionados.</td></tr>'}</tbody></table></div><p class="stats-identity-note">La identidad se registra desde el ${esc(identityStarted)}. Los eventos anteriores aparecen como «Sin datos históricos»; las tareas finalizadas sin persona asignada aparecen como «Sin responsable».</p></section><p class="stats-note">Los eventos se registran desde el ${esc(started)} (${esc(report.timezone)}); los anteriores no se reconstruyen. Una tarea finalizada varias veces cuenta en cada finalización. El tiempo se mide desde su creación, incluidos los períodos de reapertura. Si pertenece a varios proyectos, se registra en los que la contienen al ocurrir el evento.</p></div>`;
    let filter=document.createElement('details');filter.className='stats-status-filter';filter.innerHTML=`<summary>Estados</summary><fieldset class="stats-statuses"><legend>Estados a sumar</legend>${report.status_times.map(s=>`<label><input type="checkbox" value="${s.id}" ${statsStatusSelection.get(s.id)===false?'':'checked'}> ${esc(s.type_name)} · ${esc(s.name)}</label>`).join('')||'<span>No hay estados disponibles.</span>'}</fieldset>`;
    board.querySelector('.stats-filters').appendChild(filter);
    let section=document.createElement('section');section.className='stats-chart';section.innerHTML=`<h3>Tiempo por estado</h3><p>Tiempo transcurrido dentro del mes para las tareas que pertenecen actualmente a este tablero.</p><p>Tiempo total: <strong data-status-total></strong></p><small>Registro disponible desde ${esc(formatter.format(new Date(report.status_started_at)))}; las tareas existentes pueden tener tiempos parciales. Las tareas eliminadas no se incluyen.</small>`;
    board.querySelector('.stats-page').appendChild(section);
    let update=()=>{let inputs=[...filter.querySelectorAll('input')];inputs.forEach(input=>statsStatusSelection.set(Number(input.value),input.checked));let selected=new Set(inputs.filter(input=>input.checked).map(input=>Number(input.value)));let seconds=report.status_times.filter(s=>selected.has(s.id)).reduce((sum,s)=>sum+s.seconds,0);section.querySelector('[data-status-total]').textContent=seconds?elapsedLabel(seconds):'0 min'};
    filter.addEventListener('change',update);update();
  }catch(e){if(request===statsRequest&&active===project&&boardView==='stats')board.innerHTML=`<div class="stats-loading">${esc(e.message)} <button class="text-button" onclick="renderStats()">Reintentar</button></div>`}
}

function collapseKey(p){return `flujo:collapsed:${data.user.id}:${p}`}
function collapsedColumns(p){try{return JSON.parse(localStorage.getItem(collapseKey(p))||'[]')}catch{return []}}
function toggleColumn(id){let list=collapsedColumns(active),next=list.includes(id)?list.filter(x=>x!==id):[...list,id];try{localStorage.setItem(collapseKey(active),JSON.stringify(next))}catch(e){toast('No se pudo guardar la vista contraída')}renderBoard()}
function editColumn(id){
  let p=data.projects.find(x=>x.id===active),col=p?.columns.find(x=>x.id===id);if(p?.role!=='admin'||!col)return;
  formModal('Editar columna',`<label>Nombre<input name="name" required maxlength="100" value="${esc(col.name)}"></label><label>Color del punto<input type="color" name="color" value="${esc(col.color||'#a5a3ab')}"></label>`,b=>api('columns/update',{column_id:id,...b}));
  let button=document.createElement('button');button.type='button';button.className='task-delete column-delete-button';button.textContent='Borrar columna';button.onclick=()=>confirmDeleteColumn(id,button);$('#modalForm .dialog-actions').prepend(button);
}
async function confirmDeleteColumn(id,button){
  let project=data.projects.find(p=>p.id===active),column=project?.columns.find(c=>c.id===id);if(project?.role!=='admin'||!column)return;
  let projectId=project.id,summary;if(button){button.disabled=true;button.textContent='Contando tareas…'}
  try{summary=await api('columns/'+id+'/deletion-summary');if(!Number.isSafeInteger(summary.count)||summary.count<0||typeof summary.token!=='string'||!summary.token)throw Error('Resumen inválido')}
  catch(err){toast('No se pudo contar las tareas de la columna: '+err.message);return}
  finally{if(button){button.disabled=false;button.textContent='Borrar columna'}}
  if(active!==projectId||button&&!button.isConnected)return;
  project=data.projects.find(p=>p.id===projectId);column=project?.columns.find(c=>c.id===id);if(project?.role!=='admin'||!column)return;
  let tasks={length:summary.count},others=project.columns.filter(c=>c.id!==id),dialog=document.createElement('dialog');
  dialog.className='dialog confirm-column-delete';dialog.setAttribute('aria-labelledby','deleteColumnTitle');dialog.setAttribute('aria-describedby','deleteColumnDescription');
  dialog.innerHTML=`<form><h2 id="deleteColumnTitle">¿Borrar columna?</h2><p id="deleteColumnDescription">Se eliminará la columna <strong>«${esc(column.name)}»</strong>${tasks.length?`, que contiene ${tasks.length} ${tasks.length===1?'tarea':'tareas'}`:''}.</p>${tasks.length?`<fieldset><legend>Elige qué hacer con sus tareas</legend><label class="column-delete-option"><input type="radio" name="action" value="move" required ${others.length?'':'disabled'}> Dejar las tareas en otra columna</label><label class="column-delete-destination" hidden>Columna de destino<select name="destination_id" disabled><option value="">Selecciona una columna</option>${others.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>${others.length?'':'<p class="muted">No hay otra columna disponible en este tablero.</p>'}<label class="column-delete-option"><input type="radio" name="action" value="remove" required> Sacar las tareas de este proyecto</label><p class="muted">Quedarán sin proyecto si no pertenecen a otro tablero ni heredan uno de una tarea principal.</p><label class="column-delete-option"><input type="radio" name="action" value="delete" required> Eliminar las tareas de esta columna</label><p class="column-delete-warning">Las tareas se eliminarán de todos sus tableros y no podrán recuperarse. Sus subtareas se conservarán como tareas independientes.</p></fieldset>`:''}<p class="column-delete-error" role="alert"></p><div class="dialog-actions"><button type="button" class="outline cancel-button" data-cancel>Cancelar</button><button type="submit" class="task-delete" ${tasks.length?'disabled':''}>Borrar columna</button></div></form>`;
  let warning=dialog.querySelector('.column-delete-warning');if(warning)warning.textContent='Las tareas se eliminarán de todos sus tableros y no podrán recuperarse. Las subtareas que no estén en esta columna se conservarán como tareas independientes.';
  $('#modal').appendChild(dialog);let form=dialog.querySelector('form'),cancel=dialog.querySelector('[data-cancel]'),submit=dialog.querySelector('[type=submit]'),destination=form.querySelector('[name=destination_id]'),destinationLabel=form.querySelector('.column-delete-destination'),error=dialog.querySelector('.column-delete-error');
  function update(){let action=form.querySelector('[name=action]:checked')?.value;if(destination){destination.disabled=action!=='move';destination.required=action==='move';destinationLabel.hidden=action!=='move'}submit.disabled=!!submit.dataset.stale||(!!tasks.length&&(!action||(action==='move'&&!destination.value)))}
  form.addEventListener('change',update);cancel.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());dialog.addEventListener('cancel',e=>{if(submit.dataset.saving)e.preventDefault()});
  form.onsubmit=async e=>{
    e.preventDefault();let action=form.querySelector('[name=action]:checked')?.value;if(tasks.length&&(!action||(action==='move'&&!destination.value)))return;
    submit.disabled=cancel.disabled=true;submit.dataset.saving='true';error.textContent='';
    if(active!==projectId||data.projects.find(p=>p.id===projectId)?.role!=='admin'){delete submit.dataset.saving;cancel.disabled=false;submit.dataset.stale='true';update();error.textContent='El tablero o tus permisos cambiaron; vuelve a abrir la confirmación.';return}
    try{await api('columns/delete',{column_id:id,snapshot_token:summary.token,...(action?{action}:{}),...(action==='move'?{destination_id:Number(destination.value)}:{})})}
    catch(err){delete submit.dataset.saving;cancel.disabled=false;if(err.status===409||err.message.includes('Las tareas de la columna cambiaron')){submit.dataset.stale='true';try{await refresh()}catch(refreshError){toast('No se pudo actualizar el tablero')}}update();error.textContent=err.message;return}
    dialog.close();await closeModal(false,false);
    try{await refresh();toast('Columna eliminada')}catch(err){toast('Columna eliminada, pero no se pudo actualizar el tablero')}
  };
  dialog.showModal();cancel.focus();
}
const boardScrollPositions=new Map();
function saveBoardScroll(){
  let board=document.querySelector('.board[data-project]');if(!board)return;
  let key=board.dataset.project,state=boardScrollPositions.get(key)||{left:0,columns:new Map()};state.left=board.scrollLeft;
  board.querySelectorAll('.column[data-column] .cards').forEach(cards=>state.columns.set(cards.closest('.column').dataset.column,cards.scrollTop));
  boardScrollPositions.set(key,state);
}
function restoreBoardScroll(board){
  let state=boardScrollPositions.get(board.dataset.project);if(!state)return;board.scrollLeft=state.left;
  board.querySelectorAll('.column[data-column] .cards').forEach(cards=>{cards.scrollTop=state.columns.get(cards.closest('.column').dataset.column)||0});
}
const listCollapsedState=new Map();
function listCollapsedColumns(project){
  let key=`flujo:list-collapsed:${data.user.id}:${project}`;
  if(!listCollapsedState.has(key)){let ids=[];try{let saved=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(saved))ids=saved}catch{}listCollapsedState.set(key,ids)}
  return listCollapsedState.get(key);
}
function toggleListColumn(button,id){
  let key=`flujo:list-collapsed:${data.user.id}:${active}`,ids=listCollapsedColumns(active),collapsed=!ids.includes(id),next=collapsed?[...ids,id]:ids.filter(x=>x!==id);
  listCollapsedState.set(key,next);try{localStorage.setItem(key,JSON.stringify(next))}catch{}
  button.setAttribute('aria-expanded',String(!collapsed));button.setAttribute('aria-label',`${collapsed?'Expandir':'Contraer'} ${button.dataset.name}`);
  let rows=[...button.closest('tbody').querySelectorAll('.task-list-row,.task-list-empty-row')],reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  clearTimeout(button.foldTimer);
  for(let row of rows){
    row.inert=collapsed;
    if(reduced){row.hidden=collapsed;row.classList.remove('list-folding','list-folded');continue}
    row.classList.add('list-folding');
    if(!collapsed&&row.hidden){row.classList.add('list-folded');row.hidden=false;void row.offsetHeight}
    row.classList.toggle('list-folded',collapsed);
  }
  if(!reduced)button.foldTimer=setTimeout(()=>{for(let row of rows){row.hidden=collapsed;row.classList.remove('list-folding','list-folded')}},240);
}
function listColumnTasks(project,column,snapshot=data){return snapshot.tasks.filter(t=>t.placements.some(x=>x.project_id===project&&x.column_id===column)).sort((a,b)=>a.placements.find(x=>x.project_id===project).position-b.placements.find(x=>x.project_id===project).position)}
function visibleColumnTasks(project,column){let p=data.projects.find(p=>p.id===project),filters=projectFilters(p),dates=projectFilterDates(projectFilterDate(new Date()));return listColumnTasks(project,column).filter(t=>matchesSearch(t,filter)&&matchesProjectFilters(t,filters,dates))}
function taskListCount(task,kind,count){
  let subtask=kind==='subtareas',label=subtask?(count===1?'subtarea activa':'subtareas activas'):(count===1?'comentario':'comentarios');
  let path=subtask?'M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2':'M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l1.5-3A8.5 8.5 0 1 1 21 11.5Z';
  return `<button type="button" class="task-list-count" onclick="openTask(${task.id},'${kind}')" aria-label="Abrir ${count} ${label} de ${esc(task.title)}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>${count}</button>`;
}
function renderTaskList(){
  let p=data.projects.find(x=>x.id===active),board=$('#board');if(!p||!board)return;
  let writable=p.role!=='viewer',query=normalizeSearch(filter),subtasks=new Map(),collapsed=listCollapsedColumns(p.id),filters=projectFilters(p),dates=projectFilterDates(projectFilterDate(new Date()));
  for(let task of data.tasks)if(task.parent_id&&!taskStatus(task)?.is_done)subtasks.set(task.parent_id,(subtasks.get(task.parent_id)||0)+1);
  board.innerHTML=`<div class="task-list-wrap"><table class="task-list"><thead><tr><th scope="col">Tarea</th><th scope="col">Estado</th><th scope="col">Responsable</th><th scope="col">Fecha límite</th><th scope="col">Prioridad</th>${writable?'<th scope="col">Orden y columna</th>':''}</tr></thead>${p.columns.map(column=>{
    let all=visibleColumnTasks(p.id,column.id),tasks=all;
    let hidden=collapsed.includes(column.id);
    return `<tbody data-column="${column.id}" ondragover="listDragOver(event)" ondrop="dropListTask(event)"><tr class="task-list-group"><th colspan="${writable?6:5}" scope="colgroup"><button type="button" class="task-list-toggle" data-name="${esc(column.name)}" aria-label="${hidden?'Expandir':'Contraer'} ${esc(column.name)}" aria-expanded="${!hidden}" onclick="toggleListColumn(this,${column.id})">▾</button><span class="status-dot" style="background:${esc(column.color||'#a5a3ab')}"></span> ${esc(column.name)} <span class="count">${tasks.length}</span>${writable?` <button type="button" class="text-button" onclick="newTask(${column.id})" aria-label="Agregar tarea a ${esc(column.name)}">＋ Agregar tarea</button>`:''}</th></tr>${tasks.map(t=>{
      let editable=writable&&t.can_edit,controls=taskQuickControls(t,editable),index=all.findIndex(x=>x.id===t.id),subtaskCount=subtasks.get(t.id)||0;
      return `<tr class="task-list-row" data-id="${t.id}" ${hidden?'hidden':''}><td>${editable?`<span class="task-list-handle" draggable="true" ondragstart="startListDrag(event,${t.id})" ondragend="endListDrag()" title="Arrastrar tarea" aria-label="Arrastrar ${esc(t.title)}">⠿</span>`:''}<button type="button" class="task-list-title" onclick="openTask(${t.id})">${esc(t.title)}</button>${t.task_type?`<small>${esc(t.task_type.name)}</small>`:''}${subtaskCount?taskListCount(t,'subtareas',subtaskCount):''}${t.comment_count?taskListCount(t,'comentarios',t.comment_count):''}</td><td>${controls.statusControl}</td><td>${controls.personControl}</td><td>${controls.dateControl}</td><td>${controls.priorityControl}</td>${writable?`<td>${editable?`<div class="task-list-move"><button type="button" onclick="moveListTask(${t.id},${column.id},-1,this)" aria-label="Subir ${esc(t.title)}" ${index===0?'disabled':''}>↑</button><button type="button" onclick="moveListTask(${t.id},${column.id},1,this)" aria-label="Bajar ${esc(t.title)}" ${index===all.length-1?'disabled':''}>↓</button><select aria-label="Mover ${esc(t.title)} a columna" onchange="moveListTask(${t.id},Number(this.value),0,this)">${p.columns.map(c=>`<option value="${c.id}" ${c.id===column.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>`:''}</td>`:''}</tr>`;
    }).join('')||`<tr class="task-list-empty-row" ${hidden?'hidden':''}><td colspan="${writable?6:5}" class="task-list-empty">${query||projectFilterCount(filters)?'Sin resultados en esta columna.':'Sin tareas en esta columna.'}</td></tr>`}</tbody>`;
  }).join('')}</table></div>`;
  for(let cell of board.querySelectorAll('.task-list-row > td, .task-list-empty-row > td')){
    let fold=document.createElement('div'),content=document.createElement('div');fold.className='task-list-cell-fold';
    while(cell.firstChild)content.appendChild(cell.firstChild);fold.appendChild(content);cell.appendChild(fold);
  }
}
let listDrag=null,listScrollTimer=null,listScrollX=0,listScrollY=0;
function stopListScroll(){clearInterval(listScrollTimer);listScrollTimer=null}
document.addEventListener('dragover',e=>{if(listDrag&&!$('#board')?.contains(e.target))stopListScroll()});
document.addEventListener('dragleave',e=>{if(listDrag&&!e.relatedTarget)stopListScroll()});
function startListDrag(e,id){
  if(dragSaving||columnSaving||dragged||listDrag){e.preventDefault();return}
  let source=e.currentTarget.closest('.task-list-row'),placeholder=document.createElement('tr'),cell=document.createElement('td');
  cell.colSpan=source.children.length;placeholder.className='task-list-placeholder';placeholder.setAttribute('aria-hidden','true');placeholder.appendChild(cell);source.after(placeholder);
  listDrag={id,project:active,source,placeholder};e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(id));
  let rect=source.getBoundingClientRect();e.dataTransfer.setDragImage(source,Math.max(0,e.clientX-rect.left),Math.max(0,e.clientY-rect.top));
  requestAnimationFrame(()=>{if(listDrag?.source===source)source.hidden=true});
}
function positionListPlaceholder(section,y){
  let rows=[...section.querySelectorAll('.task-list-row')].filter(row=>row!==listDrag.source&&!row.hidden);
  let next=rows.find(row=>{let rect=row.getBoundingClientRect();return y<rect.top+rect.height/2});
  if(listDrag.placeholder.parentElement!==section||listDrag.placeholder.nextElementSibling!==(next||null))section.insertBefore(listDrag.placeholder,next||null);
}
function listDragOver(e){
  if(!listDrag||listDrag.project!==active)return;
  e.preventDefault();e.dataTransfer.dropEffect='move';positionListPlaceholder(e.currentTarget,e.clientY);
  let board=$('#board'),rect=board.getBoundingClientRect();listScrollX=e.clientX;listScrollY=e.clientY;
  if(e.clientY>=rect.top&&e.clientY<=rect.bottom&&(e.clientY<rect.top+50||e.clientY>rect.bottom-50)){
    if(!listScrollTimer)listScrollTimer=setInterval(()=>{
      let bounds=board.getBoundingClientRect(),direction=listScrollY<bounds.top+50?-1:listScrollY>bounds.bottom-50?1:0,previous=board.scrollTop;
      board.scrollTop+=direction*8;
      if(board.scrollTop!==previous){let section=document.elementFromPoint(listScrollX,listScrollY)?.closest('tbody[data-column]');if(section&&board.contains(section))positionListPlaceholder(section,listScrollY)}
    },30);
  }else stopListScroll();
}
function endListDrag(){stopListScroll();if(!listDrag)return;listDrag.source.hidden=false;listDrag.placeholder.remove();listDrag=null}
async function dropListTask(e){
  if(!listDrag||listDrag.project!==active)return;
  listDragOver(e);let {id,project,source,placeholder}=listDrag,column=Number(e.currentTarget.dataset.column),next=placeholder.nextElementSibling;
  while(next&&(!next.matches('.task-list-row[data-id]')||next===source))next=next.nextElementSibling;
  let nextId=next?Number(next.dataset.id):null;
  stopListScroll();source.hidden=e.currentTarget.querySelector('.task-list-toggle')?.getAttribute('aria-expanded')==='false';placeholder.replaceWith(source);listDrag=null;dragSaving=true;
  try{let order=moveOrder(listColumnTasks(project,column).map(t=>t.id),id,nextId);await api('task/move',{id,project_id:project,column_id:column,order});await refresh()}
  catch(err){toast(err.message);try{await refresh()}catch(refreshError){toast(refreshError.message)}}finally{dragSaving=false}
}
async function moveListTask(id,column,shift,control){
  if(dragSaving)return;let project=active,task=data.tasks.find(t=>t.id===id),placement=task?.placements.find(x=>x.project_id===project);if(!placement)return;
  if(!shift&&placement.column_id===column)return;
  dragSaving=true;control.disabled=true;
  try{let ids=listColumnTasks(project,column).map(t=>t.id);if(shift){let visible=visibleColumnTasks(project,column).map(t=>t.id),visibleIndex=visible.indexOf(id),target=visible[visibleIndex+shift],index=ids.indexOf(id),other=ids.indexOf(target);if(visibleIndex<0||index<0||other<0)return;[ids[index],ids[other]]=[ids[other],ids[index]]}else ids.push(id);await api('task/move',{id,project_id:project,column_id:column,order:ids});await refresh()}
  catch(err){toast(err.message);try{await refresh()}catch(refreshError){toast(refreshError.message)}}finally{dragSaving=false;control.disabled=false}
}
function renderBoard(){
  if(boardView==='list')return renderTaskList();
  saveBoardScroll();
  let p=data.projects.find(x=>x.id===active),orphan=active===0,board=$('#board');if(!board)return;let subtaskCounts=new Map();for(let task of data.tasks)if(task.parent_id&&!taskStatus(task)?.is_done)subtaskCounts.set(task.parent_id,(subtaskCounts.get(task.parent_id)||0)+1);
  let query=normalizeSearch(filter),matched=new Map(),filters=p?projectFilters(p):null,dates=filters?projectFilterDates(projectFilterDate(new Date())):null,match=t=>{if(!matched.has(t.id))matched.set(t.id,matchesSearch(t,query)&&(!filters||matchesProjectFilters(t,filters,dates)));return matched.get(t.id)};
  let scoped=orphan?data.tasks.filter(t=>!t.has_projects&&!t.parent_id&&!!taskStatus(t)?.is_done===orphanDone):data.tasks.filter(t=>t.placements.some(x=>x.project_id===active)&&(filters.completion==='done'?!!taskStatus(t)?.is_done:!taskStatus(t)?.is_done));let found=scoped.filter(match).length,count=$('#boardCount');if(count)count.textContent=filter.trim()||(filters&&projectFilterCount(filters))?`${found} de ${scoped.length} ${scoped.length===1?'tarea':'tareas'}`:`${scoped.length} ${scoped.length===1?'tarea':'tareas'}`;
  if(orphan){let ts=scoped.filter(match);board.innerHTML=`<label><input type="checkbox" ${orphanDone?'checked':''} onchange="setOrphanDone(this)"> Mostrar finalizadas</label><div class="orphan-list">${ts.map(t=>card(t,subtaskCounts.get(t.id)||0)).join('')||`<div class="empty-state">${filter.trim()?'No se encontraron tareas.':'No hay tareas sin proyecto.'}</div>`}</div>`;return}
  if(!p)return;let writable=p.role!=='viewer',collapsed=collapsedColumns(p.id);
  board.innerHTML=`<div class="board" data-project="${p.id}" tabindex="0" role="region" aria-label="Columnas del tablero" ondragover="columnDragOver(event)" ondrop="dropColumn(event)">${p.columns.map(c=>{
    let all=data.tasks.filter(t=>t.placements.some(x=>x.project_id===p.id&&x.column_id===c.id));
    let ts=all.filter(match).sort((a,b)=>a.placements.find(x=>x.project_id===p.id).position-b.placements.find(x=>x.project_id===p.id).position),isCollapsed=collapsed.includes(c.id);
    let handle=writable?`<span class="column-handle" draggable="true" ondragstart="startColumnDrag(event,${c.id})" ondragend="endColumnDrag()" data-tooltip="Arrastrar columna" aria-label="Arrastrar columna ${esc(c.name)}">⠿</span>`:'';
    if(isCollapsed)return `<div class="column column-collapsed" data-column="${c.id}"><div class="collapsed-controls">${handle}<button class="column-action" onclick="toggleColumn(${c.id})" data-tooltip="Expandir columna" aria-label="Expandir columna ${esc(c.name)}">›</button></div><div class="collapsed-label"><strong>${esc(c.name)}</strong><span class="count">${all.length}</span></div></div>`;
    return `<div class="column" data-column="${c.id}" ondragover="dragOver(event)" ondrop="dropTask(event,${c.id})"><div class="column-header"><div>${handle}<span class="status-dot" style="background:${esc(c.color||'#a5a3ab')}"></span><strong title="${esc(c.name)}">${esc(c.name)}</strong><span class="count">${ts.length}</span></div><div class="column-actions">${p.role==='admin'?`<button class="column-action" onclick="editColumn(${c.id})" data-tooltip="Editar columna" aria-label="Editar columna ${esc(c.name)}">✎</button>`:''}${writable?`<button class="column-action" onclick="newTask(${c.id})" data-tooltip="Agregar tarea" aria-label="Agregar tarea a ${esc(c.name)}">＋</button>`:''}<button class="column-action" onclick="toggleColumn(${c.id})" data-tooltip="Contraer columna" aria-label="Contraer columna ${esc(c.name)}">‹</button></div></div><div class="cards" tabindex="0" aria-label="Tareas de ${esc(c.name)}">${ts.map(t=>card(t,subtaskCounts.get(t.id)||0)).join('')}</div>${writable?`<button class="add-card" onclick="newTask(${c.id})">＋ &nbsp; Agregar tarea</button>`:''}</div>`
  }).join('')}${writable?'<button class="add-column" onclick="newColumn()">＋ &nbsp; Agregar columna</button>':''}</div>`;
  restoreBoardScroll(board.querySelector('.board'));
}
async function setOrphanDone(control){orphanDone=control.checked;control.disabled=true;try{await refresh()}catch(err){toast('No se pudieron cargar las tareas: '+err.message);control.disabled=false}}
function startColumnDrag(e,id){
  if(dragSaving||columnSaving||dragged){e.preventDefault();return}
  e.stopPropagation();columnDrag=id;columnSource=e.currentTarget.closest('.column');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','column:'+id);
  columnGhost=document.createElement('div');columnGhost.className='column-ghost';columnGhost.style.width=columnSource.offsetWidth+'px';columnGhost.style.height=columnSource.offsetHeight+'px';columnGhost.setAttribute('aria-hidden','true');
  columnSource.after(columnGhost);requestAnimationFrame(()=>{if(columnDrag===id&&columnSource)columnSource.classList.add('column-drag-source')});
}
function columnDragOver(e){
  if(columnDrag===null||!columnGhost||!columnSource)return;
  e.preventDefault();e.dataTransfer.dropEffect='move';let board=e.currentTarget;
  let columns=[...board.querySelectorAll(':scope > .column[data-column]')].filter(c=>c!==columnSource);
  let left=board.getBoundingClientRect().left-board.scrollLeft;
  let next=columns.find(c=>e.clientX<left+c.offsetLeft+c.offsetWidth/2)||board.querySelector('.add-column');
  if(columnGhost.parentElement===board&&columnGhost.nextElementSibling===(next||null))return;
  let before=new Map(columns.map(c=>[c,c.getBoundingClientRect().left]));board.insertBefore(columnGhost,next||null);
  for(let c of columns){columnMotion.get(c)?.cancel();let delta=before.get(c)-c.getBoundingClientRect().left;if(Math.abs(delta)>.5&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)columnMotion.set(c,c.animate([{transform:`translateX(${delta}px)`},{transform:'translateX(0)'}],{duration:180,easing:'cubic-bezier(.2,.75,.3,1)'}))}
}
function endColumnDrag(){columnSource?.classList.remove('column-drag-source');columnGhost?.remove();columnDrag=null;columnGhost=null;columnSource=null}
async function dropColumn(e){
  if(columnDrag===null||!columnGhost||!columnSource)return;
  e.preventDefault();e.stopPropagation();columnDragOver(e);
  let board=e.currentTarget,id=columnDrag,source=columnSource,p=active;
  source.classList.remove('column-drag-source');columnGhost.replaceWith(source);columnGhost=null;
  let order=[...board.querySelectorAll(':scope > .column[data-column]')].map(c=>Number(c.dataset.column));
  columnSaving=true;endColumnDrag();source.classList.add('column-landed');source.addEventListener('animationend',()=>source.classList.remove('column-landed'),{once:true});
  try{await api('columns/reorder',{project_id:p,order});await refresh()}
  catch(err){toast(err.message);try{await refresh()}catch(refreshError){toast(refreshError.message)}}finally{columnSaving=false}
}

function taskStatus(t){return t.task_type?.statuses.find(s=>s.id===t.status_id)}
let statusMenu=null,statusMenuTrigger=null;
function closeStatusMenu(restoreFocus=false){
  if(!statusMenu)return;
  let trigger=statusMenuTrigger;statusMenu.remove();statusMenu=null;statusMenuTrigger=null;
  trigger?.setAttribute('aria-expanded','false');
  document.removeEventListener('pointerdown',statusMenuOutside,true);document.removeEventListener('scroll',statusMenuScroll,true);window.removeEventListener('resize',statusMenuResize);
  if(restoreFocus&&trigger?.isConnected)trigger.focus();
}
function statusMenuOutside(e){if(statusMenu&&!statusMenu.contains(e.target)&&!statusMenuTrigger?.contains(e.target))closeStatusMenu()}
function statusMenuScroll(e){if(statusMenu&&!statusMenu.contains(e.target))closeStatusMenu()}
function statusMenuResize(){closeStatusMenu()}
function statusButton(t,editable,detail=false){
  let visual=taskPropertyVisual('status',t,editable);
  if(!editable)return detail?`<span class="detail-value">${visual}</span>`:visual;
  return `<button type="button" class="quick-control status-trigger ${detail?'detail-control':''}" aria-label="Cambiar estado de ${esc(t.title)}" aria-haspopup="menu" aria-expanded="false" onclick="openStatusMenu(event,${t.id},${detail})" onpointerdown="event.stopPropagation()" ondragstart="event.stopPropagation();event.preventDefault()"><span class="${detail?'detail-value':''}" aria-hidden="true">${visual}</span></button>`;
}
function assigneeButton(t,editable,detail=false,showName=false){
  let user=data.users.find(u=>u.id===t.assignee_id),visual=detail||showName?taskPropertyVisual('assignee_id',t,editable):user?avatar(user.name,user.id):'<span class="avatar empty-avatar">＋</span>';
  if(!editable)return detail?`<span class="detail-value">${visual}</span>`:visual;
  return `<button type="button" class="quick-control status-trigger ${detail?'detail-control':''}" aria-label="Cambiar responsable de ${esc(t.title)}" aria-haspopup="menu" aria-expanded="false" onclick="openStatusMenu(event,${t.id},${detail},'assignee')" onpointerdown="event.stopPropagation()" ondragstart="event.stopPropagation();event.preventDefault()"><span class="${detail?'detail-value':''}" aria-hidden="true">${visual}</span></button>`;
}
function priorityButton(t,editable,detail=false){
  let visual=taskPropertyVisual('priority',t,editable);
  if(!editable)return detail?`<span class="detail-value">${visual}</span>`:visual;
  return `<button type="button" class="quick-control status-trigger ${detail?'detail-control':''}" aria-label="Cambiar prioridad de ${esc(t.title)}" aria-haspopup="menu" aria-expanded="false" onclick="openStatusMenu(event,${t.id},${detail},'priority')" onpointerdown="event.stopPropagation()" ondragstart="event.stopPropagation();event.preventDefault()"><span class="${detail?'detail-value':''}" aria-hidden="true">${visual}</span></button>`;
}
function openStatusMenu(e,id,detail,field='status'){
  e.stopPropagation();let trigger=e.currentTarget,task=data.tasks.find(t=>t.id===id);
  if(statusMenuTrigger===trigger){closeStatusMenu();return}
  closeStatusMenu();if(!task||(field==='status'&&!task.task_type?.statuses?.length))return;
  let menu=document.createElement('div');menu.className='status-menu'+(field==='priority'?' priority-menu':'');menu.setAttribute('role','menu');menu.setAttribute('aria-label',field==='status'?'Cambiar estado':field==='priority'?'Cambiar prioridad':'Cambiar responsable');
  menu.innerHTML=field==='status'?task.task_type.statuses.map(st=>`<button type="button" role="menuitemradio" aria-checked="${st.id===task.status_id}" class="status-option ${st.id===task.status_id?'selected':''}" data-value="${st.id}"><i style="background:${esc(st.color)}"></i><span class="status-option-text">${esc(st.name)} <small>(${st.is_done?'Finalizado':'En curso'})</small></span>${st.id===task.status_id?'<span class="status-option-check" aria-hidden="true">✓</span>':''}</button>`).join(''):field==='priority'?['Baja','Normal','Alta'].map(value=>`<button type="button" role="menuitemradio" aria-checked="${value===task.priority}" class="status-option ${value===task.priority?'selected':''}" data-value="${value}"><span class="status-option-text">${taskPropertyVisual('priority',{priority:value},false)}</span>${value===task.priority?'<span class="status-option-check" aria-hidden="true">✓</span>':''}</button>`).join(''):[{id:null,name:'Sin asignar'},...data.users.filter(u=>!u.blocked)].map(user=>`<button type="button" role="menuitemradio" aria-checked="${user.id===(task.assignee_id??null)}" class="status-option ${user.id===(task.assignee_id??null)?'selected':''}" data-value="${user.id??''}">${user.id===null?'<span class="avatar empty-avatar">＋</span>':avatar(user.name,user.id)}<span class="status-option-text">${esc(user.name)}</span>${user.id===(task.assignee_id??null)?'<span class="status-option-check" aria-hidden="true">✓</span>':''}</button>`).join('');
  document.body.appendChild(menu);statusMenu=menu;statusMenuTrigger=trigger;trigger.setAttribute('aria-expanded','true');
  let rect=trigger.getBoundingClientRect(),width=menu.offsetWidth,height=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-width-8))+'px';
  menu.style.top=Math.max(8,Math.min(rect.bottom+6+height<=window.innerHeight-8?rect.bottom+6:rect.top-height-6,window.innerHeight-height-8))+'px';
  menu.addEventListener('click',async event=>{
    event.stopPropagation();let option=event.target.closest('.status-option');if(!option)return;
    let value=option.dataset.value,property=field==='status'?'status':field==='priority'?'priority':'assignee_id';closeStatusMenu(true);if(value===String((field==='status'?task.status_id:task[property])??''))return;
    if(detail){let control=trigger.closest('form')?.querySelector(field==='status'?'#taskStatusSelect':field==='priority'?'#taskPrioritySelect':'#taskAssigneeSelect');if(control){control.value=value;await saveTaskField(id,property,control)}}
    else{let subtaskList=trigger.closest?.('#subtaskList');trigger.disabled=true;try{if(field==='status')await api('task/type-status',{id,type_id:task.type_id,status_id:Number(value)});else await api('task/update',{id,[property]:value});await refresh();if(subtaskList?.isConnected)subtaskList.innerHTML=renderSubtasks(visibleSubtasks(taskId));updateSubtaskSummary(taskId)}catch(err){trigger.disabled=false;toast(err.message)}}
  });
  menu.addEventListener('keydown',event=>{
    let options=[...menu.querySelectorAll('.status-option')],index=options.indexOf(document.activeElement);
    if(event.key==='Escape'){event.preventDefault();closeStatusMenu(true);return}
    if(event.key==='Tab'){closeStatusMenu(true);return}
    if(event.key==='ArrowDown')index=(index+1)%options.length;else if(event.key==='ArrowUp')index=(index-1+options.length)%options.length;else if(event.key==='Home')index=0;else if(event.key==='End')index=options.length-1;else return;
    event.preventDefault();options[index].focus();
  });
  document.addEventListener('pointerdown',statusMenuOutside,true);document.addEventListener('scroll',statusMenuScroll,true);window.addEventListener('resize',statusMenuResize);
  (menu.querySelector('[aria-checked="true"]')||menu.querySelector('.status-option')).focus();
}
function openSelectMenu(select){
  if(statusMenuTrigger===select){closeStatusMenu(true);return}
  closeStatusMenu();if(select.matches(':disabled'))return;
  let options=[...select.options].filter(option=>!option.hidden),anchor=select.closest('.quick-control')||select,rect=anchor.getBoundingClientRect();
  if(!options.length)return;
  let menu=document.createElement('div');menu.className='status-menu select-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',select.getAttribute('aria-label')||select.labels?.[0]?.firstChild?.textContent?.trim()||'Seleccionar opción');
  menu.style.minWidth=Math.min(Math.max(160,rect.width),Math.max(0,Math.min(320,window.innerWidth-16)))+'px';
  menu.innerHTML=options.map((option,index)=>`<button type="button" role="menuitemradio" aria-checked="${option.selected}" class="status-option ${option.selected?'selected':''}" data-index="${index}" ${option.disabled||option.parentElement?.disabled?'disabled':''}><span class="status-option-text">${esc(option.textContent)}</span>${option.selected?'<span class="status-option-check" aria-hidden="true">✓</span>':''}</button>`).join('');
  (select.closest('dialog[open]')||document.body).appendChild(menu);statusMenu=menu;statusMenuTrigger=select;select.setAttribute('aria-expanded','true');
  let width=menu.offsetWidth,height=menu.offsetHeight;menu.style.left=Math.max(8,Math.min(rect.left,window.innerWidth-width-8))+'px';menu.style.top=Math.max(8,Math.min(rect.bottom+6+height<=window.innerHeight-8?rect.bottom+6:rect.top-height-6,window.innerHeight-height-8))+'px';
  menu.addEventListener('click',event=>{
    let button=event.target.closest('.status-option');if(!button||button.disabled)return;event.stopPropagation();let option=options[Number(button.dataset.index)],changed=!option.selected;
    closeStatusMenu(true);if(changed){select.value=option.value;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}))}
  });
  let typed='',typeTimer;
  menu.addEventListener('keydown',event=>{
    let buttons=[...menu.querySelectorAll('.status-option:not(:disabled)')],index=buttons.indexOf(document.activeElement);
    if(event.key==='Escape'){event.preventDefault();closeStatusMenu(true);return}if(event.key==='Tab'){closeStatusMenu(true);return}
    if(!buttons.length)return;
    if(event.key==='ArrowDown')index=(index+1)%buttons.length;else if(event.key==='ArrowUp')index=(index-1+buttons.length)%buttons.length;else if(event.key==='Home')index=0;else if(event.key==='End')index=buttons.length-1;
    else if(event.key.length===1&&event.key!==' '&&!event.ctrlKey&&!event.metaKey&&!event.altKey){typed+=normalizeSearch(event.key);clearTimeout(typeTimer);typeTimer=setTimeout(()=>{typed=''},700);let found=buttons.findIndex(button=>normalizeSearch(button.textContent).startsWith(typed));if(found<0)return;index=found}else return;
    event.preventDefault();buttons[index].focus();
  });
  document.addEventListener('pointerdown',statusMenuOutside,true);document.addEventListener('scroll',statusMenuScroll,true);window.addEventListener('resize',statusMenuResize);
  (menu.querySelector('[aria-checked="true"]:not(:disabled)')||menu.querySelector('.status-option:not(:disabled)'))?.focus();
}
function dropdownSelect(target){let select=target.closest?.('select');return select&&!select.multiple&&select.size<=1&&!select.matches(':disabled')?select:null}
document.addEventListener('pointerdown',e=>{let select=dropdownSelect(e.target);if(!select||e.button!==0)return;e.preventDefault();e.stopPropagation();openSelectMenu(select)},true);
document.addEventListener('click',e=>{let select=dropdownSelect(e.target);if(!select)return;e.preventDefault();e.stopPropagation();if(e.detail===0)openSelectMenu(select)},true);
document.addEventListener('keydown',e=>{let select=dropdownSelect(e.target);if(!select||!['Enter',' ','ArrowDown','ArrowUp'].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();openSelectMenu(select)},true);
function taskQuickControls(t,editable){
  let priorityControl=priorityButton(t,editable);
  let st=taskStatus(t), statusControl=st?statusButton(t,editable):'';
  let dateLabel=t.due_date?'◷ &nbsp;'+esc(t.due_date):'◷ &nbsp; Sin fecha';
  let dateControl=editable?`<span class="quick-control date-control" title="Cambiar fecha límite" onclick="event.stopPropagation()" onpointerdown="event.stopPropagation()" ondragstart="event.stopPropagation()"><span class="date-value" aria-hidden="true">${dateLabel}</span><input type="date" aria-label="Cambiar fecha límite de ${esc(t.title)}" value="${esc(t.due_date||'')}" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation();if(typeof this.showPicker==='function'){try{this.showPicker();event.preventDefault()}catch(e){}}" onchange="quickUpdate(event,${t.id},'due_date')"></span>`:`<span class="date-value">${dateLabel}</span>`;
  let personControl=assigneeButton(t,editable);
  return {priorityControl,statusControl,dateControl,personControl};
}
function openTaskFromCard(event,id){
  if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&event.currentTarget.animate)
    event.currentTarget.animate([{transform:'scale(1)'},{transform:'scale(.98)'},{transform:'scale(1)'}],{duration:220,easing:'ease-out'});
  openTask(id);
}
function card(t,subtaskCount=0){
  let p=data.projects.find(x=>x.id===active), editable=t.can_edit&&(!p||p.role!=='viewer'), draggable=editable&&!!p,st=taskStatus(t);
  let {priorityControl,statusControl,dateControl,personControl}=taskQuickControls(t,editable);
  return `<article class="card" ${draggable?'draggable="true"':''} data-id="${t.id}" ondragstart="dragStart(event,${t.id})" ondragend="endTaskDrag()" onclick="openTaskFromCard(event,${t.id})"><div class="card-top">${statusControl}</div><div class="card-title-row"><h3>${esc(t.title)}</h3>${subtaskCount?`<button type="button" class="card-comments" draggable="false" aria-label="Abrir ${subtaskCount} ${subtaskCount===1?'subtarea activa':'subtareas activas'} de ${esc(t.title)}" onclick="event.stopPropagation();openTask(${t.id},'subtareas')" onpointerdown="event.stopPropagation()" ondragstart="event.stopPropagation();event.preventDefault()"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2"/></svg>${subtaskCount}</button>`:''}${t.comment_count?`<button type="button" class="card-comments" draggable="false" aria-label="Abrir ${t.comment_count} ${t.comment_count===1?'comentario':'comentarios'} de ${esc(t.title)}" onclick="event.stopPropagation();openTask(${t.id},'comentarios')" onpointerdown="event.stopPropagation()" ondragstart="event.stopPropagation();event.preventDefault()"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H5l1.5-3A8.5 8.5 0 1 1 21 11.5Z"/></svg>${t.comment_count}</button>`:''}${data.attachments_enabled&&t.attachment_count?`<button type="button" class="card-comments" draggable="false" aria-label="Abrir ${t.attachment_count} ${t.attachment_count===1?'adjunto':'adjuntos'} de ${esc(t.title)}" onclick="event.stopPropagation();openTask(${t.id})" onpointerdown="event.stopPropagation()" ondragstart="event.stopPropagation();event.preventDefault()"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.4 11.1 12.2 20.3a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg>${t.attachment_count}</button>`:''}</div>${st?`<div class="task-type-line">${esc(t.task_type.name)}</div>`:''}${t.description?`<p>${esc(descriptionText(t))}</p>`:''}<div class="card-bottom"><div class="card-meta">${dateControl}${priorityControl}</div>${personControl}</div></article>`
}
async function quickUpdate(e,id,field){
  e.stopPropagation();let select=e.currentTarget,t=data.tasks.find(task=>task.id===id),original=field==='status'?String(t.status_id):String(t[field]??'');select.disabled=true;
  try{if(field==='status')await api('task/type-status',{id,type_id:t.type_id,status_id:Number(select.value)});else await api('task/update',{id,[field]:select.value});await refresh()}
  catch(err){select.value=original;select.disabled=false;toast(err.message)}
}

function dragStart(e,id){
  if(dragSaving||columnSaving||e.target.closest('.quick-control')){e.preventDefault();return}
  dragged=id;dragSource=e.currentTarget;dragOffsetY=e.clientY-dragSource.getBoundingClientRect().top;e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('text/plain',String(id));
  dragPlaceholder=dragSource.cloneNode(true);
  dragPlaceholder.classList.add('card-placeholder');dragPlaceholder.removeAttribute('draggable');
  dragPlaceholder.removeAttribute('onclick');dragPlaceholder.removeAttribute('ondragstart');dragPlaceholder.removeAttribute('ondragend');
  dragPlaceholder.setAttribute('aria-hidden','true');dragPlaceholder.removeAttribute('data-id');
  dragPlaceholder.style.height=dragSource.offsetHeight+'px';
  dragSource.after(dragPlaceholder);
  requestAnimationFrame(()=>{if(dragged===id&&dragSource)dragSource.classList.add('drag-source')});
}
function stopDragScroll(){clearInterval(dragScrollTimer);dragScrollTimer=null;dragScrollColumn=null}
document.addEventListener('dragover',e=>{if(dragScrollColumn&&!dragScrollColumn.contains(e.target))stopDragScroll()});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)stopDragScroll()});
function dragOver(e,scroll=true){
  if(!dragged||!dragPlaceholder||e.currentTarget.classList.contains('column-collapsed'))return;
  e.preventDefault();e.dataTransfer.dropEffect='move';
  let column=e.currentTarget, cards=column.querySelector('.cards');
  if(scroll){
    let rect=cards.getBoundingClientRect();
    dragScrollY=e.clientY;
    if(e.clientY>=rect.top&&e.clientY<=rect.bottom&&(e.clientY<rect.top+50||e.clientY>rect.bottom-50)){
      if(dragScrollColumn!==column){
        stopDragScroll();dragScrollColumn=column;
        dragScrollTimer=setInterval(()=>{
          let rect=cards.getBoundingClientRect(), direction=dragScrollY<rect.top+50?-1:dragScrollY>rect.bottom-50?1:0, previous=cards.scrollTop;
          cards.scrollTop+=direction*8;
          if(cards.scrollTop!==previous)dragOver({currentTarget:column,clientY:dragScrollY,preventDefault(){},dataTransfer:{}},false);
        },30);
      }
    }else stopDragScroll();
  }
  // Use layout positions, not animated rectangles, to keep the insertion point stable.
  let top=cards.getBoundingClientRect().top-cards.scrollTop;
  let next=[...cards.querySelectorAll('.card:not(.card-placeholder):not(.drag-source)')].filter(card=>card!==dragSource).find(card=>{
    let sameColumn=dragPlaceholder.parentElement===cards, below=sameColumn&&(dragPlaceholder.compareDocumentPosition(card)&Node.DOCUMENT_POSITION_FOLLOWING);
    let edge=sameColumn?e.clientY-dragOffsetY+(below?dragPlaceholder.offsetHeight:0):e.clientY;
    return edge<top+card.offsetTop+card.offsetHeight*(sameColumn?(below?0.6:0.4):0.5);
  });
  if(dragPlaceholder.parentElement!==cards||dragPlaceholder.nextElementSibling!==(next||null)){
    let moving=[...document.querySelectorAll('.board .cards .card[data-id]')].filter(card=>card!==dragSource);
    let before=new Map(moving.map(card=>[card,card.getBoundingClientRect().top]));
    cards.insertBefore(dragPlaceholder,next||null);
    for(let card of moving){
      cardMotion.get(card)?.cancel();
      let delta=before.get(card)-card.getBoundingClientRect().top;
      if(Math.abs(delta)>0.5&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
        let animation=card.animate([{transform:`translateY(${delta}px)`},{transform:'translateY(0)'}],{duration:180,easing:'cubic-bezier(.2,.75,.3,1)'});
        cardMotion.set(card,animation);
      }
    }
  }
  document.querySelectorAll('.column.drag-target').forEach(el=>{if(el!==column)el.classList.remove('drag-target')});
  column.classList.add('drag-target');
}
function endTaskDrag(){
  stopDragScroll();
  dragSource?.classList.remove('drag-source');dragPlaceholder?.remove();
  document.querySelectorAll('.column.drag-target').forEach(el=>el.classList.remove('drag-target'));
  dragged=null;dragSource=null;dragPlaceholder=null;
}
function moveOrder(ids,id,nextId){let result=ids.filter(x=>x!==id);let index=nextId===null?-1:result.indexOf(nextId);result.splice(index<0?result.length:index,0,id);return result}
async function dropTask(e,col){
  e.preventDefault();if(!dragged||!dragPlaceholder||!dragSource)return;
  dragOver(e);
  let id=dragged,p=data.projects.find(x=>x.id===active),source=dragSource,original=data.tasks.find(t=>t.id===id);
  let ids=listColumnTasks(p.id,col).filter(t=>t.id!==id).map(t=>t.id);
  let next=dragPlaceholder.nextElementSibling;while(next&&(!next.matches('.card[data-id]')||next===source))next=next.nextElementSibling;
  let nextId=next?Number(next.dataset.id):null;
  dragSaving=true;source.classList.remove('drag-source');dragPlaceholder.replaceWith(source);dragPlaceholder=null;
  source.classList.remove('card-landed');void source.offsetWidth;source.classList.add('card-landed');
  source.addEventListener('animationend',()=>source.classList.remove('card-landed'),{once:true});
  endTaskDrag();
  try{
    let order=moveOrder(ids,id,nextId);
    await api('task/move',{id,project_id:p.id,column_id:col,order});
    await refresh();
    let updated=data.tasks.find(t=>t.id===id);
    if(!updated||updated.placements.find(x=>x.project_id===p.id)?.column_id!==col||['assignee_id','due_date','priority','status_id','type_id'].some(field=>updated[field]!==original[field])){render();return}
    document.querySelectorAll('.column[data-column]').forEach(column=>{let count=column.querySelector('.count');if(count){let col=Number(column.dataset.column);count.textContent=column.classList.contains('column-collapsed')?data.tasks.filter(t=>t.placements.some(x=>x.project_id===p.id&&x.column_id===col)).length:column.querySelectorAll('.cards .card[data-id]').length}});
  }catch(err){toast(err.message);try{await refresh()}catch(refreshError){toast(refreshError.message)}}
  finally{dragSaving=false}
}

async function logout(){if(pendingTaskDrafts.size||(taskDraft&&(taskDraft.saving||taskDraft.title.value.trim()!==taskDraft.savedTitle||taskDraft.editor.innerHTML!==taskDraft.savedDescription)))return toast('Hay cambios pendientes de sincronización');await api('logout',{});location.reload()}
function formModal(title,body,submit,footer='',taskCreation=false){
  modal(`<div class="dialog-head"><h2>${title}</h2><button onclick="closeModal()">×</button></div><form id="modalForm">${body}<div class="dialog-actions ${taskCreation?'task-create-actions':''}">${footer?`<span class="profile-version">${esc(footer)}</span>`:''}<button type="button" class="outline cancel-button ${taskCreation?'task-create-cancel':''}" onclick="closeModal()">Cancelar</button>${taskCreation?'<button type="submit" value="create" class="outline task-create-button">Crear</button><button type="submit" value="edit" class="primary">Crear y editar</button>':'<button type="submit" class="primary">Guardar</button>'}</div></form>`);
  let form=$('#modalForm');form.querySelector('input:not([type=hidden]), textarea, select')?.focus();
  form.onsubmit=async e=>{
    e.preventDefault();let values=Object.fromEntries(new FormData(form));
    if(!taskCreation){try{await submit(values);closeModal();await refresh()}catch(err){toast(err.message)}return}
    let edit=e.submitter?.value==='edit',buttons=[...form.querySelectorAll('button[type="submit"]')];buttons.forEach(button=>button.disabled=true);
    let result;try{result=await submit(values)}catch(err){buttons.forEach(button=>button.disabled=false);toast(err.message);return}
    let open=edit&&form.isConnected;if(form.isConnected)await closeModal(false,false);
    try{await refresh()}catch(err){toast('Tarea creada, pero no se pudo actualizar el tablero');return}
    if(open&&!$('#modal .overlay')){if(data.tasks.some(t=>t.id===result.id))await openTask(result.id);else toast('Tarea creada, pero no está disponible para editar')}
  };
}
function newProject(){formModal('Nuevo proyecto','<label>Nombre del proyecto<input name="name" required placeholder="Ej. Lanzamiento de producto"></label><label>Descripción<textarea name="description" placeholder="¿De qué trata este proyecto?"></textarea></label><label>Color<input type="color" name="color" value="#7765d7"></label>',async b=>{let r=await api('projects',b);active=r.id;currentRoute='/board/'+r.public_id;history.pushState(null,'',currentRoute)})}
function editProject(){
  let project=data.projects.find(p=>p.id===active);if(!project||project.role!=='admin')return;
  modal(`<div class="dialog-head"><div><div class="eyebrow">CONFIGURACIÓN DEL PROYECTO</div><h2>Editar tablero</h2></div><button type="button" onclick="closeModal()" aria-label="Cerrar">×</button></div><div class="task-tabs project-settings-tabs" role="tablist" aria-label="Configuración del tablero" onkeydown="projectSettingsKeydown(event)"><button type="button" role="tab" id="project-tab-tablero" aria-controls="project-panel-tablero" onclick="setProjectSettingsTab('tablero')">Tablero</button><button type="button" role="tab" id="project-tab-usuarios" aria-controls="project-panel-usuarios" onclick="setProjectSettingsTab('usuarios')">Usuarios</button><button type="button" role="tab" id="project-tab-tipos" aria-controls="project-panel-tipos" onclick="setProjectSettingsTab('tipos')">Tipos de tarea</button></div><section id="project-panel-tablero" role="tabpanel" aria-labelledby="project-tab-tablero"><form id="projectSettingsForm"><label for="projectName">Nombre del tablero</label><div class="project-name-field"><input type="color" name="color" value="${esc(project.color)}" aria-label="Color del tablero" title="Color del tablero"><input id="projectName" name="name" required maxlength="120" value="${esc(project.name)}"></div><label>Descripción<textarea name="description" maxlength="5000" rows="4" placeholder="¿De qué trata este tablero?">${esc(project.description)}</textarea></label><div class="dialog-actions"><button type="button" class="outline cancel-button" onclick="closeModal()">Cancelar</button><button class="primary">Guardar</button></div></form></section><section id="project-panel-usuarios" role="tabpanel" aria-labelledby="project-tab-usuarios"><p class="muted project-settings-note">Elige quién puede acceder a este tablero y qué puede hacer. Los cambios de acceso se guardan de inmediato.</p><div class="people-list">${data.users.map(u=>{let m=project.members.find(m=>m.id===u.id);return `<div class="person">${avatar(u.name,u.id)}<div><strong>${esc(u.name)}</strong><small>${u.admin?'Admin del workspace · acceso total':'@'+esc(u.username)}</small></div>${u.admin?'<span class="role-label">Admin</span>':`<select aria-label="Acceso de ${esc(u.name)}" onchange="setMember(${u.id},this.value,this)"><option value="remove" ${!m?'selected':''}>Sin acceso</option><option value="viewer" ${m?.role==='viewer'?'selected':''}>Solo lectura</option><option value="editor" ${m?.role==='editor'?'selected':''}>Editor</option><option value="admin" ${m?.role==='admin'?'selected':''}>Admin</option></select>`}</div>`}).join('')}</div></section><section id="project-panel-tipos" role="tabpanel" aria-labelledby="project-tab-tipos"></section>`);
  renderTypesList();setProjectSettingsTab('tablero');
  $('#modal .dialog-head h2').textContent='Editar proyecto';$('#project-tab-tablero').textContent='Proyecto';
  $('.project-settings-tabs').setAttribute('aria-label','Configuración del proyecto');
  $('#projectSettingsForm label[for="projectName"]').textContent='Nombre del proyecto';
  let color=$('#projectSettingsForm input[name="color"]');color.setAttribute('aria-label','Color del proyecto');color.title='Color del proyecto';
  $('#projectSettingsForm textarea[name="description"]').placeholder='¿De qué trata este proyecto?';
  $('#project-panel-usuarios .project-settings-note').textContent='Elige quién puede acceder a este proyecto y qué puede hacer. Los cambios de acceso se guardan de inmediato.';
  let deleteButton=document.createElement('button');deleteButton.type='button';deleteButton.className='task-delete column-delete-button';deleteButton.textContent='Eliminar proyecto';deleteButton.onclick=()=>confirmDeleteProject(project.id,deleteButton);$('#projectSettingsForm .dialog-actions').prepend(deleteButton);
  $('#projectSettingsForm').onsubmit=async e=>{e.preventDefault();try{await api('projects/update',{project_id:project.id,...Object.fromEntries(new FormData(e.target))});closeModal();await refresh();toast('Proyecto actualizado')}catch(err){toast(err.message)}};
}
async function confirmDeleteProject(id,button){
  let project=data.projects.find(p=>p.id===id);if(active!==id||project?.role!=='admin')return;
  button.disabled=true;let summary;
  try{summary=await api('projects/'+id+'/deletion-summary')}catch(err){toast('No se pudieron contar las tareas: '+err.message);return}finally{button.disabled=false}
  if(active!==id||!button.isConnected||data.projects.find(p=>p.id===id)?.role!=='admin')return;
  let destinations=data.projects.filter(p=>p.id!==id&&['admin','editor'].includes(p.role)&&p.columns.length),dialog=document.createElement('dialog');
  let group=(key,label)=>{let count=summary.counts[key];return `<fieldset><legend>${label}: ${count.exclusive+count.shared}</legend><p class="muted">${count.exclusive} solo en este proyecto; ${count.shared} también en otros.</p><label>Qué hacer<select name="${key}" required><option value="">Selecciona una opción</option><option value="delete">Eliminar las tareas exclusivas</option><option value="remove">Sacar del proyecto</option><option value="move" ${destinations.length?'':'disabled'}>Traspasar a otro proyecto</option></select></label></fieldset>`};
  dialog.className='dialog confirm-column-delete';dialog.setAttribute('aria-labelledby','deleteProjectTitle');
  dialog.innerHTML=`<form><h2 id="deleteProjectTitle">¿Eliminar «${esc(project.name)}»?</h2><p>El proyecto, sus columnas, automatizaciones y estadísticas se eliminarán permanentemente.</p>${group('open','Sin finalizar')}${group('done','Finalizadas')}<p class="muted">Las tareas compartidas nunca se borrarán. Eliminar tareas exclusivas también borra sus comentarios y adjuntos de forma irreversible. Si se elimina una tarea principal, sus subtareas conservadas quedarán independientes; en caso contrario, pueden heredar su proyecto. Los tipos y estados de este proyecto se cambiarán por un tipo base, conservando si están finalizadas.</p><label class="project-delete-destination" hidden>Proyecto de destino<select name="destination_id" disabled><option value="">Selecciona un proyecto</option>${destinations.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label><p class="column-delete-error" role="alert"></p><div class="dialog-actions"><button type="button" class="outline cancel-button" data-cancel>Cancelar</button><button type="submit" class="task-delete">Eliminar proyecto</button></div></form>`;
  $('#modal').appendChild(dialog);let form=dialog.querySelector('form'),cancel=dialog.querySelector('[data-cancel]'),submit=dialog.querySelector('[type=submit]'),destination=form.querySelector('[name=destination_id]'),label=form.querySelector('.project-delete-destination'),error=dialog.querySelector('.column-delete-error');
  function update(){let move=form.elements.open.value==='move'||form.elements.done.value==='move';destination.disabled=!move;destination.required=move;label.hidden=!move}
  form.addEventListener('change',update);cancel.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());dialog.addEventListener('cancel',e=>{if(submit.dataset.saving)e.preventDefault()});
  form.onsubmit=async e=>{
    e.preventDefault();let actions={open:form.elements.open.value,done:form.elements.done.value};if(!actions.open||!actions.done||(!destination.disabled&&!destination.value))return;
    submit.disabled=cancel.disabled=true;submit.dataset.saving='true';error.textContent='';
    try{await api('projects/delete',{project_id:id,snapshot_token:summary.token,actions,...(!destination.disabled?{destination_id:Number(destination.value)}:{})})}
    catch(err){delete submit.dataset.saving;cancel.disabled=false;if(err.message.includes('Las tareas del proyecto cambiaron')){submit.dataset.stale='true';error.textContent=err.message;return}submit.disabled=false;error.textContent=err.message;return}
    dialog.close();await closeModal(false,false);active=data.projects.find(p=>p.id!==id)?.id??0;setBoardUrl(active,true);
    try{await refresh();toast('Proyecto eliminado')}catch(err){toast('Proyecto eliminado, pero no se pudo actualizar la vista')}
  };
  dialog.showModal();cancel.focus();
}
function setProjectSettingsTab(name){for(let tab of ['tablero','usuarios','tipos']){let selected=tab===name,button=$('#project-tab-'+tab),panel=$('#project-panel-'+tab);if(!button||!panel)return;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;panel.hidden=!selected}}
function projectSettingsKeydown(e){let names=['tablero','usuarios','tipos'],i=names.findIndex(name=>$('#project-tab-'+name).getAttribute('aria-selected')==='true');if(e.key==='ArrowRight')i=(i+1)%names.length;else if(e.key==='ArrowLeft')i=(i+names.length-1)%names.length;else if(e.key==='Home')i=0;else if(e.key==='End')i=names.length-1;else return;e.preventDefault();setProjectSettingsTab(names[i]);$('#project-tab-'+names[i]).focus()}

function newOrphan(){formModal('Nueva tarea sin proyecto','<label>Nombre de la tarea<input name="title" required></label>',b=>api('tasks',b),'',true)}
function newColumn(){formModal('Nueva columna','<label>Nombre<input name="name" required placeholder="Nombre de la columna"></label>',b=>api('columns',{...b,project_id:active}))}
function newTask(col){let p=data.projects.find(x=>x.id===active);formModal('Nueva tarea',`<div class="task-create-grid"><label class="task-create-title">Nombre de la tarea<input name="title" required placeholder="¿Qué hay que hacer?"></label><label>Columna<select name="column_id">${p.columns.map(c=>`<option value="${c.id}" ${c.id===col?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><label>Tipo de tarea<select name="type_id">${p.types.map(t=>`<option value="${t.id}" ${t.id===(p.default_type_id||p.types.find(type=>type.is_base)?.id)?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label><label>Responsable<select name="assignee_id"><option value="">Sin asignar</option>${data.users.filter(u=>!u.blocked).map(u=>`<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></label><label>Fecha límite<input type="date" name="due_date"></label></div>`,b=>api('tasks',{...b,project_id:p.id}),'',true)}
function slackIcon(){return '<img class="slack-icon" src="/static/slack-logo.png" alt="" aria-hidden="true">'}
function editProfile(){
  formModal('Mi perfil',`<label>Nombre<input name="name" value="${esc(data.user.name)}" autocomplete="name" maxlength="120" required></label><p class="muted profile-password-note">Para cambiar tu contraseña, completa los siguientes campos.</p><label>Contraseña actual<input name="current_password" type="password" autocomplete="current-password"></label><label>Nueva contraseña<input name="new_password" type="password" minlength="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres"></label><label>Confirmar nueva contraseña<input name="confirm_password" type="password" autocomplete="new-password"></label>`,async b=>{await api('profile',b);toast('Perfil actualizado')},'Versión: '+(data.version||'No disponible'))
  let profileForm=$('#modalForm');profileForm.querySelector('.dialog-actions').insertAdjacentHTML('afterbegin','<button type="button" class="outline profile-logout" onclick="logout()">Cerrar sesión</button>');
  profileForm.insertAdjacentElement('afterend',profileForm.querySelector('.profile-version'));
  $('#modalForm').insertAdjacentHTML('beforebegin',`<div class="profile-avatar"><div class="profile-avatar-row"><button type="button" class="profile-avatar-picker" aria-label="Seleccionar foto de perfil" aria-describedby="avatarHelp"><span id="avatarPreview">${avatar(data.user.name,data.user.id)}</span><span class="profile-avatar-overlay" aria-hidden="true">Cambiar foto</span></button><input id="avatarFile" type="file" accept="image/jpeg,image/png" hidden><div class="profile-avatar-actions"><button type="button" class="primary" id="avatarSave" hidden>Subir foto</button><button type="button" class="outline cancel-button" id="avatarCancel" hidden>Cancelar</button><button type="button" class="outline" id="avatarRemove" hidden>Quitar foto</button></div></div><small id="avatarHelp" class="muted">JPEG o PNG, máximo 2 MiB</small></div>`);
  let input=$('#avatarFile'),picker=$('.profile-avatar-picker'),save=$('#avatarSave'),cancel=$('#avatarCancel'),remove=$('#avatarRemove'),preview=$('#avatarPreview'),objectUrl=null;
  function updateAvatar(){let pending=!!input.files.length,hasPhoto=!!data.users.find(u=>u.id===data.user.id)?.avatar_version;save.hidden=cancel.hidden=!pending;remove.hidden=pending||!hasPhoto}
  function resetAvatar(){if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;input.value='';preview.innerHTML=avatar(data.user.name,data.user.id);updateAvatar()}
  picker.onclick=()=>input.click();
  input.onchange=()=>{if(!input.files.length){resetAvatar();return}if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(input.files[0]);preview.innerHTML='<span class="avatar"><img alt=""></span>';let image=preview.querySelector('img'),url=objectUrl;image.onload=image.onerror=()=>{URL.revokeObjectURL(url);if(objectUrl===url)objectUrl=null};image.src=url;updateAvatar()};
  cancel.onclick=()=>{resetAvatar();picker.focus()};updateAvatar();
  save.onclick=async()=>{let file=input.files[0];if(!file)return;if(file.size>2*1024*1024)return toast('La foto debe pesar como máximo 2 MiB');save.disabled=cancel.disabled=picker.disabled=true;try{let body=new FormData();body.append('avatar',file);let response=await fetch('/api/avatar',{method:'POST',headers:{'X-Flujo-Request':'avatar'},body});let result=await response.json();if(!response.ok)throw Error(result.error||'No se pudo subir la foto');await refresh();resetAvatar();toast('Foto actualizada')}catch(err){toast(err.message)}finally{save.disabled=cancel.disabled=picker.disabled=false}};
  remove.onclick=()=>{
    let dialog=document.createElement('dialog');dialog.className='dialog';dialog.setAttribute('aria-labelledby','removeAvatarTitle');dialog.innerHTML='<h2 id="removeAvatarTitle">¿Quitar foto de perfil?</h2><p>Se volverán a mostrar tus iniciales.</p><div class="dialog-actions"><button type="button" class="outline cancel-button" data-cancel>Cancelar</button><button type="button" class="task-delete" data-remove>Quitar foto</button></div>';
    $('#modal').appendChild(dialog);let no=dialog.querySelector('[data-cancel]'),yes=dialog.querySelector('[data-remove]');no.onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialog.remove();if(remove.isConnected&&!remove.hidden)remove.focus()});dialog.addEventListener('cancel',e=>{if(yes.disabled)e.preventDefault()});
    yes.onclick=async()=>{no.disabled=yes.disabled=true;try{await api('avatar/delete',{});dialog.close();await refresh();resetAvatar();toast('Foto eliminada')}catch(err){no.disabled=yes.disabled=false;toast(err.message)}};
    dialog.showModal();no.focus();
  };
  $('#modal .dialog').insertAdjacentHTML('beforeend',`<div class="detail-section"><div class="profile-entries"><button type="button" class="outline slack-entry" onclick="slackSettings()">${slackIcon()} Notificaciones de Slack</button><button type="button" class="outline slack-entry" onclick="mcpTokens()">Tokens de acceso (MCP)</button></div></div>`);
}
function mcpTokens(){
  let dialog=document.createElement('dialog'),returnFocus=document.activeElement,previous=document.querySelector('#modal .overlay'),busy=false;
  if(previous)previous.hidden=true;
  dialog.className='dialog automations slack-dialog';dialog.setAttribute('aria-labelledby','mcpTokensTitle');
  dialog.innerHTML='<div class="dialog-head"><h2 id="mcpTokensTitle">Tokens de acceso (MCP)</h2><button type="button" aria-label="Cerrar">×</button></div><p role="status">Cargando…</p>';
  document.body.appendChild(dialog);dialog.showModal();
  function close(){if(busy)return;dialog.close()}
  dialog.querySelector('button').onclick=close;
  dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
  dialog.addEventListener('close',()=>{dialog.remove();if(previous)previous.hidden=false;returnFocus?.focus()});
  const when=value=>value?new Date(value).toLocaleString('es-CL',{dateStyle:'short',timeStyle:'short'}):'sin uso';
  const item=t=>`<li${t.revoked_at?' class="revoked"':''}><div><strong>${esc(t.name)}</strong><small>Creado ${when(t.created_at)}</small></div>${t.revoked_at?'<span class="mcp-token-state">Revocado</span>':`<button type="button" class="outline" data-revoke="${t.id}">Revocar</button>`}</li>`;
  async function load(){
    try{
      let {tokens}=await api('tokens');if(!dialog.isConnected)return;
      dialog.innerHTML=`<div class="dialog-head"><h2 id="mcpTokensTitle">Tokens de acceso (MCP)</h2><button type="button" aria-label="Cerrar" data-action="close">×</button></div><p class="muted">Cada token da a un agente MCP el mismo acceso que tienes tú. Guárdalo al crearlo: solo se muestra una vez.</p><form id="mcpTokenForm"><label>Nombre del token<input name="name" required maxlength="60" placeholder="Ej. OpenCode en mi portátil"></label><div class="dialog-actions"><button class="primary" type="submit">Crear token</button></div></form><div class="mcp-token-created" hidden></div><ul class="mcp-token-list">${tokens.map(item).join('')||'<li class="muted">Aún no tienes tokens.</li>'}</ul>`;
      dialog.querySelector('#mcpTokenForm').onsubmit=async e=>{
        e.preventDefault();let form=e.target,button=form.querySelector('button[type=submit]');button.disabled=true;busy=true;
        try{
          let created=await api('tokens',Object.fromEntries(new FormData(form)));if(!dialog.isConnected)return;
          form.reset();
          let panel=dialog.querySelector('.mcp-token-created');panel.hidden=false;
          panel.innerHTML=`<p><strong>Token «${esc(created.name)}» creado</strong></p><label class="mcp-token-value">Cópialo ahora: no volverás a verlo<input readonly value="${esc(created.token)}"></label><button type="button" class="outline" data-copy="${created.token}">Copiar token</button>`;
          dialog.querySelector('.mcp-token-list').insertAdjacentHTML('afterbegin',item({id:created.id,name:created.name,created_at:new Date().toISOString(),last_used_at:null,revoked_at:null}));
          let empty=dialog.querySelector('.mcp-token-list .muted');if(empty)empty.remove();
        }catch(err){toast(err.message)}
        finally{busy=false;button.disabled=false}
      };
    }catch(err){if(dialog.isConnected)dialog.querySelector('[role=status]').textContent=err.message}
  }
  dialog.addEventListener('click',async e=>{
    let copy=e.target.closest('[data-copy]')?.dataset.copy;
    if(copy){try{await navigator.clipboard.writeText(copy);toast('Token copiado')}catch(err){toast(err.message)}return}
    let revoke=e.target.closest('[data-revoke]')?.dataset.revoke;
    if(revoke){
      if(!await confirmAction('¿Revocar este token?','El agente que lo use dejará de tener acceso.','Revocar')||!dialog.isConnected)return;
      let button=e.target.closest('button');button.disabled=true;
      try{await api('tokens/revoke',{id:Number(revoke)});let li=button.closest('li');li.classList.add('revoked');button.outerHTML='<span class="mcp-token-state">Revocado</span>'}
      catch(err){button.disabled=false;toast(err.message)}
      return;
    }
    if(e.target.closest('[data-action=close]'))close();
  });
  load();
}
function showBlocked(){data=null;active=null;closeModal(true);$('#app').innerHTML=`<div class="blocked-screen"><div class="blocked-card"><div class="brand"><span class="brandmark" aria-hidden="true"></span> flujo<span class="brand-dot">.</span></div><h1>Acceso bloqueado</h1><p>Has sido bloqueado de este workspace, contacta a tu admin para más información.</p>${pendingTaskDrafts.size?'<button type="button" class="outline" onclick="showPendingTaskDrafts()">Ver cambios pendientes</button>':''}<button class="outline" onclick="logout()">Cerrar sesión</button></div></div>`}
function workspaceSettings(){
  let admin=!!data.user.admin;
  modal(`<div class="dialog-head"><div><div class="eyebrow">WORKSPACE</div><h2>Configuración del workspace</h2></div><button type="button" aria-label="Cerrar" onclick="closeModal()">×</button></div><form id="workspaceForm"><label>Nombre del workspace<input name="name" value="${esc(data.workspace_name)}" maxlength="120" required ${admin?'':'disabled'}></label>${admin?'<button class="primary" type="submit">Guardar nombre</button>':''}</form><div class="detail-section"><h3>Personas del workspace</h3><div class="people-list">${data.users.map(u=>`<div class="person">${avatar(u.name,u.id)}<div><strong>${esc(u.name)}</strong><small>@${esc(u.username)} ${u.admin?'· Admin del workspace':''}${u.blocked?' · Bloqueado':''}</small></div>${admin&&u.id!==data.user.id?`<button type="button" class="workspace-block ${u.blocked?'':'workspace-block-danger'}" onclick="setWorkspaceBlocked(${u.id},${!u.blocked},this)">${u.blocked?'Desbloquear':'Bloquear'}</button><button type="button" class="workspace-block workspace-block-danger" onclick="deleteWorkspaceUser(${u.id},this)">Eliminar</button>`:''}</div>`).join('')}</div>${admin?'<button type="button" class="primary wide" onclick="newUser()">＋ Agregar persona</button>':''}</div>`);
  if(admin)$('#modal .dialog').insertAdjacentHTML('beforeend',`<div class="detail-section"><button type="button" class="outline slack-entry" onclick="slackSettings()">${slackIcon()} Configurar Slack</button></div>`);
  if(admin)$('#workspaceForm').onsubmit=async e=>{e.preventDefault();let button=e.target.querySelector('button');button.disabled=true;try{await api('workspace/update',Object.fromEntries(new FormData(e.target)));await refresh();workspaceSettings();toast('Nombre actualizado')}catch(err){button.disabled=false;toast(err.message)}};
}
async function setWorkspaceBlocked(id,blocked,button){let user=data.users.find(u=>u.id===id);if(!user)return;if(blocked&&(!await confirmAction(`¿Bloquear a «${user.name}» del workspace?`,'No podrá acceder a sus datos hasta que lo desbloquees.','Bloquear')||!button.isConnected))return;button.disabled=true;try{await api('workspace/block',{user_id:id,blocked});await refresh();workspaceSettings();toast(blocked?'Usuario bloqueado':'Usuario desbloqueado')}catch(err){button.disabled=false;toast(err.message)}}
async function deleteWorkspaceUser(id,button){let user=data.users.find(u=>u.id===id);if(!user)return;if(!await confirmAction(`¿Eliminar a «${user.name}» del workspace?`,'Perderá el acceso y sus tareas quedarán sin responsable. Se conservará su autoría en el historial y los comentarios.','Eliminar')||!button.isConnected)return;button.disabled=true;try{await api('workspace/delete-user',{user_id:id});await refresh();workspaceSettings();toast('Usuario eliminado')}catch(err){button.disabled=false;toast(err.message)}}
function newUser(){
  modal(`<div class="dialog-head"><h2>Agregar persona</h2><button type="button" aria-label="Cerrar" onclick="closeModal()">×</button></div><form id="newUserForm"><label>Nombre<input name="name" required></label><label>Usuario<input name="username" required></label><label>Contraseña temporal<input name="password" type="password" minlength="8" required></label><p class="muted">Comparte esta contraseña con la persona; deberá cambiarla al ingresar.</p><label class="check"><input type="checkbox" name="admin"> Administrador del workspace</label><div class="dialog-actions"><button type="button" class="outline cancel-button" onclick="workspaceSettings()">Cancelar</button><button class="primary">Crear persona</button></div></form>`);
  let form=$('#newUserForm');form.elements.name.focus();form.onsubmit=async e=>{e.preventDefault();let button=form.querySelector('button[type=submit],button:not([type])'),cancel=form.querySelector('.outline');button.disabled=true;cancel.disabled=true;
    try{await api('users',Object.fromEntries(new FormData(form)))}catch(err){button.disabled=false;cancel.disabled=false;toast(err.message);return}
    try{await refresh();if(form.isConnected)workspaceSettings();toast('Persona creada correctamente')}catch(err){if(form.isConnected)closeModal();toast('Persona creada, pero no se pudo actualizar la lista')}
  };
}
async function setMember(id,role,select){let projectId=active,p=data.projects.find(x=>x.id===projectId),previous=p.members.find(m=>m.id===id)?.role||'remove';select.disabled=true;try{await api('members',{project_id:projectId,user_id:id,role});await refresh();let updated=data.projects.find(x=>x.id===projectId);if(!updated||updated.role!=='admin'){boardView='board';closeModal();render();toast('Tu acceso al proyecto cambió')}else{select.disabled=false;toast('Acceso actualizado')}}catch(e){select.value=previous;select.disabled=false;toast(e.message)}}

function confirmDeleteTask(id){
  let task=data.tasks.find(t=>t.id===id);if(!task?.can_edit)return;
  let dialog=document.createElement('dialog');dialog.className='dialog confirm-task-delete';dialog.setAttribute('aria-labelledby','deleteTaskTitle');dialog.setAttribute('aria-describedby','deleteTaskDescription');
  dialog.innerHTML=`<h2 id="deleteTaskTitle">¿Eliminar esta tarea?</h2><div id="deleteTaskDescription"><p>Se eliminará la tarea <strong>«${esc(task.title)}»</strong> de todos sus proyectos y se borrarán sus comentarios y actividad. Esta acción no se puede deshacer.</p><p>Sus subtareas se conservarán como tareas independientes y podrían dejar de ser visibles para algunos usuarios.</p></div><div class="dialog-actions"><button type="button" class="outline cancel-button" data-cancel>Cancelar</button><button type="button" class="task-delete" data-delete>Eliminar tarea</button></div>`;
  $('#modal').appendChild(dialog);let cancel=dialog.querySelector('[data-cancel]'),button=dialog.querySelector('[data-delete]');
  async function cancelDialog(){if(dialog.dataset.closing)return;dialog.dataset.closing='true';dialog.inert=true;if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){dialog.classList.add('is-closing');await waitForModalAnimation(dialog)}if(dialog.open)dialog.close()}
  cancel.onclick=cancelDialog;dialog.addEventListener('close',()=>dialog.remove());dialog.addEventListener('cancel',e=>{e.preventDefault();if(!button.disabled)cancelDialog()});
  button.onclick=async()=>{button.disabled=true;cancel.disabled=true;try{await api('task/delete',{id})}catch(err){button.disabled=false;cancel.disabled=false;toast(err.message);return}dialog.close();closeModal(true,true);taskId=null;if(/^\/t\//.test(location.pathname))setBoardUrl(active,true);try{await refresh();toast('Tarea eliminada')}catch(err){toast('Tarea eliminada, pero no se pudo actualizar el tablero')}};
  dialog.showModal();cancel.focus();
}
const taskTabAnimations=new WeakMap();
function setTaskTab(name){
  let previous=$('#modal .task-dialog [id^="task-tab-"][aria-selected="true"]'),dialog=previous?.closest('.task-dialog');
  let start=dialog?.getBoundingClientRect().height;taskTabAnimations.get(dialog)?.cancel();
  taskTab=name;
  for(let tab of ['detalle','subtareas','comentarios','actividad']){let selected=tab===name,button=$('#task-tab-'+tab),panel=$('#task-panel-'+tab);if(!button||!panel)return;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;panel.hidden=!selected}
  if(!dialog||previous.id==='task-tab-'+name||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  let end=dialog.getBoundingClientRect().height;
  if(Math.abs(start-end)>0.5){let animation=dialog.animate([{height:start+'px'},{height:end+'px'}],{duration:180,easing:'cubic-bezier(.2,.75,.3,1)'});taskTabAnimations.set(dialog,animation)}
}
function taskTabKeydown(e){let names=['detalle','subtareas','comentarios','actividad'],i=names.indexOf(taskTab);if(e.key==='ArrowRight')i=(i+1)%names.length;else if(e.key==='ArrowLeft')i=(i+names.length-1)%names.length;else if(e.key==='Home')i=0;else if(e.key==='End')i=names.length-1;else return;e.preventDefault();setTaskTab(names[i]);$('#task-tab-'+names[i]).focus()}

function taskTypeOptions(t){let options=[t.task_type];if(!t.has_projects)options.push(data.base_type);for(let placement of t.placements){let p=data.projects.find(p=>p.id===placement.project_id);if(p&&p.role!=='viewer')options.push(...p.types)}return options.filter((x,i)=>x&&options.findIndex(y=>y?.id===x.id)===i)}
function taskTypeLabel(type,t){let options=taskTypeOptions(t),project=data.projects.find(p=>p.id===type.project_id),isCurrent=type.id===t.type_id;if(type.project_id==null)return type.name+(isCurrent&&t.has_projects?' · actual, tipo general':'');let linked=t.placements.some(p=>p.project_id===type.project_id);if(!linked&&isCurrent)return type.name+' · actual, de otro tablero';let distinctProjects=new Set(options.map(o=>o.project_id).filter(id=>id!=null));if(distinctProjects.size>1&&project)return type.name+' · '+project.name;return type.name}

async function saveTaskField(id,field,control){
  let task=data.tasks.find(t=>t.id===id);if(!task)return;
  let original=String(field==='type'?task.type_id:field==='status'?task.status_id:task[field]??''),value=control.value;
  let form=control.form,focused=document.activeElement,controls=[...form.querySelectorAll('.task-properties select,.task-properties input,.task-properties .status-trigger')];
  controls.forEach(item=>item.disabled=true);
  let draft=field==='assignee_id'?taskDraft:null;
  if(draft){draft.title.readOnly=true;draft.editor.contentEditable='false'}
  function unlock(){controls.forEach(item=>item.disabled=false);if(draft){draft.title.readOnly=false;draft.editor.contentEditable='true'}if(controls.includes(focused)&&focused.isConnected)focused.focus()}
  if(draft&&!await flushTaskDraft()){control.value=original;unlock();return}
  try{
    if(field==='type')await api('task/type-status',{id,type_id:Number(value)});
    else if(field==='status')await api('task/type-status',{id,type_id:task.type_id,status_id:Number(value)});
    else await api('task/update',{id,[field]:value});
  }catch(err){control.value=original;unlock();toast(err.message);return}
  try{
    let applied=await refresh();if(applied===false){unlock();toast('Cambio guardado; no se pudo actualizar la tarea');return}let updated=data.tasks.find(t=>t.id===id);
    if(!updated){if(taskDraft&&taskDraft.id===id){taskDraft.denied=true;taskDraft.status.textContent='Tarea no disponible; conserva y copia tu borrador'}unlock();toast('Cambio guardado; la tarea ya no está disponible');return}
    if(!form.isConnected)return;
    if(field==='type'){
      form.querySelector('#taskTypeSelect').innerHTML=taskTypeOptions(updated).map(type=>`<option value="${type.id}" ${type.id===updated.type_id?'selected':''}>${esc(taskTypeLabel(type,updated))}</option>`).join('');
    }
    form.querySelector('#taskStatusSelect').value=String(updated.status_id);
    updateTaskPropertyVisuals(form,updated);
    unlock();
    try{await updateActivity(id)}catch{}
    toast(field==='type'?'Tipo cambiado; estado reiniciado':'Cambio guardado');
  }catch(err){unlock();toast('Cambio guardado, pero no se pudo actualizar el tablero')}
}
function renderTypesList(){let p=data.projects.find(x=>x.id===active),panel=$('#project-panel-tipos');if(!p||!panel)return;panel.innerHTML=`<p class="muted project-settings-note">Cada tipo tiene sus propios estados. Una tarea conserva su tipo y estado en todos sus proyectos.</p><label>Tipo de tarea predeterminado<select aria-label="Tipo de tarea predeterminado" onchange="setDefaultTaskType(this)">${p.types.map(t=>`<option value="${t.id}" ${t.id===(p.default_type_id||p.types.find(type=>type.is_base)?.id)?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label><div class="type-list">${p.types.map(t=>`<div class="type-list-item"><button type="button" class="type-row" onclick="editType(${t.id})"><span><strong>${esc(t.name)}</strong><small>${t.is_base?'Tipo base · ':''}${t.statuses.length} estados</small></span><span>Editar →</span></button>${t.is_base?'':`<button type="button" class="type-delete" aria-label="Eliminar tipo ${esc(t.name)}" title="Eliminar tipo" onclick="deleteType(${t.id},this)">×</button>`}</div>`).join('')}</div><button type="button" class="primary wide" onclick="newType()">＋ Crear tipo de tarea</button>`}
async function setDefaultTaskType(select){let project=active,previous=data.projects.find(p=>p.id===project);select.disabled=true;try{await api('task-types/default',{project_id:project,type_id:Number(select.value)})}catch(err){if(select.isConnected){select.value=String(previous.default_type_id||previous.types.find(t=>t.is_base)?.id);select.disabled=false}return toast(err.message)}try{await refresh();if(active===project&&select.isConnected)renderTypesList();toast('Tipo predeterminado actualizado')}catch(err){if(select.isConnected)select.disabled=false;toast('Tipo guardado, pero no se pudo actualizar la vista')}}
async function deleteType(id,button){let p=data.projects.find(x=>x.id===active),type=p?.types.find(t=>t.id===id);if(!type||type.is_base)return;if(!await confirmAction(`¿Eliminar el tipo «${type.name}» y sus estados?`,'Esta acción no se puede deshacer.','Eliminar')||!button.isConnected||active!==p.id)return;button.disabled=true;try{await api('task-types/delete',{id});await refresh();renderTypesList();toast('Tipo eliminado')}catch(err){button.disabled=false;toast(err.message)}}
function newType(){let panel=$('#project-panel-tipos');panel.innerHTML=`<div class="type-editor-heading"><button type="button" class="text-button" onclick="renderTypesList()">← Tipos de tarea</button><h3>Nuevo tipo de tarea</h3></div><form id="newTypeForm"><label>Nombre del tipo<input name="name" required maxlength="100" placeholder="Ej. Incidencia"></label><div class="dialog-actions"><button type="button" class="outline cancel-button" onclick="renderTypesList()">Cancelar</button><button class="primary">Crear</button></div></form>`;$('#newTypeForm input').focus();$('#newTypeForm').onsubmit=async e=>{e.preventDefault();try{let result=await api('task-types',{project_id:active,...Object.fromEntries(new FormData(e.target))});await refresh();editType(result.id)}catch(err){toast(err.message)}}}

function editType(id){let p=data.projects.find(x=>x.id===active);let original=p.types.find(x=>x.id===id);typeDraft=structuredClone(original);typeDraft.deleted_status_ids=[];renderTypeEditor()}
function renderTypeEditor(){let t=typeDraft;$('#project-panel-tipos').innerHTML=`<div class="type-editor-heading"><button type="button" class="text-button" onclick="renderTypesList()">← Tipos de tarea</button><h3>Editar tipo</h3></div><form id="typeForm"><label>Nombre del tipo<input name="name" required maxlength="100" value="${esc(t.name)}" oninput="typeDraft.name=this.value"></label><div class="status-heading"><div><strong>Estados</strong><p class="muted">Arrastra para cambiar el orden. Debe haber al menos un estado en curso y uno finalizado.</p></div></div><div class="status-list">${t.statuses.map((st,i)=>`<div class="status-row" draggable="true" ondragstart="statusDrag=${i};event.dataTransfer.effectAllowed='move'" ondragover="event.preventDefault()" ondrop="dropStatus(event,${i})"><span class="drag-handle" title="Arrastrar para ordenar">⠿</span><input aria-label="Nombre del estado" required maxlength="100" value="${esc(st.name)}" oninput="typeDraft.statuses[${i}].name=this.value"><input aria-label="Color del estado" type="color" value="${esc(st.color)}" oninput="typeDraft.statuses[${i}].color=this.value"><select aria-label="Categoría del estado" ${t.is_base?'disabled':''} onchange="typeDraft.statuses[${i}].is_done=+this.value"><option value="0" ${!st.is_done?'selected':''}>En curso</option><option value="1" ${st.is_done?'selected':''}>Finalizado</option></select><div class="status-arrows"><button type="button" title="Subir estado" aria-label="Subir estado" ${i===0?'disabled':''} onclick="moveStatus(${i},-1)">↑</button><button type="button" title="Bajar estado" aria-label="Bajar estado" ${i===t.statuses.length-1?'disabled':''} onclick="moveStatus(${i},1)">↓</button></div>${t.is_base?'':`<button type="button" class="status-delete" aria-label="Eliminar estado ${esc(st.name)}" title="Eliminar estado" onclick="removeStatus(${i})">×</button>`}</div>`).join('')}</div>${t.is_base?'':'<button type="button" class="text-button" onclick="addStatus()">＋ Agregar estado</button>'}<div class="dialog-actions"><button type="button" class="outline cancel-button" onclick="renderTypesList()">Cancelar</button><button class="primary">Guardar</button></div></form>`;$('#typeForm').onsubmit=async e=>{e.preventDefault();try{await api('task-types/update',typeDraft);await refresh();renderTypesList();toast('Tipo actualizado')}catch(err){toast(err.message)}}}
function addStatus(){typeDraft.statuses.push({name:'Nuevo estado',color:'#8b85a3',is_done:0});renderTypeEditor()}
function removeStatus(index){let status=typeDraft.statuses[index];if(!status||typeDraft.is_base)return;let sameCategory=typeDraft.statuses.filter(s=>Boolean(s.is_done)===Boolean(status.is_done));if(sameCategory.length<=1){toast('Debe quedar al menos un estado en curso y uno finalizado');return}if(status.id)typeDraft.deleted_status_ids.push(status.id);typeDraft.statuses.splice(index,1);renderTypeEditor()}

function moveStatus(index,direction){let to=index+direction;if(to<0||to>=typeDraft.statuses.length)return;let [item]=typeDraft.statuses.splice(index,1);typeDraft.statuses.splice(to,0,item);renderTypeEditor()}
function dropStatus(e,index){e.preventDefault();e.stopPropagation();if(statusDrag===null||statusDrag===index)return;let [item]=typeDraft.statuses.splice(statusDrag,1);typeDraft.statuses.splice(index,0,item);statusDrag=null;renderTypeEditor()}

async function updateActivity(id){let list=$('#activityList');if(!list)return;let history=await api('history/'+id);if(!list.isConnected)return;list.innerHTML=history.map(h=>`<div class="activity">${avatar(h.actor,h.user_id)}<div><strong>${esc(h.actor)}</strong> ${esc(h.message)}<small>${new Date(h.created_at).toLocaleString('es-CL',{dateStyle:'medium',timeStyle:'short'})}</small></div></div>`).join('');collapseActivity(list)}

function renderComments(comments,editable=false){return comments.map(c=>`<div class="comment">${avatar(c.author,c.user_id)}<div class="comment-content"><div class="comment-heading"><span><strong>${esc(c.author)}</strong> <small>${new Date(c.created_at).toLocaleString('es-CL',{dateStyle:'medium',timeStyle:'short'})}</small></span>${editable&&c.user_id===data.user.id?`<button type="button" class="comment-edit-button" onclick="editComment(this,${c.id})">Editar</button>`:''}</div><div class="comment-body">${c.body_html??esc(c.body)}</div></div></div>`).join('')||'<p class="muted">Aún no hay comentarios.</p>'}
function setupCommentEditor(form,html,label){
  let textarea=form.querySelector('textarea'),field=document.createElement('div');
  field.className='description-field comment-editor-field';
  let toolbar=$('#descriptionEditor').previousElementSibling.cloneNode(true);
  toolbar.setAttribute('aria-label','Formato de comentario');
  field.appendChild(toolbar);
  let editor=document.createElement('div');editor.className='description-editor';editor.contentEditable='true';
  editor.setAttribute('role','textbox');editor.setAttribute('aria-label',label);editor.setAttribute('aria-multiline','true');
  editor.dataset.placeholder='Escribe un comentario...';editor.innerHTML=html;field.appendChild(editor);
  if(textarea.parentElement.tagName==='LABEL')textarea.parentElement.replaceWith(field);else textarea.replaceWith(field);
  let commands={Negrita:['bold'],Cursiva:['italic'],'Lista con viñetas':['insertUnorderedList'],'Lista numerada':['insertOrderedList'],'Bloque de código':['formatBlock','pre']};
  toolbar.querySelectorAll('button').forEach(button=>{
    button.removeAttribute('onclick');
    button.onclick=()=>{let args=commands[button.dataset.tooltip];if(args)formatDescription(args[0],args[1]||null,editor);else addDescriptionLink(null,editor)};
  });
  editor.addEventListener('paste',pasteDescription);editor.addEventListener('keydown',descriptionCodeKeydown);
  return editor;
}
function setupCommentForm(id){
  let form=$('#commentForm'),editor=setupCommentEditor(form,'','Nuevo comentario'),submit=form.querySelector('[type=submit],button.primary');
  form.onsubmit=async e=>{e.preventDefault();if(!editor.textContent.trim()){editor.focus();return}submit.disabled=true;editor.contentEditable='false';
    try{await api('comments',{task_id:id,body:editor.innerHTML,format:'html'});editor.innerHTML='';let task=data.tasks.find(t=>t.id===id);if(task){task.comment_count=(task.comment_count||0)+1;$('#task-tab-comentarios').textContent=`Comentarios (${task.comment_count})`;renderBoard()}$('#commentsList').innerHTML=renderComments(await api('comments/'+id),true);toast('Comentario agregado')}
    catch(err){toast(err.message)}finally{submit.disabled=false;editor.contentEditable='true'}
  };
}
function editComment(button,id){
  const content=button.closest('.comment-content'),body=content.querySelector('.comment-body'),editedTaskId=taskId;
  if(content.querySelector('.comment-edit-form'))return;
  const form=document.createElement('form');form.className='comment-edit-form';
  form.innerHTML='<textarea name="body" aria-label="Editar comentario" rows="3" maxlength="10000" required></textarea><div class="comment-edit-actions"><button type="button" class="outline cancel-button">Cancelar</button><button type="submit" class="primary">Guardar</button></div>';
  const cancel=form.querySelector('button[type=button]'),save=form.querySelector('button[type=submit]');
  const input=setupCommentEditor(form,body.innerHTML,'Editar comentario');
  body.hidden=true;button.hidden=true;body.after(form);input.focus();
  function finish(){form.remove();body.hidden=false;button.hidden=false;button.focus()}
  cancel.onclick=finish;
  form.onkeydown=e=>{if(e.key==='Escape'&&!save.disabled){e.preventDefault();e.stopPropagation();finish()}};
  form.onsubmit=async e=>{e.preventDefault();if(!input.textContent.trim()){input.focus();return}input.contentEditable='false';cancel.disabled=save.disabled=true;
    try{let result=await api('comments/update',{id,body:input.innerHTML,format:'html'});if(content.isConnected){body.innerHTML=result.body_html;finish()}toast('Comentario actualizado');if(taskId===editedTaskId)updateActivity(editedTaskId).catch(()=>{})}
    catch(err){input.contentEditable='true';cancel.disabled=save.disabled=false;toast(err.message);if(content.isConnected)input.focus()}
  };
}
function setupDescriptionCodeCopy(editor){
  let field=editor.parentElement,layer=document.createElement('div');layer.className='description-code-actions';field.appendChild(layer);
  function update(){
    layer.replaceChildren();let bounds=field.getBoundingClientRect();
    for(let block of editor.querySelectorAll('pre')){
      let rect=block.getBoundingClientRect(),button=document.createElement('button');button.type='button';button.className='description-code-copy';button.textContent='Copiar';button.setAttribute('aria-label','Copiar bloque de código');
      button.style.top=(rect.top-bounds.top+6)+'px';button.style.right=(bounds.right-rect.right+6)+'px';
      button.onclick=async()=>{let text=block.innerText;try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(text)}catch{let input=document.createElement('textarea');input.value=text;input.style.cssText='position:fixed;left:-10000px;top:0';document.body.appendChild(input);input.select();let ok=false;try{ok=document.execCommand('copy')}catch{}input.remove();if(!ok)return toast('No se pudo copiar el código')}toast('Código copiado')};
      layer.appendChild(button);
    }
  }
  let changes=new MutationObserver(update),size=new ResizeObserver(update);changes.observe(editor,{childList:true,subtree:true,characterData:true});size.observe(editor);update();
  descriptionCodeCleanup=()=>{changes.disconnect();size.disconnect()};
}
function formatDescription(command,value=null,editor=$('#descriptionEditor')){
  editor.focus();
  if(command==='formatBlock'&&value==='pre'){
    let selection=getSelection(),node=selection.anchorNode,block=(node?.nodeType===1?node:node?.parentElement)?.closest('pre');
    if(block&&editor.contains(block)){let range=document.createRange();range.selectNodeContents(block);selection.removeAllRanges();selection.addRange(range);value='div'}
  }
  document.execCommand(command,false,value);
}
function descriptionCodeKeydown(e){
  if(e.key!=='ArrowDown'||e.shiftKey||e.ctrlKey||e.altKey||e.metaKey)return;
  let editor=e.currentTarget,selection=getSelection();if(!selection.isCollapsed||!selection.rangeCount)return;
  let node=selection.anchorNode,block=(node?.nodeType===1?node:node?.parentElement)?.closest('pre');
  if(!block||block.parentNode!==editor||block.nextSibling)return;
  let range=selection.getRangeAt(0).cloneRange();range.setEnd(block,block.childNodes.length);
  if(range.toString().includes('\n')||range.cloneContents().querySelector('br,div,p'))return;
  e.preventDefault();let line=document.createElement('div');line.appendChild(document.createElement('br'));block.after(line);
  range.selectNodeContents(line);range.collapse(true);selection.removeAllRanges();selection.addRange(range);
  editor.dispatchEvent(new Event('input',{bubbles:true}));
}
function addDescriptionLink(link=null,editor=$('#descriptionEditor')){
  let field=editor.closest('.description-field'),selection=getSelection(),range=selection.rangeCount?selection.getRangeAt(0).cloneRange():null;
  if(link){range=document.createRange();range.selectNodeContents(link)}
  if(!link&&!range?.toString())return toast('Selecciona el texto que quieres convertir en enlace');
  field.querySelector('.description-link-form')?.remove();
  let form=document.createElement('form');form.className='description-link-form';form.innerHTML='<label>Dirección del enlace<input type="url" name="url" placeholder="https://…" required></label><div><button type="button" class="outline cancel-button">Cancelar</button><button type="submit" class="primary">Guardar</button></div>';
  field.appendChild(form);form.elements.url.value=link?.href||'';
  form.querySelector('[type=button]').onclick=()=>{form.remove();editor.focus()};
  form.onsubmit=e=>{e.preventDefault();e.stopPropagation();let url=form.elements.url.value.trim();try{let parsed=new URL(url);if(!['https:','http:','mailto:'].includes(parsed.protocol))throw Error()}catch{return toast('Ingresa un enlace válido')};
    editor.focus();selection=getSelection();selection.removeAllRanges();if(range)selection.addRange(range);
    if(link)link.href=url;else document.execCommand('createLink',false,url);
    form.remove();editor.dispatchEvent(new Event('input',{bubbles:true}));
  };
  form.elements.url.focus();
}
function pasteDescription(e){e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'))}

async function taskProject(id,p,remove){if(taskDraft&&!await flushTaskDraft())return;try{await api('task/project',{id,project_id:p,remove});await refresh();let task=data.tasks.find(t=>t.id===id);if(task){if(!task.has_projects&&active!=='mine'){active=0;boardView='board';filter='';if(!isTaskPath(location.pathname))setBoardUrl(0,true);render()}await openTask(id)}else{closeModal();toast('La tarea ya no está disponible para tu usuario')}}catch(e){toast(e.message)}}
function renderSubtasks(subs){let project=data.projects.find(p=>p.id===active);return subs.map(s=>{let editable=s.can_edit&&(!project||project.role!=='viewer'),status=taskStatus(s);return `<div class="subtask"><button type="button" class="subtask-title" onclick="openTask(${s.id})"><span class="subtask-dot" ${status?`style="background:${esc(status.color)}"`:''} aria-hidden="true"></span>${esc(s.title)}</button><div class="subtask-meta">${status?statusButton(s,editable):''}${assigneeButton(s,editable,false,true)}</div><button type="button" class="subtask-arrow" aria-label="Abrir ${esc(s.title)}" onclick="openTask(${s.id})">→</button></div>`}).join('')||'<p class="muted">No hay subtareas para mostrar.</p>'}
function visibleSubtasks(id){return data.tasks.filter(t=>t.parent_id===id&&(completedChildrenParent===id||!taskStatus(t)?.is_done))}
let subtaskSummaryRequest=0;
async function updateSubtaskSummary(id){
  let status=$('#subtaskSummary'),tab=$('#task-tab-subtareas');if(!status)return;
  let request=++subtaskSummaryRequest;status.textContent='Contando subtareas…';
  try{let summary=await api('tasks/'+id+'/children-summary');if(request!==subtaskSummaryRequest||taskId!==id||!status.isConnected)return;
    if(!Number.isSafeInteger(summary.active)||!Number.isSafeInteger(summary.completed))throw Error('Resumen inválido');
    status.textContent=`${summary.active} activas · ${summary.completed} finalizadas`;if(tab)tab.textContent=`Subtareas (${summary.active+summary.completed})`;
  }catch(err){if(request===subtaskSummaryRequest&&taskId===id&&status.isConnected)status.textContent='No se pudo contar las subtareas: '+err.message}
}
function setupSubtaskLoading(id){
  let list=$('#subtaskList');if(!list)return;
  list.insertAdjacentHTML('beforebegin','<p id="subtaskSummary" role="status" aria-live="polite"></p><label><input id="includeCompletedChildren" type="checkbox"> Incluir subtareas finalizadas</label><p id="subtaskLoadStatus" role="status" aria-live="polite"></p>');
  let check=$('#includeCompletedChildren'),status=$('#subtaskLoadStatus');check.checked=completedChildrenParent===id;
  list.innerHTML=renderSubtasks(visibleSubtasks(id));updateSubtaskSummary(id);
  check.onchange=async()=>{
    completedChildrenParent=check.checked?id:null;let selected=check.checked;
    list.innerHTML=renderSubtasks(visibleSubtasks(id));status.textContent='Cargando subtareas…';
    try{let applied=await refresh(true);if(taskId!==id||!check.isConnected||check.checked!==selected)return;
      if(!applied)throw Error('La vista cambió; vuelve a intentarlo');
      list.innerHTML=renderSubtasks(visibleSubtasks(id));status.textContent='';updateSubtaskSummary(id);
    }catch(err){if(taskId===id&&check.isConnected&&check.checked===selected)status.textContent='No se pudieron cargar las subtareas: '+err.message}
  };
}
function newSubtask(){let form=$('#subtaskForm');if(!form)return;$('#addSubtask').hidden=true;form.hidden=false;form.elements.title.focus()}
function setupSubtaskForm(id){
  let form=$('#subtaskForm'),input=form.elements.title,button=form.querySelector('button'),add=$('#addSubtask');
  function cancel(){form.hidden=true;form.reset();add.hidden=false;add.focus()}
  form.addEventListener('keydown',e=>{if(e.key==='Escape'&&!button.disabled){e.preventDefault();e.stopPropagation();cancel()}});
  form.onsubmit=async e=>{e.preventDefault();let title=input.value.trim();if(!title){input.focus();return}button.disabled=true;input.disabled=true;
    try{await api('tasks',{title,parent_id:id})}catch(err){button.disabled=false;input.disabled=false;toast(err.message);return}
    form.reset();form.hidden=true;add.hidden=false;button.disabled=false;input.disabled=false;
    try{await refresh();if(form.isConnected&&taskId===id){let subs=visibleSubtasks(id);$('#subtaskList').innerHTML=renderSubtasks(subs);updateSubtaskSummary(id);add.focus()}toast('Subtarea creada')}catch(err){toast('Subtarea creada, pero no se pudo actualizar el tablero')}
  };
}
let mineBoard='all',mineSearch='',mineIncludeDone=false,mineGroup='none';
async function setMineIncludeDone(control){mineIncludeDone=control.checked;control.disabled=true;let results=$('#myTaskResults');if(results)results.innerHTML='<p role="status">Cargando tareas…</p>';try{await refresh()}catch(err){if(control.isConnected){control.disabled=false;if(results)results.innerHTML='<p role="alert">No se pudieron cargar las tareas. Cambia el filtro para reintentar.</p>'}toast('No se pudieron cargar las tareas: '+err.message)}}
function myTasks(){
  let priority={Alta:0,Normal:1,Baja:2};
  return data.tasks.filter(t=>t.assignee_id===data.user.id&&(mineIncludeDone||!taskStatus(t)?.is_done)&&matchesSearch(t,mineSearch)&&
    (mineBoard==='all'||(mineBoard==='none'?!t.has_projects:taskContextProjects(t).includes(Number(mineBoard)))))
    .sort((a,b)=>Number(!a.due_date)-Number(!b.due_date)||(a.due_date||'').localeCompare(b.due_date||'')||((priority[a.priority]??3)-(priority[b.priority]??3))||b.id-a.id);
}
function myTasksToday(now=new Date()){
  let parts=new Intl.DateTimeFormat('en-US',{timeZone:data.stats_timezone||'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  return ['year','month','day'].map(type=>parts.find(part=>part.type===type).value).join('-');
}
function groupMyTasks(tasks,today){
  let end=new Date(today+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+6);let limit=end.toISOString().slice(0,10);
  let groups=[{name:'Vencidas',tasks:[]},{name:'Próximos 7 días',tasks:[]},{name:'Más adelante',tasks:[]},{name:'Sin fecha',tasks:[]},{name:'Finalizadas',tasks:[]}];
  for(let task of tasks){let index=taskStatus(task)?.is_done?4:!task.due_date?3:task.due_date<today?0:task.due_date<=limit?1:2;groups[index].tasks.push(task)}
  return groups.filter(group=>group.tasks.length);
}
function renderMyTaskResults(){
  let container=$('#myTaskResults');if(!container)return;let tasks=myTasks();
  let groups=mineGroup==='due'?groupMyTasks(tasks,myTasksToday()):[{name:'',tasks}];
  container.innerHTML=tasks.length?`<div class="my-tasks-table-wrap"><table class="my-tasks-table"><thead><tr><th scope="col">Tarea</th><th scope="col">Tablero</th><th scope="col">Estado</th><th scope="col">Fecha límite</th><th scope="col">Prioridad</th></tr></thead>${groups.map(group=>`<tbody>${group.name?`<tr class="my-tasks-group"><th scope="rowgroup" colspan="5">${esc(group.name)} <span class="count">${group.tasks.length}</span></th></tr>`:''}${group.tasks.map(t=>{
    let controls=taskQuickControls(t,t.can_edit),projects=taskContextProjects(t).map(id=>data.projects.find(p=>p.id===id)).filter(Boolean);
    return `<tr><td><button type="button" class="task-list-title" onclick="openTask(${t.id})">${esc(t.title)}</button>${t.parent_id?'<small>Subtarea</small>':''}</td><td>${projects.length?projects.map(p=>`<button type="button" class="my-tasks-project" onclick="selectProject(${p.id})">${esc(p.name)}</button>`).join(' '):'<span class="muted">Sin proyecto</span>'}</td><td>${controls.statusControl}</td><td>${controls.dateControl}</td><td>${controls.priorityControl}</td></tr>`;
  }).join('')}</tbody>`).join('')}</table></div>`:'<div class="empty-state">No hay tareas que coincidan con los filtros.</div>';
  let count=$('#myTaskCount');if(count)count.textContent=`${tasks.length} ${tasks.length===1?'tarea':'tareas'}`;
}
function renderMyTasks(){
  if(mineBoard!=='all'&&mineBoard!=='none'&&!data.projects.some(p=>String(p.id)===mineBoard))mineBoard='all';
  let main=$('#app main');if(!main)return;main.classList.add('board-main');
  main.insertAdjacentHTML('beforeend',`<section class="content stats-layout my-tasks"><div class="project-heading"><div class="project-heading-main"><div class="project-title-row"><h1>Mis tareas</h1></div><p>Las tareas asignadas a ti, en todos tus tableros.</p></div></div><div class="my-tasks-filters"><label>Buscar<input type="search" id="myTaskSearch" placeholder="Nombre o descripción" value="${esc(mineSearch)}" oninput="mineSearch=this.value;renderMyTaskResults()"></label><label>Tablero<select aria-label="Filtrar por tablero" onchange="mineBoard=this.value;renderMyTaskResults()"><option value="all" ${mineBoard==='all'?'selected':''}>Todos los tableros</option><option value="none" ${mineBoard==='none'?'selected':''}>Sin proyecto</option>${data.projects.map(p=>`<option value="${p.id}" ${mineBoard===String(p.id)?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label><label class="my-tasks-check"><input type="checkbox" ${mineIncludeDone?'checked':''} onchange="setMineIncludeDone(this)"> Incluir finalizadas</label><span id="myTaskCount" class="muted" aria-live="polite"></span></div><div id="board" tabindex="0" role="region" aria-label="Lista de mis tareas"><div id="myTaskResults"></div></div></section>`);
  let group=document.createElement('label');group.textContent='Agrupar por';let select=document.createElement('select');select.setAttribute('aria-label','Agrupar tareas');select.innerHTML='<option value="none">Sin agrupar</option><option value="due">Vencimiento</option>';select.value=mineGroup;select.onchange=()=>{mineGroup=select.value;renderMyTaskResults()};group.appendChild(select);main.querySelector('.my-tasks-filters').insertBefore(group,main.querySelector('.my-tasks-check'));
  renderMyTaskResults();
}
function projectMemberStack(project){
  let count=project.members.length,shown=count>6?4:5;
  return project.members.slice(0,shown).map(member=>avatar(member.name,member.id)).join('')+(count>5||count===0?'<span class="avatar member-more" aria-hidden="true">···</span>':'');
}
function projectMemberButton(project){return `<button type="button" class="member-stack-trigger" aria-label="Ver usuarios del proyecto" title="Ver usuarios del proyecto" onclick="openProjectMembers()">${projectMemberStack(project)}</button>`}
function openProjectMembers(){
  let project=data.projects.find(p=>p.id===active);if(!project)return;
  if(project.role==='admin'){editProject();setProjectSettingsTab('usuarios');$('#project-tab-usuarios')?.focus();return}
  let roles={admin:'Administrador',editor:'Editor',viewer:'Lector'};
  modal(`<div class="dialog-head"><div><div class="eyebrow">${esc(project.name)}</div><h2>Usuarios del proyecto</h2></div><button type="button" aria-label="Cerrar" onclick="closeModal()">×</button></div><div class="people-list">${project.members.map(member=>`<div class="person">${avatar(member.name,member.id)}<div><strong>${esc(member.name)}</strong><small>@${esc(member.username)} · ${esc(roles[member.role]||member.role)}</small></div></div>`).join('')||'<p class="muted">No hay usuarios asociados.</p>'}</div>`);
  let dialog=$('#modal .dialog');dialog?.setAttribute('role','dialog');dialog?.setAttribute('aria-modal','true');dialog?.setAttribute('aria-label','Usuarios del proyecto');dialog?.querySelector('button')?.focus();
}
function compactProjectHeader(project){
  let topbar=$('.topbar'),heading=$('.project-heading'),main=heading?.querySelector('.project-heading-main'),actions=heading?.querySelector('.heading-actions'),breadcrumb=topbar?.querySelector('.breadcrumb'),tabs=$('.tabs');
  if(!main||!actions||!breadcrumb||!tabs)return;
  let title=main.querySelector('h1'),settings=title.querySelector('.project-settings-trigger');title.title=project.name;
  let color=document.createElement('span');color.className='project-color';color.style.backgroundColor=project.color||'#7765d7';color.setAttribute('aria-hidden','true');title.before(color);
  if(settings){settings.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M10 2h4l.4 2.1 1.6.7 1.8-1.2 2.8 2.8-1.2 1.8.7 1.6L22 10v4l-2.1.4-.7 1.6 1.2 1.8-2.8 2.8-1.8-1.2-1.6.7L14 22h-4l-.4-2.1-1.6-.7-1.8 1.2-2.8-2.8 1.2-1.8-.7-1.6L2 14v-4l2.1-.4.7-1.6-1.2-1.8L6.4 3.4l1.8 1.2 1.6-.7z"/><circle cx="12" cy="12" r="3"/></svg>';title.after(settings)}
  let description=main.querySelector('p');if(description)description.title=project.description||'';
  breadcrumb.replaceWith(main);topbar.classList.add('project-topbar');
  tabs.insertBefore(actions,tabs.querySelector('.project-filter-trigger, .tab-right'));tabs.classList.add('project-tabs');heading.remove();
}
function render(){
  closeProjectFilters();renderShell();let p=data.projects.find(x=>x.id===active),heading=$('.project-title-row');
  if(active==='mine')renderMyTasks();
  if(p){
    let settings=heading?.querySelector('.project-settings-trigger');if(settings){settings.setAttribute('aria-label','Editar proyecto');settings.dataset.tooltip='Editar proyecto'}
    let stack=$('.member-stack');if(stack)stack.innerHTML=projectMemberButton(p);
    let first=$('.tabs > .tab');if(first){let tab=document.createElement('button');tab.type='button';tab.className='tab'+(boardView==='list'?' active':'');tab.textContent='☷  Lista';tab.onclick=()=>setBoardView('list');first.after(tab)}
    if(boardView==='board'||boardView==='list'){let tabs=$('.tabs');if(tabs){let button=document.createElement('button');button.type='button';button.className='project-filter-trigger';button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-expanded','false');button.onclick=()=>openProjectFilters(button);let right=tabs.querySelector('.tab-right');tabs.insertBefore(button,right||null);updateProjectFilterButton(p)}}
    if(boardView==='list'){
      let label=document.createElement('label');label.className='search top-search';label.innerHTML='<span aria-hidden="true">⌕</span><input type="search" aria-label="Buscar tareas del tablero por nombre o descripción" placeholder="Buscar en este tablero">';
      let input=label.querySelector('input');input.value=filter;input.oninput=()=>{filter=input.value;renderTaskList()};$('.topbar .today')?.before(label);
    }
  }
  if(p&&['admin','editor'].includes(p.role)){let actions=$('.project-heading .heading-actions');if(actions){let button=document.createElement('button');button.type='button';button.className='automation-entry';button.setAttribute('aria-label','Automatizaciones');button.dataset.tooltip='Automatizaciones';button.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m13 2-9 12h7l-1 8 10-12h-7z"/></svg>';button.onclick=openAutomations;actions.appendChild(button)}}
  if(p)compactProjectHeader(p);
  setupMobileSidebar();
}
start();
