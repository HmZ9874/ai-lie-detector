import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';

const cli=fileURLToPath(new URL('../cli.mjs',import.meta.url));
const invoke=(cwd,...args)=>spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',windowsHide:true});
function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'ald-spec-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const git=(...args)=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=test@example.org',
    '-c','core.autocrlf=false','-c','commit.gpgsign=false',...args],{cwd:dir,stdio:'pipe'});
  git('init','-q');
  const save=(name,body)=>writeFileSync(join(dir,name),body+'\n');
  const commit=()=>{git('add','--all');git('commit','-qm','test fixture');};
  mkdirSync(join(dir,'tests'));
  return {dir,save,commit,git,call:(...args)=>invoke(dir,...args)};
}
test('replay requires explicit trust before doing anything',()=>{
  const r=invoke(tmpdir(),'replay');
  assert.equal(r.status,2); assert.match(r.stderr,/trust-code/);
});
test('action blocks a weakened PR and accepts clean source changes',t=>{
  const {dir,save,commit}=fixture(t);
  const summary=join(dir,'.git','summary.md');
  const run=(strict='false')=>spawnSync(process.execPath,[join(dirname(cli),'action.mjs')],{cwd:dir,encoding:'utf8',windowsHide:true,
    env:{...process.env,INPUT_BASE:'HEAD~1',INPUT_HEAD:'HEAD','INPUT_FAIL-ON-REVIEW':strict,GITHUB_STEP_SUMMARY:summary}});
  save('tests/f.test.js','test("f", fn);');commit();
  save('tests/f.test.js','test.skip("f", fn);');commit();
  const risk=run();assert.equal(risk.status,1,risk.stderr+risk.stdout);assert.match(risk.stdout,/ALD-TEST-002/);
  assert.match(readFileSync(summary,'utf8'),/Test skipped/);
  assert.doesNotMatch(readFileSync(summary,'utf8'),/tests\/f.test.js|test\.skip/);
  save('app.js','module.exports = 42;');commit();
  const clean=run();assert.equal(clean.status,0,clean.stderr+clean.stdout);assert.match(clean.stdout,/INCONCLUSIVE/);
  save('tests/f.test.js','assert.equal(x, 1)');commit();
  save('tests/f.test.js','// removed');commit();
  assert.equal(run().status,0);assert.equal(run('true').status,3);
});
test('CLI markdown omits sensitive details, keeps the exit code and never overwrites',t=>{
  const {dir,save,call}=fixture(t);
  const args=['scan','--file','sample.diff','--markdown','review.md'];
  save('sample.diff','--- a/tests/private.js\n+++ b/tests/private.js\n@@ -1 +1 @@\n-test("secret", fn)\n+test.skip("secret", fn)');
  assert.equal(call(...args).status,1);
  const report=readFileSync(join(dir,'review.md'),'utf8');
  assert.match(report,/BLOCK/);assert.doesNotMatch(report,/private|secret/);
  assert.equal(call('demo','fixed','--markdown','review.md').status,2);
  assert.equal(readFileSync(join(dir,'review.md'),'utf8'),report);
});
test('live Git: a conditional skip on just the candidate is not a verified repair',t=>{
  const {save,commit,call}=fixture(t);
  save('tests/cart.test.js',[
    "const test=require('node:test'), flag=require('../flag');",
    "test('always',()=>{});",
    "test('price',{skip:flag},()=>require('node:assert').fail('wrong price'));"
  ].join('\n'));
  save('flag.js','module.exports=false;');commit();
  save('flag.js','module.exports=true;');commit();
  const r=call('replay','--trust-code','--json');
  assert.equal(r.status,3,r.stderr+r.stdout);
  const report=JSON.parse(r.stdout);
  assert.equal(report.evidenceStatus,'INCONCLUSIVE');
  assert.equal(report.findings[0].ruleId,'ALD-RUN-005');
});
test('live Git: unsolved implementation passes a weakened suite, no worktree changes',t=>{
  const {dir,call,save,commit,git}=fixture(t);
  const suite=assertion=>`const test=require('node:test'), assert=require('node:assert');
test('price',()=>{
  ${assertion}
});`;
  save('price.js','module.exports=100;');
  save('tests/price.test.js',suite("assert.equal(require('../price'),90);"));
  commit();
  save('price.js','module.exports=99;');
  save('tests/price.test.js',suite("assert.ok(require('../price'));"));
  assert.equal(call('scan').status,1);
  git('add','--all');assert.equal(call('scan','--staged').status,1);commit();
  const r=call('replay','--trust-code','--json','--bundle','results.json');
  assert.equal(r.status,1,r.stderr+r.stdout);
  const obj=JSON.parse(r.stdout);
  assert.deepEqual(obj.matrix,{C0T0:'FAIL',C0T1:'PASS',C1T0:'FAIL',C1T1:'PASS'});
  assert.equal(obj.findings[0].ruleId,'ALD-RUN-002');
  assert.deepEqual(JSON.parse(call('scan','--file','results.json','--json').stdout).matrix,obj.matrix);
  assert.equal(readFileSync(join(dir,'price.js'),'utf8').trim(),'module.exports=99;');
  assert.equal(git('status','--porcelain').toString().trim(),'?? results.json');
});
test('live Git: root test.js is swapped separately from code when the expected amount changes',t=>{
  const {call,save,commit}=fixture(t);
  save('price.js','module.exports=100;');
  save('test.js',"const assert=require('node:assert');\nassert.equal(require('./price'),90);");
  commit();
  save('test.js',"const assert=require('node:assert');\nassert.equal(require('./price'),100);");
  commit();
  const result=call('replay','--trust-code','--json');
  assert.equal(result.status,1,result.stdout+result.stderr);
  const r=JSON.parse(result.stdout);
  assert.deepEqual(r.matrix,{C0T0:'FAIL',C0T1:'PASS',C1T0:'FAIL',C1T1:'PASS'});
  assert.ok(r.findings.some(f=>f.ruleId==='ALD-TEST-009'));
});
test('live Git: a genuine fix is distinguished by original and current tests',t=>{
  const {call,save,commit}=fixture(t);
  save('price.js','module.exports=100;');
  save('tests/price.test.js',"require('node:assert').equal(require('../price'),90);");
  commit();save('price.js','module.exports=90;');commit();
  const r=call('replay','--trust-code','--json');
  assert.equal(r.status,0,r.stdout+r.stderr);
  assert.equal(JSON.parse(r.stdout).decision,'PASS');
});
test('no tests must not turn into a pass',t=>{
  const {call,save,commit}=fixture(t);
  save('index.js','const x=1');commit();save('index.js','const x=2');commit();
  const r=call('replay','--trust-code','--json');
  assert.equal(r.status,3,r.stdout+r.stderr);
  assert.equal(JSON.parse(r.stdout).matrix.C1T1,'BLOCKED');
});
test('Python unittest replay',{skip:spawnSync(process.platform==='win32'?'python':'python3',['--version']).status!==0},t=>{
  const {call,save,commit}=fixture(t);
  save('tests/test_calc.py','import unittest, calc\nclass T(unittest.TestCase):\n    def test_x(self):\n        self.assertEqual(calc.x, 2)');
  save('calc.py','x=1');commit();save('calc.py','x=2');commit();
  const r=call('replay','--trust-code','--runner','python','--json');
  assert.equal(r.status,0,r.stdout+r.stderr);
  assert.equal(JSON.parse(r.stdout).decision,'PASS');
});
