const source=require('fs').readFileSync('static/task-detail.js','utf8');
const assert=require('assert');
let data={revision:5,tasks:[{id:2,parent_id:1,parent:{id:1,title:'Principal'}}]},taskId=2,taskDraft={title:'borrador'},active=3,dataRequest=0,mutationEpoch=0,opened=[],notices=[],mode='ok',resolveRequest;
const button={disabled:false,isConnected:true,focus(){this.focused=true}};
function dataPath(){return 'data?completed_project_id=3&task_id=2'}
function toast(message){notices.push(message)}
function openTask(id,tab){opened.push([id,tab])}
function refresh(){return Promise.resolve()}
function api(path){
  assert.equal(path,'data?task_id=1');
  if(mode==='late')return new Promise(resolve=>{resolveRequest=resolve});
  if(mode==='denied')return Promise.reject(Error('Sin acceso'));
  return Promise.resolve({revision:5,tasks:[{id:1,title:'Principal'}]});
}
eval(source.slice(source.indexOf('async function openParentTask('),source.indexOf('async function openTask('))+`
  (async()=>{
    let draft=taskDraft;await openParentTask(1,2,button);
    assert.deepEqual(opened,[[1,'detalle']]);assert.strictEqual(taskDraft,draft);assert(data.tasks.some(t=>t.id===1));
    data.tasks=data.tasks.filter(t=>t.id!==1);opened=[];mode='denied';
    await openParentTask(1,2,button);assert.equal(data.tasks.length,1);assert(button.focused&&notices.includes('Sin acceso'));
    mode='late';let pending=openParentTask(1,2,button);active=4;
    resolveRequest({revision:5,tasks:[{id:1}]});await pending;
    assert.equal(opened.length,0);assert.equal(data.tasks.length,1);assert(!button.disabled);
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
assert(source.includes('t.parent?.id===t.parent_id')&&source.includes('openParentTask(\${parent.id},\${id},this)'), 'el enlace usa metadata autorizada sin exigir el padre cargado');
