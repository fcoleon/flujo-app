const source=require('fs').readFileSync('static/app.js','utf8');
let active=1,sent,change;
let data={projects:[{id:1,name:'Origen',role:'admin',columns:[{id:1}]},{id:2,name:'Destino',role:'editor',columns:[{id:2}]}]};
const destination={disabled:true,value:''},label={hidden:true},error={},cancel={focus(){}},submit={dataset:{}};
const form={elements:{open:{value:''},done:{value:''}},querySelector(s){return s==='[name=destination_id]'?destination:label},addEventListener(name,fn){if(name==='change')change=fn}};
const dialog={setAttribute(){},querySelector(s){return s==='form'?form:s==='[data-cancel]'?cancel:s==='[type=submit]'?submit:s==='.project-delete-destination'?label:error},addEventListener(){},showModal(){},close(){},remove(){}};
const document={createElement:()=>dialog},$=()=>({appendChild(){}}),esc=s=>s;
function api(path,body){if(!body)return Promise.resolve({counts:{open:{exclusive:2,shared:1},done:{exclusive:1,shared:0}},token:'snapshot'});sent={path,body};return new Promise(()=>{})}
function toast(){}
const assert=(value,message)=>{if(!value)throw Error(message)};
eval(source.slice(source.indexOf('async function confirmDeleteProject('),source.indexOf('function setProjectSettingsTab('))+`
  (async()=>{
    await confirmDeleteProject(1,{isConnected:true});
    assert(dialog.innerHTML.includes('Sin finalizar: 3')&&dialog.innerHTML.includes('Finalizadas: 1'),'muestra ambos grupos');
    form.onsubmit({preventDefault(){}});assert(!sent,'exige las dos opciones');
    form.elements.open.value='move';form.elements.done.value='delete';change();
    assert(!destination.disabled&&!label.hidden,'pide destino');
    form.onsubmit({preventDefault(){}});assert(!sent,'exige destino');
    destination.value='2';form.onsubmit({preventDefault(){}});
    assert(sent.path==='projects/delete'&&sent.body.actions.open==='move'&&sent.body.actions.done==='delete'&&sent.body.destination_id===2,'envía las opciones y el destino');
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
