# Athena 10.10.0 发布说明

本说明适用于仓库中的 10.10.0 构建。运行 `node vibeCoding/athena/build.mjs` 生成安装包，安装器入口为 `vibeCoding/dist/athena/10.10/cli.cjs`。平台选择、安装预演和回滚步骤见 [安装指南](INSTALL.md)。

- 外部派工用 `writer dispatch` 登记，收回用 `writer collect`。同一项目在途上限为 4，跨 worktree 共享，`athena writer limit <n>` 可临时调整。模型清单见 [写者分档](../core/package/skills/athena-session/references/models.md)。
- PreToolUse 拒绝越界或目标不明的 `rm -rf`、强制推送、工作树不干净或无法核实的 `git reset --hard` 和数据库客户端的 DROP。普通推送仍受原阶段约束。
- 会话中途跑根全量时提示单点范围。ship 阶段免提示，会话末已回到 idle 时可在收尾命令前加 `ATHENA_SESSION_END=1`。该标记只影响性能提示。
- 审查前把 design.md 的每个 AC 写成唯一的正整数编号与行为句。`--covers AC1,AC2` 只引用本次验证归属的设计中已声明的编号。

- 用 `athena status --brief` 查看当前 sprint、队列和紧急问题；`athena status --metrics` 看 review 轮次、reviewer token 与墙钟。用 `athena status --section "<名>"` 只读刀单的一个分区；用 `athena tidy --dry-run` 预览要归档、要删和留下的三类清单。
- 用 `athena doctor --context` 检查各层载入的上下文。Quantum 产品技能随项目包分发，按项目启用。
- `athena issue pull` 列出可认领的 issue。`athena sprint start --issue <n>` 将工作绑定到跟踪单。真实 tracker 平台联调仍待验证。

当前版本的协作流程与适配器变更见 [CHANGELOG](CHANGELOG.md)。项目状态迁移步骤见 [迁移指南](MIGRATION.md)。
