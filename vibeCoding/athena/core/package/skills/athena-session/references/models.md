# 模型与写者分层

> 何时读：派人之前选模型和档位；同一检查不过要升档。

按难度选写者与审查者。用户点名优先；项目有自己的分工表时以项目为准。用户 2026-12-22 定。

| 任务 | 用 | 升级 |
|---|---|---|
| 代码：简单、中等、难 | Opus 5.6 medium | 同一检查返工一次仍不过 → high → xhigh |
| 代码：系统级（跨仓 / 并发 / 安全 / 数据迁移） | Opus 5.6 high | → xhigh → max，max 只给卡住的那一处 |
| 设计、诊断 | Opus 5.6 high | xhigh |
| 文档、记账、分类抽取、批量改名 | Sonnet 5.6 low | Sonnet 5.6 medium |
| 审查 | 与写者不同族：Claude 写 → `gpt-6.3-astra` high；codex 写 → Opus；单刀小审可用全新会话的 Opus 5.6 medium | 发版前一轮必须异族 |
| 联网查资料 | grok（先 `grok models` 探活），只摘事实带出处 | — |
| Fable | 默认不用；Opus max 仍卡住或用户点名时当第二意见 | — |

外部写者显式指定的模型限 `gpt-6.2-sol`、`gpt-6.3-astra` 和 `grok-*`。`writer dispatch` 检查模型与项目在途数，`writer collect` 释放名额。用户点名或 Claude 额度不足时，普通任务交 `gpt-6.2-sol` high，较难交 `gpt-6.3-astra` high。

- 派 Claude 子 agent 每次写明 model 与 effort，不靠继承。
- 升档凭同一简报、同一检查的失败，不凭感觉难；升档原因写进刀单。
- review 用全新会话，不复用写者上下文。
- 第二意见 = 同一简报交另一族模型，不是同族换个说法。
- 简报必写项见 [writers.md](../../pace/references/writers.md)「简报」。
- `.ai_state` 的 design / ADR 由主 agent 写；流水记账可交 Sonnet 起草，主 agent 核对。
