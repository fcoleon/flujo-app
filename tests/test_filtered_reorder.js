const source=require('fs').readFileSync('static/app.js','utf8');
const assert=require('assert');
let active=1,filter='visible',dragSaving=false,columnSaving=false,dragged=1,listDrag=null,dragPlaceholder,dragSource,sent=[];
let data={projects:[{id:1,role:'editor'}],tasks:[
  {id:1,title:'visible A',placements:[{project_id:1,column_id:10,position:0}]},
  {id:2,title:'oculta',placements:[{project_id:1,column_id:10,position:1}]},
  {id:3,title:'visible B',placements:[{project_id:1,column_id:10,position:2}]},
  {id:4,title:'finalizada cargada',done:true,placements:[{project_id:1,column_id:10,position:3}]}
]};
function projectFilters(){return {}} function projectFilterDates(){return {}} function projectFilterDate(){return ''}
function matchesSearch(t,q){return t.title.includes(q)} function matchesProjectFilters(t){return !t.done}
function api(path,body){assert([1,2,3].every(id=>body.order.includes(id))&&!body.order.includes(5),'orden parcial incluye todas las activas y omite la finalizada no cargada');sent.push({path,body});return new Promise(()=>{})}
function refresh(){return Promise.resolve()} function toast(){} function stopListScroll(){} function listDragOver(){} function dragOver(){}
function endTaskDrag(){dragged=null} function moveOrder(ids,id,nextId){let result=ids.filter(x=>x!==id),index=result.indexOf(nextId);result.splice(index<0?result.length:index,0,id);return result}
const node={dataset:{id:'3'},matches:()=>true};
const element={classList:{remove(){},add(){}},offsetWidth:10,addEventListener(){}};
eval(source.slice(source.indexOf('function listColumnTasks('),source.indexOf('function taskListCount('))+
     source.slice(source.indexOf('async function dropListTask('),source.indexOf('function renderBoard()'))+
     source.slice(source.indexOf('async function dropTask('),source.indexOf('async function logout()'))+`
  let control={disabled:false};moveListTask(1,10,1,control);
  assert.deepEqual(sent[0].body.order,[3,2,1,4],'flechas intercambian visibles sin eliminar activas ocultas ni finalizadas cargadas');
  dragSaving=false;let placeholder={nextElementSibling:node,replaceWith(){}},row={hidden:false};
  listDrag={id:1,project:1,source:row,placeholder};
  dropListTask({currentTarget:{dataset:{column:'10'},querySelector:()=>({getAttribute:()=> 'true'})}});
  assert.deepEqual(sent[1].body.order,[2,1,3,4],'lista envía todas las cargadas antes del ancla visible');
  dragSaving=false;dragged=1;dragSource=element;dragPlaceholder={nextElementSibling:node,replaceWith(){}};
  dropTask({preventDefault(){}},10);
  assert.deepEqual(sent[2].body.order,[2,1,3,4],'tablero incluye activas ocultas sin pedir finalizadas omitidas');
  assert(sent.every(call=>call.path==='task/move'));
`);
