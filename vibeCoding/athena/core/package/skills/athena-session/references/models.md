# 模型与写者分层

唯一来源（10.4 收编本机 `~/.claude/rules/models.md`，按需读，不常驻）。用户 2026-12-06 CN 晚裁定（取代此前各版，含 12-04「codex 无额度」与 12-05「review 用 Opus」）：按难度分档选模型，自当日起生效。派子 agent / workflow / 外部写者时按此选择。

| 难度 | 写者（开工） | review |
|---|---|---|
| 一般、普通、稍难 | codex（模型名见项目 session-workflow.md） | 写者以外的另一族：codex 写 → Opus 审 |
| 较难、很难、系统级（跨模块 / 跨仓 / 安全） | Opus 5.5（`opus`） | codex 审（异族） |
| 超难、超级系统级 | Fable（`fable`） | Opus 或 codex 审 |

| 模型 | 其他用途 |
|---|---|
| codex | review 主力；只读诊断 |
| grok（先 `grok models` 探活） | 只查资料（摘事实带出处）、对账、简单写入；对照分析、设计、完善与 review 不用 grok，交 Claude（用户 12-07 CP） |
| Fable | 只做设计与难度升级（Opus 两轮搞不定再升）；盲法消融评判；会话末整体审查只在用户点名时用 |
| Haiku 5.5（`haiku`） | 只产出文字材料（README、交接草稿、资料整理、发布说明）；事实由写者族核对后落盘 |
| Sonnet 5.5 | 不用 |

- review 用全新会话，不复用写者上下文；写者与 reviewer 不同族优先。
- 升级链：同一简报、同一检查 codex 两轮不过 → Opus → Fable；中途升档凭这两次失败，不凭感觉难。
- 推理档位按活定，不默认最高：常规写与审 high；较难 / 系统级 xhigh；机械改动（批量替换、记账、格式化）降一到两档；对账与只读核实用便宜档。用量异常先降档再查。
- 第二意见 = 同一简报交另一族模型，不是同族换个说法。
- 简报必写项见 [writers.md](writers.md)「派工」（唯一来源）。
- `.ai_state` 记账（design / log / ADR）由主 agent 写。
