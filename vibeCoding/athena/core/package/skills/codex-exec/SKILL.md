---
name: codex-exec
description: 派外部 Codex 写代码或只读审查。
---

# Codex 外部写者

1. 按 [模型分档](../athena-session/references/models.md) 核对用户指定的模型和推理档位。工作区用**独立克隆，不用 worktree**：codex 沙箱把名为 `.git` 的目录一律设只读（`--add-dir <主仓>/.git` 也无效，2026-12-21 实测），worktree 的提交要写主仓 `.git`，写者只能打 bundle。改用 `git clone -q --shared --separate-git-dir="$gitdir" -b <基线分支> <主仓> "$wt"`（`$gitdir` 路径里不含名为 `.git` 的段，约 1 秒），派写者时 `--add-dir "$gitdir"`；`$wt`、`$gitdir` 放会话临时目录，用完可删。装锁定依赖，不软链 node_modules。
2. 按 [简报与回报](../athena-session/references/writers.md) 写仓外简报，内联 design，列必读规则和预分配迁移号。返工附审查原文与逐条红态要求。
3. 在 `## 验证` 段或「验证」行列本刀检查。项目有 `tools/check/brief-lint.mjs` 时先用它校验简报，失败不派。
4. 后台跟踪到退出。skill、wt、gitdir、brief、out 分别为本技能目录、克隆工作区、克隆的 git 目录、简报、全新输出文件的绝对路径。

```sh
printf '%s\n' "$(command cat "$brief")" | node "$skill/scripts/brief-lint.mjs" || exit 1
"$skill/scripts/writer.sh" gpt-6.2-sol high "$wt" "$gitdir" "$brief" "$out" [-c sandbox_workspace_write.network_access=true] [--add-dir <跨仓路径>]
```


写者一律经 `scripts/writer.sh` 派发（2026-12-21 实测，lsmall 真实简报只测到首次工具调用）：gpt-6.2-sol 拿长简报时常只写计划与「待验证」回报、零工具调用即结束，今日 36 次中 11 次。原样提示 3/8 不动手；提示点名第一步命令后 2/24；只关 memories / multi_agent / hooks 不点名反而 6/8。脚本因此做两件事：提示首句点名 `pwd && git status -sb`；日志无工具调用且无新提交时自动重派，最多 3 次。`-c project_doc_max_bytes=0` 挡不住全局 `~/.codex/AGENTS.md`（rollout 里仍注入），写者例外靠 AGENTS.md 本身那一行。不关 hooks，写者门禁靠它。

## 接回

主仓 `git fetch "$wt" <写者分支>:<本地分支>` 取回写者提交，变基到最新基线再快进合入；对照提交与工作区核实回报，未提交的按写集代提交。packet 绑树，等其他 review accept 后再 collect。主仓逐项 `athena run` 复验，补跑待验证的浏览器用例，再交异族审查。遇策略拒绝，记录阻塞和未验项，停止受限部分。

## 只读审查

```sh
ATHENA_READONLY=1 codex exec -m <model> -c model_reasoning_effort=high -s read-only -C <repo> \
  --output-last-message /tmp/<proj>/rv-<slug>.md "<审查简报>" < /dev/null > /tmp/<proj>/rv-<slug>.log 2>&1
```

`ATHENA_READONLY=1` 让 ship 阶段的停止钩子不拦只读会话（G-098：回报被钩子应答覆盖）。列 packet、限定 diff、检查点、上轮发现与已接受的 design 取舍。按 reviewer 合同回报。经验见 [lessons.md](references/lessons.md)。
