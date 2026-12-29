// Run with: node tests/test_slack.js
const assert=(value,message)=>{if(!value)throw Error(message||'Assertion failed')};
assert.strictEqual=(a,b)=>assert(a===b,`${a} !== ${b}`);
assert.deepStrictEqual=(a,b)=>assert(JSON.stringify(a)===JSON.stringify(b),JSON.stringify(a));
const source=require('fs').readFileSync('static/slack.js','utf8');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data={user:{admin:true},projects:[{id:1,name:'Admin <proyecto>',role:'admin'},{id:2,name:'Lector',role:'viewer'}]};
let requests=[],html='',form,dialog,handlers={},messages=[],destination,previous={hidden:false},focused=false,confirmations=0,confirmResult=true;
const group=(id,assignment,comment,completion)=>({dataset:{project:id},insertAdjacentHTML(position,value){html+=value},remove(){},querySelector(s){return s.includes('assignment')?{checked:assignment}:s.includes('comment')?{checked:comment}:completion==null?null:{checked:completion}}});
let footer={classList:{add(){}},insertAdjacentHTML(position,value){html+=value}};
form={elements:{enabled:{checked:true},time:{value:'540'}},get firstElementChild(){return footer},before(){},prepend(){},addEventListener(name,fn){if(name==='change')this.change=fn},querySelector(s){return s==='.dialog-actions'?footer:{insertAdjacentHTML(position,value){html+=value}}},querySelectorAll(s){return s==='[data-project]'?[group('',true,false,null),group('1',false,true,true),group('2',true,true,null)]:[{value:'0'},{value:'4'}]}};
dialog={isConnected:true,classList:{add(){}},get firstElementChild(){return form},setAttribute(){},set innerHTML(value){html=value},get innerHTML(){return html},showModal(){},close(){handlers.close()},remove(){},addEventListener(name,fn){handlers[name]=fn},querySelector(s){if(s==='button')return {};if(s==='#slackForm')return form;if(s==='#slackError'||s==='[role=status], #slackError')return {textContent:''};if(s==='#slackTitle')return {classList:{add(){}},insertAdjacentHTML(position,icon){html+=icon}}},querySelectorAll(){return []}};
const document={activeElement:{focus(){focused=true}},querySelector(){return previous},createElement(tag){return tag==='dialog'?dialog:{appendChild(){}}},body:{appendChild(){}}};
function slackIcon(){return '<svg class="slack-icon"></svg>'}
const status={configured:true,installation:{team_name:'Equipo',team_id:'T1'},account:{slack_user_id:'U1'},preferences:[{project_id:null,assignment:true},{project_id:1,completion:true}],summary:{enabled:true,hour:9,weekdays:[0,4]}};
async function api(path,body){requests.push({path,body});return path==='slack/status'?status:path.endsWith('/start')?{url:'https://slack.com/oauth'}:{}}
function toast(message){messages.push(message)} async function confirmAction(){confirmations++;return confirmResult}
const location={assign(url){destination=url}};
eval(source+`
  (async()=>{
    slackSettings();await Promise.resolve();
    assert(previous.hidden,'oculta el modal anterior');
    assert(html.includes('class="slack-icon"'),'muestra el icono de Slack');
    assert(html.includes('Admin &lt;proyecto&gt;'));
    assert(html.includes('<table class="slack-preferences">'),'muestra preferencias en tabla');
    assert(html.includes('scope="col">Proyecto'),'muestra el encabezado de proyecto');
    assert(html.includes('data-action="close">Cancelar</button>'),'muestra cancelar en el pie');
    let table=slackPreferenceTable([{id:null,name:'Sin proyecto'}],[]);
    assert(!table.includes('name="completion"'),'sin proyecto no tiene opción de finalización');
    assert(html.includes('data-action="disconnect"')&&html.includes('data-action="unlink"'));
    assert(html.includes('data-action="digest/test">Enviar resumen de prueba</button>'));
    await form.onsubmit({preventDefault(){}});
    assert.deepStrictEqual(requests[1],{path:'slack/preferences',body:{preferences:[
      {project_id:null,assignment:true,comment:false,completion:false},
      {project_id:1,assignment:false,comment:true,completion:true},
      {project_id:2,assignment:true,comment:true,completion:false}
    ],summary:{enabled:true,hour:9,minute:0,weekdays:[0,4]}}});
    const click=action=>handlers.click({target:{closest:()=>({dataset:{action}})}});
    await click('test');
    assert.deepStrictEqual(requests[2],{path:'slack/test',body:{}});
    assert.strictEqual(messages.pop(),'Prueba de Slack encolada para envío');
    form.change();await click('digest/test');
    assert.deepStrictEqual(requests[3],{path:'slack/digest/test',body:{}});
    assert.strictEqual(messages.pop(),'Resumen de prueba encolado para envío');
    assert(confirmations===0,'la prueba conserva cambios sin guardar');
    await click('link/start');
    assert.deepStrictEqual(requests[4],{path:'slack/link/start',body:{}});
    assert.strictEqual(destination,'https://slack.com/oauth');
    form.change();confirmResult=false;await click('close');assert(confirmations===2&&previous.hidden,'cancelar conserva los cambios');
    confirmResult=true;await click('close');assert(confirmations===3&&!previous.hidden&&focused,'cerrar confirma cambios y restaura modal y foco');
    data.user.admin=false;slackSettings();await Promise.resolve();
    assert(!html.includes('data-action="disconnect"'));
    assert(html.includes('<table class="slack-preferences">'));
  })().catch(err=>{console.error(err.stack);process.exitCode=1});
`);
