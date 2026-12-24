// No checkout or execution of a candidate's code. Read only Git objects.
import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {shareMarkdown} from './share.mjs';
import {changes} from './replay.mjs';
import {input} from './audit.mjs';
import {reason,wording} from './labels.mjs';

function git(...args) {
  return execFileSync('git',args,{encoding:'utf8',timeout:15000,windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
}
function id(ref) {
  if(!ref) throw Error('Specify both base and head commits.');
  return git('rev-parse','--verify','--end-of-options',ref+'^{commit}');
}
try {
  const head=id(process.env.INPUT_HEAD);
  const base=git('merge-base',id(process.env.INPUT_BASE),head);
  if(!base) throw Error('Missing merge base. Fetch complete history.');
  const report=input(changes(base,head,false).raw);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,shareMarkdown(report));
  console.log('AI Lie Detector | Static check | '+report.decision);
  for (const f of report.findings) {
    const file=f.path.replaceAll('%','%25').replaceAll(':','%3A').replaceAll(',','%2C');
    const level=f.severity==='blocking'?'error':'warning';
    const at=f.side==='head'?'file='+file+',line='+f.line+',':'';
    console.log('::'+level+' '+at+'title='+f.ruleId+'::'+wording(f)[0]+(f.side==='base'?' (base file '+file+', line '+f.line+')':''));
  }
  if(report.decision==='BLOCK') process.exitCode=1;
  else if(report.decision==='WARN' && process.env['INPUT_FAIL-ON-REVIEW']==='true') process.exitCode=3;
} catch(e) {
  const msg=e.status!==undefined?'Check the refs and fetch full Git history.':reason(e);
  console.error('AI Lie Detector: '+msg.replace(/[\r\n]/g,' '));
  process.exitCode=2;
}
