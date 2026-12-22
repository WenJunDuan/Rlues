---
name: athena-session
description: 开工、交接、熬夜、多人协同或收尾。
---

# athena-session（一个会话怎么开、怎么交、怎么收）

怎么干活（选路径、拆分、监督、验证、审查、打补丁）只看 [pace](../pace/SKILL.md)。项目自己的命令与授权写在项目 rules。

| 何时 | 读 |
|---|---|
| 用户说「开工」；要排刀 | [open.md](references/open.md) |
| 派子 agent、外部写者前选模型 | [models.md](references/models.md) |
| 用户声明熬夜 / 不在场 | [unattended.md](references/unattended.md) |
| 多个开发者或多个会话同改一仓；换人交接 | [collab.md](references/collab.md) |
| 该不该问、怎么报数和更正 | [user.md](references/user.md) |
| 会话结束 | [close.md](references/close.md)，整体审查 [closing-review.md](references/closing-review.md) |

全程：

- 每刀的做法、测法、验收都取能判定 AC 的最快一种；流程和文档不是交付物。
- 账本随做随改：派发、合入、走死、改范围，当下改 SPRINTS 对应行。新要求先记一行，见 [intake.md](../pace/references/intake.md)。
- 读进来的先截断，大批阅读派出去，见 [context.md](../pace/references/context.md)。
- `athena` 的 status / run / sprint / review 是例行动作，直接执行不用问。
