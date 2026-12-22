# 门禁

> 何时读：被拦了想知道条件；证据记成不可证明；要申请豁免。

三端同一个门禁核（`~/.athena/current/hook.cjs`）。硬拦只留给四类：不可逆、对外、泄密、伪造完成；流程类只提示，由 `athena ship` 核对。提示同一原因每会话一次，合计不超过 1,500 字节。规则表见 [stages.md](stages.md)。

## 硬门

| id | 何时查 | 放行条件 |
|---|---|---|
| H1 | 写仓库内、`.ai_state` 外的文件时提示；ship 拒绝 | 当前 sprint design.md 有 ≥1 条非占位 `- ACn:`，如 `- AC1: 导出 CSV 含表头` |
| H2 | ship | 有可证明、exit 0、源码树一致的 `athena run` 记录；每条 AC 有覆盖 |
| H3 | ship | review.json 满足 reviewer 合同，源码树与 AC 摘要一致 |
| H4 | 派子 agent | `parallel_writers ≥2`，或 Refactor / System 的第二个写者，必须隔离；第一个只提示。见 [execution.md](execution.md) |
| H5 | 执行 shell | 不在危险命令表；推送本项目只在 ship、brainstorm、roadmap 或空闲时；不直接改门禁账本 |

- H2 / H3 由 `athena ship` 强制。停止时同一 sprint 同一原因最多拦两次，第三次放行并在 issues.md 记一行，之后不再重复；换了原因、sprint 或通过一次后重新计。开了 `cross_family_review`，同族或家族未知一直拦。只读会话（`ATHENA_READONLY=1`、计划模式）不拦停止。
- 源码树不含 `.ai_state` 和 design 的 `review_ignore`。改了源码，旧证据和旧审查就对不上。
- 审查 3 轮内直接走；第 4 轮起要 `review prepare --user-approved`，仅用户亲口同意时使用。
- 跨仓 sprint：design 写 `repo: "<路径>"`，`base_commit` 用那个仓的提交，证据与审查绑定那个仓。
- docs 证据（`grep -F … <file>.md`）认源码树内的 markdown 与 `.ai_state/docs/**`。

## H5 认得什么

目标按命令文本能证明的值判断：变量在命令最前面用字面值赋一次；`for x in a b` 的字面列表；`cat` / `tee` 写文件的引号 heredoc 正文算数据。`find … -delete` 按起点判，当前 worktree 与临时目录内放行；`--mirror` 算强推。证明不了的照旧拦：命令替换取的值、`source` / `eval` 之后的变量、接在 `&&` 后又被 `;` 断开的赋值、循环体里的 `cd`。

## 证据可证明性

以下记为不可证明，照 reason 改写后重跑：

- 检查放后台，或 `||` / `exit` / `exec` 让它可能不跑；检查后还有非 `&&` 的命令；管道没开 `pipefail`。
- `trap`、`alias`、函数、`source`（venv activate 除外）、`PATH=` 可能遮蔽检查命令；检查命令被包装。
- 设了会改变执行体的环境变量：`HOME`、`PATH`、`NODE_*`、`PYTHON*`、`npm_config_*`、`UV_*`、`CARGO_*`、`*_OPTIONS`、`*_CONFIG*`、`*RC` 等。`CI`、`TEST_MODE` 这类功能开关不影响。
- 运行期间源码树变了；输出汇总为零用例或全跳过。

`athena run --env K=V` 可多次；名字像凭据的变量拒收，改走 env 文件。monorepo **按包分跑**：进各包目录分别 `athena run`；`--workspaces` 里任一包零用例，整条不可证明。

证据记到哪个 sprint，看命令实际作用的目录：主检出记活跃 sprint；独立 worktree 按 design 的 `worktree:` / `branch:`、`external-writer.json`、分支或目录名含 slug 依次映射；都对不上的，主仓目录外不记。

## 豁免

`athena exemption add --key <key> --until <YYYY-MM-DD> --reason "<理由>"`，≤14 天，`list` / `remove --key` 查看与撤销。key：`h4_worktree`、`skip_runtime_verify`、`skip_polish`、`skip_architecture_check`、`harness_target_outside_repo`、`skip_ac_coverage`。
