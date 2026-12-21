const source=require('fs').readFileSync('static/app.js','utf8');
const assert=require('assert');
let active=1,taskId=7,mineIncludeDone=false,dataRequest=0,mutationEpoch=0,projectFilterPanel=null;
let data={user:{id:1},projects:[{id:1}],tasks:[{id:7,title:'Privada'}]},taskDraft,requests=[],messages=[],mode='ok',rejectRestricted,filters={completion:'done'};
const pendingTaskDrafts=new Map(),app={innerHTML:'secreto'},location={pathname:'/'};
let viewers=[];
const document={querySelectorAll:selector=>selector==='dialog.attachment-viewer'?viewers:[]};
function projectFilters(){return filters} function saveProjectFilters(){}
function toast(message){messages.push(message)}
function closeProjectFilters(){projectFilterPanel=null}
function closeModal(){taskDraft=null;taskId=null}
function $(selector){return selector==='#app'?app:null}
function render(){} function renderBoard(){} function setBoardUrl(){} function setTaskUrl(){} function isTaskPath(){return false}
function api(path){
  requests.push(path);
  if(path!=='data')return mode==='late'?new Promise((resolve,reject)=>{rejectRestricted=reject}):Promise.reject(Object.assign(Error('denegado'),{status:403}));
  if(mode==='network')return Promise.reject(Error('sin conexión'));
  return Promise.resolve({user:{id:1},projects:mode==='parent'?[{id:1}]:[],tasks:[]});
}
eval(source.slice(source.indexOf('let unavailableTaskId='),source.indexOf('let pollTimer='))+`
  (async()=>{
    let viewer={open:true,closed:false,removed:false,close(){this.closed=true},remove(){this.removed=true}};viewers=[viewer];
    taskDraft={id:7,status:{},timer:0,descriptionTimer:0};
    await refresh();
    assert.deepEqual(requests,['data?completed_project_id=1&task_id=7','data']);
    assert.equal(data.tasks.length,0);assert(pendingTaskDrafts.get(7).denied);assert(!app.innerHTML.includes('secreto'));assert(viewer.closed&&viewer.removed);
    assert.equal(active,null);assert(!restrictedRecovery);

    active=0;taskId=8;completedChildrenParent=8;taskDraft={id:8,status:{},timer:0,descriptionTimer:0};
    viewer={open:true,closed:false,removed:false,close(){this.closed=true},remove(){this.removed=true}};viewers=[viewer];
    data={user:{id:1},projects:[],tasks:[{id:8}]};requests=[];mode='network';
    await assert.rejects(refresh(),/sin conexión/);
    assert(restrictedRecovery&&data.tasks.length===0&&pendingTaskDrafts.get(8).denied&&viewer.closed&&viewer.removed);
    assert.deepEqual(requests,['data?task_id=8&completed_parent_id=8','data']);
    mode='ok';await refresh();assert(!restrictedRecovery&&requests.at(-1)==='data');

    active=1;taskId=8;completedChildrenParent=8;filters.completion='done';taskDraft={id:8,status:{},timer:0,descriptionTimer:0};
    data={user:{id:1},projects:[{id:1}],tasks:[{id:8}]};mode='parent';
    await refresh();assert.equal(filters.completion,'open');assert.equal(dataPath(),'data');

    filters.completion='done';
    active=1;taskId=null;data={user:{id:1},projects:[{id:1}],tasks:[{id:9}]};mode='late';
    let pending=refresh();active=0;rejectRestricted(Object.assign(Error('denegado'),{status:403}));
    assert.equal(await pending,false);assert.equal(data.tasks[0].id,9);assert(!restrictedRecovery);
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
