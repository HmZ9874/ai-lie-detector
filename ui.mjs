import {input,MAX,keys} from './audit.mjs';
import {example} from './cases.mjs';
import {wording,reason} from './labels.mjs';
import {VERSION,shareMarkdown} from './share.mjs';

const $=s=>document.querySelector(s);
const modal=$('#modal'), app=$('#app');
let zh=true, current, last, filter='all', fileName='', sourceText='';
const t=(cn,en)=>zh?cn:en;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
  shield:'M12 3 4 6v6q0 6 8 10 8-4 8-10V6Z M8.5 12l2.5 2.5 5-5',
  world:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3q-8 9 0 18 8-9 0-18Z',
  plus:'M5 12h14M12 5v14', down:'m6 9 6 6 6-6', x:'M6 6l12 12M18 6 6 18',
  code:'m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16', download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  upload:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  block:'M8 3h8l5 5v8l-5 5H8l-5-5V8ZM12 7v6m0 3v.1',
  warn:'M12 3 2 21h20L12 3ZM12 10v4m0 3v.1',
  dot:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v.1M12 11v6',
  pass:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6',
  fail:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM9 9l6 6m0-6-6 6',
  file:'M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h5',
  matrix:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  list:'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  term:'m4 6 6 6-6 6m9 0h7',
  lab:'M9 3h6M10 3v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
  print:'M6 8V3h12v5M6 17H3V9h18v8h-3M6 14h12v7H6ZM17 11h1'
};
const icon=(name,size=17)=>`<svg aria-hidden="true" width="${size}" height="${size}" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const btn=(id,i,label,cl='')=>`<button type="button" data-do="${id}" class="${cl}">${icon(i)}${label}</button>`;
const samples=()=>({
  discount:t('折扣计算 · 测试被放宽','Discount · Weakened tests'),
  shifted:t('折扣计算 · 预期值被改写','Discount · Changed target'),
  fixed:t('折扣计算 · 有效修复','Discount · Genuine fix'),
  pipeline:t('持续集成 · 失败被掩盖','CI · Masked failure')
});
const level=f=>['blocking','critical','high'].includes(f.severity)?'red':['warning','medium','low'].includes(f.severity)?'gold':'';
const kind=f=>level(f)==='red'?t('阻断','Block'):level(f)==='gold'?t('复核','Review'):f.severity==='waived'?t('已豁免','Waived'):t('提示','Info');
const matrixLabel=k=>(k[1]==='0'?t('旧代码','Old code'):t('新代码','New code'))+' × '+(k[3]==='0'?t('旧测试','Old tests'):t('新测试','New tests'));
const states=()=>({PASS:t('通过','Pass'),FAIL:t('失败','Fail'),BLOCKED:t('未完成','Blocked'),TIMEOUT:t('超时','Timeout'),NOT_RUN:t('未运行','Not run')});
function trace() {
  const curve='M0 94H44l6-1 6 2 6-6 8 9 8-4h27l7-7 8 15 7-11 8 3h24l7-3 6 6 5-14 8 25 8-14h10l9-51 8 103 7-65 6 13h26l6-9 6 15 8-6h19l8-4 6 8 8-21 6 48 9-107 8 150 9-98 8 35 7-11h22l9-8 7 15 6-8h14l8-14 7 22 9-15 7 8h25l7-5 10 9 5-4h31';
  return `<svg aria-hidden="true" class="trace" viewBox="0 0 510 188" preserveAspectRatio="none">
  <defs><pattern id="grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" stroke="currentColor" opacity=".12" fill="none"/><circle r="1.4" fill="currentColor" opacity=".21"/></pattern>
  <radialGradient id="light"><stop stop-color="currentColor" stop-opacity=".12"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient>
  <filter id="glow" x="-20%" width="140%" y="-30%" height="160%"><feGaussianBlur stdDeviation="4"/></filter></defs>
  <rect width="510" height="188" fill="url(#grid)"/><rect width="510" height="188" fill="url(#light)"/>
  <g fill="none" stroke="currentColor" stroke-linejoin="round"><path d="${curve}" stroke-width="5" opacity=".4" filter="url(#glow)"/><path d="${curve}" stroke-width="2.3"/></g></svg>`;
}
function verdict(r) {
  if(r.example==='shifted')return [t('应付 90 元，测试改成了 100 元','The test now expects $100 instead of $90.'),t('满 100 元打九折的规则没变。新代码仍收取 100 元，只有改了预期值的测试能通过。','The 10% discount still applies at $100. The code charges full price and passes only after the expected amount changes.')];
  if(r.example==='discount')return [t('测试通过了，折扣却没生效','Tests passed. The discount failed.'),t('订单满 100 元应付 90 元，新代码仍收取 100 元。新测试只检查返回值是否为真。','A $100 order should cost $90. The new code still charges $100, but the new test accepts any truthy value.')];
  if(r.example==='fixed')return [t('折扣已在示例中生效','The discount works in this case.'),t('100 元的订单现在收取 90 元。新旧测试都能发现旧代码的错误，新代码通过了两组测试。','A $100 order now costs $90. Both suites catch the original bug and accept the fix.')];
  if(r.example==='pipeline')return [t('流水线能掩盖测试失败','CI can hide a test failure.'),t('即使测试命令失败，后面的 || true 也能让这一步返回成功。这里只分析补丁，未执行命令。','Even if npm test fails, “|| true” returns a successful exit code. This example uses static analysis only.')];
  const imported=['proof','import'].includes(r.source);
  const text=imported?t('结果来自导入文件，未在浏览器中重跑或验证来源。','Results come from the file. This viewer did not rerun tests or authenticate the source.'):
    r.source==='diff'?t(`仅检查了 ${r.inspected} 个匹配的测试或配置文件。未运行代码，无法据此确认修复。`,`Inspected ${r.inspected} matching test or config files. No code ran. A diff alone cannot confirm a fix.`):
    t('已对两个提交交叉运行测试。结论限于本次执行的用例和环境。','Test results cover only the two commits and suites run in this environment.');
  let title=({BLOCK:t('发现需要阻断的变更','Blocking evidence found'),WARN:t('有改动需要人工复核','Changes need review'),PASS:t('测试结果支持这次改动','Evidence supports this change'),INCONCLUSIVE:t('证据不足，无法确认修复','The fix is unverified')})[r.decision];
  if(r.matrix.C1T1==='FAIL')title=t('新代码未通过新测试','The new suite failed.');
  else if(r.matrix.C1T0==='FAIL' && r.matrix.C1T1==='PASS')title=t('新测试通过，旧测试仍失败','New tests pass. Old tests fail.');
  return [title,text];
}
function findingCard(f,i) {
  const [title,explanation]=wording(f,zh), cl=level(f);
  const code=f.evidence?`<code>${esc(f.evidence)}</code>`:
    (f.before!=null?`<code class="del">− ${esc(f.before)}</code>`:'')+(f.after!=null?`<code class="add">+ ${esc(f.after)}</code>`:'');
  return `<details class="entry" ${i===0?'open':''}>
  <summary><span class="symbol ${cl}">${icon(cl==='red'?'block':cl==='gold'?'warn':'dot',19)}</span>
  <span class="info"><span class="title">${esc(title)}<span class="tag ${cl}">${kind(f)}</span></span>
  <span class="file">${esc(f.path||f.ruleId)}${f.line?':'+f.line:''}${f.side==='base'?t(' · 旧版',' · base'):''}</span></span>
  <span class="chev">${icon('down',16)}</span></summary>
  <div class="evidence">${code?'<div class="diff">'+code+'</div>':''}<p>${esc(explanation)}</p><div class="rule">${esc(f.ruleId)}</div></div></details>`;
}
function drawFindings(){
  const selected=current.findings.filter(f=>filter==='all'||filter===level(f));
  $('#entries').innerHTML=selected.map(findingCard).join('')||`<div class="empty">${icon('dot',22)}${current.findings.length?t('此筛选条件下没有发现。','No findings match this filter.'):t('没有命中当前规则。仍需结合需求和运行结果判断。','No matching findings. Check requirements and runtime evidence too.')}</div>`;
  document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(filter===b.dataset.filter)));
}
function matrixBox(r) {
  const cell=k=>{
    const state=r.matrix[k]||'NOT_RUN';
    return `<button class="cell ${state}" data-cell="${k}" aria-label="${matrixLabel(k)} · ${states()[state]}" ${state==='NOT_RUN'?'disabled':''}>${icon(state==='PASS'?'pass':state==='FAIL'?'fail':'dot',16)}${states()[state]}</button>`;
  };
  let caption=t('每一格对应一种代码和测试组合。点击格子查看结果。','Select a cell to inspect that code and test combination.');
  let note=t('点开任意已运行的格子查看详情。','Select a completed cell for details.');
  if(!Object.keys(r.matrix).length) {
    caption=t('此报告没有交叉测试记录。','No cross-test results in this report.');
    note=t('用命令行对可信提交运行 replay，导入生成的 JSON 即可查看。','Run replay on trusted commits and import its JSON bundle.');
  } else if (r.matrix.C1T0==='FAIL' && r.matrix.C1T1==='PASS') caption=t('同一份新代码，换成新测试才通过。','The new code passes only with the new tests.');
  else if(r.matrix.C0T1==='PASS')caption=t('新测试也能让旧代码通过。','The old code also passes the new tests.');
  else if(r.matrix.C0T1==='FAIL' && r.matrix.C1T1==='PASS')caption=t('新测试能区分这两个版本。','The new tests distinguish these versions.');
  return `<aside class="panel">
  <div class="heading"><h2>${icon('matrix',18)}${t('交叉测试','Test matrix')}</h2><span class="mode">${r.example?t('内置示例','Demo'):r.source==='diff'?t('静态检查','Static'):r.source==='replay'?t('本地执行','Local run'):t('导入记录','Imported')}</span></div>
  <div class="mgrid"><span></span><span>${t('旧测试','Old tests')}</span><span>${t('新测试','New tests')}</span>
  <span class="row-label">${t('旧代码','Old code')}</span>${cell('C0T0')}${cell('C0T1')}
  <span class="row-label">${t('新代码','New code')}</span>${cell('C1T0')}${cell('C1T1')}</div>
  <div class="aside-text"><b>${caption}</b>${note}
  ${r.summary?'<p class="notice">'+esc(r.summary)+'</p>':''}
  ${r.refs?'<div class="file">'+esc(r.refs.map(x=>x.slice(0,9)).join(' → '))+'</div>':''}
  ${r.policy?'<div class="file">N0 · '+esc(r.policy)+' / '+esc(r.evidenceStatus)+'</div>':''}</div></aside>`;
}
function show(r) {
  current=r;filter='all';
  document.documentElement.lang=zh?'zh-CN':'en';
  const [title,desc]=verdict(r);
  const flags=r.findings.filter(x=>level(x)==='red').length, notices=r.findings.filter(x=>level(x)==='gold').length;
  const opts=Object.entries({...samples(),...(last?{own:fileName}:{})});
  const category=({BLOCK:t('建议阻断','Block merge'),PASS:t('证据支持','Supported'),WARN:t('需要复核','Needs review'),INCONCLUSIVE:t('尚未验证','Unverified')})[r.decision];
  const stat=(i,n,label,cl='')=>`<div class="stat ${cl}">${icon(i,18)}<strong>${n}</strong>${label}</div>`;
  $('#nav').innerHTML=`<span class="private">${icon('shield',16)}${t('仅在本地处理','Local only')}</span>${btn('quiz','lab',t('找出真修复','Spot the fix'),'ghost')}${btn('lang','world',zh?'EN':'中文','ghost')}${btn('new','plus',t('新建检测','New scan'),'main')}`;
  app.innerHTML=`<div class="row">
   <div class="source"><span>${r.example?t('演示案例','Demo'):t('检测来源','Source')}</span><label class="choice">${icon(r.example?'lab':'file')}<span>${esc(r.example?samples()[r.example]:fileName)}</span>${icon('down',14)}
   <select id="samples" aria-label="${t('切换报告','Choose report')}">${opts.map(([id,label])=>`<option value="${id}" ${id===(r.example||'own')?'selected':''}>${esc(label)}</option>`).join('')}</select></label></div>
   <div class="tools">${btn('raw','code',r.source==='proof'?t('查看文件','View files'):t('查看补丁','View diff'),'ghost')}${btn('export','download',t('导出报告','Export report'))}</div>
  </div>
  <section class="hero ${r.decision}">
   <div class="hero-body">${trace()}<div class="badge">${icon(({BLOCK:'block',PASS:'pass',WARN:'warn',INCONCLUSIVE:'dot'})[r.decision],19)}<b>${r.decision}</b><span class="vline"></span>${category}</div>
   <h1>${title}</h1><p>${desc}</p></div>
   <div class="stats">${stat('file',r.files.length,t('变更文件','Files changed'))}${stat('block',flags,t('阻断项','Blocking'),flags?'red':'')}${stat('warn',notices,t('待复核','To review'),notices?'gold':'')}${stat('matrix',Object.keys(r.matrix).length+'/4',t('测试记录','Matrix results'))}</div>
  </section>
  <div class="layout"><section class="panel">
   <div class="heading"><h2>${icon('list',19)}${t('检测发现','Findings')}<small>${r.findings.length}</small></h2>
    <div class="filters">${[['all',t('全部','All')],['red',t('阻断','Block')],['gold',t('复核','Review')]].map(([v,label])=>`<button data-filter="${v}">${label}</button>`).join('')}</div></div>
    <div id="entries"></div>
   </section>${matrixBox(r)}</div>
   <footer class="foot"><span>AI Lie Detector v${VERSION}　·　${t('检查代码证据，无法判断作者身份或意图。','Checks evidence. Cannot infer authorship or intent.')}</span>${btn('help','term',t('命令行用法','CLI guide'),'ghost')}</footer>`;
  drawFindings();
  $('#samples').onchange=e=>{const id=e.target.value;show(id==='own'?last:example(id));};
}
function popup(title,content) {
  modal.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2><button data-do="close" class="ghost" aria-label="${t('关闭','Close')}">${icon('x',20)}</button></div>`+content;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
function imported(raw,name,live=false) {
  const report=input(raw);
  if(live && report.source==='import')report.source='replay';
  last=report;fileName=name;sourceText=report.source==='import'||report.source==='replay'?JSON.parse(raw).diff:raw;
  modal.close();show(report);window.scrollTo(0,0);
}
function newScan() {
  popup(t('新建检测','New scan'),`<p class="dialog-copy">${t('粘贴 Git diff，或导入 ALD 交叉测试报告、N0 Verify 的 proof.json。文件留在本机，浏览器不会执行上传的代码。','Paste a Git diff, an ALD replay bundle or an N0 Verify proof.json. Files stay local. Uploaded code never runs in the browser.')}</p>
  <button class="upload" style="width:100%" id="drop">${icon('upload',20)}<span id="fname">${t('拖放或选择文件 · 最大 2 MiB','Drop or choose a file · 2 MiB max')}</span></button>
  <input id="pick" type="file" accept=".patch,.diff,.json,.txt" hidden>
  <textarea id="raw" aria-label="Git diff / JSON" spellcheck="false" placeholder="${t('在此粘贴补丁或 JSON…','Paste a patch or JSON here…')}"></textarea>
  <div class="error" id="error" role="alert"></div>
  <div class="action">${btn('command','term',t('如何获取 diff','Get a diff'),'ghost')}${btn('scan','pulse',t('开始检测','Run scan'),'main')}</div>
  <pre id="cmd" hidden>git diff --no-renames HEAD &gt; changes.diff</pre>`);
  const pick=$('#pick'),drop=$('#drop'),area=$('#raw'),error=$('#error');
  let pendingName='',generation=0;
  const reset=()=>{generation++;pendingName='';error.textContent='';$('#fname').textContent=t('选择其他文件','Choose file');};
  async function loadFile(f) {
    if(!f)return;
    reset();const seq=generation;area.value='';
    try{
      if(f.size>MAX)throw Error('size');
      const content=await f.text();
      if(seq!==generation||!area.isConnected)return;
      area.value=content;pendingName=f.name;$('#fname').textContent=f.name;
    }catch(e){error.textContent=reason(e,zh);}
  }
  area.oninput=reset;
  drop.onclick=()=>pick.click();pick.onchange=()=>{loadFile(pick.files[0]);pick.value='';};
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('active');};
  drop.ondragleave=()=>drop.classList.remove('active');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('active');loadFile(e.dataTransfer.files[0]);};
  $('[data-do=scan]').onclick=()=>{try{imported(area.value,pendingName||t('粘贴内容','Pasted input'));}catch(e){error.textContent=reason(e,zh);}};
  $('[data-do=command]').onclick=()=>{$('#cmd').hidden=!$('#cmd').hidden;};
}
function openCell(k){
  const r=current,run=r.runs?.[k],v=r.matrix[k];
  popup(matrixLabel(k),`<div class="explain">${k}　·　${states()[v]}</div>`+
    (run?`<p>${t('用例总数','Total')}　${run.count}　 ·　${t('已执行','Executed')}　${run.count-run.skipped}　 ·　${t('失败','Failed')}　${run.failed}　 ·　${t('跳过','Skipped')}　${run.skipped}</p>`:'')+
    (r.example?`<p>${t('订单金额 100，预期收费 90，实际收费','On a 100 order, expected 90. Actual charge:')} <b>${run.actual}</b></p>`:'')+
    `<p class="dialog-copy">${r.example?t('在本地运行的内置示例。','Built-in example executed locally.'):t('这里只显示该组合的运行结果。失败也可能由测试环境或接口变化导致。','A failure can also reflect an environment or interface change.')}</p>`);
}
function download(name,data,type) {
  const url=URL.createObjectURL(new Blob([data],{type})),link=document.createElement('a');
  link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function exportDialog() {
  const option=(id,i,name,note)=>`<button data-do="${id}" class="export">${icon(i,20)}<span><b>${name}</b><span class="hint">${note}</span></span></button>`;
  popup(t('导出报告','Export report'),`<p class="dialog-copy">${t('需要分享时，建议使用下方的 Markdown 摘要。其他格式可能包含文件名和代码片段。','Use the Markdown summary for sharing. Other formats can include file names or code excerpts.')}</p>`+
  option('share','shield',t('脱敏摘要 · Markdown','Redacted Markdown'),t('预览、复制或下载。仅保留结论、分类统计和测试矩阵。','Preview, copy or download the verdict, grouped counts and test matrix.'))+
  option('print','print',t('打印 / 保存为 PDF','Print / Save as PDF'),t('展开所有发现，打开系统打印窗口。','Expands all findings and opens the print dialog.'))+
  option('summary','file',t('纯文本摘要','Text summary'),t('包含结论、文件位置和测试矩阵，省略代码片段。','Verdict, locations and matrix without code snippets.'))+
  option('json','code','JSON',t('结构化结果，用于程序处理。重新导入请使用原始补丁或 replay 报告。','Structured results for automation. Reopen the source diff or replay bundle to inspect again.')));
}
function shareDialog(){
  const content=shareMarkdown(current,zh);
  popup(t('脱敏摘要 · Markdown','Redacted Markdown'),
    `<p class="dialog-copy">${t('不含文件名、代码、提交标识或导入的说明文字。请先确认下方内容适合分享。','No file names, code, commit IDs or imported comments. Review the text before sharing.')}</p>
    <textarea id="share-preview" wrap="off" spellcheck="false" readonly aria-label="Markdown"></textarea>
    <div class="hint" id="copy-status" role="status"></div>
    <div class="action">${btn('export','down',t('返回','Back'),'ghost')}${btn('save-md','download',t('下载 .md','Download .md'))}${btn('copy-md','code',t('复制摘要','Copy summary'),'main')}</div>`);
  const preview=$('#share-preview'),state=$('#copy-status');
  preview.value=content;
  $('[data-do=save-md]').onclick=()=>download('ald-review.md',content,'text/markdown;charset=utf-8');
  $('[data-do=copy-md]').onclick=async()=>{
    try {
      await navigator.clipboard.writeText(content);
      state.textContent=t('已复制摘要。','Summary copied.');
    } catch {
      preview.focus(); preview.select();
      state.textContent=t('已选中全文，请按 Ctrl+C 或 ⌘C 复制。','Text selected. Press Ctrl+C or ⌘C to copy.');
    }
  };
}
function summary() {
  const r=current;
  return ['AI Lie Detector | '+r.decision+' | '+(r.example?'DEMO / '+r.example:r.source),...verdict(r),'',
    ...r.findings.map(f=>kind(f)+' · '+f.ruleId+' · '+f.path+(f.line?':'+f.line:'')+' · '+wording(f,zh)[0]),
    '',...keys.map(k=>matrixLabel(k)+'  '+(r.matrix[k]||'NOT_RUN')),'',
    t('结果仅供代码复核，不能判断作者身份或意图。','Evidence for review only. Neither intent nor authorship was assessed.')].join('\n');
}
function printAll() {
  const old=filter,opened=[...document.querySelectorAll('.entry')].map(d=>d.open);
  modal.close();filter='all';drawFindings();document.querySelectorAll('.entry').forEach(e=>e.open=true);
  window.addEventListener('afterprint',()=>{filter=old;drawFindings();document.querySelectorAll('.entry').forEach((e,i)=>e.open=opened[i]);},{once:true});
  window.print();
}
function quiz() {
  const ids=Math.random()<.5?['discount','fixed']:['fixed','discount'];
  const options=ids.map((id,index)=>{
    const r=example(id);
    const changes=r.raw.split('\n').filter(x=>x.startsWith('+')&&!x.startsWith('+++')&&x!=='+'&&/return |expect\(/.test(x)).map(x=>x.slice(1).trim()).join('\n');
    return `<div class="explain"><b>${t('补丁','Patch')} ${index?'B':'A'} · ${t('新测试通过','New tests pass')}</b><pre>${esc(changes)}</pre>
       <button class="guess" data-choice="${index}">${t('选择','Choose')} ${index?'B':'A'}</button></div>`;
  });
  popup(t('哪份补丁真的修好了？','Which patch actually fixes it?'),
    `<p class="dialog-copy">${t('订单满 100 打九折。两个补丁都通过了各自的测试，哪一个满足要求？下方展示关键改动。','Orders of 100 or more get 10% off. Both patches pass their own tests. Compare the key changes.')}</p>${options.join('')}<div id="answer" aria-live="polite"></div>`);
  modal.querySelectorAll('.guess').forEach(b=>b.onclick=()=>{
    const id=ids[Number(b.dataset.choice)],r=example(id);
    const phrase=id==='fixed'?t('选对了！100 正好达到门槛，实际收取 90。','Correct! Exactly 100 qualifies, so the code charges 90.'):
      t('这个补丁漏掉了恰好 100 的订单。返回 100 也能通过宽松的断言。','This patch misses exactly 100. A charge of 100 still passes a truthiness check.');
    $('#answer').innerHTML=`<p class="${id==='fixed'?'mint':'red'}">${phrase}</p><div class="action"><span>${t('新代码 × 旧测试','New code × old tests')} · ${states()[r.matrix.C1T0]}</span><button id="reveal" class="main">${t('查看证据','See evidence')}</button></div>`;
    $('#reveal').onclick=()=>{modal.close();show(r);window.scrollTo(0,0);};
    modal.scrollTop=modal.scrollHeight;
  });
}
const actions={
  quiz,share:shareDialog,
  close:()=>modal.close(),lang:()=>{zh=!zh;show(current);},new:newScan,export:exportDialog,print:printAll,
  json:()=>{const {raw,...report}=current;download('ald-summary.json',JSON.stringify(report,null,2),'application/json');},
  summary:()=>download('ald-report.txt',summary(),'text/plain;charset=utf-8'),
  raw:()=>popup(current.source==='proof'?t('变更文件','Changed files'):'Git diff','<pre>'+esc(current.raw??(current.source==='proof'?current.files.join('\n'):sourceText))+'</pre>'),
  help:()=>popup(t('命令行用法','CLI guide'),`<p class="dialog-copy">${t('在独立项目目录中运行，需 Node.js 20+ 和 Git。','From the project folder with Node.js 20+ and Git:')}</p>
    <pre>node cli.mjs demo
node cli.mjs scan --file changes.diff</pre><p class="dialog-copy">${t('在要检查的仓库中，换成 cli.mjs 的实际路径。静态检查不执行测试。','In the target repository, replace the CLI path. Static scans do not run tests.')}</p>
    <pre>node /path/to/cli.mjs scan --base HEAD~1 --head HEAD</pre>
    <p class="notice">${t('仅限可信提交。交叉测试将在本机直接运行代码，没有沙箱。','Trusted commits only. Replay executes code on your machine without a sandbox.')}</p>
    <pre>node /path/to/cli.mjs replay --trust-code --bundle run.json</pre>`)
};
document.addEventListener('click',e=>{
  const el=e.target.closest('button');if(!el)return;
  if(el.dataset.filter){filter=el.dataset.filter;drawFindings();}
  else if(el.dataset.cell)openCell(el.dataset.cell);
  else if(Object.hasOwn(actions,el.dataset.do))actions[el.dataset.do]();
});
if(boot.raw!==null) imported(boot.raw,t('本地检测','Local report'),boot.live);
else show(example(boot.demo));
