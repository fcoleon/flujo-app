const fs=require('fs'),assert=require('assert');
const source=fs.readFileSync('static/app.js','utf8');
let active=1,html='',request=null,fail=false,messages=[],panel={innerHTML:''};
let project={id:1,default_type_id:2,columns:[{id:10,name:'Pendientes'}],
  types:[{id:1,name:'Base',is_base:true,statuses:[]},{id:2,name:'Incidencia',is_base:false,statuses:[]}]};
let data={projects:[project],users:[]};
const esc=s=>String(s),$=()=>panel;
function formModal(title,body){html=body}
function api(path,body){request={path,body};return fail?Promise.reject(Error('Sin permiso')):Promise.resolve({})}
function refresh(){return Promise.resolve()}
function toast(message){messages.push(message)}
eval(source.slice(source.indexOf('function newTask('),source.indexOf('function slackIcon('))+
  source.slice(source.indexOf('function renderTypesList('),source.indexOf('async function deleteType('))+`
  (async()=>{
    newTask(10);
    assert(html.includes('<option value="2" selected>Incidencia</option>'));
    project.default_type_id=null;newTask(10);
    assert(html.includes('<option value="1" selected>Base</option>'));
    renderTypesList();
    assert(panel.innerHTML.includes('Tipo de tarea predeterminado'));
    let select={value:'2',disabled:false,isConnected:true};
    await setDefaultTaskType(select);
    assert.deepEqual(request,{path:'task-types/default',body:{project_id:1,type_id:2}});
    fail=true;select.value='2';await setDefaultTaskType(select);
    assert.equal(select.value,'1');assert.equal(select.disabled,false);
    assert.equal(messages.at(-1),'Sin permiso');
  })().catch(err=>{console.error(err);process.exitCode=1});
`);
