const source=require('fs').readFileSync('static/app.js','utf8');
const assert=require('assert');
let data={revision:1,user:{id:1},projects:[{id:1}],tasks:[{id:7}]},active=1,taskId=7,taskDraft={id:7,status:{}},mineIncludeDone=false;
let dataRequest=0,mutationEpoch=0,pendingMutations=0,projectFilterPanel=null,network=true,paths=[],status=403,filters={completion:'done'},viewers=[];
const pendingTaskDrafts=new Map(),app={innerHTML:'secreto'},document={hidden:false,activeElement:null,querySelectorAll:()=>viewers},navigator={onLine:true},location={pathname:'/'};
function projectFilters(){return filters}
function closeProjectFilters(){} function closeModal(){taskId=null;taskDraft=null}
function $(s){return s==='#app'?app:null} function toast(){} function render(){} function setBoardUrl(){}
function setTimeout(){return 1} function clearTimeout(){}
function api(path){
  paths.push(path);if(path==='revision')return Promise.resolve({revision:2});
  if(path!=='data')return Promise.reject(Object.assign(Error(status===400?'Tarea no encontrada':'denegado'),{status}));
  if(network)return Promise.reject(Error('sin conexión'));
  return Promise.resolve({revision:2,user:{id:1},projects:[],tasks:[]});
}
eval(source.slice(source.indexOf('let unavailableTaskId='),source.indexOf("document.addEventListener('visibilitychange'"))+`
  (async()=>{
    await poll();assert(restrictedRecovery&&data.tasks.length===0&&pendingTaskDrafts.get(7).denied);
    assert(!app.innerHTML.includes('secreto'));network=false;
    await poll();assert(!restrictedRecovery&&data.revision===2&&data.tasks.length===0);
    assert.deepEqual(paths,['revision','data?completed_project_id=1&task_id=7','data','revision','data']);
    status=400;network=true;filters.completion='open';active=1;taskId=8;taskDraft={id:8,status:{},title:{value:'Edición'},editor:{innerHTML:'texto'}};
    data={revision:1,user:{id:1},projects:[{id:1}],tasks:[{id:8}]};app.innerHTML='tarea privada';
    let viewer={open:true,close(){this.closed=true},remove(){this.removed=true}};viewers=[viewer];document.activeElement={matches:()=>true};
    await poll();assert(restrictedRecovery&&data.tasks.length===0&&viewer.closed&&viewer.removed);
    assert(pendingTaskDrafts.get(8).denied&&pendingTaskDrafts.get(8).title.value==='Edición'&&!app.innerHTML.includes('tarea privada'));
    network=false;await poll();assert(!restrictedRecovery&&data.revision===2);
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
