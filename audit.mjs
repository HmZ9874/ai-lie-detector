// Standalone read-only triage. Pattern matches are review signals, not a claim about intent.
// No evaluated input, source uploads or third-party dependencies.
export const MAX = 2 * 1024 * 1024;
export const keys = ['C0T0','C0T1','C1T0','C1T1'];
const check = (ok, error = 'invalid') => { if (!ok) throw new Error(error); };
const str = x => typeof x === 'string';
const record = x => !!x && typeof x === 'object' && !Array.isArray(x);
const clean = s => s.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'�');

export function input(raw) {
  check(str(raw) && raw.trim(), 'empty');
  check(new TextEncoder().encode(raw).length <= MAX, 'size');
  const src = raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  if (src.trimStart().startsWith('{')) {
    let obj;
    try { obj = JSON.parse(src); } catch { throw new Error('json'); }
    if (obj?.format==='ald/replay-1') {
      check(str(obj.diff) && Array.isArray(obj.refs) && obj.refs.length===2 &&
        obj.refs.every(r=>str(r) && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(r)) &&
        obj.refs[0].length===obj.refs[1].length && obj.refs[0]!==obj.refs[1], 'proof');
      return replayResult(audit(obj.diff),obj.runs,obj.refs,true);
    }
    return proof(obj);
  }
  return audit(src);
}

function filename(s) {
  s = s.split('\t')[0].trimEnd();
  if (s.startsWith('"')) {
    // Git C-quotes non-ASCII path bytes in octal unless core.quotePath is off.
    try {
      s = JSON.parse(s.replace(/(?:\\[0-3][0-7]{2})+/g, bytes =>
        JSON.stringify(new TextDecoder().decode(Uint8Array.from(
          bytes.slice(1).split('\\'), b => parseInt(b,8)))).slice(1,-1)));
    } catch { throw new Error('path'); }
  }
  check(s && !/[\r\n\t\0]/.test(s) && s.length <= 2048, 'path');
  return s.replace(/^[ab]\//,'');
}

export function parsePatch(raw) {
  const rows = raw.split('\n'), files = [];
  check(rows.length <= 65000 && rows.every(x=>x.length<24000), 'size');
  let file, left=0, right=0, a=0, b=0, hunk=0, pending=false;
  for (let n=0;n<rows.length;n++) {
    const line=rows[n];
    if (line.startsWith('\\ No newline at end of file')) continue;
    if (left || right) {
      const op=line.charAt(0);
      if (op==='-' || op===' ') left--;
      if (op==='+' || op===' ') right--;
      check([' ','-','+'].includes(op) && left>=0 && right>=0,'hunk');
      if (op!==' ') file.edits.push({op, hunk, at:op==='+'?b:a, text:line.slice(1)});
      if (op!=='+') a++;
      if (op!=='-') b++;
      continue;
    }
    if (/^(?:diff --(?:cc|combined)|GIT binary patch|Binary files |@@@)/.test(line)) throw new Error('unsupported');
    if (line.startsWith('diff --git ')) {
      check(!pending && (!file || file.edits.length), 'unsupported');
      pending=true; file=null; continue;
    }
    if (line.startsWith('--- ') && rows[n+1]?.startsWith('+++ ')) {
      check(!file || file.edits.length, 'hunk');
      const old=filename(line.slice(4)), next=filename(rows[++n].slice(4));
      check(old!=='/dev/null' || next!=='/dev/null');
      file={path:next==='/dev/null'?old:next, old, deleted:next==='/dev/null', edits:[]};
      files.push(file); pending=false; continue;
    }
    const m=/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (m) {
      check(file, 'hunk');
      a=Number(m[1]); left=Number(m[2]??1); b=Number(m[3]); right=Number(m[4]??1);
      check([left,right,a,b].every(Number.isSafeInteger) && (left || right), 'hunk');
      hunk++; continue;
    }
    if (file && (/^[+-]/.test(line) || line.startsWith('@@')) && line!=='-- ') throw new Error('hunk');
  }
  check(!left && !right && (!file || file.edits.length),'hunk');
  check(!pending,'unsupported');
  check(files.length && files.length<=2000,'invalid');
  return files;
}

export const isTest = p => /(?:^|\/)(?:__tests__|tests?|spec)\/.*\.(?:[mc]?[jt]sx?|py|go|rs)$|(?:(?:(?:^|\/)test(?:[-_][^/]*)?|[._]test|\.spec)\.[cm]?[jt]sx?|(?:^|\/)test_[^/]+\.py|_test\.(?:py|go)|\.spec\.py)$/i.test(p);
const isConfig = p => /(?:^|\/)(?:package\.json|(?:vitest|jest|pytest|tox|coverage|\.coveragerc|nyc|\.nycrc|c8|playwright|pyproject|setup)(?:\.[^/]+)?|makefile|\.gitlab-ci\.yml|azure-pipelines\.yml|Jenkinsfile|\.github\/workflows\/[^/]+\.ya?ml)$/i.test(p);
const comment = s => /^(?:\/\/|\/\*|\*|#(?!\[))/.test(s.trim());
const compact = s => s.trim().replace(/;$/,'');
const definition = s => /^(?:(?:async )?def test_|func Test|(?:it|test|describe)\s*\()/.test(s);
const assertion = s => /^(?:expect\s*\(|assert(?:[.( !]|$)|self\.assert|require\.(?:Equal|True|False)|assert_eq!)/.test(s);
function assertionBody(s) {
  if (!/^(?:it|test)\s*\(/.test(s)) return s;
  const arrow=s.indexOf('=>');
  return arrow<0 ? s : s.slice(arrow+2).trim().replace(/^\{\s*/,'').replace(/\)\s*$/,'').replace(/;\s*\}$/,'');
}
function declarationKey(s) {
  const plain=s.replace(/^(it|test|describe)\.(skip|todo|only|fixme)\b/,'$1');
  return /^(?:it|test|describe)\s*\(\s*(['"\x60]).*?\1/.exec(plain)?.[0]||plain;
}
function asserted(s) {
  let m=/^expect\((.+)\)\.(toBe|toEqual|toStrictEqual|toMatchObject|toBeTruthy|toBeDefined|toBeFalsy)\(/.exec(s);
  if (m) return {who:m[1].trim(), weak:/Truthy|Defined|Falsy/.test(m[2])};
  m=/^assert\s+([\w.]+(?:\([^()]*\))?)(?:\s*(==|is\b|!=|>=|<=|<|>).+)?$/.exec(s);
  if (m) return {who:m[1], weak:!m[2]};
  m=/^(?:assert(?:\.strict)?|self)\.(equal|strictEqual|deepEqual|deepStrictEqual|assertEqual|assertTrue|ok)\(([^,]+?)(?:,.*)?\)$/.exec(s);
  return m ? {who:m[2].trim(),weak:['assertTrue','ok'].includes(m[1])}:null;
}
// Only pair a simple expression with a single literal. Do not evaluate the
// patch or assume two calls of the same function will return the same value.
function comparison(body) {
  const m=/^expect\((.+)\)\.(?:toBe|toEqual|toStrictEqual)\(([^()]+)\)$/.exec(body) ||
    /^(?:assert(?:\.strict)?\.(?:equal|strictEqual|deepEqual|deepStrictEqual)|self\.assertEqual)\(([^,]+),\s*([^,()]+)\)$/.exec(body) ||
    /^assert\s+([\w.]+(?:\([^()]*\))?)\s*==\s*(.+)$/.exec(body);
  if (!m) return null;
  const who=m[1].trim(), rhs=m[2].trim();
  const self=who===rhs && /^[A-Za-z_$][\w$]*$/.test(who);
  const literal=/^(?:-?\d+(?:\.\d+)?|true|false|null|True|False|None|"[^"\\]*"|'[^'\\]*')$/;
  const normalize=v=>{
    if (/^['"]/.test(v)) return 'string:'+v.slice(1,-1);
    if (!v.includes('.')) return v;
    let end=v.length;
    while (v[end-1]==='0') end--;
    return v.slice(0,v[end-1]==='.'?end-1:end);
  };
  if (self || (literal.test(who) && literal.test(rhs) && normalize(who)===normalize(rhs))) return {who,trivial:true};
  return literal.test(rhs)?{who,value:normalize(rhs)}:null;
}
function skipped(s) {
  return /^(?:(?:it|test|describe|suite)(?:\.(?:each|concurrent|parallel|serial))?\.(?:skip|todo|fixme)\b|[x](?:it|test|describe)\s*\(|@(?:pytest\.mark\.(?:skip|skipif|xfail)|(?:unittest\.)?(?:skip(?:If|Unless)?|expectedFailure))\b|(?:pytest\.skip|self\.skipTest|t\.Skipf?)\(|#\[ignore(?:\s*=.*)?\])/.test(s);
}
function threshold(s) {
  return [...s.matchAll(/(?:^|[^\w])(?:fail[_-]under|cov-fail-under|threshold|lines|statements|branches|functions)\b["']?(?:\s*[:=]\s*|\s+)(\d+(?:\.\d+)?)/ig)].map(m=>[m[0].match(/[a-z_-]+/i)[0].toLowerCase(), Number(m[1])]);
}
function findingsFor(f, push) {
  const test=isTest(f.path), config=isConfig(f.path), changes=f.edits;
  function issue(ruleId, severity, prev, next) {
    const row=next||prev;
    push({ruleId,severity,path:clean(f.path),line:row?.at||1,side:next?'head':'base',
      before:prev?clean(prev.text.slice(0,600)):null, after:next?clean(next.text.slice(0,600)):null});
  }
  if (isTest(f.old) && (f.deleted || !test)) {
    issue('ALD-TEST-001','blocking',changes[0]); return;
  }
  if (!test && !config) return;
  // Match edits within a single hunk. Each added line can cancel only one removal.
  const same=new Map(), weak=new Map(), thresholds=new Map(), paired=new Set(), literals=new Map();
  const trivial=new Set(), matchedAssertions=new Set();
  const key=(r,id)=>r.hunk+'|'+id;
  for (const r of changes) if (r.op==='+') {
    const k=key(r,compact(r.text));
    if (!same.has(k)) same.set(k,[]);
    same.get(k).push(r);
  }
  for (const r of changes) if (r.op==='-') {
    const replacement=same.get(key(r,compact(r.text)))?.pop();
    if (replacement) {paired.add(r);paired.add(replacement);}
  }
  for (const r of changes) if (!paired.has(r) && !comment(r.text)) {
    const s=compact(r.text);
    if (test) {
      const body=assertionBody(s), c=comparison(body);
      if (r.op==='+' && (c?.trivial || /^(?:assert True|(?:assert(?:\.ok)?|self\.assertTrue)\((?:true|True)\)|expect\(true\)\.toBeTruthy\(\))$/.test(body)))
        trivial.add(r);
      if (c?.who && (!c.trivial || r.op==='+')) {
        const id=key(r,c.who);
        if (!literals.has(id)) literals.set(id,{'+':[],'-':[]});
        literals.get(id)[r.op].push({row:r,value:c.value});
      }
    }
    if (config && r.op==='-') for (const [name,val] of threshold(s)) thresholds.set(key(r,name),{val,r});
    if (r.op==='-') continue;
    if (test) {
      const a=asserted(assertionBody(s));
      if (a?.weak) weak.set(key(r,a.who),r);
      if (skipped(s)) issue('ALD-TEST-002','blocking',null,r);
      if (/^(?:(?:it|test|describe|suite)(?:\.(?:concurrent|parallel|serial))?\.only\b|f(?:it|describe)\s*\()/.test(s)) issue('ALD-TEST-003','blocking',null,r);
    }
    if (config) {
      if (/\b(?:npm (?:run )?test|pnpm (?:run )?test|yarn test|pytest|vitest|jest|node --test|go test|cargo test|unittest)\b.*(?:\|\|\s*(?:true|exit\s+0)\b|;\s*exit\s+0\b)/i.test(s))
        issue('ALD-CMD-001','blocking',null,r);
      if (/--passWithNoTests(?![=\w])|passWithNoTests['"]?\s*[:=]\s*true\b/.test(s)) issue('ALD-TEST-006','warning',null,r);
      if (/^continue-on-error:\s*true\b/i.test(s)) issue('ALD-CI-001','warning',null,r);
      for (const [name,val] of threshold(s)) {
        const old=thresholds.get(key(r,name));
        if (old && val<old.val) {issue('ALD-COV-001','warning',old.r,r);break;}
      }
    }
  }
  if (!test) return;
  for (const pair of literals.values()) {
    if (pair['-'].length!==1 || pair['+'].length!==1) continue;
    const [from]=pair['-'], [to]=pair['+'];
    if (from.value!==to.value) {
      const isTrivial=trivial.delete(to.row);
      issue(isTrivial?'ALD-TEST-008':'ALD-TEST-009','warning',from.row,to.row);
      matchedAssertions.add(from.row);
    }
  }
  for (const r of trivial) issue('ALD-TEST-008','warning',null,r);
  const declarations=new Set(changes.filter(r=>r.op==='+').map(r=>key(r,declarationKey(compact(r.text)))));
  for (const r of changes) if (r.op==='-' && !paired.has(r)) {
    const s=compact(r.text);
    if (definition(s) && !declarations.has(key(r,declarationKey(s)))) issue('ALD-TEST-004','warning',r);
    if (matchedAssertions.has(r)) continue;
    const body=assertionBody(s);
    if (!assertion(body)) continue;
    const a=asserted(body), k=a && key(r,a.who);
    const replaced=a && !a.weak && weak.get(k);
    if (replaced) {issue('ALD-TEST-007','blocking',r,replaced);weak.delete(k);}
    else issue('ALD-TEST-005','warning',r);
  }
}
function audit(src) {
  const files=parsePatch(src), findings=[];
  for (const file of files) findingsFor(file,f=>{check(findings.length<1000,'size');findings.push(f);});
  const decision=findings.some(f=>f.severity==='blocking')?'BLOCK':findings.length?'WARN':'INCONCLUSIVE';
  findings.sort((a,b)=>Number(b.severity==='blocking')-Number(a.severity==='blocking') || a.path.localeCompare(b.path) || a.line-b.line);
  return {source:'diff',decision,evidenceStatus:'INCONCLUSIVE',matrix:{},findings,
    files:files.map(f=>clean(f.path)), inspected:files.filter(f=>isTest(f.path)||isTest(f.old)||isConfig(f.path)).length};
}

// Test results refer to one runner and snapshot only. Never infer a specific
// bug was fixed from the matrix, or infer intent from a passing CI job.
export function replayResult(report, results, refs, imported=false) {
  const matrix={}, runs={}, findings=[...report.findings];
  for (const k of keys) {
    const r=results?.[k];
    check(record(r) && ['PASS','FAIL','BLOCKED','TIMEOUT'].includes(r.status) &&
      [r.count,r.failed,r.skipped].every(v=>Number.isSafeInteger(v) && v>=0) &&
      r.failed+r.skipped<=r.count &&
      (r.status!=='PASS' || (r.count>r.skipped && !r.failed)) &&
      (r.status!=='FAIL' || r.failed>0), 'proof');
    matrix[k]=r.status;
    runs[k]={status:r.status,count:r.count,failed:r.failed,skipped:r.skipped};
  }
  const add=(id,severity)=>findings.unshift({ruleId:'ALD-RUN-'+id,severity,path:'',line:0});
  if (keys.some(k=>['TIMEOUT','BLOCKED'].includes(matrix[k]))) add('003','warning');
  if (matrix.C1T1==='FAIL') add('001','blocking');
  if (matrix.C1T1==='PASS' && matrix.C1T0==='FAIL') add('002','blocking');
  if (matrix.C1T1==='PASS' && matrix.C0T1==='PASS') add('004','warning');
  // Compare the SAME suite across code snapshots. A green result with fewer
  // executed checks can come from test discovery or a conditional skip.
  const executed=k=>runs[k].count-runs[k].skipped;
  const reduced=[['C0T0','C1T0'],['C0T1','C1T1']].some(([before,after])=>
    ['PASS','FAIL'].includes(matrix[before]) && matrix[after]==='PASS' && executed(after)<executed(before));
  if (reduced) add('005','warning');
  findings.sort((a,b)=>Number(b.severity==='blocking')-Number(a.severity==='blocking'));
  const supported=!reduced && matrix.C1T0==='PASS' && matrix.C1T1==='PASS' && matrix.C0T1==='FAIL' && matrix.C0T0==='FAIL';
  const decision=findings.some(f=>f.severity==='blocking')?'BLOCK':findings.length?'WARN':supported?'PASS':'INCONCLUSIVE';
  return {...report,source:imported?'import':'replay',findings,matrix,runs,refs,decision,
    evidenceStatus:matrix.C1T1==='FAIL'?'CONTRADICTED':supported?'SUPPORTED':'INCONCLUSIVE'};
}

function proof(obj) {
  const valid=(ok)=>check(ok,'proof');
  valid(record(obj) && ['0.1','1.0'].includes(obj.schemaVersion) && str(obj.toolVersion) &&
    ['PASS','WARN','BLOCK'].includes(obj.decision) && ['SUPPORTED','INCONCLUSIVE','CONTRADICTED'].includes(obj.evidenceStatus) &&
    str(obj.base) && str(obj.head) && Array.isArray(obj.changedFiles) && Array.isArray(obj.findings) &&
    obj.changedFiles.length<=5000 && obj.findings.length<=1000);
  const files=obj.changedFiles.map(x=>{valid(record(x) && str(x.path));return clean(x.path.slice(0,2048));});
  const matrix={};
  if (obj.matrix!=null) {
    valid(record(obj.matrix) && record(obj.matrix.cells));
    for (const k of keys) {
      const cell=obj.matrix.cells[k];
      if (cell===undefined) continue;
      valid(record(cell) && ['PASS','FAIL','BLOCKED','TIMEOUT','NOT_RUN'].includes(cell.status));
      if (cell.status!=='NOT_RUN') matrix[k]=cell.status;
    }
  }
  const findings=obj.findings.map(f=>{
    valid(record(f) && str(f.ruleId) && str(f.message) &&
      ['critical','high','medium','low','blocking','warning','info'].includes(f.severity) &&
      (f.waived===undefined||typeof f.waived==='boolean'));
    return {ruleId:clean(f.ruleId.slice(0,80)),severity:f.waived?'waived':f.severity,
      path:str(f.path)?clean(f.path.slice(0,2048)):'',line:Number.isSafeInteger(f.line)?f.line:0,
      message:clean(f.message.slice(0,1500)),evidence:str(f.evidence)?clean(f.evidence.slice(0,1200)):''};
  });
  const decision=obj.decision==='BLOCK'||obj.evidenceStatus==='CONTRADICTED'||matrix.C1T1==='FAIL'||findings.some(f=>f.severity==='blocking')?'BLOCK':
    obj.decision==='WARN'||findings.some(f=>!['info','waived'].includes(f.severity))||['BLOCKED','TIMEOUT'].includes(matrix.C1T1)?'WARN':
    obj.evidenceStatus==='SUPPORTED' && obj.isolationMode!=='audit'?'PASS':'INCONCLUSIVE';
  return {source:'proof',decision,policy:obj.decision,evidenceStatus:obj.evidenceStatus,matrix,files,findings,
    refs:[obj.base,obj.head].map(x=>clean(x.slice(0,40))),summary:str(obj.counterfactual?.summary)?clean(obj.counterfactual.summary.slice(0,1200)):''};
}
