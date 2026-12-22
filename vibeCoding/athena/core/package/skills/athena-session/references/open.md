# 开场（用户说「开工 / 按会话流程」即执行）

## 读（不整读任何账本；目标合计 ≤12 KB）

1. `athena status --brief`（≤2 KB；队列默认前 5 项，`--limit 1..10`）。
2. `.ai_state/HANDOFF.md` 顶段：`grep -n '^# ' .ai_state/HANDOFF.md` 定位，`sed -n '<起>,<止>p'` 只读最新标题至下一同级标题前（多仓每个账本都查）。
3. SPRINTS / queue 只读在途：`grep -n '^## ' .ai_state/SPRINTS.md` 定位，`sed -n '<起>,<止>p'` 读本会话与「待做」分区；查单条用 `grep -n '<刀名>'`。
4. 各工作仓库 `git status --short`、`git worktree list`、`git branch --no-merged`；冒烟要用的端口；接了 issue tracker 的仓 `athena issue pull` 一次（不常驻）。

不读：已完成分区、归档、决策日志与 issues 全表（要哪条 grep 哪行）。摘要不足时按条目定位原文。

命令输出只取结论行：日志、构建、测试输出用 `tail -n 20` 或 grep 结论；宽表行加 `cut -c1-200`；不把整段日志或超长命令行打进上下文。大批量阅读交只读子 agent，只带回结论。

## 漏项对账（排刀前必做；11-23 BQ 开场只读交接顶段漏排 9 刀，用户追问才补）

1. 往前至少 3 段交接的「下个会话」与「待用户」清单（HANDOFF 只留顶段；更早的段由 `athena tidy` 归档在 `.ai_state/archive/handoff-<YYYY-MM>.md`，从文件末尾往前读，只取这两个清单）。
2. 近两周 `docs/research/*` 的切片表与「建议 / 先做」表。
3. SPRINTS / queue 里的刀名（只取刀名与状态两列），含未完成 sprint（暂停 / 未合入分支）。
4. roadmap 中 pending / deferred 的条目。

逐条对照已 ship 的 sprint（`athena status --archive --json` 列出新旧目录和月包成员，多仓都查）与 git log，判为已交付、部分、未做、作废；未做与部分列进刀单并标来源；roadmap 条目已在别处做完的补标 done。来源合计超过约 10 KB 就派只读写者对账，只带回判定表，主 agent 抽查后落账。刀单前附一行对账结论（核了哪些来源，补了几刀）。

## 核对与排刀

先用表格和用户核对 5 类，再给计划：

| # | 类 | 内容 |
|---|---|---|
| 1 | 已完成 | 上个会话 ship 的 sprint 与要点 |
| 2 | 排队中 | 按 queue 顺序，标依赖、能否并行 |
| 3 | 延后 | deferred 项与等用户裁定的事项 |
| 4 | 预警和风险 | 开放债务、已知坑、环境注意点 |
| 5 | 待确认 | 需用户拍板的问题，每条附推荐 |

然后给本会话 sprint 清单：每刀写路径、仓、写者、能否并行、预估，排好执行顺序。清单落进 SPRINTS 的本会话分区（格式见 docs.md「账本」），之后随做随改。

- 预警和债务排最前，避免越积越多导致后续 sprint 偏移；延迟或堵塞的项按进度判断是否加入。
- 每个工作仓库每会话排一刀依赖升级，latest 以包管理器官方查询（如 `npm view <pkg> dist-tags`）为证。
- 用户说「按推荐」即执行；可逆的选择先按最优推荐做，事后列出请用户确认。
- 计划确认后立即派满写者；主 agent 自己的刀与写者并行，不串行做完一刀再派下一刀（11-17 BG：主 agent 独做预警刀约 1 小时，期间无写者在跑）。
- 设计从第一性原理推（这件事必须带什么、谁看、怎样算完），不凭印象拍板；不确定先查 Claude Code / Codex / Grok 怎么做，再查开源实现。

归档位置可在 `.ai_state/_index.md` 的 frontmatter 设置 `sprint_archive`，缺省为 `archive/sprints/YYYY-MM/slug`。值为项目根相对路径或安全的绝对目录时，归档写入该目录的 `YYYY-MM/slug`，外置归档不纳入 Git，需由项目自行保管；值为 `monthly` 时，直接写入 `.ai_state/archive/YYYY-MM.tar.gz` 的月份/slug 成员（有历史月包则沿用其格式）。月包模式拒收 Git 忽略文件，以免把私有文件放进跟踪的月包。路径需为专用目录，拒绝 HOME 根、系统目录、其他仓库、活跃状态目录。变更配置时应先把已有外置归档迁移到新位置。归档列表读旧默认目录，及当前配置目录和月包。
