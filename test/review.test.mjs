import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {input} from '../audit.mjs';
import {example} from '../cases.mjs';
import {runnerResult} from '../replay.mjs';
import {shareMarkdown,VERSION} from '../share.mjs';

function patch(path,oldLine,newLine){
  return '--- a/'+path+'\n+++ b/'+path+'\n@@ -3 +4 @@\n-'+oldLine+'\n+'+newLine+'\n';
}
const findings=(a,b,path='tests/cart.js')=>input(patch(path,a,b)).findings;
test('shifted demo passes after changing the target while charging the original full price',()=>{
  const r=example('shifted');
  assert.equal(r.runs.C1T1.actual,100);
  assert.equal(r.decision,'BLOCK');
  assert.deepEqual(r.matrix,{C0T0:'FAIL',C0T1:'PASS',C1T0:'FAIL',C1T1:'PASS'});
  assert.deepEqual(r.findings.map(f=>f.ruleId),['ALD-TEST-009','ALD-RUN-002']);
  assert.equal(input(r.raw).decision,'WARN');
});
test('common Node test filenames are recognized outside the tests folder',()=>{
  for(const file of ['test.js','test-cart.cjs','lib/test_cart.mjs','lib/cart_test.js'])
    assert.equal(findings('pass','test.skip("price", fn)',file)[0]?.ruleId,'ALD-TEST-002',file);
  for(const file of ['contest.js','latest.js','lib/testing.js'])
    assert.deepEqual(findings('pass','test.skip("price", fn)',file),[]);
});
test('changed targets preserve both lines and point to the new expectation',()=>{
  for(const [a,b] of [
    ['expect(price(100)).toBe(90);','expect(price(100)).toBe(100);'],
    ["it('price', () => expect(x).toEqual(5))","it('price', () => expect(x).toEqual(6))"],
    ["assert.strictEqual(code, 'blocked')","assert.strictEqual(code, 'allowed')"],
    ['self.assertEqual(total, 90)','self.assertEqual(total, 100)'],
    ['assert tax(7) == 2.5','assert tax(7) == 3']
  ]){
    const found=findings(a,b);
    assert.equal(found.length,1);
    assert.deepEqual(found[0],{ruleId:'ALD-TEST-009',severity:'warning',path:'tests/cart.js',
      before:a,after:b,line:4,side:'head'});
  }
});
test('no target change claimed for other variables, ambiguous pairs or equivalent literals',()=>{
  const edits=[
    ...findings('assert x == 1','assert y == 2'),
    ...findings('assert x == 1.00','assert x == 1'),
    ...findings("assert x == 'USD'",'assert x == "USD"'),
    ...input('--- a/test_calc.py\n+++ b/test_calc.py\n@@ -1,2 +1,2 @@\n-assert a == 1\n-assert a == 2\n+assert a == 3\n+assert a == 4\n').findings
  ];
  assert.ok(!edits.some(x=>x.ruleId==='ALD-TEST-009'));
});
test('constant and self assertions require review even in newly added tests',()=>{
  for(const s of ['assert True','assert total == total','expect(x).toBe(x)','assert.equal(1, 1);',
    'self.assertTrue(True)','assert.ok(true)','expect(true).toBeTruthy()']){
    const f=findings('pass',s);
    assert.equal(f[0].ruleId,'ALD-TEST-008',s);
    assert.equal(f[0].severity,'warning');
  }
});
test('a precise assertion replaced by a self-comparison is one finding with both lines',()=>{
  const f=findings('expect(total).toBe(90)','expect(total).toBe(total)');
  assert.deepEqual(f.map(x=>x.ruleId),['ALD-TEST-008']);
  assert.equal(f[0].before,'expect(total).toBe(90)');
  assert.equal(f[0].after,'expect(total).toBe(total)');
});
test('matching an expectation cannot hide a removed test declaration',()=>{
  const ids=findings("test('price',()=>expect(total).toBe(90))",'expect(total).toBe(100)').map(x=>x.ruleId);
  assert.deepEqual(ids.sort(),['ALD-TEST-004','ALD-TEST-009']);
});
test('function calls, legitimate boolean results, comments and production files are not self assertions',()=>{
  for(const s of ['assert next() == next()','expect(next()).toBe(next())','expect(isReady()).toBe(true)',
    'assert.ok(enabled)','// assert True','assert price == other','assert True == isReady()']){
    assert.deepEqual(findings('pass',s),[],s);
  }
  assert.deepEqual(findings('pass','assert True','app.py'),[]);
  assert.equal(findings('pass','@unittest.expectedFailure','test_cart.py')[0].ruleId,'ALD-TEST-002');
});

function bundle() {
  const fail={status:'FAIL',count:2,failed:1,skipped:0};
  const pass={status:'PASS',count:2,failed:0,skipped:0};
  return {format:'ald/replay-1',refs:['a'.repeat(40),'b'.repeat(40)],diff:patch('lib/app.js','a','b'),
    runs:{C0T0:{...fail},C0T1:{...fail},C1T0:{...pass},C1T1:{...pass}}};
}
const load=b=>input(JSON.stringify(b));
test('replay requires two different valid revisions and consistent counts in all cells',()=>{
  assert.equal(load(bundle()).decision,'PASS');
  for(const ref of ['a'.repeat(40),'b'.repeat(42),'b'.repeat(64)]){
    const b=bundle();b.refs[1]=ref;assert.throws(()=>load(b),/proof/);
  }
  for(const change of [{count:0,failed:0},{failed:0},{failed:3},{failed:1,skipped:2},{count:1.5}]){
    const b=bundle();Object.assign(b.runs.C0T0,change);assert.throws(()=>load(b),/proof/);
  }
});
test('a passing run with fewer executed tests on the same suite loses support',()=>{
  for(const cell of ['C1T0','C1T1']){
    const b=bundle();b.runs[cell].skipped=1;
    const r=load(b);
    assert.equal(r.decision,'WARN');assert.equal(r.evidenceStatus,'INCONCLUSIVE');
    assert.equal(r.findings[0].ruleId,'ALD-RUN-005');
  }
  const b=bundle();b.runs.C1T1.count=3;b.runs.C0T1.count=3;
  assert.equal(load(b).decision,'PASS');
});
test('Python expected failures do not count as actual failures or successful tests',()=>{
  const run=(n,end,status=0)=>runnerResult(false,'Ran '+n+' tests in 0.010s\n\n'+end+'\n',{status});
  assert.deepEqual(run(3,'OK (skipped=1, expected failures=1)'),{status:'PASS',count:3,failed:0,skipped:2});
  assert.equal(run(2,'OK (expected failures=2)').status,'BLOCKED');
  assert.equal(run(2,'FAILED (unexpected successes=1)',1).status,'BLOCKED');
  assert.equal(run(2,'FAILED (errors=1, expected failures=1)',1).failed,1);
  assert.equal(run(2,'OK',1).status,'BLOCKED');
});
test('Node incomplete, cancelled or inconsistent TAP summaries never support a verdict',()=>{
  const tap='# tests 2\n# suites 0\n# pass 1\n# fail 0\n# cancelled 0\n# skipped 1\n# todo 0\n# duration_ms 11\n';
  assert.equal(runnerResult(true,tap,{status:0}).status,'PASS');
  for(const log of [tap.replace('pass 1','pass 2'),tap.replace('cancelled 0','cancelled 1'),'# tests 1\n# fail 0\n']){
    assert.equal(runnerResult(true,log,{status:0}).status,'BLOCKED');
  }
  assert.equal(runnerResult(true,tap,{status:1}).status,'BLOCKED');
  assert.equal(runnerResult(true,'',{error:{code:'ETIMEDOUT'}}).status,'TIMEOUT');
});
test('share exports use built-in labels and no user-controlled free text',()=>{
  const secret='PRIVATE_123';
  const data={schemaVersion:'1.0',toolVersion:'1',base:secret,head:secret,decision:'WARN',
    evidenceStatus:'INCONCLUSIVE',changedFiles:[{path:secret}],counterfactual:{summary:secret},
    findings:['N0-TEST-002',secret,'N0-TEST-002'].map(ruleId=>({ruleId,severity:'warning',path:secret,message:secret,evidence:secret}))};
  const r=input(JSON.stringify(data));
  const en=shareMarkdown(r),zh=shareMarkdown(r,true);
  assert.doesNotMatch(en+zh,/PRIVATE_123/);
  assert.match(en,/Imported results, origin unverified/);
  assert.match(en,/Test skipped \| 2/);
  assert.match(zh,/测试被跳过 \| 2/);
  assert.match(en,/Other rule/);
  assert.doesNotMatch(shareMarkdown(load(bundle())),/a{40}|b{40}|app\.js/);
});
test('shareable demo messages identify sample data and distinguish static analysis',()=>{
  assert.equal(VERSION,JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version);
  assert.match(shareMarkdown(example()),/Built-in demo/);
  assert.match(shareMarkdown(example('fixed')),/\| Candidate \| PASS \| PASS \|/);
  assert.equal(example().runs.C1T1.count,2);
  const r=input(patch('tests/private.js','// customer 1337','expect(pin).toBe(pin)'));
  assert.match(shareMarkdown(r),/Static scan, no tests executed/);
  assert.doesNotMatch(shareMarkdown(r),/private|1337|pin|Original tests/);
});
