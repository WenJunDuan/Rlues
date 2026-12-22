# 项目状态（`.ai_state/`）

| 文件 | 内容 | 谁写 |
|---|---|---|
| `_index.md` | 路由（≤3 KB）：path、stage、sprint、next_action、豁免、flags | CLI |
| `sprints/<slug>/` | design.md、log.md、review.json | 主 agent + CLI |
| `roadmap/<slug>/` | roadmap.md、items.yaml | 主 agent + CLI |
| `issues.md` | 唯一问题账，类型 B/G/U/E/D/Q | `athena issue` |
| `queue.md` / `SPRINTS.md` | 执行序与刀单 | 主 agent |
| `archive/` | 已完成的 sprint、账本完成行、旧交接 | `athena ship` / `tidy` |
| `.runtime/` | 证据、审查包；不入库，14 天 / 20 MB | CLI / 门禁 |

归档位置可在 `_index.md` 设 `sprint_archive`：相对路径或专用绝对目录，写入其 `YYYY-MM/slug`；`monthly` 直接写进月包（拒收 Git 忽略的文件）。默认 `archive/sprints/`。改之前先把旧归档迁过去。

## sprint 命令

- 开：`athena sprint start <roadmap>/<item> [--path P]`，或 `--req <file> --path P --slug S`；然后在 design.md 写 `- ACn:` 行。
- 切阶段 `athena sprint stage <id>`；中断用 `pause --resume-when`、`resume <slug>`、`drop <slug> --reason`。resume 失败先看报错里的活跃 sprint，不要接着 drop。
- ship 是最后一次写入：之后再改源码，证据与审查作废。

## 恢复中断

1. `athena status --brief` 加 HANDOFF 顶段；要细节再 `athena status`。
2. 读当前 sprint 的 design.md 与 log.md 末尾，核对工作区与子 agent 是否还在跑。
3. 源码树变了就重跑证据与审查。

## 梳理

刀单超 16 KB 且有已完成行时会提示，一天一次。先 `athena tidy --dry-run` 再 `athena tidy`：只移走状态明确为完成的行到 `archive/ledgers/`，待做、进行中、暂停、看不懂的都留下。状态格只写一个词，带说明的不归档。没做完的内容多，刀单大是正常的。
