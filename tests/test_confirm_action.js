const assert=require('assert');
const source=require('fs').readFileSync('static/app.js','utf8');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let dialog,focused=false;
const previous={isConnected:true,focus(){focused=true}};
const document={activeElement:previous,body:{appendChild(){}},createElement(){
  let buttons={'[data-cancel]':{focus(){}},'[data-confirm]':{}},events={};
  return dialog={returnValue:'',setAttribute(){},querySelector(s){return buttons[s]},addEventListener(name,fn){events[name]=fn},showModal(){},remove(){},close(value=''){this.returnValue=value;events.close()}};
}};
eval(source.slice(source.indexOf('let confirmationDialog='),source.indexOf('async function closeModal('))+`
  (async()=>{
    let result=confirmAction('¿Eliminar <tipo>?','Sin vuelta atrás','Eliminar');
    assert(dialog.innerHTML.includes('&lt;tipo&gt;'));
    assert.strictEqual(await confirmAction('Otro'),false);
    dialog.querySelector('[data-cancel]').onclick();
    assert.strictEqual(await result,false);
    assert(focused);
    result=confirmAction('¿Eliminar?');
    dialog.querySelector('[data-confirm]').onclick();
    assert.strictEqual(await result,true);
    result=confirmAction('¿Cerrar?');
    dialog.close();
    assert.strictEqual(await result,false);
  })().catch(error=>{console.error(error);process.exitCode=1});
`);
