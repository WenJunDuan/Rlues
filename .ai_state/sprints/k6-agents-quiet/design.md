---
sprint: "k6-agents-quiet"
path: "Feature"
created: "2026-12-07"
req: "/tmp/k6/athena-s3.md"
roadmap: ""
item: ""
base_commit: "68aa5c5"
review_ignore: []
status: "paused"
resume_when: "codex delivers k6-agents-quiet"
paused_stage: "design"
---

# Design — k6-agents-quiet

## 背景

K6 方案档 `.ai_state/docs/research/2026-12-07-k6-athena-slim-plan.md` 的 S3（agent 定义瘦身）、S4（写者会话静默），外加 k6-resident-rules-out review 的两条 P3。S1 + S2 已 ship（常驻 5,551 → 1,404 B）。

## 方案

- reviewer 合同单一来源 gate/cli/lib/review-rounds.cjs CONTRACT_V2：删 core/package/agents/reviewer.md 与 build.mjs REVIEWER_CONTRACT 拼接；CC reviewer.md 只留 frontmatter + PATH + 「合同与输出格式见 packet」。
- generator / polish-worker 删「需要时读 rules」与交回段（交给简报「回报」）；CX toml 同步。
- accept 加 P2 + P3 ≤3 条检查（review-rounds.cjs）。
- writer.cjs 简报块对齐模板「不做 / 回报」。
- gate/core.cjs SessionStart：ATHENA_QUIET=1 只出路由行；codex-exec / grok-exec 模板带变量；closing-review.md 注明直接派 reviewer 前先 prepare 拿合同。
- 宪法加「改写已推送历史先确认」；core/rules.md:78 措辞更新；h5-shell commitWarnings 认 -am / -m"x"。
- 备选：reviewer 合同保留双份并加一致性测试——仍是两份文字，不选。

## 验收标准

- AC1: CC 产物 generator.md 不超过 800 B、reviewer.md 不超过 700 B（CX toml 同限），review prepare 生成的 packet 仍含完整合同 v2 与输出格式。验证: athena run --covers AC1 -- python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_build.py'
- AC2: review accept 收到 4 条 P2/P3 时拒收并提示合并，收到 3 条照收。验证: athena run --covers AC2 -- python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_review_contract_v2.py'
- AC3: writer dispatch 打印的简报块含「不做」与「回报」两段。验证: athena run --covers AC3 -- python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_writer_cli.py'
- AC4: 设 ATHENA_QUIET=1 时 SessionStart 只输出一行路由，无 advisory / tidy / 待裁定；不设时输出不变。验证: athena run --covers AC4 -- python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_status_brief.py'
- AC5: 宪法写明改写已推送历史需先确认，commit 格式提示对 `git commit -am "Fixed stuff."` 与 `-m"Fixed"` 同样给 advisory。验证: athena run --covers AC5 -- python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_gate_shell.py'
- AC6: 提示词与预算测试仍通过（宪法加一句后常驻 ≤3,072 B）。验证: athena run --covers AC6 -- python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_resident_budget.py'

## 允许写集

- vibeCoding/athena/adapters/{cc,cx,pi,cc-plugin,cx-plugin}/package/agents/**、core/package/agents/reviewer.md（删）、build.mjs（REVIEWER_CONTRACT）
- vibeCoding/athena/gate/cli/lib/review-rounds.cjs、gate/cli/review.cjs、gate/cli/writer.cjs、gate/core.cjs、gate/rules/h5-shell.cjs
- vibeCoding/athena/core/package/AGENTS.md、core/rules.md
- vibeCoding/athena/core/package/skills/{codex-exec,grok-exec}/SKILL.md、skills/athena-session/references/{writers,closing-review}.md
- vibeCoding/athena/evals/fixtures/**（仅相关用例）

## 不做

- 不部署（S3 ship 后主 agent 另派 codex 部署）；不动 skill 隐藏名单与路由表；不改 architect.md。
