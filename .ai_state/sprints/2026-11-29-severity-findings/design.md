---
sprint: "2026-11-29-severity-findings"
path: "Feature"
created: "2026-11-29"
req: ""
roadmap: "2026-11-29-rules-evolution"
item: "severity-findings"
base_commit: "04c2096"
review_ignore: []
status: "active"
resume_when: "reviewer 交回"
paused_stage: "impl"
---

# Design — 统一严重度口径、H3 放行仅含 P2/P3 的 CONCERNS、review 发现结构化留存 findings.jsonl

## 背景

quantum-links CE rules-evolution 调研（links 仓 `.ai_state/docs/research/2026-11-29-rules-evolution.md` §C1 / F11 / §5.1，改动清单 A1 / A2）。严重度有三套口径（coding.md 无 P3；reviewer.md P0–P3；项目记忆 BY 定级），CONCERNS 一律拦 ship，导致 5 次熔断放行；review 非 PASS 轮的发现只留哈希，产品失败无法结构化回灌。用户 11-29 裁定 P0 全做。

## 方案

- A1：严重度定义只写在 reviewer 合同一处（`core/package/agents/reviewer.md`）：P0 / P1 阻断 → REWORK；P2 有具体复现的真 bug → CONCERNS（不拦 ship，记债）；仅 P3 → PASS。`core/package/rules/coding.md`、`rules/closing-review.md` 改为引用该定义。H3（`gate/rules/h3-review.cjs`）放行条件改为「verdict ∈ {PASS, CONCERNS} 且发现中无 P0 / P1」；verdict 为 REWORK 或含 P0 / P1 仍拦。
- A2：`gate/cli/review.cjs` accept 时把每条发现结构化追加到 `.ai_state/findings.jsonl`（sprint、run、severity、file、line、text、tag?、writer family?、verdict、时间）；reviewer 合同加可选 `tag`（枚举：default-behavior、denylist、guard-scope、cross-repo-order、contract、migration、ui、test-gap、security、other），行格式 `- [Pn][tag] path:line — text`，无 tag 的旧行照常解析。
- 备选：H3 只认 verdict 不看发现——否决，reviewer 误标 CONCERNS 时 P1 会漏过。

## 验收标准

- AC1: H3 对「CONCERNS + 仅 P2/P3」放行、对「CONCERNS 含 P1」「REWORK」「PASS 但含 P0/P1」拦截，并有 evals 用例覆盖。验证: athena run --covers AC1 -- python3 -m unittest test_gate_hard test_review_cli（cwd vibeCoding/athena/evals/fixtures）
- AC2: accept 后 findings.jsonl 每条发现一行、字段齐全；带 tag 与不带 tag 的行都能解析。验证: athena run --covers AC2 -- python3 -m unittest test_review_cli（cwd vibeCoding/athena/evals/fixtures）
- AC3: 严重度定义只在 reviewer.md 一处，coding.md / closing-review.md 引用而不复述（构建产物一致）。验证: athena run --covers AC3 -- python3 -m unittest test_build（cwd vibeCoding/athena/evals/fixtures）

## 允许写集

vibeCoding/athena/core/package/agents/reviewer.md、core/package/rules/{coding,closing-review}.md、gate/rules/h3-review.cjs、gate/cli/review.cjs（及其 lib）、evals/fixtures 中上述测试文件。

## 不做

patterns.md 聚合与升格（A3 之后）；构建部署与推送（主 agent 另做，推送需用户确认）。
