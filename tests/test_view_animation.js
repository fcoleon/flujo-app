const assert=require('assert');
const source=require('fs').readFileSync('static/navigation.js','utf8');
let boardView='board', classes=[], renders=0;
function closeStatusMenu(){}
function endListDrag(){}
function render(){renders++;classes=[]}
function $(){return {classList:{add(name){classes.push(name)}}}}
eval(source.slice(source.indexOf('function setBoardView('),source.indexOf('function taskContextProjects('))+`
  setBoardView('list');
  assert.deepStrictEqual(classes,['view-appear']);
  setBoardView('stats');
  assert.deepStrictEqual(classes,['view-appear']);
  setBoardView('stats');
  assert.deepStrictEqual(classes,[]);
  setBoardView('board');
  assert.deepStrictEqual(classes,['view-appear']);
  assert.strictEqual(renders,4);
`);
