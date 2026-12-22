# 决策记录（ADR）

> 何时读：选了一条难回头的路。

选了难以回退、或会约束后续 sprint 的路（数据模型、协议、依赖、架构边界）才写；可逆的实现细节不写。

- 位置 `.ai_state/decisions/<YYYY-MM-DD>-<slug>.md`，一事一档；模板 `{{athena:TEMPLATES_DIR}}/decision.md`。
- 至少两个选项各写优缺点，决定一句话，影响写对后续的约束。
- 推翻旧决定：新档写 `supersedes`，旧档改 `status: superseded`，不删旧档。
- 反复用得上的经验写成 rules 条目或守卫；一次性的记在 log.md。
