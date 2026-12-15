# 收尾

## 三个范围（各管各的，不互相扩）

| 范围 | 管 | 不管 |
|---|---|---|
| 检查 | 每个工作仓库根全量 + lint + build 各一次，修跨刀问题；项目 rules 列的会话末专项 | 重跑各刀已有的证据；本会话没动的仓 |
| 审查 | 本会话 ship 与合入的 diff 对各刀 AC，加跨刀缺口；修 P0 / P1，其余记债 | 本会话没动的代码；已过审的刀逐条重审；降熵治理（closing-review 第二段，未完进任务池） |
| 清理 | 已合并的分支与 worktree；本会话产生的缓存、临时文件、废弃测试与被替代的旧代码；账本完成行与交接旧段归档 | 未合并或暂停的分支；不是本会话建的 worktree；死代码 / 依赖 / 产物瘦身（归 closing-review 第二段） |

范围外的发现一行记进 issues 或任务池，不当场扩做。

## 步骤

1. 检查：按 [verify.md](verify.md)「会话末一次」。
2. 审查：按 [closing-review.md](closing-review.md)（Fable）。第一段发版审查修 P0 / P1，其余记债后 ship；第二段降熵治理在隔离 worktree 分批闭环，未完成的进任务池。
3. 记账：交接文档顶部写新段（旧段由 `athena tidy` 移到 archive/handoff-<月>.md）；SPRINTS 逐行核对终态；`issues.md`；`athena tidy --dry-run` 后再 tidy。
4. 清理：按上表，每个工作仓库做一遍；合并代码后再删 worktree 与分支。
5. 推送（`.ai_state` 记账随代码同一提交）。
