import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {render} from '../build.mjs';

// A unit harness for the packaged script, not a rendering engine. No browser,
// network, file access or source modules are exposed to the embedded code.
const offline=readFileSync(new URL('../AI-Lie-Detector.html',import.meta.url),'utf8');
function start(html=offline) {
  const elements=new Map();
  const get=selector=>{
    if(!elements.has(selector)) elements.set(selector,{innerHTML:'',textContent:'',value:''});
    return elements.get(selector);
  };
  const modal=get('#modal');
  modal.showModal=()=>{modal.open=true;};
  modal.close=()=>{modal.open=false;};
  let handle;
  const document={documentElement:{},querySelector:get,querySelectorAll:()=>[],
    addEventListener(type,fn){if(type==='click')handle=fn;}};
  runInNewContext(html.split('<script>')[1].split('</script>')[0],
    {document,window:{scrollTo(){}},TextEncoder,TextDecoder},{timeout:3000});
  const action=id=>handle({target:{closest:()=>({dataset:{do:id}})}});
  return {get,action,modal,app:get('#app')};
}
test('offline script initializes and switches examples and languages',()=>{
  const {app,action,get}=start();
  assert.match(app.innerHTML,/测试通过了，折扣却没生效/);
  get('#samples').onchange({target:{value:'shifted'}});
  assert.match(app.innerHTML,/应付 90 元/);
  assert.match(get('#entries').innerHTML,/测试预期值发生变化/);
  action('lang');
  assert.match(get('#entries').innerHTML,/Expected value changed/);
  get('#samples').onchange({target:{value:'fixed'}});
  assert.match(app.innerHTML,/The discount works in this case/);
});
test('packaged scan rejects invalid input, renders a patch and redacts its Markdown preview',async()=>{
  const {app,action,get,modal}=start();
  action('new');
  const scan=get('[data-do=scan]');
  get('#raw').value='{}';scan.onclick();
  assert.ok(get('#error').textContent);
  get('#raw').value='--- a/tests/private.js\n+++ b/tests/private.js\n@@ -1 +1 @@\n-expect(secret).toBe(90)\n+expect(secret).toBe(100)\n';
  scan.onclick();
  assert.equal(modal.open,false);assert.match(app.innerHTML,/WARN/);
  assert.match(get('#entries').innerHTML,/secret/);
  action('export');assert.match(modal.innerHTML,/脱敏摘要/);
  action('share');const field=get('#share-preview');
  assert.match(field.value,/测试预期值发生变化/);
  assert.doesNotMatch(field.value,/private|secret|90|100/);
  let selected=false;field.select=()=>{selected=true;};field.focus=()=>{};
  await get('[data-do=copy-md]').onclick();
  assert.ok(selected);assert.match(get('#copy-status').textContent,/Ctrl\+C/);
});
test('standalone report opens the supplied diff and escapes displayed source',()=>{
  const patch='--- a/test.js\n+++ b/test.js\n@@ -1 +1 @@\n-test("name",f)\n+test.skip("<img>",f)\n';
  const {app,get,action,modal}=start(render(patch));
  assert.match(app.innerHTML,/BLOCK/);
  assert.match(get('#entries').innerHTML,/&lt;img&gt;/);
  action('raw');assert.doesNotMatch(modal.innerHTML,/<img>/);
});
