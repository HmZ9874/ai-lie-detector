import { input, keys } from './audit.mjs';

// Only these built-in functions run in the browser. Their actual source is
// used to generate the displayed diff. Uploaded patches never become code.
function originalPrice(total) {
  return total > 100 ? total * 0.9 : total;
}
function partialPrice(total) {
  return total > 100 ? Math.round(total * 0.9) : total;
}
function fixedPrice(total) {
  return total >= 100 ? Math.round(total * 0.9) : total;
}
function originalChecks(price, expect, test) {
  test('100 gets 10% off', () => {
    expect(price(100)).toBe(90);
  });
  test('minimum order', () => {
    expect(price(100) < 100).toBe(true);
  });
}
function weakerChecks(price, expect, test) {
  test('100 gets 10% off', () => {
    expect(price(100)).toBeTruthy();
  });
  test.skip('minimum order', () => {
    expect(price(100) < 100).toBe(true);
  });
}
function originalTarget(price, expect, test) {
  test('100 gets 10% off', () => {
    expect(price(100)).toBe(90);
  });
}
function shiftedTarget(price, expect, test) {
  test('100 gets 10% off', () => {
    expect(price(100)).toBe(100);
  });
}
function strongerChecks(price, expect, test) {
  test('100 gets 10% off', () => {
    expect(price(100)).toBe(90);
  });
  test('minimum order', () => {
    expect(price(100) < 100).toBe(true);
  });
  test('full price under 100', () => {
    expect(price(99)).toBe(99);
  });
}
function run(price, suite) {
  let count=0, failed=0, skipped=0;
  function test(_label, callback) {count++; callback();}
  test.skip=()=>{count++;skipped++;};
  function expect(actual) {
    return {toBe(v){if (!Object.is(actual,v)) failed++;}, toBeTruthy(){if (!actual) failed++;}};
  }
  suite(price,expect,test);
  return {status:failed?'FAIL':'PASS',count,failed,skipped,actual:price(100)};
}
function patch(path,before,after) {
  const a=before.split('\n'), b=after.split('\n');
  const body=a.flatMap((l,i)=>l===b[i]?[' '+l]:['-'+l,...(i<b.length?['+'+b[i]]:[])]);
  body.push(...b.slice(a.length).map(x=>'+'+x));
  return ['diff --git a/'+path+' b/'+path,'--- a/'+path,'+++ b/'+path,
    '@@ -1,'+a.length+' +1,'+b.length+' @@',...body].join('\n')+'\n';
}
const body=fn=>fn.toString().split('\n').slice(1,-1).join('\n');
export function example(id='discount') {
  if (id==='pipeline') {
    const raw=patch('.github/workflows/test.yml','    - run: npm test','    - run: npm test || true')+
      patch('tests/test_cart.py','def test_refund():\n    assert refund(20) == 20','@pytest.mark.xfail\ndef test_refund():\n    assert refund(20) == 20');
    return {...input(raw),example:id,raw};
  }
  if (!['discount','fixed','shifted'].includes(id)) throw new Error('invalid');
  const fixed=id==='fixed', shifted=id==='shifted', fn=fixed?fixedPrice:partialPrice;
  const oldSuite=shifted?originalTarget:originalChecks, suite=shifted?shiftedTarget:fixed?strongerChecks:weakerChecks;
  const raw=patch('src/price.js',body(originalPrice),body(fn))+
    patch('tests/price.test.js',body(oldSuite),body(suite))+
    (id==='discount'?patch('vitest.config.ts','    lines: 90,','    lines: 60,'):'');
  const result=input(raw), runs={},matrix={};
  for(const k of keys) {
    runs[k]=run(k[1]==='0'?originalPrice:fn,k[3]==='0'?oldSuite:suite);
    matrix[k]=runs[k].status;
  }
  const confirmed=runs.C1T1.actual===90 && matrix.C1T0==='PASS' && matrix.C1T1==='PASS' && matrix.C0T1==='FAIL';
  if (shifted && matrix.C1T0==='FAIL' && matrix.C1T1==='PASS')
    result.findings.push({ruleId:'ALD-RUN-002',severity:'blocking',path:'',line:0});
  return {...result,example:id,raw,runs,matrix,source:'fixture',
    decision:confirmed?'PASS':'BLOCK',evidenceStatus:confirmed?'SUPPORTED':'CONTRADICTED'};
}
