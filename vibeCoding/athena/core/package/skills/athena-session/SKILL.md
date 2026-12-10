---
name: athena-session
description: 开工、派写者、合入审查、熬夜或收尾。
---

# athena-session（开场 → 执行 → 验证 → 收尾）

用户 2026-10-27 裁定。适用于用 Athena 管理 sprint、多写者协作的会话。项目自己的命令与环境细节写在项目 rules，本 skill 只放通用流程。

## 阶段

| 阶段 | 何时 | 要点 | Read |
|---|---|---|---|
| 开场 | 用户说「开工 / 按会话流程」 | 读交接 / 队列 / 状态，漏项对账；表格核对 5 类，再给 sprint 清单；确认后立即派满写者 | [open.md](references/open.md) |
| 写者 | 派工、简报、续做、代提交 | 并发上限、原型择优、简报五要素与十段、回报、返工换新写者 | [writers.md](references/writers.md) |
| 选模型 | 派写者 / reviewer 前 | 按难度分档，写者与 reviewer 异族 | [models.md](references/models.md) |
| 验证 | 每刀、会话末 | 每刀本刀测试 + 一条功能测试 + 守卫快检 + typecheck；会话末根全量一次；证据单条 `athena run`；数字先测基线 | [verify.md](references/verify.md) |
| 合入、review 与发布 | collect、prepare、accept、推送 / 发版后 | packet 发出后到 accept 前不动主树（含未跟踪文件）；先 accept 落盘再改；推送后盯 CI / 部署并回读 | [merge-review.md](references/merge-review.md) |
| 无人值守 | 用户声明熬夜 / 不在场 | 过夜契约四件套、决策日志、回来摘要 | [unattended.md](references/unattended.md) |
| 收尾 | 会话结束 | 全量 + 整体 review（[closing-review.md](references/closing-review.md)）→ 交接 / tidy → 清理 → 推送 | [close.md](references/close.md) |
| 多人协同 | 多开发者 / 多 AI 会话 | 写集不相交、认领一行、一个人类 DRI、主干为准 | [collab.md](references/collab.md) |
| 指令审计 | 定期降熵、closing-review 前 | 盘点 → 先机制化再删 → 盲法消融 | [instruction-audit.md](references/instruction-audit.md) |
| 纠偏 | agent 跑偏、同一纠正说第二遍 | 按名点原则，要它说明改了哪个决定 | [principles.md](references/principles.md) |
| VM 验证 | 需要在真实 VM 验证时 | 注册环境与体检 | [athena-vm](../athena-vm/SKILL.md) |
| 架构归档 | System 完成、Refactor 改动 ≥5 文件或新增子系统 | 更新当前架构档 | [architect-doc](../architect-doc/SKILL.md) |

进入哪个阶段就读哪份 reference，不整读。写入分区以 [stages.md](../pace/references/stages.md) 为准；门禁拦截按 reason 里的参考路径读。

`athena` 的 status / run / sprint / review 是例行动作，直接执行不用问。Refactor/System、多写者、或 review 窗口内还有并行写者，用隔离工作区；子 agent 只为隔离、并行或大批量只读阅读而派（只把结论带回主对话）。长任务在阶段切换处给一行进度。
