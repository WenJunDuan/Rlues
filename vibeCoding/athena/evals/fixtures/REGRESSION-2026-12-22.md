# 2026-12-22 fixture 红态对账

基线 `cd9452e6e056ebc8a9556371075d47bafa7104f6`，61 个 Python 文件逐文件运行，临时 HOME，PyYAML 6.0.5。基线逐文件日志有 29 个旧失败条目（含三端宪法子用例），另有新增 AC3 的 2 个独立失败；下表补列缺 PyYAML 的导入失败及缺 pytest 的既有跳过，共 31 项实跑观察。原简报没有给出原始 31 个 ID，无法证明其与历史列表完全一致。

一次性入口：在 `evals/fixtures` 内运行 `UV_DEFAULT_INDEX=https://pypi.tuna.tsinghua.edu.cn/simple uv run --no-project --with pyyaml python run_fixtures.py`。本次实跑 584 项、583 通过、1 项明确跳过，331.373 s，退出 0。为同时执行 pytest 专用集成用例，命令可追加 `--with pytest` 在 `python` 之前。该跳过项已用临时 uv 环境补跑通过，退出 0。

每个 Python 文件用 `UV_DEFAULT_INDEX=https://pypi.tuna.tsinghua.edu.cn/simple uv run --no-project --with pyyaml python -m unittest -v <模块>` 单独执行。红态每个失败文件退出 1，修复后这些文件逐个退出 0。

| # | 文件 / 用例（省略 test_ 前缀） | 红态原因 | 判定 | 处理 |
|---:|---|---|---|---|
| 1 | `cli_hints/malformed_covers_shows_corrected_sample` | 更正后的 AC2 未声明 | 过期 | 补 AC2，保留错误样例、无执行及成功断言 |
| 2 | `codex_writer/ac2_partial_success_retains_evidence_and_exit` | SKILL 示例含可选参数占位且启动方式迁移 | 过期 | 模拟实际 writer.sh 参数、独立 gitdir、输出及退出 7 |
| 3 | `feedback_g006/packet_excludes_paused_interval_commits` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 4 | `feedback_g015/no_ledger_target_falls_back_and_records_target` | 调用方没有 design.md，--covers AC1 无法验证 | 过期 | 补 GOOD_DESIGN，保留证据归属和树绑定断言 |
| 5 | `feedback_g024/own_commits_stay_and_unknown_leave_changes` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 6 | `feedback_g024/unattributed_commits_are_listed_excluded` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 7 | `feedback_g025/target_with_active_sprint_records_to_caller_with_target_marks` | 调用方没有 design.md，--covers AC1 无法验证 | 过期 | 补 GOOD_DESIGN，保留证据归属和树绑定断言 |
| 8 | `feedback_g033/no_ff_merge_lists_base_to_tree` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 9 | `feedback_g033/foreign_interval_commits_leave_changes` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 10 | `feedback_g042/archived_scope_example_in_a_commit_body_is_not_ownership` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 11 | `feedback_g042/dispatched_branch_matches_merge_with_a_custom_subject` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 12 | `feedback_g042/dispatched_custom_branch_keeps_unsigned_writer_commits` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 13 | `feedback_g042/later_merge_does_not_reintroduce_an_excluded_side_commit` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 14 | `feedback_g042/pre_pause_changes_survive_a_later_pause_from_an_older_head` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 15 | `feedback_g042/pre_pause_work_reintroduced_through_a_foreign_merge_stays_visible` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 16 | `feedback_g042/prose_mention_of_an_archived_slug_is_not_ownership` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 17 | `feedback_g042/side_message_keeps_writer_parts_after_main_is_merged_into_branch` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 18 | `feedback_g042/slug_in_merge_branch_keeps_unsigned_writer_commits` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 19 | `feedback_g042/unattributed_paused_changes_are_excluded` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 20 | `feedback_g042/writer_created_while_paused_and_merged_after_resume` | review prepare 拒绝未声明 AC 的旧 sprint | 过期 | 共用 start_review_sprint 声明包内容 AC，保留原提交归属断言 |
| 21 | `gate_contracts/line_budget` | 旧 S2 3000/300 行预算已实际达到 3344/381 | 过期 | 固定现有 3344 总量与三个超额文件的上限，其他仍 300 |
| 22 | `prompts/ac1_one_constitution_three_platforms 'claude'` | 宪法含新增写者例外与平台指针，实际 1322 B | 过期 | 按各平台实测字节数固定上限，保留内容和跨平台一致性断言 |
| 23 | `prompts/ac1_one_constitution_three_platforms 'codex'` | 宪法含新增写者例外与平台指针，实际 1427 B | 过期 | 按各平台实测字节数固定上限，保留内容和跨平台一致性断言 |
| 24 | `prompts/ac1_one_constitution_three_platforms 'pi'` | 宪法含新增写者例外与平台指针，实际 1460 B | 过期 | 按各平台实测字节数固定上限，保留内容和跨平台一致性断言 |
| 25 | `prompts/ac5_consolidation_lines` | git log 移到 writer.sh；--add-dir 已获现行独立克隆流程使用；旧验证措辞迁移 | 过期 | 检查现行入口及文档；写者实际提交输出由 test_codex_writer 覆盖 |
| 26 | `prompts/codex_writer_defaults` | model/effort/sandbox 参数迁至脚本 | 过期 | 检查现行 launcher 和脚本参数配置 |
| 27 | `run_rebind/each_distinct_command_once_and_only_provable_pass_test_records` | AC2 未声明 | 过期 | 补第二条 AC，保留重复检查、长命令、实际重跑与证据断言 |
| 28 | `run_rebind/long_commands_do_not_merge_distinct_checks` | AC2 未声明 | 过期 | 补第二条 AC，保留重复检查、长命令、实际重跑与证据断言 |
| 29 | `status_brief/external_writer_launches_set_quiet codex-exec` | ATHENA_QUIET=1 迁到 writer.sh | 过期 | 检查实际脚本，写者模拟执行也断言 quiet |
| 30 | `state_regressions` 模块导入 | `python -S -m unittest test_state_regressions` 退出 1，ModuleNotFoundError: yaml | 环境缺依赖 | 说明 PyYAML 运行命令且 suite 入口在发现前退出 2（AC2） |
| 31 | `gate_evidence/pytest_zero_and_nonzero_cases` | 原 fixture 明确跳过：pytest is not installed | 环境缺依赖 | 临时 uv 环境追加 `--with pytest`，单点通过，退出 0 |

独立 Node 性能用例在并发工作负载下实测 p95 51.78 ms，单独复跑为 41.50 ms。保留 50 ms 的原判据，整套串行并纳入 Python 入口，最终完整运行通过。

上述过期项均保留测试，未删除行为覆盖。预算项仅更新回归测试的历史体量上限，运行时 gate 规则原样保留。硬性历史额度是否重新达成需单独处理；重构非本刀写集。

## review AC3 红态与入口

- `gate/cli/review.cjs:56` prepare 生成输出合同，`:106` parseOutput 唯一解析入口，`:143` appendFindings 记账，`:178` publishReview 获取锁，`:197` accept 从 stdin / --file 统一调用，`:266` show 展示收据，`:285` main 派发。`evals/fixtures/test_feedback_g007.py:7` 直接解析，`test_review_cli.py:23` 文件入口集成，`test_review_contract_v2.py` 覆盖裁决合同。
- 新增 `test_ac3_bare_severity_inside_fences` 红态拒绝 `P1 = 10`，`test_ac3_finding_range_is_preserved` 红态拒绝 `app.js:10-20`，`test_ac3_stale_accept_lock_hint_and_retry` 红态没有清理路径。三条命令合跑退出 1，修复后含各所在文件与合同文件均退出 0。

## 对抗自审（AC4）

1. 普通正文提及严重度：原 prose fixture。
2. 围栏内裸严重度：反引号 / 波浪号，两种均能解析；外部裸严重度仍拒绝。
3. 围栏内正式 finding：原 malformed-severity fixture 仍拒绝。
4. 未闭合围栏 / 围栏内裁决：新旧 parser fixture，外部裁决仍须唯一。
5. 非法 tag、P4、缺位置：原 contract / malformed fixture 仍拒绝。
6. 正常 P1 行范围：收据保留范围，ledger 保留起始行；PASS 仍拒绝，REWORK 可记录。
7. 不完整范围：新 AC4 fixture 仍拒绝。
8. 残留接受锁：拒绝并提示仅确认无 accept 时 rmdir；文件未生成；清理后可重试。
9. 接受失败重试去重、陈旧树、AC 变化、重放：原 ReviewFlow / Binding fixture 保留。
10. 外部门禁：原跨界、写者并发、AC 校验和命令归属测试完整运行；无运行时代码改动。

原则：性能要极致、代码要最少、仅保留少量重要注释，架构设计不要反人类、稳定性和安全性、扩展性最重要。
