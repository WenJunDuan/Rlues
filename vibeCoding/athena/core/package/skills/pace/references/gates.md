# 门禁（Athena 10.1.5）

一个 JS 门禁核（`~/.athena/current/hook.cjs`），三端同一套规则。硬门 fail-closed：拦下并给 reason；提示项只 warn。规则表见 [stages.md](stages.md)。

## 硬门

| id | 何时查 | 放行条件 |
|---|---|---|
| H1 | 写文件前（仓库内、`.ai_state` 外） | 当前 sprint design.md 有 ≥1 条非占位 `- ACn:`（行首锚定，如 `- AC1: 导出 CSV 含表头`） |
| H2 | ship 时 Stop | 主仓 `.ai_state/.runtime/evidence/<sprint>.jsonl` 有 provable、exit 0、tree_sha 等于当前源码树的记录 |
| H3 | ship 时 Stop | `sprints/<slug>/review.json` 的结论与发现满足 reviewer 合同的放行条件，tree_sha 与 AC 摘要匹配当前 |
| H4 | 派子 agent 前 | 红区（Refactor/System 或 `parallel_writers ≥2`）的写者隔离：CC `isolation: worktree`，或任务里写 `worktree: /abs/path`（已注册的非主 worktree）；只读类型或任务含单独一行 `readonly: true` 的不算写者 |
| H5 | 执行 shell 前 | 危险命令表；推送本项目仓库只在 ship、brainstorm、roadmap 或空闲时放行；直接改门禁账本被拦 |

源码树 sha 不含 `.ai_state` 和 design 的 `review_ignore`。改了源码，旧证据和旧 review 就不再对得上——这是设计，不是误拦。

跨仓 sprint（代码在另一个仓、账本在本仓）：design frontmatter 写 `repo: "<路径>"`（绝对路径或相对主检出），并把 `base_commit` 改成该仓的提交；证据与 review 都绑定该仓的源码树，packet 的 Changes 列该仓的改动，账本仓改动不再使它们失效。docs 证据（`grep -F … <file>.md`）认源码树内的 markdown 与 `.ai_state/docs/**` 下的 markdown。

## 证据可证明性（H2）

`athena run [--env K=V] -- <cmd>` 记录 exit 与 tree_sha。`--env` 可多次，注入子进程并写进 command 与独立 env 字段；显式 env 的重放内容保留完整长度（仍脱敏），不采集调用时的隐式 env。变量名任意位置含 KEY、TOKEN、SECRET、PASSWORD、PASSWD、PWD、CREDENTIAL、AUTH、DATABASEURL/DATABASE_URL，或以 PASS 结尾、含 PASS_ 时拒收；仅精确名称 TOKENIZERS_PARALLELISM、MAX_TOKENS、KEYBOARD_LAYOUT、MONKEY 作为误报白名单。白名单也须通过序列化赋值的基线凭据脱敏检查，凭据改走 env 文件。以下判为 unprovable：
- 检查放后台（`&`），或 `||` / `exit` / `exec` 让检查可能不跑；
- 检查后还有非 `&&` 的命令，或管道没开 `pipefail`；
- `trap`、`alias`、函数、`source`（venv activate 除外）、`PATH=` 可能遮蔽检查命令；
- 显式 `--env` 覆盖执行环境族（大小写不敏感）：`npm_config_*` / `NPM_CONFIG_*`、`HOME`、`USERPROFILE`、`XDG_*`、`NODE_*`、`PYTHON*`、`PYTEST_*`、`LD_*`、`DYLD_*`、`BASH_ENV`、`ENV`、`SHELL`、`PATH`、`COMSPEC`、`*_OPTIONS`、`*_OPTS`、`*_ADDOPTS`、`*_CONFIG*`、`*RC`：允许执行并记录，因可改变执行体、配置或测试收集（含 `HOME/.npmrc` 的 script-shell），标记 `validation_shadowable`，不能用作 H2 证据。普通功能开关如 `QUANTUM_AGENT_LIVE`、`CI`、`TEST_MODE` 仍可证明；
- argv[0] 被包装、运行期间源码树变了。
- 测试 exit 0，但输出中任一明确汇总为零用例或全跳过（node `ℹ tests N` / `# tests N` 为 0 或 skipped 等于 tests；pytest `collected 0 items` / `no tests ran` 或全 skipped，支持附加 `N subtests passed` 等计数，含 npm test 包装）：标记零用例，后续非零汇总不能覆盖；未知格式按现状。

reason 字段写明原因；照 reason 改写命令后重跑。

## 提示项（A1–A11）

写者溯源、R/S 的 runtime-verify 与 polish 记录、architecture 更新、记账闭合、design 在实现后改动、指针存在、梳理阈值（含 .ai_state 跟踪文件 >200 KB）、豁免将到期、Bugfix 复现测试被改（`bugfix_test_lock`）、reviewer 与作者同家族（开 `flags.cross_family_review` 后升为 H3 硬门）。warn 不拦；ship 前看一遍。

- A11：design 写了 `stretch:` 却缺 `baseline:` / `budget:`（注释内不算）；补齐再开工。

## 豁免

`athena exemption add --key <key> --until <YYYY-MM-DD> --reason "<理由>"`；同 key 重加替换旧条目。`athena exemption list` 查看，`athena exemption remove --key <key>` 撤销。CLI 写 `_index` frontmatter并回读校验，增删在 issues.md 留 closed 审计行（撤销记录原理由）；审计失败回滚 `_index`。remove 可按原样 key 撤销既有无效条目，add 仍只允许下列 key。

`until` 按 UTC 当天包含，不能早于今天、截止时刻距现在 ≤14 天；reason 必填。key ∈ `h4_worktree`、`skip_runtime_verify`、`skip_polish`、`skip_architecture_check`、`harness_target_outside_repo`、`skip_ac_coverage`（ship 的逐 AC 覆盖；H2 最低证据不受影响）。H2/H3 没有豁免。过期或无效条目被忽略，`athena exemption list` / `athena status` 会列出。

## 熔断与误拦

同一 Stop 拦截连续 3 次：放行本次，并在 issues.md 记一条 G 行。认为是误拦：`athena issue add --type gate --text "<门禁 id + 命令/路径 + 为什么是误拦>"`，请用户决定；不要改写 `.runtime` 或账本绕过。


### run 环境与 monorepo 证据（G-011）

`--env K=V`、行内赋值 `K=V cmd`、`export K=V; cmd` 均检查执行环境族：npm_config_*、UV_*、POETRY_*、PIPENV_*、CARGO_*、HATCH_ENV、VIRTUAL_ENV、GOFLAGS、RUSTC_WRAPPER、GRADLE_USER_HOME、MAVEN_ARGS 及既有 Node/Python/loader/config 族。命令仍执行，但记 `validation_shadowable`、不可证明。PAT/DSN 凭据名和空用户名带密码 URL 不收进显式 env。

安全单调限制：NODE_ENV 和 *RC（含 DATA_SRC）仍沿用基线不可证明判定；本轮不增加豁免。它们可能只影响业务行为，但改为可证明将放宽基线。

monorepo **按包分跑**：进入各包子目录分别 `athena run --covers ACn -- npm test`；记录 `cwd`（相对源码仓根）供重放。`--workspaces` 的任一包或嵌套 suite 出现 runner 的零用例/全跳过摘要，整体均不可证明；非空的后续摘要不抵消先前零执行。

证据归属（按 worktree，不按主仓活跃 sprint）：`athena run` 与 hook 采集器看命令实际作用的目录（cwd，前置 `cd X &&`，检查命令自己的 `--prefix` / `-C` / `--dir` / `--cwd` / `--manifest-path`）。主仓 checkout → `_index` 活跃 sprint；独立 worktree → 依次按 ① 该 sprint design frontmatter `worktree:`（绝对路径或相对主仓）/ `branch:` ② `sprints/<slug>/external-writer.json` ③ 分支名或 worktree 目录名以整词含 `<slug>`（或去掉 `YYYY-MM-DD-` 前缀的 slug）映射到热层 sprint（暂停中的也算）；映射不到：嵌套在主仓目录内的 worktree 仍记活跃 sprint，主仓目录外的不记（stderr 写明原因）。H1 对 worktree 内写入同样按映射到的 sprint 的 design 判定，映射不到才按活跃 sprint。
