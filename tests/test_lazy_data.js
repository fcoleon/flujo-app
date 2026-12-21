const source=require('fs').readFileSync('static/app.js','utf8');
const assert=require('assert');
let data={projects:[{id:1}],tasks:[{id:7,title:'Privada'}]},active=1,taskId=7,mineIncludeDone=false,dataRequest=1,mutationEpoch=0;
let taskDraft={id:7,timer:0,descriptionTimer:0,status:{},denied:false,title:{value:'Borrador'},editor:{innerHTML:'Cambio'}},messages=[],calls=[],mode='missing',rejectRequest;
const pendingTaskDrafts=new Map(),app={innerHTML:'datos privados'};
const viewer={open:true,closed:false,removed:false,close(){this.closed=true},remove(){this.removed=true}};
const document={querySelectorAll:()=>[viewer]};
function projectFilters(){return {completion:'open'}} function toast(message){messages.push(message)}
function closeProjectFilters(){} function closeModal(){taskDraft=null;taskId=null}
function $(selector){return selector==='#app'?app:null}
function api(path){
  calls.push(path);
  if(path==='data')return Promise.reject(Error('sin conexión'));
  if(mode==='late')return new Promise((resolve,reject)=>{rejectRequest=reject});
  return Promise.reject(Object.assign(Error(mode==='invalid'?'Proyecto inválido':'Tarea no encontrada'),{status:400}));
}
eval(source.slice(source.indexOf('let unavailableTaskId='),source.indexOf('async function refresh('))+`
  (async()=>{
    mode='invalid';await assert.rejects(fetchData(dataPath(),1,0),/Proyecto inválido/);
    assert.equal(data.tasks.length,1);assert(!viewer.removed&&!restrictedRecovery);
    mode='late';let stale=fetchData(dataPath(),1,0);dataRequest++;
    rejectRequest(Object.assign(Error('Tarea no encontrada'),{status:400}));
    assert.equal(await stale,null);assert.equal(data.tasks.length,1);assert(!viewer.removed);
    mode='missing';let draft=taskDraft;await assert.rejects(fetchData(dataPath(),2,0),/sin conexión/);
    assert(restrictedRecovery&&data.tasks.length===0&&data.projects.length===0);
    assert(viewer.closed&&viewer.removed&&!app.innerHTML.includes('datos privados'));
    assert.strictEqual(pendingTaskDrafts.get(7),draft);assert(draft.denied&&draft.status.textContent.includes('borrador'));
    assert.equal(draft.title.value,'Borrador');assert.equal(draft.editor.innerHTML,'Cambio');
    assert.deepEqual(calls,['data?task_id=7','data?task_id=7','data?task_id=7','data']);
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
