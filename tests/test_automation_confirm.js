const assert=require('assert');
const source=require('fs').readFileSync('static/automations.js','utf8');
let automationDraft={name:'Borrador'},automationProject={id:1,role:'admin'},automationRules=[{id:7,name:'Regla'}],allowed=false,renders=0,calls=[];
const dialog={isConnected:true};
function $(selector){return selector==='#modal .automations'?dialog:{}}
async function confirmAction(){return allowed}
function renderAutomations(){renders++}
async function api(path,body){calls.push({path,body})}
async function reloadAutomations(){}
function toast(){}
eval(source.slice(source.indexOf('async function backAutomations('),source.indexOf('async function saveAutomation('))+
  source.slice(source.indexOf('async function deleteAutomation('))+`
  (async()=>{
    await backAutomations();assert(automationDraft);assert.strictEqual(renders,0);
    await deleteAutomation(0);assert.strictEqual(calls.length,0);
    allowed=true;await deleteAutomation(0);assert.strictEqual(calls[0].body.id,7);
    await backAutomations();assert.strictEqual(automationDraft,null);assert.strictEqual(renders,1);
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
