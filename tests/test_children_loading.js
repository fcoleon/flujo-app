const source=require('fs').readFileSync('static/app.js','utf8');
const assert=require('assert');
let taskId=1,completedChildrenParent=null,data={tasks:[{id:2,parent_id:1,done:false},{id:3,parent_id:1,done:true}]};
let list={isConnected:true,insertAdjacentHTML(){},innerHTML:''},check={isConnected:true},status={isConnected:true,textContent:''},summary={isConnected:true,textContent:''},tab={textContent:''},calls=[];
const $=selector=>({'#subtaskList':list,'#includeCompletedChildren':check,'#subtaskLoadStatus':status,'#subtaskSummary':summary,'#task-tab-subtareas':tab}[selector]);
function taskStatus(task){return {is_done:task.done}}
function renderSubtasks(tasks){return tasks.map(t=>t.id).join(',')}
function api(path){calls.push(path);return Promise.resolve({active:1,completed:1})}
function refresh(){calls.push('refresh');return Promise.resolve(true)}
eval(source.slice(source.indexOf('function visibleSubtasks('),source.indexOf('function newSubtask('))+`
  (async()=>{
    setupSubtaskLoading(1);await Promise.resolve();
    assert.equal(list.innerHTML,'2');assert.equal(tab.textContent,'Subtareas (2)');
    assert.deepEqual(calls,['tasks/1/children-summary']);
    check.checked=true;await check.onchange();await Promise.resolve();
    assert.equal(completedChildrenParent,1);assert.equal(list.innerHTML,'2,3');
    check.checked=false;await check.onchange();assert.equal(list.innerHTML,'2');
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
