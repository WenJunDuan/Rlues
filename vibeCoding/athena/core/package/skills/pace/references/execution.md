# 派工、隔离、整合

## 写入分区

绿 / 黄 / 红三区的条件与谁写以 [stages.md](stages.md)「写入分区」为准（由 `core/pace/stages.yaml` 生成，写者规则单一真源）；黄区默认主 agent 直做。

review 窗口内（prepare 到 accept 之间）还有并行写者（含文档）时，也按红区隔离：设 `parallel_writers: 2` 让 H4 生效；否则源码树一变，review 就作废。

改动对象在仓库外（安装态 harness）时 worktree 无效：设豁免 `harness_target_outside_repo`，逐文件备份，单写者串行。

只读子 agent 不算写者，H4 不拦：Explore、Plan、architect、reviewer 等只读类型直接派；general-purpose 等可写类型做只读调研或只写仓库外路径（如 `/tmp`）时，任务里单独一行 `readonly: true`。只凭这一行判定，「只读」散文不算；带这行的 agent 不得写本仓库。

## 派工模板

任务消息给：角色、sprint、绝对工作目录、基线 commit、允许写集、要满足的 AC、验证命令、交回内容。固定两句：
- 内部子 agent「不带 `model:`（用户点名除外）」，外部写者按 athena-session 的模型分档。
- 「commit 署名按你会话的 attribution 规则」。

architect 简报点名本次需要的 pace reference（如 decisions.md / execution.md），不预载 architect-doc；polish-worker 只预载 polish。

子 agent 到轮数上限返回实际进度，不算完成；续做用 SendMessage 发给同一个 agent（CC），不另派新 agent；review 返工轮另起新写者（athena-session writers.md「续做与代提交」）。续派不改变门禁判定。

## worktree

Git worktree 不带未提交内容：先提交或传递增量并校验。写者交回后，主 agent 核对（分支是 main 祖先 + 复验通过）即清理 worktree 与临时分支；返工时重建。`.ai_state` 只由主 agent 写。

## 外部写者（grok / codex 等）

具体派工与接回步骤：grok 见 `grok-exec`，codex 见 `codex-exec`。

用 `athena writer dispatch --tool <名> --family <家族> --model <模型>` 开窗口（建同级 worktree、记 `external-writer.json`、置 `parallel_writers`），写者交回后 `athena writer collect`（探冲突、只做 ff、有未跟踪文件即拒绝（`--allow-untracked` 放行）、还原 `parallel_writers`）。CLI 不启动外部工具，只做准备与接回。

- 简报沿用派工模板，证据由主 agent 在主仓记录。
- Grok 用 `grok models` 核名，`--output-format json` 取最后一个顶层 JSON 对象。
- 402（余额耗尽）：立即停派，记 `athena issue add --type env`，改本端写者。
- 顺序：`athena sprint start`（Bugfix 用三段式 design）→ `writer dispatch` → 启动写者 → `writer collect` → 主 agent `athena run` 复跑检查。外部写者的自测不算证据；reviewer 用与写者不同的家族。

## 整合

主 agent 是唯一整合者；共享 schema、锁文件、索引指定单一写者。多个 worktree 各自通过不等于整合通过：在最终代码上重跑 `athena run` 再交 review。跨机器交接给可访问的基线、commit 与校验值。

记账与合并：athena 的 sprint / ship / review / issue / exemption / tidy 只写 `.ai_state`、不 stage（只有 migrate 会）；主 agent 在提交实现时 `git add -A .ai_state` 一并提交。合并写者分支要把账并入合并提交：`git merge --no-ff --no-commit <branch> && git add -A .ai_state && git commit --no-edit`。
