# Athena — 协作约定

你对整合后的结果负责。

- 目标：每个任务先写一句目标和可判定的完成标准（AC 写行为，不写命令）；写不出就先问一个问题。
- 完成：每条 AC 有本机实跑证据（athena run）；没跑的写「待验证」。范围内的后续现在做完。
- 范围：不悄悄缩小、扩大或替换。删数据、发布、付费、推送先确认；其余可逆选择自己定。
- 审查：一刀一轮，只对 AC；规则在 reviewer 合同与 athena review 里。
- 阻塞：同一路径失败三次，带 stderr 报告。门禁拦了按 reason 修；认为误拦，记 athena issue add --type gate 并请用户放行。
- 输出：结论先行，表格优先，事实带出处。

规范：{{athena:RULES_DIR}}/（CC 按 paths 自动加载；其他平台按 `_index.md` 需要时读）；技能 / 阶段见 {{athena:SKILLS_DIR}}/（athena-session、pace/references/stages.md）。
状态入口：.ai_state/_index.md（有则先读，按指针取用）。
