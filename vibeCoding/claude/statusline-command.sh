#!/usr/bin/env bash
# Claude Code statusline：单行、每段一种颜色、英文缩写标签，竖线分隔。
# 顺序：项目 | 分支 | 模型·effort | ctx | 5h/7d 剩余 | 本会话改动行数 | 时长 | 费用
# 旧的 powerline 版本备份在 ~/.claude/statusline-command.sh.bak-powerline。
# 缺数据的段整段省略（非 git 目录、无订阅额度数据等）。

input="$(cat)"
j() { printf '%s' "$input" | jq -r "$1 // empty"; }

c() { printf '\033[38;2;%sm' "$1"; }
RST=$'\033[0m'
LAVENDER="$(c '180;190;254')"
BLUE="$(c '137;180;250')"
PEACH="$(c '250;179;135')"
GREEN="$(c '166;227;161')"
TEAL="$(c '148;226;213')"
RED="$(c '243;139;168')"
YELLOW="$(c '249;226;175')"
GRAY="$(c '108;112;134')"
DIM="$(c '88;91;112')"

cwd="$(j '.workspace.current_dir // .cwd')"
model="$(j '.model.display_name')"
effort="$(j '.effort.level')"
fast="$(j '.fast_mode')"
ctx_used="$(j '.context_window.used_percentage')"
five_used="$(j '.rate_limits.five_hour.used_percentage')"
week_used="$(j '.rate_limits.seven_day.used_percentage')"
added="$(j '.cost.total_lines_added')"
removed="$(j '.cost.total_lines_removed')"
duration_ms="$(j '.cost.total_duration_ms')"
cost="$(j '.cost.total_cost_usd')"
[ -z "$cwd" ] && cwd="$PWD"

# 10 格进度条：灰色实块 + 暗色点阵
bar() {
  local filled s="" i
  filled="$(awk -v p="$1" 'BEGIN{n=int(p/10+0.5); if(n<0)n=0; if(n>10)n=10; print n}')"
  for ((i = 0; i < 10; i++)); do
    if ((i < filled)); then s+="█"; else s+="░"; fi
  done
  printf '%s%s%s' "$GRAY" "$s" "$RST"
}
# 剩余额度：<20% 转红，提醒快用完
left() {
  local l color="$TEAL"
  l="$(awk -v u="$2" 'BEGIN{printf "%.0f", 100-u}')"
  ((l < 20)) && color="$RED"
  printf '%s%s %s%%%s' "$color" "$1" "$l" "$RST"
}
# effort 缩写：low / med / high / xhigh / max
short_effort() { [ "$1" = "medium" ] && printf 'med' || printf '%s' "$1"; }

parts=()
parts+=("${BLUE}$(basename "$cwd")${RST}")

if git -C "$cwd" --no-optional-locks rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch="$(git -C "$cwd" --no-optional-locks branch --show-current 2>/dev/null)"
  [ -z "$branch" ] && branch="$(git -C "$cwd" --no-optional-locks rev-parse --short HEAD 2>/dev/null)"
  dirty=""
  [ -n "$(git -C "$cwd" --no-optional-locks status --porcelain 2>/dev/null)" ] && dirty="*"
  parts+=("${PEACH}⎇ ${branch}${dirty}${RST}")
fi

if [ -n "$model" ]; then
  m="${LAVENDER}${model}"
  [ -n "$effort" ] && m+=" ${GRAY}$(short_effort "$effort")"
  [ "$fast" = "true" ] && m+=" ${YELLOW}⚡"
  parts+=("${m}${RST}")
fi

# ctx 显示剩余：条形为剩余份额，<20% 转红
if [ -n "$ctx_used" ]; then
  ctx_left="$(awk -v u="$ctx_used" 'BEGIN{printf "%.0f", 100-u}')"
  ctx_color="$GREEN"
  ((ctx_left < 20)) && ctx_color="$RED"
  parts+=("${ctx_color}ctx ${ctx_left}% left${RST} $(bar "$ctx_left")")
fi

[ -n "$five_used" ] && parts+=("$(left 5h "$five_used")")
[ -n "$week_used" ] && parts+=("$(left 7d "$week_used")")

if [ -n "$added" ] && [ "$added$removed" != "00" ]; then
  parts+=("${GREEN}+${added}${RST} ${RED}-${removed:-0}${RST}")
fi

if [ -n "$duration_ms" ]; then
  mins=$(( ${duration_ms%.*} / 60000 ))
  if ((mins >= 60)); then d="$((mins / 60))h$((mins % 60))m"; else d="${mins}m"; fi
  parts+=("${GRAY}${d}${RST}")
fi

[ -n "$cost" ] && parts+=("${GRAY}\$$(awk -v v="$cost" 'BEGIN{printf "%.2f", v}')${RST}")

out=""
for p in "${parts[@]}"; do
  [ -n "$out" ] && out+="  ${DIM}|${RST}  "
  out+="$p"
done
printf '%s' "$out"
