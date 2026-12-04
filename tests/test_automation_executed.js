const source=require('fs').readFileSync('static/app.js','utf8');
const assert=require('assert');
let notice=null,timers=[],cancelled=[],disabledAutomationDialog=null;
const document={body:{appendChild(node){notice=node}},createElement(){return {
  setAttribute(name,value){this[name]=value},remove(){notice=null}
}}};
const $=()=>notice;
const setTimeout=(fn,delay)=>{timers.push({fn,delay});return timers.length};
const clearTimeout=id=>cancelled.push(id);
eval(source.slice(source.indexOf('let executedAutomationTimer='),source.indexOf('let disabledAutomationQueue='))+`
  showExecutedAutomations(['<Regla>']);
  assert.equal(notice.textContent,'⚡ Automatización ejecutada: <Regla>');
  assert.equal(notice.role,'status');
  showExecutedAutomations(['Una','Otra']);
  assert.equal(notice.textContent,'⚡ 3 automatizaciones ejecutadas: <Regla>, Una, Otra');
  assert(cancelled.includes(1));
  disabledAutomationDialog={};
  showExecutedAutomations(['Pendiente']);
  assert.deepEqual(pendingExecutedAutomations,['Pendiente']);
  assert(notice.textContent.includes('Una, Otra'));
`);
