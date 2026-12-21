const source=require('fs').readFileSync('static/app.js','utf8');
const assert=require('assert');
let data={tasks:[{id:1,status_id:2,type_id:1}]},taskDraft={id:1,denied:false,status:{textContent:''}},messages=[],removed=false;
let focused={isConnected:true,focus(){this.restored=true}},document={activeElement:focused};
let form={isConnected:true,querySelectorAll:()=>[focused],querySelector:()=>({value:''})},control={form,value:'3'};
async function api(){} async function refresh(){data.tasks=[];return true} function toast(message){messages.push(message)}
function closeModal(){removed=true}
eval(source.slice(source.indexOf('async function saveTaskField('),source.indexOf('function renderTypesList('))+`
  (async()=>{
    await saveTaskField(1,'status',control);
    assert(!removed&&taskDraft.denied&&taskDraft.status.textContent.includes('borrador'));
    assert(focused.restored&&!focused.disabled&&messages[0].includes('no está disponible'));
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
