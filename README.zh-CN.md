# AI Lie Detector

**AI 说 Bug 修好了，原来的测试也能通过吗？**

[English](README.md) · [下载离线应用](https://github.com/HmZ9874/ai-lie-detector/raw/main/AI-Lie-Detector.html) · [示例补丁](examples/discount.diff) · [版本发布](https://github.com/HmZ9874/ai-lie-detector/releases) · [自动化测试](https://github.com/HmZ9874/ai-lie-detector/actions/workflows/test.yml)

## 直接体验

双击打开 **AI-Lie-Detector.html**，无需安装软件、注册或提供 API Key。点「找出真修复」比较两份都能通过自己测试的补丁。

示例中，满 100 元应该打九折。旧代码实际收费 100 元。一个补丁把“必须等于 90”的测试改成“有一个真值就可以”。100 也能通过，于是测试变绿了。点「交叉测试」中的格子可以查看实际收费、失败数和跳过数。切换到有效修复，观察结果如何变化。波形是装饰，不表示概率。

在下拉菜单中选择「折扣计算 · 预期值被改写」。这个补丁保留了精确比较，却把预期收费从 90 元改成了 100 元。静态检查会提示复核。演示用内置函数实际计算金额，确认旧测试仍然失败，所以给出阻断建议。

## 检查自己的代码

1. 在目标 Git 仓库中运行 `git diff --no-renames HEAD`，复制结果。新文件需先加入暂存区。
2. 点击「新建检测」，粘贴补丁，或拖入 UTF-8 编码的 .diff 或 .patch 文件，最大 2 MiB。
3. 展开发现，查看文件名、行号和修改前后的代码。导出前核对是否包含敏感内容。

浏览器仅分析文本，不执行提交的代码。静态规则支持常见的 JS/TS 和 Python 测试，另有部分 Go 和 Rust 跳过标记。可发现断言放宽、测试删除或跳过、只运行指定测试、覆盖率门槛降低、掩盖命令失败等情况。二进制补丁、合并格式以及仅有元数据的变更需分开处理。

「证据不足」表示目前无法确认修复。重构、重命名、环境变化和合法的需求变更都可能触发提示。工具无法判断代码作者或主观意图。未命中规则也不能证明代码正确。

v0.2.0 还会提示常量断言、简单的自我比较，以及同一处修改中相同表达式的预期值变化。只有能明确配对的单行断言才会显示新旧预期值。复杂表达式、多行写法和同一个变量的多条断言需要人工检查。

## 分享摘要

点「导出报告」并选择「脱敏摘要 · Markdown」，可预览、复制或下载。摘要保留检测类型、结论、分类计数和交叉测试矩阵，省略文件名、代码、提交标识和导入文件的说明文字。分享前仍需确认统计信息是否适合公开。全文报告、JSON 和纯文本可能含有项目细节。

## 命令行

需要 Node.js 20 以上和 Git。不需要安装 npm 依赖。在本项目根目录执行以下命令可检查示例。第一条命令会按预期返回阻断状态，退出码为 1。

```sh
node cli.mjs scan --file examples/discount.diff
node cli.mjs demo fixed
node cli.mjs demo shifted --markdown review.md
node --test
```

在目标仓库运行时，将下面的 CLI 路径换成实际位置。默认扫描 HEAD 以来已跟踪文件的变化。也可只查暂存区或指定两个版本。

```sh
node /path/to/cli.mjs scan
node /path/to/cli.mjs scan --staged
node /path/to/cli.mjs scan --base HEAD~1 --head HEAD --html review.html
```

## 交叉运行测试

**仅限自己信任的两个提交。** replay 会在本机执行测试代码，没有沙箱隔离，测试仍可访问文件和网络。不要用它运行陌生人的 PR。

```sh
node /path/to/cli.mjs replay --trust-code --bundle run.json --html review.html
node /path/to/cli.mjs replay --trust-code --runner python
```

默认比较 HEAD~1 和 HEAD。在四个临时目录中分别组合新旧代码与新旧测试。运行器支持 Node.js 内置测试和 Python unittest 的 tests 目录。不会替项目安装依赖。适合独立可运行的小项目。每个版本限 3,000 个常规文件、32 MiB，每次执行限 20 秒。无法执行或测试为空时会标出未完成。

交叉运行结果只有在新旧测试都能让旧代码失败、都能让新代码通过，且没有复核项时才给出 PASS。同一套测试在新代码上通过却执行得更少时，工具会提示检查用例发现和条件跳过。跳过、待办和 Python 预期失败不计入有效执行数。如果有效执行数为零，该组合会标记为未完成。导入时会拒绝零用例却声称失败等矛盾记录。

依赖缺失、接口变化也可能引起失败，应回到原测试确认原因。退出码 0 包含通过和证据不足，1 表示阻断，2 表示输入或执行错误，3 表示需要复核。上面改写预期值的示例会生成英文 Markdown，并按预期返回 1。输出文件必须使用新文件名。

将 `--bundle` 生成的 JSON 导入离线应用即可查看四组测试。也可直接打开 `--html` 生成的独立报告。报告可能内嵌完整补丁。界面导出的摘要 JSON 用于程序处理，重新打开时请保留原始输入。应用可选读入 N0 Verify 的 proof.json，不依赖旧项目。导入文件未经来源认证。

## GitHub 与开发

将[英文文档中的工作流](README.md#check-pull-requests)保存到待检查项目的 `.github/workflows/review-tests.yml`。示例已固定到 v0.2.0 的实现提交。Action 仅读取差异，不执行 PR 中的测试。任务摘要使用脱敏 Markdown，逐行批注仍显示文件路径和行号。变更源码后运行 `node build.mjs` 重新打包离线页面，再运行 `node --test`。
