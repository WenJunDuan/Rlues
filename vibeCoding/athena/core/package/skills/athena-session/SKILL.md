---
name: athena-session
description: 开工、派写者、合入审查、熬夜或收尾。
---

# athena-session（开场 → 执行 → 验证 → 收尾）

用户 2026-10-27 裁定。只放通用流程；项目自己的命令与环境写在项目 rules。进入哪个阶段只读那一份 reference。

| 阶段 | 何时 | Read |
|---|---|---|
| 开场 | 用户说「开工 / 按会话流程」 | [open.md](references/open.md) |
| 写者 | 派工、简报、续做、代提交 | [writers.md](references/writers.md) |
| 选模型 | 派写者 / reviewer 前 | [models.md](references/models.md) |
| 验证 | 每刀、会话末 | [verify.md](references/verify.md) |
| 合入、review 与发布 | collect、prepare、accept、推送 / 发版后 | [merge-review.md](references/merge-review.md) |
| 无人值守 | 用户声明熬夜 / 不在场 | [unattended.md](references/unattended.md) |
| 收尾 | 会话结束 | [close.md](references/close.md)，整体审查 [closing-review.md](references/closing-review.md) |
| 多人协同 | 多开发者 / 多 AI 会话 | [collab.md](references/collab.md) |
| 指令审计 | 定期降熵、closing-review 前 | [instruction-audit.md](references/instruction-audit.md) |
| 纠偏 | agent 跑偏、同一纠正说第二遍 | [principles.md](references/principles.md) |
| VM 验证 | 需要在真实 VM 验证时 | [athena-vm](../athena-vm/SKILL.md) |
| 架构归档 | System 完成、Refactor 改动 ≥5 文件或新增子系统 | [architect-doc](../architect-doc/SKILL.md) |

全程四条：

- 每刀的做法、测法、验收都取能判定 AC 的最快一种；流程和文档不是交付物，不为程序合理或文档齐全多做一步。
- 账本随做随改：派发、合入、走死、改范围时当下改 SPRINTS 对应行，不攒到收尾。
- packet 发出后到 accept 前不动主树（含未跟踪文件）。
- 读账本、日志与命令输出只取在途项和结论行（open.md「读」）。

写入分区以 [stages.md](../pace/references/stages.md) 为准；门禁拦截按 reason 里的参考路径读。

`athena` 的 status / run / sprint / review 是例行动作，直接执行不用问。Refactor/System、多写者、或 review 窗口内还有并行写者，用隔离工作区；子 agent 只为隔离、并行或大批量只读阅读而派（只把结论带回主对话）。长任务在阶段切换处给一行进度。
