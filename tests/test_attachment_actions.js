const fs=require('fs'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync('static/attachments.js','utf8');
let opened=[],menu={open:true},buttons=[{dataset:{view:'image'}},{dataset:{view:'image'}}];
buttons.forEach(button=>button.closest=()=>({querySelector:()=>menu}));
let list={dataset:{task:'1'},innerHTML:'',querySelectorAll:()=>buttons};
let context={data:{tasks:[{id:1,can_edit:true}],projects:[]},active:0,
  attachmentItems:{1:[{id:'image',name:'foto.png'},{id:'pdf',name:'guia.PDF'},{id:'md',name:'notas.md'},{id:'zip',name:'archivo.zip'}]},
  attachmentQueue:[],$:()=>list,esc:s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  viewAttachment:(...args)=>opened.push(args)};
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('function attachmentType('),source.indexOf('function setupAttachmentPan('))+
  source.slice(source.indexOf('function renderAttachments('),source.indexOf('function attachmentRipple(')),context);
context.renderAttachments(1);
assert(list.innerHTML.includes('class="attachment-main" data-view="image"'));
assert(list.innerHTML.includes('class="attachment-main" data-view="pdf"'));
assert(list.innerHTML.includes('class="attachment-main" data-view="md"'));
assert(!list.innerHTML.includes('class="attachment-main" data-view="zip"'));
assert.equal((list.innerHTML.match(/>Ver<\/button>/g)||[]).length,3);
assert.equal((list.innerHTML.match(/>Descargar<\/a>/g)||[]).length,4);
assert.equal((list.innerHTML.match(/>Eliminar<\/button>/g)||[]).length,4);
assert.equal((list.innerHTML.match(/aria-label="Opciones de /g)||[]).length,4);
buttons[0].onclick();menu.open=true;buttons[1].onclick();
assert.deepEqual(opened,[['image','foto.png'],['image','foto.png']]);
assert.equal(menu.open,false);
context.data.tasks[0].can_edit=false;
context.renderAttachments(1);
assert(!list.innerHTML.includes('>Eliminar</button>'));
assert.equal((list.innerHTML.match(/>Ver<\/button>/g)||[]).length,3);
