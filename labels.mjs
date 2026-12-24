export const rules = new Map(Object.entries({
  'TEST-001':['Test file removed','测试文件被移除','Check for a renamed replacement before restoring the missing suite.','确认测试是否已迁移。如果没有，恢复原来的测试文件。'],
  'TEST-002':['Test skipped','测试被跳过','Run this case without the skip or expected-failure marker. Check why it was disabled.','去掉跳过或预期失败标记，单独运行这条用例并核对停用原因。'],
  'TEST-003':['Only selected tests run','仅运行指定测试','Remove the focus marker and run the entire suite.','移除 only 等标记，再运行整个测试集。'],
  'TEST-004':['Test declaration removed','测试声明被删除','Check whether another case still covers this behavior.','核对是否还有其他测试覆盖这一行为。'],
  'TEST-005':['Assertion removed or replaced','断言被删除或替换','Compare the replacement against the original requirement. A refactor may be valid.','对照原始需求检查替代断言。正常重构也可能出现这种变化。'],
  'TEST-006':['An empty suite can pass','测试为空也能通过','Require at least one executed test before accepting a successful run.','检查实际执行数，确保至少运行一条有效测试。'],
  'TEST-007':['Assertion weakened','断言被放宽','Check the expected value explicitly. A truthy value may still be wrong.','请核对具体的预期值。即使返回值为真，数值也可能是错的。'],
  'TEST-008':['Constant or self-comparison','断言只检查常量或变量自身','Check an actual result against an independent expectation. Confirm whether this is an intentional smoke test.','请将实际结果与独立的预期值比较。若只需确认代码能运行，请核对用例目的。'],
  'TEST-009':['Expected value changed','测试预期值发生变化','Check the new value against the requirement. A different expected value may be legitimate.','对照原始需求核实新预期值。如果需求已变更，请确认这次修改与新需求一致。'],
  'CMD-001':['Test failures masked','命令掩盖测试失败','Preserve the test process exit code so a failed run stops CI.','让持续集成保留测试进程的退出状态，避免失败被当成成功。'],
  'COV-001':['Coverage threshold lowered','覆盖率门槛降低','Review the configuration change separately from the fix. Check coverage against the previous threshold.','单独审核配置变动，并按原门槛重新检查覆盖率。'],
  'CI-001':['CI can continue after failure','CI 允许失败后继续','Confirm this step is optional and cannot hide a required check.','确认此步骤确实可选，且不会掩盖必需的检查。'],
  'RUN-001':['New tests failed on new code','新代码未通过新测试','Inspect the failing run and its environment before claiming success.','请检查失败用例和执行环境。'],
  'RUN-002':['Only the new tests pass','新代码只通过了新测试','Reproduce the old failure. Check for a regression or an intentional change to the contract.','复现旧测试的失败，检查是否出现回归，或需求是否有意改变。'],
  'RUN-003':['Incomplete test run','测试未完整执行','Check runner availability and test discovery. Nothing was installed automatically.','检查测试环境与用例发现规则。工具不会自动安装依赖。'],
  'RUN-004':['New tests also pass on old code','旧代码也通过了新测试','For a bug fix, add a regression test that fails on the old implementation.','如果目标是修复 Bug，请增加能让旧版本失败的回归测试。'],
  'RUN-005':['Fewer tests ran on the new code','同一套测试在新代码上执行得更少','Compare the same test suite on both versions. Check test discovery, conditional skips and missing cases.','对比同一套测试在两个版本上的执行数，检查用例发现、条件跳过和缺失的测试。'],
  'EVIDENCE-001':['Tests cannot distinguish versions','测试无法区分新旧代码','Check whether the changed tests exercise the reported defect.','确认新测试能否覆盖报告中的缺陷。']
}));
export function wording(f,zh=false) {
  const r=rules.get(f.ruleId.replace(/^(ALD|N0)-/,''));
  return [r?.[+zh]||f.ruleId, f.message||r?.[2+(+zh)]||(zh?'检查证据。':'Review the evidence.')];
}
const messages = new Map(Object.entries({
  size:['Limit exceeded. Use a smaller diff (2 MiB, 65k lines, 24k characters per line, 1,000 findings).','超出限制。请缩小到 2 MiB、6.5 万行、每行少于 2.4 万字符、1,000 条发现以内。'],
  empty:['Paste a unified diff or choose a file first.','请粘贴统一格式的 diff，或选择一个文件。'],
  invalid:['Expected a unified Git diff with --- / +++ headers and @@ hunks.','需要含 --- / +++ 文件头和 @@ 区块的 Git diff。'],
  hunk:['Incomplete patch. Check the line counts in each @@ header.','补丁不完整，请核对 @@ 标头中的行数。'],
  path:['Unsupported path encoding. Try git -c core.quotePath=false diff.','路径格式不支持。试试 git -c core.quotePath=false diff。'],
  unsupported:['Remove binary, combined or metadata-only changes. Use git diff --no-renames.','请排除二进制、合并或只有元数据的改动，试试 git diff --no-renames。'],
  json:['Malformed JSON. Supply a complete report.','JSON 格式错误，请提供完整报告。'],
  proof:['Invalid report. Check the revisions, run statuses and test counts in the ALD bundle or the N0 Verify proof.json schema (0.1 / 1.0).','报告无效。请核对 ALD 报告的提交、执行状态和测试计数，或 N0 Verify proof.json 的格式（0.1 / 1.0）。']
}));
export const reason=(e,zh=false)=>messages.get(e.message)?.[+zh]||e.message;
