---
status: final
created: 2026-12-07
source: links CR 会话 Opus architect 只读设计；证据 quantum-links/.ai_state/docs/research/2026-12-07-k5-instruction-ablation.md、2026-12-07-prompt-framework-wish-audit.md
---
# K6 Athena 侧：常驻指令精简方案

## 结论
- 10.4.0 已落地 K1–K4（根草案、reviewer 合同 v2、机制 1–6）。余量在：无 paths 规则 git / shell、20 个可调用 skill 描述、agent 正文与 packet 重复。
- 常驻（CLAUDE.md + 无 paths 规则 + 可调用 skill 索引）5,551 B → 约 1.5 KB（-73%）；generator ≤800 B、reviewer ≤700 B。
- 验证 V：`cd ~/workspace/Rlues && python3 -m unittest discover -s vibeCoding/athena/evals/fixtures` + `node vibeCoding/athena/build.mjs --check`。

## 现状字节（CC 部署物）
| 项 | 字节 | 加载 | 源 |
|---|---|---|---|
| CLAUDE.md | 1,021 | 常驻 | core/package/AGENTS.md |
| rules/git.md、shell.md | 785 + 619 | 常驻（无 paths） | core/package/rules/ |
| skill 描述索引（20 个） | 3,126 | 常驻 | core/package/skills/*/SKILL.md |
| generator / reviewer / architect / polish-worker | 1,904 / 2,415 / 1,206 / 1,396 | 子 agent | adapters/cc/package/agents/、core/package/agents/reviewer.md |

## 处置
| 项 | 处置 | 理由 |
|---|---|---|
| CLAUDE.md「规范：」行 | CC 删、CX / Pi 留（模板变量 RULES_POINTER） | CC 按 paths 自动加载；K5 全局文档 0 次打开 |
| git.md | 删；commit 格式改 H5 advisory；`.ai_state` 一句并入 docs.md | K5 §4.1 |
| shell.md | 删；gtimeout / `!` 无 TTY 移 docs/INSTALL.md | K5 0 次打开；空 heredoc 已有警告 |
| 12 个次要 skill | `disable-model-invocation: true`，由 pace / athena-dev / athena-session 路由表指到 | K5 50 skill 18 次运行 0 次调用 |
| 8 个保留 skill | 描述 ≤60 B | athena-dev、pace、athena-session、athena-review、athena-status、athena-runtime-verify、codex-exec、polish |
| generator / reviewer | 压到 ≤800 / ≤700 B；reviewer 合同单一来源 review-rounds.cjs CONTRACT_V2，删 core reviewer.md | packet 已逐字带合同 |
| SessionStart | `ATHENA_QUIET=1` 时只出一行 | K5 §3.3 tidy 提示是噪声 |

## 机制化缺口
N1 P2+P3 ≤3 条 accept 不查（缺）；N2 commit 格式（缺）；#8 skill 索引未进总预算（部分）；#10 `--keep-worktree` 放过未跟踪文件（部分）。

## 切片
| 刀 | AC 要点 | 写集 |
|---|---|---|
| S1 resident-rules-out | CC 产物无无 paths 规则，常驻合计 ≤3,072 B 且守卫会红；CX AGENTS.md 留指针；坏 commit 消息出 advisory | core/package/AGENTS.md、rules/{git,shell,docs,_index}.md、adapters/*/platform.json、gate/rules/h5-shell.cjs 或 advisory.cjs、docs/INSTALL.md、core/rules.md、evals/fixtures/{test_resident_budget,test_prompts,test_gate_shell}.py |
| S2 skill-index-diet | 可调用 8 个、索引 ≤800 B；12 个隐藏 skill 均可经路由表链接到达（断链测试）；polish 预载仍可用 | skills/*/SKILL.md frontmatter、pace / athena-dev / athena-session 路由表、test_prompts.py |
| S3 agents-slim | generator ≤800、reviewer ≤700（CX toml 同）；packet 仍含完整合同；accept 拒 4 条 P2/P3、收 3 条；writer 简报块含「不做 / 回报」 | adapters/{cc,cx}/package/agents/*、core reviewer.md（删）、build.mjs、review-rounds.cjs、writer.cjs、writers.md、相关 evals |
| S4 writer-session-quiet | `ATHENA_QUIET=1` SessionStart 只一行；codex / grok 派工模板带该变量 | gate/core.cjs、skills/{codex-exec,grok-exec}/SKILL.md、evals |

## 裁定（主 agent 按推荐定，用户授权自定可逆选择）
1. 保留 8 个可调用 skill，其余 12 个隐藏。
2. skill 隐藏本轮只做 CC；CX / Pi 记 issue。规则删除三端同步。
3. commit 格式走 advisory，不硬拦。

## 待验证
- 已核 CC 文档（code.claude.com/docs/en/skills、sub-agents，12-07）：`disable-model-invocation` 把描述整个移出上下文、/name 仍可调；被设的 skill 不能被子 agent `skills:` 预载 → polish 必须保持可调用（已在保留 8 个内）。
- Codex 是否有等价隐藏机制。
