// Run with: node tests/test_background_sync.js
const source=require('fs').readFileSync('static/app.js','utf8');
const detail=require('fs').readFileSync('static/task-detail.js','utf8');
const assert=(value,message)=>{if(!value)throw Error(message)};
let taskDraft=null,requests=[],timers=[];
const pendingTaskDrafts=new Map(),document={activeElement:null},$=()=>null;
const clearTimeout=timer=>{if(timer)timer.cancelled=true};
const setTimeout=(fn,delay)=>{let timer={fn,delay};timers.push(timer);return timer};
const refresh=()=>Promise.resolve(),updateActivity=()=>Promise.resolve(),toast=()=>{},showTaskConflict=()=>{};
function setTaskSaveStatus(draft,message){draft.status.textContent=message}
function api(path,payload,background){return new Promise((resolve,reject)=>requests.push({payload,background,resolve,reject}))}
eval(source.slice(source.indexOf('function updateSyncIndicator('),source.indexOf('function showPendingTaskDrafts('))+'\n'+detail.slice(detail.indexOf('async function flushTaskDraft('),detail.indexOf('function showTaskConflict('))+`
  async function run(){
    let draft={id:1,ownerId:1,title:{value:'Tarea'},editor:{innerHTML:'Nuevo'},status:{},savedTitle:'Tarea',savedDescription:'Anterior',titleVersion:0,descriptionVersion:0};
    taskDraft=draft;queueTaskDraft(draft);taskDraft=null;
    assert(pendingTaskDrafts.get(1)===draft&&requests.length===1&&requests[0].background,'encola y envía sin esperar');
    let first=draft.pendingWork;requests[0].reject(Error('sin conexión'));await first;
    assert(pendingTaskDrafts.has(1)&&timers[0].delay===5000,'conserva y reintenta el fallo de red');
    timers[0].fn();assert(requests.length===2,'reintenta al vencer la espera');
    let second=draft.pendingWork;requests[1].resolve({description_version:1});await second;
    assert(!pendingTaskDrafts.has(1)&&draft.savedDescription==='Nuevo','retira solo después de confirmar');
    let conflict={id:2,ownerId:1,title:{value:'Otra'},editor:{innerHTML:'Cambio'},status:{},savedTitle:'Otra',savedDescription:'Anterior',titleVersion:0,descriptionVersion:0};
    taskDraft=conflict;queueTaskDraft(conflict);taskDraft=null;
    let failed=conflict.pendingWork,error=Error('conflicto');error.status=409;error.conflict=true;requests[2].reject(error);await failed;
    assert(pendingTaskDrafts.has(2)&&conflict.conflict&&!conflict.retryTimer,'conserva conflicto sin sobrescribir ni reintentar');
    let reopened={id:3,ownerId:1,title:{value:'Tercera'},editor:{innerHTML:'Primer cambio'},status:{},savedTitle:'Tercera',savedDescription:'Original',titleVersion:0,descriptionVersion:0};
    taskDraft=reopened;queueTaskDraft(reopened);taskDraft=null;
    let inFlight=reopened.pendingWork;pendingTaskDrafts.delete(3);taskDraft=reopened;reopened.reopenedDuringSave=true;
    reopened.editor.innerHTML='Edición posterior';requests[3].resolve({description_version:1});await inFlight;
    assert(requests.length===4&&reopened.savedDescription==='Primer cambio'&&reopened.editor.innerHTML==='Edición posterior','reabrir durante guardado conserva nuevas ediciones sin enviarlas');
    let repeated={id:4,ownerId:1,title:{value:'Cuarta'},editor:{innerHTML:'Primero'},status:{},savedTitle:'Cuarta',savedDescription:'Original',titleVersion:0,descriptionVersion:0};
    taskDraft=repeated;queueTaskDraft(repeated);taskDraft=null;
    let complete=repeated.pendingWork;pendingTaskDrafts.delete(4);taskDraft=repeated;repeated.reopenedDuringSave=true;repeated.editor.innerHTML='Segundo';
    queueTaskDraft(repeated);taskDraft=null;requests[4].resolve({description_version:1});
    for(let i=0;i<5&&requests.length<6;i++)await Promise.resolve();
    assert(requests.length===6&&requests[5].payload.description==='Segundo'&&requests[5].payload.description_version===1,'al cerrar otra vez conserva la edición posterior');
    requests[5].resolve({description_version:2});await complete;
    assert(!pendingTaskDrafts.has(4)&&repeated.savedDescription==='Segundo','confirma ambas ediciones en orden');
    let revoked={id:5,ownerId:1,title:{value:'Quinta'},editor:{innerHTML:'Primero'},status:{textContent:''},savedTitle:'Quinta',savedDescription:'Original',titleVersion:0,descriptionVersion:0};
    taskDraft=revoked;queueTaskDraft(revoked);taskDraft=null;
    let revocationWork=revoked.pendingWork;revoked.editor.innerHTML='Edición posterior';revoked.denied=true;revoked.status.textContent='Sin acceso';
    assert(revoked.pendingWork===revocationWork,'mantiene trabajo en vuelo hasta recibir respuesta');
    requests[6].resolve({description_version:1});await revocationWork;
    assert(requests.length===7&&pendingTaskDrafts.get(5)===revoked&&!revoked.pendingWork,'revocación impide segundo envío y conserva cola');
    assert(revoked.savedDescription==='Primero'&&revoked.descriptionVersion===1&&revoked.editor.innerHTML==='Edición posterior','registra solo el envío confirmado y conserva la edición nueva');
    assert(revoked.status.textContent==='Sin acceso'&&!revoked.retryTimer,'conserva aviso y no reintenta sin permiso');
    syncTaskDraft(revoked);assert(requests.length===7,'no reanuda mientras siga denegado');
    revoked.denied=false;syncTaskDraft(revoked);let resumed=revoked.pendingWork;
    assert(requests.length===8&&requests[7].payload.description==='Edición posterior'&&requests[7].payload.description_version===1,'reanuda con la versión confirmada solo tras levantar la denegación');
    requests[7].resolve({description_version:2});await resumed;
    assert(!pendingTaskDrafts.has(5),'retira el borrador solo después de confirmar la edición pendiente');
    let deniedError={id:6,ownerId:1,title:{value:'Sexta'},editor:{innerHTML:'Cambio'},status:{textContent:'Sin acceso'},savedTitle:'Sexta',savedDescription:'Original',titleVersion:0,descriptionVersion:0};
    taskDraft=deniedError;queueTaskDraft(deniedError);taskDraft=null;let errorWork=deniedError.pendingWork;deniedError.denied=true;deniedError.status.textContent='Sin acceso';
    requests[8].reject(Error('sin conexión'));await errorWork;
    assert(pendingTaskDrafts.has(6)&&!deniedError.retryTimer&&deniedError.status.textContent==='Sin acceso','un fallo tardío no borra el aviso ni activa reintentos');
  }
  run().catch(error=>{if(typeof process!=='undefined'){console.error(error);process.exitCode=1}else{print(error);quit(1)}});
`);
