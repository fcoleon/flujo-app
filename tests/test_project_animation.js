const assert=require('assert');
const source=require('fs').readFileSync('static/navigation.js','utf8');
let active=1,filter='',boardView='board',statsType='',classes=[];
let data={projects:[{id:1},{id:2}]},mineIncludeDone=false,orphanDone=false;
function setBoardUrl(){}
function render(){classes=[]}
function projectFilters(){return {completion:'open'}}
function $(){return {classList:{add(name){classes.push(name)}}}}
async function refresh(){return true}
function toast(){}
eval(source.slice(source.indexOf('function selectProject('),source.indexOf('function setBoardView('))+`
  (async()=>{
    selectProject(2);
    await Promise.resolve();
    assert.deepStrictEqual(classes,['view-appear']);
    selectProject(2);
    await Promise.resolve();
    assert.deepStrictEqual(classes,[]);
    selectProject(1);
    active=2;
    await Promise.resolve();
    assert.deepStrictEqual(classes,[]);
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
