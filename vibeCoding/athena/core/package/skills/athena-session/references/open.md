# 开场

> 何时读：用户说「开工」；要排刀。

## 读（合计 ≤12 KB，不整读账本）

1. `athena status --brief`；有「half done」就 `athena status --check`，做了一半的先处理。
2. `.ai_state/HANDOFF.md` 最新一段：`grep -n '^# '` 定位，`sed -n '<起>,<止>p'` 只读那段；多仓每个账本都查。
3. 刀单的在做分区：`athena status --sections` 看有哪些，再 `--section "<名>"` 只取那段。
4. 各工作仓库 `git status --short`、`git worktree list`、`git branch --no-merged`；接了 issue tracker 的仓 `athena issue pull` 一次。

命令输出只取结论：日志用 `tail -n 20` 或 grep，宽表行加 `cut -c1-200`。

## 漏项对账（排刀前必做）

对四个来源逐条判：已交付、部分、未做、作废。

1. 往前至少 3 段交接的「下个会话」与「待用户」（更早的在 `.ai_state/archive/handoff-<月>.md`）。
2. 近两周 `docs/research/*` 的切片表与建议表。
3. SPRINTS 的刀名与状态，含暂停和未合入的分支。
4. roadmap 中 pending / deferred 的条目。

已交付的以 `athena status --archive --json` 和 git log 为准。未做与部分列进刀单并标来源；已在别处做完的补标 done。来源超过约 10 KB 就派只读子 agent 对账，主 agent 抽查。刀单前写一行对账结论：核了哪些来源，补了几刀。

## 排刀

目标、AC 和每刀的走法按 [routes.md](../../pace/references/routes.md) 定。先用表格和用户核对 5 类：已完成、排队中（依赖、能否并行）、延后、预警和风险、待确认（每条附推荐）。再给本会话刀单：路径、仓、写者、能否并行、顺序，落进 SPRINTS。

- 预警和债务排最前；每个工作仓库每会话一刀依赖升级（[stack.md](../../pace/references/stack.md)）。
- 用户说「按推荐」即执行；可逆的先按推荐做，事后列出。
- 用户说过「看过再开工」就等确认；确认后立即派满写者，主 agent 自己的刀与写者并行。
