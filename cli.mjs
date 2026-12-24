#!/usr/bin/env node
import {readFileSync, writeFileSync,statSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {input,MAX,replayResult} from './audit.mjs';
import {example} from './cases.mjs';
import {wording,reason} from './labels.mjs';
import {changes,replay} from './replay.mjs';
import {render} from './build.mjs';
import {VERSION,shareMarkdown} from './share.mjs';

const help=`AI Lie Detector ${VERSION} | local code review

  ald demo [discount|fixed|shifted|pipeline]
  ald scan [--base REF] [--head REF | --staged]
  ald scan --file patch.diff           (or proof.json / replay.json)
  ald replay --trust-code [--runner node|python] [--base REF --head REF]

Options: --json  --html NEW_FILE  --bundle NEW_FILE (replay only)  --help
         --markdown NEW_FILE  (PR summary without code, paths or commit IDs)
Scan compares HEAD to tracked working changes unless two refs are supplied.
Replay compares HEAD~1 to HEAD by default. Trusted local commits only:
runs tests on your machine without sandboxing, dependencies or network controls.
Generated reports can contain source code. Existing files are never overwritten.
Exit: 0 no block (may be inconclusive), 1 blocked, 2 usage or input problem,
      3 review needed. Never interpret exit 0 as proof that a bug is fixed.`;

function main() {
  const {values:v,positionals:[command,arg,...extra]}=parseArgs({allowPositionals:true,options:{
    help:{type:'boolean',short:'h'},json:{type:'boolean'},html:{type:'string'},file:{type:'string'},
    staged:{type:'boolean'},base:{type:'string'},head:{type:'string'},'trust-code':{type:'boolean'},
    bundle:{type:'string'},runner:{type:'string'},markdown:{type:'string'}
  }});
  if (v.help||!command) return console.log(help);
  if (!['demo','scan','replay'].includes(command)||extra.length||(arg && command!=='demo')) throw Error(help);
  if (command!=='replay' && (v.runner||v.bundle||v['trust-code'])) throw Error('Use replay for runner, trust-code and bundle.');
  if (command==='demo' && (v.file||v.staged||v.head||v.base)) throw Error(help);
  if ((v.file && (v.staged||v.head||v.base))||(v.staged && v.head)) throw Error('Choose one input range.');
  let report,raw=null;
  if (command==='demo') {
    if (arg && !['pipeline','discount','fixed','shifted'].includes(arg)) throw Error(help);
    report=example(arg);
  } else if (command==='replay') {
    if (!v['trust-code']) throw Error('Replay runs unsandboxed code. Use --trust-code only for commits you trust.');
    if (v.file||v.staged||!['node','python'].includes(v.runner??'node')) throw Error(help);
    const {raw:diff,refs}=changes(v.base??'HEAD~1',v.head??'HEAD',false);
    const audit=input(diff);
    const runs=replay(refs,v.runner??'node');
    report=replayResult(audit,runs,refs);
    raw=JSON.stringify({format:'ald/replay-1',refs,runs,diff});
    if (Buffer.byteLength(raw)>MAX && (v.html||v.bundle)) throw Error('Replay bundle exceeds 2 MiB. Narrow the range.');
    if(v.bundle) writeFileSync(v.bundle,raw,{flag:'wx'});
  } else {
    if (v.file) {
      if (statSync(v.file).size>MAX) throw Error('size');
      raw=readFileSync(v.file,'utf8');
    } else raw=changes(v.base??'HEAD',v.head,v.staged).raw;
    report=input(raw);
  }
  if (v.html) writeFileSync(v.html,render(raw,arg,command==='replay'),{flag:'wx'});
  if (v.markdown) writeFileSync(v.markdown,shareMarkdown(report),{flag:'wx'});
  if (v.json) console.log(JSON.stringify(report,null,2));
  else {
    console.log(`AI Lie Detector  /  ${report.example?'demo':report.source}\n${report.decision}   Evidence: ${report.evidenceStatus}   Files: ${report.files.length}`);
    for (const f of report.findings) console.log(`[${f.severity}] ${f.ruleId} ${wording(f)[0]}  ${f.path}${f.line?':'+f.line:''}`);
    if (Object.keys(report.matrix).length) console.log('Matrix (C0 old code, T0 old tests):',report.matrix);
    else console.log('No matrix results. Static analysis cannot establish whether tests passed.');
    if(report.source==='proof'||report.source==='import') console.log('Imported evidence; origin not authenticated.');
  }
  process.exitCode=report.decision==='BLOCK'?1:report.decision==='WARN'?3:0;
}
try { main(); } catch(e) { console.error('AI Lie Detector:',reason(e)); process.exitCode=2; }
