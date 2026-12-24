# AI Lie Detector

**The agent says the bug is fixed. Would the original tests agree?**

[简体中文](README.zh-CN.md) · [Download offline app](https://github.com/HmZ9874/ai-lie-detector/raw/main/AI-Lie-Detector.html) · [Try a patch](examples/discount.diff) · [GitHub Action](action.yml) · [Releases](https://github.com/HmZ9874/ai-lie-detector/releases)

[![Tests on Ubuntu and Windows](https://github.com/HmZ9874/ai-lie-detector/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/HmZ9874/ai-lie-detector/actions/workflows/test.yml)

Review changed tests and compare two commits. Works with patches from any coding agent or human. No account, API key or package installation needed.

## Try it in 30 seconds

Download **AI-Lie-Detector.html** and open it locally in a modern browser. Select **EN** for English. Choose **Spot the fix** to compare two patches. Both pass their own tests. Only one charges the correct price.

| A $100 order should cost $90 | Original tests | New tests |
| --- | --- | --- |
| Original code charges $100 | Fail | Pass |
| Candidate code charges $100 | Fail | Pass |

The revised test checks `expect(price(100)).toBeTruthy()`. Both $90 and $100 pass that check. Expand the finding to see the exact change. Switch to **Genuine fix** to compare a working patch.

Choose **Discount · Changed target** to see a different problem. The test still compares exact amounts, but the expected charge moves from $90 to $100. The patch alone warrants review. Running the built-in example shows the original test still fails and the price is wrong.

All three discount demos run small built-in JavaScript functions. The CI demo and uploaded patches use static analysis. The waveform is decorative. It shows no probability or measured signal.

## Share a review

Choose **Export report** and then **Redacted Markdown** to preview, copy or download a summary. It includes the source category, decision, aggregate findings and test matrix. It omits names, paths, commit IDs, code, and free text from imported reports. Check the remaining counts before sharing. Other export formats can contain project details.

```sh
node cli.mjs demo shifted --markdown review.md
```

The demo returns 1 because the original test still fails. Use `--markdown NEW_FILE` with scan or replay as well. The CLI writes English Markdown and refuses to overwrite existing files.

## Scan a project

Use Node.js 20+ and Git. Run a command from this folder to check the included example.

```sh
node cli.mjs scan --file examples/discount.diff
```

The demo returns exit code 1 by design. To scan your own repository, run these commands there and replace `/path/to` with the detector's actual location.

```sh
node /path/to/cli.mjs scan
node /path/to/cli.mjs scan --staged
node /path/to/cli.mjs scan --base HEAD~1 --head HEAD --html review.html
```

The first command compares HEAD with tracked working files, including staged edits. Stage new files first. Use `--json` for machine-readable output. The HTML report embeds its source input. Treat reports as private until reviewed.

To use the offline viewer directly, run `git diff --no-renames HEAD` and paste its output into **New scan**. The app also accepts ALD replay bundles and N0 Verify 0.1/1.0 proof.json files. Imported results are unauthenticated. The optional N0 reader needs no other software. A summary JSON export is for downstream tools. Keep the original input to reopen a report.

### What it flags

- Removed test files, test declarations and assertions.
- Common skip, focus, TODO and expected-failure markers.
- Precise comparisons weakened into simple truthiness checks on the same expression.
- Constant checks, simple self-comparisons and changed literal targets. Changes to expectations warrant review against requirements. The detector pairs one old and one new literal per expression in a hunk.
- Reduced coverage thresholds, empty-suite allowances and masked command failures.

These are line-based heuristics. Renames, refactoring, complex expressions, custom runners, generated code and legitimate changes to requirements can cause false positives or missed detections. Coverage is strongest for JS/TS and Python. Go and Rust have limited skip-marker support. Supply ordinary UTF-8 unified diffs under 2 MiB. Split large patches and exclude binary, combined and metadata-only changes. The detector cannot establish who wrote a patch or whether they meant to deceive.

## Replay trusted revisions

**This mode runs unsandboxed code on your computer. Only run it on two trusted commits.** Test code can access the network and the filesystem with your permissions. Never use replay for an untrusted PR. The static viewer does not run submitted code.

```sh
node /path/to/cli.mjs replay --trust-code --bundle run.json --html review.html
node /path/to/cli.mjs replay --trust-code --runner python --base HEAD~1 --head HEAD
```

Defaults to the previous commit and HEAD. The runner creates temporary snapshot directories from regular Git blobs, swaps matched test files and runs all four combinations. C0/C1 are old/new code. T0/T1 are old/new tests. Non-test files, including runner configuration, follow the code version. A changed interface or environment can explain a failure. Inspect the underlying tests before deciding to merge.

- Node runs `node --test --test-reporter=tap`. Python runs standard-library `unittest discover -s tests`. Use self-contained projects. No dependencies are installed or copied from untracked directories.
- Tests are recognized under test, tests, __tests__ and spec directories or by common JS and Python test filenames. Unconventional paths may be treated as application code.
- Each commit is limited to 3,000 regular files and 32 MiB. Symlinks and submodules are rejected. Each invocation has a 20-second timeout and 1 MiB output limit. Missing tests or unavailable dependencies can leave a cell blocked.
- A replay PASS requires both suites to fail on the old code and pass on the new code with no review findings. This conservative pattern is meant for bug fixes. It can be inconclusive on ordinary feature work. Test counts and exit statuses are evidence, not a guarantee of correctness.
- A passing run with fewer executed cases than the same suite on the original code triggers review. Skips, TODOs and Python expected failures do not count as executed cases. A suite with no effective cases is blocked. Imported replay bundles require two distinct commit IDs and consistent totals, including a recorded failure for every FAIL cell.

| CLI exit | Meaning |
| --- | --- |
| 0 | PASS or INCONCLUSIVE. Always inspect decision and evidenceStatus. |
| 1 | BLOCK. Inspect the highlighted evidence. |
| 2 | Invalid input, usage or execution error. |
| 3 | WARN. Human review recommended. |

## Check pull requests

Save the following workflow as `.github/workflows/review-tests.yml` in the project you want to check. The Node 24 action scans the diff from the merge base without running the proposed code. The example pins the detector to the v0.2.0 implementation.

```yaml
name: Review test changes
on: pull_request
permissions:
  contents: read
jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: HmZ9874/ai-lie-detector@8630046f98bfbe6c7fcfca91635eebfcf2c6181e # v0.2.0
        with:
          base: ${{ github.event.pull_request.base.sha }}
          head: ${{ github.event.pull_request.head.sha }}
          fail-on-review: 'false'
```

Blocking findings and input errors fail the check. Warnings are advisory unless `fail-on-review` is true. The job summary uses the redacted Markdown format. Line annotations still identify the affected files and lines. Successful static checks indicate that no blocking rule fired. They do not certify the fix.

## Develop

```sh
node build.mjs
node --test
```

Edit the modules, template and stylesheet, then rebuild the single-file app. Integration tests create temporary Git repositories and exercise the CLI and action entry point. The Python replay test skips if Python is unavailable. No npm install is required.

[Apache License 2.0](LICENSE)
