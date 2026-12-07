---
sprint: "k6-resident-rules-out"
path: "Feature"
created: "2026-12-07"
req: "/tmp/k6/athena-s1.md"
roadmap: ""
item: ""
base_commit: "5235370"
review_ignore: []
status: "active"
resume_when: "codex delivers k6-resident-rules-out"
paused_stage: "design"
---

# Design — k6-resident-rules-out

## 背景

K5 消融：全局 rules 0 次打开，大指令集不优于最简根。方案档 `.ai_state/docs/research/2026-12-07-k6-athena-slim-plan.md`（S1 行）。

## 方案

- 删 core/package/rules/git.md、shell.md：commit 格式改 H5 advisory（不拦截）；`.ai_state 只记续做状态…` 一句并入 docs.md；gtimeout、`!` 无 TTY 两条移 docs/INSTALL.md 本机说明；core/rules.md 溯源表注明删除去向。
- core/package/AGENTS.md「规范：」行改模板变量 RULES_POINTER：CC 渲染为空，CX / Pi 保留原文。
- test_resident_budget.py 预算把可调用 skill 描述索引计入，总额 3,072 B。
- 备选：保留 git.md 加 paths（`.git/**`）——commit 不触碰文件，paths 不会触发，不选。

## 验收标准

- AC1: CC 构建产物 rules 下没有无 paths 规则，CLAUDE.md + 无 paths 规则 + 可调用 skill 描述索引合计不超过 3,072 B，任一常驻文件膨胀超额时预算测试失败。验证: athena run --covers AC1 -- cd ~/workspace/Rlues && python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_resident_budget.py'
- AC2: CX / Pi 产物 AGENTS.md 仍含规范指针行，CC 产物 CLAUDE.md 不含该行，提示词测试覆盖两端。验证: athena run --covers AC2 -- cd ~/workspace/Rlues && python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_prompts.py'
- AC3: Bash 执行 `git commit -m "Fixed stuff."` 时 PreToolUse 返回 commit 格式 advisory 且不拦截，`git commit -m "fix(x): y"` 无提示。验证: athena run --covers AC3 -- cd ~/workspace/Rlues && python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_gate_shell.py'
- AC4: 全量 evals 与构建检查通过。验证: athena run --covers AC4 -- python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_plugin_shells.py'（六端构建；另跑 build.mjs --check 退出 0，athena run 不认作证据）

- AC5: CC 产物可被模型调用的 skill 只剩 athena-dev、pace、athena-session、athena-review、athena-status、athena-runtime-verify、codex-exec、polish 8 个（其余设 disable-model-invocation），描述索引 ≤800 B，polish 仍可被 polish-worker 预载。验证: athena run --covers AC5 -- cd ~/workspace/Rlues && python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_skill_index.py'
- AC6: 12 个隐藏 skill 每个都能从 pace / athena-dev / athena-session 正文的相对链接到达，断链时链接测试失败。验证: athena run --covers AC6 -- cd ~/workspace/Rlues && python3 -m unittest discover -s vibeCoding/athena/evals/fixtures -p 'test_skill_links.py'

注记（12-07 第 2 轮）：S1 首轮常驻 5,551 → 4,045 B，余 skill 索引 3,126 B，AC1 的 3,072 B 需 S2 才能达成，故 S2 并入本刀；AC3 的 PreToolUse 接线在 gate/core.cjs，写集补入；插件 fixture 仍期待 RULES_DIR，补入 test_plugin_shells.py。本机缺 PyYAML 致 test_state_regressions 导入失败，属环境问题（base 同样），不计入。

## 允许写集

- vibeCoding/athena/core/package/AGENTS.md、core/package/rules/{git,shell,docs,_index}.md、core/rules.md
- vibeCoding/athena/adapters/*/platform.json、build.mjs（仅 RULES_POINTER 渲染）
- vibeCoding/athena/gate/rules/h5-shell.cjs 或 gate/advisory*.cjs
- vibeCoding/athena/docs/INSTALL.md
- vibeCoding/athena/gate/core.cjs（仅 PreToolUse advisory 接线）
- vibeCoding/athena/core/package/skills/*/SKILL.md（frontmatter 与 pace / athena-dev / athena-session 路由表）
- vibeCoding/athena/evals/fixtures/{test_plugin_shells,test_skill_index,test_skill_links}.py
- vibeCoding/athena/evals/fixtures/{test_resident_budget,test_prompts,test_gate_shell}.py

## 不做

- agents（S3）、SessionStart（S4）；不部署（不跑 athena setup / 不写 ~/.athena、~/.claude）。
