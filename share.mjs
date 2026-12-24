import {rules} from './labels.mjs';

export const VERSION='0.2.0';

// Assemble a new document from fixed vocabulary and aggregate counts. Never
// interpolate an input string (paths, commit IDs, unknown rule IDs or prose).
export function shareMarkdown(report,zh=false) {
  const localize=(cn,en)=>zh?cn:en;
  const oneOf=(v,allowed,fallback)=>allowed.includes(v)?v:fallback;
  const decision=oneOf(report.decision,['PASS','BLOCK','WARN','INCONCLUSIVE'],'INCONCLUSIVE');
  const status=oneOf(report.evidenceStatus,['SUPPORTED','CONTRADICTED','INCONCLUSIVE'],'INCONCLUSIVE');
  const source=report.example?localize('内置演示，非项目检测结果','Built-in demo, not a project scan'):
    report.source==='diff'?localize('静态检查，未运行测试','Static scan, no tests executed'):
    report.source==='replay'?localize('本地交叉测试','Local test replay'):
    localize('导入记录，来源未经验证','Imported results, origin unverified');
  const parts=['## AI Lie Detector · '+decision,'',
    '**'+source+'** · '+localize('证据','Evidence')+' '+status,'',
    localize('变更文件数','Changed files')+' **'+report.files.length+'** · '+
    localize('发现数','Findings')+' **'+report.findings.length+'**',''];
  const groups=new Map();
  for (const f of report.findings) {
    const id=f.ruleId.replace(/^(?:ALD|N0)-/,'');
    const label=rules.get(id)?.[+zh]||localize('其他规则','Other rule');
    const severity=oneOf(f.severity,['critical','high','medium','low','blocking','warning','info','waived'],'other');
    const row='| '+severity+' | '+label+' | ';
    groups.set(row,(groups.get(row)||0)+1);
  }
  if(groups.size) parts.push(localize('| 级别 | 发现 | 数量 |','| Severity | Finding | Count |'),
    '| --- | --- | ---: |',...[...groups].map(([row,n])=>row+n+' |'),'');
  if(Object.keys(report.matrix).length) {
    const cell=k=>oneOf(report.matrix[k],['PASS','FAIL','BLOCKED','TIMEOUT'],'—');
    parts.push(localize('| 代码 | 旧测试 | 新测试 |','| Code | Original tests | New tests |'),
      '| --- | --- | --- |',
      '| '+localize('旧版','Original')+' | '+cell('C0T0')+' | '+cell('C0T1')+' |',
      '| '+localize('新版','Candidate')+' | '+cell('C1T0')+' | '+cell('C1T1')+' |','');
  }
  parts.push(localize('仅供复核。摘要省略了路径、代码、提交标识和输入文件中的自由文本。',
    'For review only. Paths, code, commit IDs and input text are omitted.')+' · v'+VERSION,'');
  return parts.join('\n');
}
