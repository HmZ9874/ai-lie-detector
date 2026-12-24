import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {keys,MAX,isTest} from './audit.mjs';

const SIZE=32*1024*1024;
function git(args, options={}) {
  const r=spawnSync('git',['-c','core.quotePath=false','-c','core.fsmonitor=false','--no-pager',...args],
    {maxBuffer:SIZE+1024*1024,windowsHide:true,timeout:30000,...options});
  if (r.error || r.status!==0) throw Error(r.error?.message||r.stderr.toString().trim()||'git failed');
  return r.stdout;
}
const commit=ref=>git(['rev-parse','--verify','--end-of-options',ref+'^{commit}']).toString().trim();
export function changes(base,head,staged) {
  const refs=[commit(base)];
  if (head) refs.push(commit(head));
  const raw=git(['diff','--no-ext-diff','--no-textconv','--no-color','--no-renames','--src-prefix=a/','--dst-prefix=b/',
    '--unified=3',...(staged?['--cached']:[]),...refs,'--'],{maxBuffer:MAX+1}).toString('utf8');
  if (!raw) throw Error('No tracked changes in this range. New files need git add first.');
  return {raw,refs};
}

// Materialize regular Git blobs, never symlinks, hooks, gitlinks or filters.
// This limits accidental workspace changes. The test process is NOT sandboxed.
function snapshot(ref) {
  const index=git(['ls-tree','-rz','--full-tree',ref]).toString().split('\0').filter(Boolean);
  if (index.length>3000) throw Error('Replay is limited to 3000 files per commit.');
  const paths=new Set(),items=index.map(row=>{
    const match=/^100(?:644|755) blob ([a-f0-9]+)\t(.+)$/.exec(row);
    if (!match) throw Error('Replay needs regular text or binary files, no symlinks or submodules.');
    const [,hash,p]=match, id=p.normalize('NFC').toLowerCase();
    if (paths.has(id) || /[\\:\0-\x1f\uFFFD]/.test(p) || p.split('/').some(x=>!x || /[. ]$/.test(x) || /^\.git$|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(x)))
      throw Error('Unsupported or ambiguous snapshot path.');
    paths.add(id);
    return {p,hash,test:isTest(p)||/(?:^|\/)(?:tests?|__tests__|spec)\//.test(p)};
  });
  if (!items.length) throw Error('Cannot replay an empty commit.');
  const out=git(['cat-file','--batch'],{input:items.map(i=>i.hash+'\n').join('')});
  let offset=0,total=0;
  return items.map(item=>{
    const end=out.indexOf(10,offset), [oid,type,bytes]=out.toString('ascii',offset,end).split(' ');
    const size=Number(bytes);
    total+=size;
    if (oid!==item.hash||type!=='blob'||!Number.isSafeInteger(size)||size<0||total>SIZE||end+size+1>=out.length)
      throw Error('Snapshot exceeds the 32 MiB limit or is incomplete.');
    const data=out.subarray(end+1,end+1+size);
    offset=end+size+2;
    return {...item,data};
  });
}

function run(dir,runner) {
  const node=runner==='node', exe=node?process.execPath:(process.platform==='win32'?'python':'python3');
  const args=node?['--test','--test-reporter=tap']:['-B','-m','unittest','discover','-s','tests'];
  const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>/^(path|temp|tmp|tmpdir|systemroot|windir|comspec|pathext|lang)$/i.test(name)));
  const r=spawnSync(exe,args,{cwd:dir,env,windowsHide:true,timeout:20000,maxBuffer:1024*1024,encoding:'utf8'});
  const log=node?(r.stdout||''):(r.stderr||'');
  return runnerResult(node,log,r);
}

export function runnerResult(node,log,r) {
  // Parse the runner's final summary. unittest includes expected failures in
  // the total, but those outcomes cannot support a repair.
  const lines=log.trimEnd().split(/\r?\n/);
  const end=lines.at(-1)||'';
  const tail=node?lines.slice(-10).join('\n'):end;
  const num=re=>Number(re.exec(tail)?.[1]||0);
  const count=node?num(/^# tests (\d+)$/m):Number(/^Ran (\d+) tests? in /.exec(lines.at(-3)||'')?.[1]||0);
  const skipped=node?num(/^# skipped (\d+)$/m)+num(/^# todo (\d+)$/m):num(/skipped=(\d+)/)+num(/expected failures=(\d+)/);
  const failed=node?num(/^# fail (\d+)$/m):num(/(?:\(|, )failures=(\d+)/)+num(/errors=(\d+)/);
  const unavailable=/ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|ERR_UNKNOWN_FILE_EXTENSION|ModuleNotFoundError|Cannot find (?:module|package)|Failed to import test module/.test(log);
  const complete=node?/^# tests \d+\n# suites \d+\n# pass \d+\n# fail \d+\n# cancelled 0\n# skipped \d+\n# todo \d+$/m.test(tail)
    && num(/^# pass (\d+)$/m)+skipped+failed===count:
    /^(?:OK|FAILED)(?: \(.*\))?$/.test(end) && !num(/unexpected successes=(\d+)/);
  const timeout=r.error?.code==='ETIMEDOUT';
  if(timeout||r.error||r.signal||!complete||unavailable||
    ![count,failed,skipped].every(Number.isSafeInteger)||failed+skipped>count||
    (r.status===0)!==(failed===0)){
    return {status:timeout?'TIMEOUT':'BLOCKED',count:0,failed:0,skipped:0};
  }
  const status=count<=skipped?'BLOCKED':failed?'FAIL':'PASS';
  return {status,count,failed,skipped};
}
export function replay(refs,runner) {
  const snapshots=refs.map(snapshot),runs={};
  for (const k of keys) {
    const files=[...snapshots[Number(k[1])].filter(f=>!f.test),...snapshots[Number(k[3])].filter(f=>f.test)];
    const dir=mkdtempSync(join(tmpdir(),'ald-'));
    try {
      for (const f of files) {
        const dest=join(dir,f.p);
        mkdirSync(dirname(dest),{recursive:true});
        writeFileSync(dest,f.data,{flag:'wx'});
      }
      runs[k]=run(dir,runner);
    } finally {rmSync(dir,{recursive:true,force:true,maxRetries:3});}
  }
  return runs;
}
