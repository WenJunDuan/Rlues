#!/bin/zsh
# Codex 写者：点名第一步命令 + 零工具调用自动重派（gpt-6.2-sol 长简报约 37% 只写计划不动手，2026-12-21 实测）。
# 用法：writer.sh <model> <effort> <wt> <gitdir> <brief> <out> [codex 额外参数…]
set -u
model=$1 effort=$2 wt=$3 gitdir=$4 brief=$5 out=$6; shift 6
base=$(git -C "$wt" rev-parse HEAD) || exit 1
body=$(command cat "$brief") || exit 1
prompt="这是执行任务，你是写者。workspace-write 沙箱里 shell 可用：第一步立即执行 \`pwd && git status -sb\` 确认环境，然后按简报改代码、跑本刀检查、git commit。不要只写计划或建议。

$body

只跑本刀检查，不跑全量或 check:full。按 athena-session 的 writers.md 回报，基线 ${base}。"
rc=0
for attempt in 1 2 3; do
  log="$out.log"; [[ $attempt -gt 1 ]] && log="$out.retry$attempt.log"
  rc=0
  ATHENA_QUIET=1 codex exec -m "$model" -c model_reasoning_effort="$effort" -c project_doc_max_bytes=0 \
    -s workspace-write -C "$wt" --add-dir "$gitdir" --output-last-message "$out" "$@" "$prompt" \
    < /dev/null > "$log" 2>&1 || rc=$?
  # 有工具调用或有新提交即视为动手，不再重派
  if grep -q '^exec$' "$log" || [[ -n $(git -C "$wt" log --format=%H "$base..HEAD") ]]; then break; fi
  echo "attempt=$attempt 零工具调用，重派" >&2
done
echo "exit=$rc attempts=$attempt base=$base"
git -C "$wt" log --format='%h %s' "$base..HEAD"; git -C "$wt" status --short
exit "$rc"
