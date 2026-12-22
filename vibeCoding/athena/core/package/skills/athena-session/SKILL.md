---
name: athena-session
description: 开工、派写者、合入审查、熬夜或收尾。
---

# athena-session（一条开发链，走到哪段读哪份）

项目自己的命令与授权写在项目 rules，这里只放通用做法。

| 段 | 何时 | 读 |
|---|---|---|
| 1 开工定目标 | 用户说「开工」；新目标 | [open.md](references/open.md) |
| 2 选路径与技术栈 | 定路径、引入库、查平台能力 | [stack.md](references/stack.md) |
| 3 拆分并行 | 定开几个任务、写简报 | [writers.md](references/writers.md)，选模型 [models.md](references/models.md) |
| 4 监督 | 写者在跑、续做、返工 | [supervise.md](references/supervise.md) |
| 5 验证与审查 | 每刀证据、合入、送审、推送后 | [verify.md](references/verify.md)、[merge-review.md](references/merge-review.md) |
| 6 收尾清理 | 会话结束 | [close.md](references/close.md)，整体审查 [closing-review.md](references/closing-review.md) |
| 7 依赖与补丁 | 每会话一刀；安全补丁 | [stack.md](references/stack.md)「依赖与补丁」 |

| 场景 | 读 |
|---|---|
| 多个开发者或多个会话同改一仓 | [collab.md](references/collab.md) |
| 用户声明熬夜 / 不在场 | [unattended.md](references/unattended.md) |
| 给提示词、技能、rules 瘦身 | [instruction-audit.md](references/instruction-audit.md) |
| 要在真实 VM 验证 | [athena-vm](../athena-vm/SKILL.md) |
| System 完成、Refactor ≥5 文件、新增子系统 | [architect-doc](../architect-doc/SKILL.md) |

全程：

- 每刀的做法、测法、验收都取能判定 AC 的最快一种；流程和文档不是交付物。
- 账本随做随改：派发、合入、走死、改范围，当下改 SPRINTS 对应行。
- 读账本、日志和命令输出只取在途项与结论行；大批量阅读交只读子 agent，只带回结论。
- `athena` 的 status / run / sprint / review 是例行动作，直接执行不用问。
- Refactor / System、多写者、或 review 窗口内还有并行写者时，写者用隔离工作区。
