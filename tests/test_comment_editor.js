const fs=require('fs'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync('static/app.js','utf8');
const setup=source.slice(source.indexOf('function setupCommentEditor('),source.indexOf('function setupCommentForm('));
const calls=[];
function element(tag){
  return {tagName:tag.toUpperCase(),dataset:{},children:[],attributes:{},events:{},
    setAttribute(k,v){this.attributes[k]=v},removeAttribute(k){delete this.attributes[k]},
    appendChild(child){this.children.push(child)},addEventListener(k,v){this.events[k]=v}};
}
const template={cloneNode(){
  let toolbar=element('div');
  toolbar.buttons=['Negrita','Cursiva','Lista con viñetas','Lista numerada','Insertar enlace','Bloque de código'].map(name=>{let button=element('button');button.dataset.tooltip=name;return button});
  toolbar.querySelectorAll=()=>toolbar.buttons;return toolbar;
}};
const context={document:{createElement:element},$:()=>({previousElementSibling:template}),
  formatDescription:(...args)=>calls.push(args),addDescriptionLink:(...args)=>calls.push(args),
  pasteDescription(){},descriptionCodeKeydown(){}};
vm.createContext(context);vm.runInContext(setup,context);
function makeForm(parentTag){
  let parent=element(parentTag),textarea={parentElement:parent,replaceWith(field){this.field=field}};
  parent.replaceWith=field=>parent.field=field;
  return {textarea,parent,querySelector:()=>textarea};
}
for(const tag of ['label','form']){
  let form=makeForm(tag),editor=context.setupCommentEditor(form,'<b>Hola</b>','Comentario');
  let field=tag==='label'?form.parent.field:form.textarea.field;
  assert.equal(editor.innerHTML,'<b>Hola</b>');
  assert.equal(editor.attributes['aria-label'],'Comentario');
  assert.equal(editor.contentEditable,'true');
  field.children[0].buttons[0].onclick();
  assert.equal(calls.at(-1)[0],'bold');assert.equal(calls.at(-1)[2],editor);
  field.children[0].buttons[4].onclick();
  assert.equal(calls.at(-1)[1],editor);
}
