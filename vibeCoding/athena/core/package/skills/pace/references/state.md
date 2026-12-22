# 项目状态（`.ai_state/`）

> 何时读：不知道东西该写哪、要找旧档、刀单太大、中断后恢复、收尾梳理。

## 三层

热层每个会话开场读，合计 ≤12 KB；温层用到才查，只取要的那段；冷层平时不读。

| 层 | 文件 | 只管这一件事 | 谁写 | 留多久、到期去哪 |
|---|---|---|---|---|
| 热 | `_index.md` ≤3 KB | 现在在哪个 sprint、哪一步 | CLI | 一直在，原地改写 |
| 热 | `HANDOFF.md` 顶段 ≤6 KB | 给下个会话：在途、待用户、坑 | 主 agent | 写了新段，旧段移到 `archive/handoff-<月>.md` |
| 热 | `SPRINTS.md` 的在做分区 | 唯一任务清单：做什么、顺序、状态 | 主 agent；ship 改状态 | 没做完的一直留；了结满一周移到 `archive/ledgers/` |
| 温 | `issues.md` | 唯一问题账 | `athena issue` | 开着的一直留；关闭后按月移走 |
| 温 | `sprints/<slug>/` | 一刀的 design、log、review | 主 agent、CLI | ship 时归档，两个月前的打成月包 |
| 温 | `roadmap/<slug>/` | 大需求怎么切、依赖谁；排第几只看刀单 | 主 agent、CLI | 不清理 |
| 温 | `decisions/` `architecture/` `requirements/` | 为什么这样定、现在长什么样、用户要什么 | 主 agent | 不清理；被推翻只改 status |
| 温 | `docs/` | 调研、报告、夜间日志、验收截图 | 主 agent、只读代理 | 带日期的满一周，没人引用且没有未完成行 → `archive/docs/<月>/` |
| 冷 | `archive/` | 以上移走的东西 | `athena ship`、`tidy` | 不删；`archive/README.md` 按旧名找新位置 |
| 冷 | `findings.jsonl` `metrics.jsonl` | 审查发现与轮次，给 `athena status --metrics` | `athena review accept` | 发现满 90 天或 128 KB 移到 `archive/` |
| 冷 | `.runtime/` | 证据、审查包、缓存；不入库 | CLI、门禁 | 14 天或 20 MB 直接删 |

再久也不清理的还有：项目 rules 里的用户裁定、发布与迁移记录、授权与安全记录、被现行文件引用的设计。旧项目的 `queue.md` 照常能读；有 `SPRINTS.md` 时用 `athena tidy --layout` 并进去。

## 读大刀单

| 要什么 | 命令 |
|---|---|
| 有哪些分区、各几行没完 | `athena status --sections` |
| 一个分区；加 `--brief` 每行一句 | `athena status --section "<名>"` |
| 在做什么、某一刀排第几 | `athena status --where <刀名>` |

## 梳理

收尾时先 `athena tidy --dry-run`，看三类清单再 `athena tidy`：归档的、直接删的、留下的和原因。只移走写明了结的行，看不懂的留下。`.runtime` 里不是 athena 写的过期文件只列名字和大小，看过没用才加 `--purge`。`--layout` 给刀单加分区索引、并掉 `queue.md`。

归档位置可在 `_index.md` 设 `sprint_archive`：相对路径或专用绝对目录，写入其 `YYYY-MM/slug`；`monthly` 直接写进月包（拒收 Git 忽略的文件）。默认 `archive/sprints/`，改之前先把旧归档迁过去。

## sprint 命令

- 开：`athena sprint start <roadmap>/<item> [--path P]`，或 `--req <file> --path P --slug S`；然后在 design.md 写 `- ACn:` 行。
- 切阶段 `athena sprint stage <id>`；中断用 `pause --resume-when`、`resume <slug>`、`drop <slug> --reason`。resume 失败先看报错里的活跃 sprint，不要接着 drop。
- ship 是最后一次写入：之后再改源码，证据与审查作废。

## 恢复中断

1. `athena status --brief` 加 HANDOFF 顶段；要细节再 `athena status`。
2. 读当前 sprint 的 design.md 与 log.md 末尾，核对工作区与子 agent 是否还在跑。
3. 源码树变了就重跑证据与审查。
