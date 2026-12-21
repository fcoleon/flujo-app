const source=require('fs').readFileSync('static/app.js','utf8');
const assert=require('assert');
let active=1,data={projects:[{id:1,role:'admin',columns:[{id:10,name:'Columna'}]}]},resolveSummary,shown=0,messages=[];
const button={isConnected:true,disabled:false,textContent:''};
const document={createElement(){shown++;return {}}};
function api(){return new Promise(resolve=>{resolveSummary=resolve})}
function toast(message){messages.push(message)}
eval(source.slice(source.indexOf('async function confirmDeleteColumn('),source.indexOf('const boardScrollPositions='))+`
  (async()=>{
    let request=confirmDeleteColumn(10,button);
    assert(button.disabled&&button.textContent.includes('Contando'));
    active=2;resolveSummary({count:9,token:'token'});await request;
    assert.equal(shown,0);assert(!button.disabled);
    active=1;request=confirmDeleteColumn(10,button);resolveSummary({count:1,token:''});await request;
    assert.equal(shown,0);assert(messages[0].includes('No se pudo contar'));
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
