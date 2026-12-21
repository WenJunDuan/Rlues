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
(
  cd "$wt" && base=$(git rev-parse HEAD) && body=$(command cat "$brief") || exit 1
  printf '%s\n' "$body" | node "$skill/scripts/brief-lint.mjs" || exit 1
  rc=0
  printf '%s\n' "$body" "只跑本刀检查，不跑全量或 check:full。按 athena-session 的 writers.md 回报，基线 ${base}。" |
  ATHENA_QUIET=1 codex exec -m gpt-6.2-sol -c model_reasoning_effort=high -c project_doc_max_bytes=0 -s workspace-write \
    -C . --add-dir "$gitdir" --output-last-message "$out" - > "$out.log" 2>&1 || rc=$?
  echo "exit=$rc base=$base"
  git log --format=%H "$base..HEAD" && git status --short || exit 1
  exit "$rc"
)
```


写者命令一律带 `-c project_doc_max_bytes=0`：全局 `~/.codex/AGENTS.md` 是主会话协作约定（「先复述目标…写不出先问一句」「发布、推送先确认」），非交互的 `codex exec` 里会让 gpt-6.2-sol 复述后退出或拒绝发布（2026-12-21 实测：不带开关 4 次简单任务 1 次不动手、medium 漏提交；带开关 3/3 完成）。规则改由简报内联。

## 接回

主仓 `git fetch "$wt" <写者分支>:<本地分支>` 取回写者提交，变基到最新基线再快进合入；对照提交与工作区核实回报，未提交的按写集代提交。packet 绑树，等其他 review accept 后再 collect。主仓逐项 `athena run` 复验，补跑待验证的浏览器用例，再交异族审查。遇策略拒绝，记录阻塞和未验项，停止受限部分。

## 只读审查

```sh
codex exec -m <model> -c model_reasoning_effort=high -s read-only -C <repo> \
  --output-last-message /tmp/<proj>/rv-<slug>.md "<审查简报>" < /dev/null > /tmp/<proj>/rv-<slug>.log 2>&1
```

列 packet、限定 diff、检查点、上轮发现与已接受的 design 取舍。按 reviewer 合同回报。经验见 [lessons.md](references/lessons.md)。
