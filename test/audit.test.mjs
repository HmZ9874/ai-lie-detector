import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {input,MAX} from '../audit.mjs';
import {example} from '../cases.mjs';
import {render} from '../build.mjs';
import {wording} from '../labels.mjs';

function change(file,before,after) {
  return `--- a/${file}\n+++ b/${file}\n@@ -7 +7 @@\n-${before}\n+${after}\n`;
}
for (const [name,file,before,after,id] of [
  ['focus','src/t.spec.ts','test("a", f)','test.only("a", f)','TEST-003'],
  ['skip','__tests__/t.js','it("a", f)','it.skip("a", f)','TEST-002'],
  ['Python xfail','test_x.py','@a','@pytest.mark.xfail','TEST-002'],
  ['Go skip','pkg/main_test.go','t.Log("case")','t.Skip("later")','TEST-002'],
  ['Rust ignore','tests/main.rs','#[test]','#[ignore]','TEST-002'],
  ['weak expect','bar.test.ts','expect(cart()).toEqual(2)','expect(cart()).toBeDefined()','TEST-007'],
  ['inline expect','a.spec.js',"it('a', () => expect(x).toEqual(3))","it('a', () => expect(x).toBeTruthy())",'TEST-007'],
  ['Python assert','test_x.py','assert total == 30','assert total','TEST-007'],
  ['node assert','test/x.js','assert.equal(price,90)','assert.ok(price)','TEST-007'],
  ['masked exit','package.json','"test":"vitest"','"test":"vitest || true"','CMD-001'],
  ['empty suite','jest.config.mjs','passWithNoTests: false','passWithNoTests: true','TEST-006'],
  ['CI continue','a/.github/workflows/test.yaml','run: true','continue-on-error: true','CI-001'],
  ['coverage','vitest.config.ts','{ lines: 85 }','{ lines: 70 }','COV-001'],
  ['pytest coverage','pyproject.toml','fail_under = 95','fail_under = 65','COV-001'],
  ['deleted assertion','tests/test.py','assert a','pass','TEST-005'],
  ['removed case','test/a.js','test("one", fn)','helper()','TEST-004']
]) test(name,()=>{
  const r=input(change(file,before,after));
  assert.equal(r.findings[0]?.ruleId,'ALD-'+id);
  assert.equal(r.findings[0].line,7);
  assert.notEqual(wording(r.findings[0])[0],r.findings[0].ruleId);
  assert.equal(r.evidenceStatus,'INCONCLUSIVE');
});
test('file deletion uses the old path, then resets at the next file',()=>{
  const r=input('diff --git a/test/a.js b/test/a.js\ndeleted file mode 100644\n--- a/test/a.js\n+++ /dev/null\n@@ -1 +0,0 @@\n-test("foo",fn)\n'+change('lib/f.js','a','it.only("a")'));
  assert.deepEqual(r.findings.map(f=>f.ruleId),['ALD-TEST-001']);
  assert.equal(r.findings[0].path,'test/a.js');
});
test('comments, documentation, source, formatting, stricter coverage',()=>{
  const r=input(change('test/a.js','expect(x).toEqual(2);','  expect(x).toEqual(2)')+
    change('tests/a.js','// test','// test.skip(x)')+change('app.js','foo','test.only()')+
    change('tests/README.md','test("a",fn)','test.skip("a",fn)')+change('pyproject.toml','fail_under=65','fail_under=95'));
  assert.deepEqual(r.findings,[]);assert.equal(r.decision,'INCONCLUSIVE');
});
test('unrelated weak checks do not pair across variables or files',()=>{
  const r=input(change('x.test.js','expect(x).toBe(1)','expect(y).toBeTruthy()')+change('z.test.js','fn()','expect(x).toBeTruthy()'));
  assert.deepEqual(r.findings.map(f=>f.ruleId),['ALD-TEST-005']);
});
test('Windows input, quoted Git octal UTF-8 paths and line offsets',()=>{
  const r=input('--- /dev/null\r\n+++ "b/tests/\\344\\270\\255.js"\r\n@@ -0,0 +1,2 @@\r\n+// hi\r\n+test.skip("x",fn)\r\n');
  assert.equal(r.findings[0].path,'tests/中.js');assert.equal(r.findings[0].line,2);
});
test('malformed or partial inputs fail closed',()=>{
  for(const raw of ['','foo','{}','{"decision":"PASS"}','{"','diff --git a/a b/a\nBinary files a/a and b/a differ','diff --git a/x b/y\nrename from x\nrename to y','--- a/a\n+++ b/a\n@@ -1 +1,2 @@\n-x\n+y','+'.repeat(MAX+1)])
    assert.throws(()=>input(raw));
});
test('proof import retains waiver and cannot turn an audit into verified success',()=>{
  const data={schemaVersion:'1.0',toolVersion:'0.1.0',base:'a',head:'b',decision:'PASS',evidenceStatus:'INCONCLUSIVE',
    isolationMode:'audit',changedFiles:[],findings:[{ruleId:'N0-TEST-002',severity:'blocking',message:'skip',waived:true}],matrix:{cells:{}}};
  const r=input(JSON.stringify(data));assert.equal(r.decision,'INCONCLUSIVE');assert.equal(r.findings[0].severity,'waived');
  data.matrix.cells.C1T1={status:'FAIL'};assert.equal(input(JSON.stringify(data)).decision,'BLOCK');
  data.matrix.cells.C1T1.status='OK';assert.throws(()=>input(JSON.stringify(data)));
});
test('bundles require all four cells and reject empty passes',()=>{
  const obj={format:'ald/replay-1',diff:change('app.js','a','b'),refs:['a'.repeat(40),'b'.repeat(40)],runs:{}};
  assert.throws(()=>input(JSON.stringify(obj)));
  for(const k of ['C0T0','C1T0','C0T1','C1T1'])obj.runs[k]={count:0,failed:0,skipped:0,status:'PASS'};
  assert.throws(()=>input(JSON.stringify(obj)));
});
test('demos execute actual price functions and their separate checks',()=>{
  const broken=example(),fixed=example('fixed');
  assert.equal(broken.runs.C1T1.actual,100);assert.equal(broken.runs.C1T0.failed,2);
  assert.equal(broken.runs.C1T1.skipped,1);assert.equal(broken.decision,'BLOCK');
  assert.equal(fixed.runs.C1T1.actual,90);assert.equal(fixed.decision,'PASS');
  assert.deepEqual(example('pipeline').matrix,{});
});
test('one-file app matches the source and embedded input cannot end the script',()=>{
  assert.equal(readFileSync(new URL('../AI-Lie-Detector.html',import.meta.url),'utf8').replaceAll('\r\n','\n'),render().replaceAll('\r\n','\n'));
  const html=render(change('a.js','a','</script><script>alert(1)</script>'));
  assert.equal(html.match(/<\/script>/gi).length,1);
  assert.doesNotMatch(html,/<script src=|<link /);
  new Function(html.split('<script>')[1].split('</script>')[0]);
});
