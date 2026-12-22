# 开场

## 读（合计 ≤12 KB，不整读账本）

1. `athena status --brief`。
2. `.ai_state/HANDOFF.md` 最新一段：`grep -n '^# '` 定位，`sed -n '<起>,<止>p'` 只读那段；多仓每个账本都查。
3. SPRINTS / queue 的在途分区：`grep -n '^## '` 定位后 `sed`；查单条用 `grep -n '<刀名>'`。
4. 各工作仓库 `git status --short`、`git worktree list`、`git branch --no-merged`；接了 issue tracker 的仓 `athena issue pull` 一次。

命令输出只取结论：日志用 `tail -n 20` 或 grep，宽表行加 `cut -c1-200`。

## 漏项对账（排刀前必做）

对四个来源逐条判：已交付、部分、未做、作废。

1. 往前至少 3 段交接的「下个会话」与「待用户」（更早的在 `.ai_state/archive/handoff-<月>.md`）。
2. 近两周 `docs/research/*` 的切片表与建议表。
3. SPRINTS / queue 的刀名与状态，含暂停和未合入的分支。
4. roadmap 中 pending / deferred 的条目。

已交付的以 `athena status --archive --json` 和 git log 为准。未做与部分列进刀单并标来源；已在别处做完的补标 done。来源超过约 10 KB 就派只读子 agent 对账，主 agent 抽查。刀单前写一行对账结论：核了哪些来源，补了几刀。

## 定目标

- 每刀先写一句目标和可判定的 AC。需求不清先问到能写出 AC；无人值守时按推荐定并记日志。
- 接口或交互没定型时，先做 2–3 个可丢弃的原型，用截图或实测选，不在抽象计划上反复论证。
- 设计从「这件事必须带什么、谁看、怎样算完」推；拿不准先查 Claude Code / Codex 怎么做，再查近两年活跃、许可明确的开源实现，借思路不搬代码。

## 排刀

先用表格和用户核对 5 类：已完成、排队中（依赖、能否并行）、延后、预警和风险、待确认（每条附推荐）。再给本会话刀单：路径、仓、写者、能否并行、顺序，落进 SPRINTS。

- 预警和债务排最前；每个工作仓库每会话一刀依赖升级（[stack.md](../../pace/references/stack.md)）。
- 用户说「按推荐」即执行；可逆的先按推荐做，事后列出。
- 计划确认后立即派满写者，主 agent 自己的刀与写者并行。
