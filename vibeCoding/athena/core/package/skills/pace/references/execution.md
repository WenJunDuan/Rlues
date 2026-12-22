# 派工字段、隔离、外部写者

写入分区以 [stages.md](stages.md)「写入分区」为准：黄区默认主 agent 直做，红区写者隔离。开几个、怎样切、简报怎么写见 [writers.md](writers.md)。

## 隔离

- Claude Code 传 `isolation: worktree`；其他平台先建工作区，任务里写 `worktree: /abs/path`。
- review 窗口内还有并行写者（含文档）时设 `parallel_writers: 2`，按红区隔离。
- 只读类型直接派。可写类型做只读调研，任务里单独一行 `readonly: true`；写散文不算，带这行就不得写本仓库。
- 目标在仓库外（安装态 harness）：豁免 `harness_target_outside_repo`，逐文件备份，单写者串行。
- 工作区不带未提交内容，先提交再派。合并并复验通过后删工作区与临时分支。`.ai_state` 只由主 agent 写。

## 派工消息必带

角色、绝对工作目录、基线提交、允许写集、AC、验证命令、交回内容；每次写明 model 与 effort（[models.md](../../athena-session/references/models.md)）；「commit 署名按你会话的 attribution 规则」。

## 外部写者

`athena writer dispatch --tool <名> --family <家族> --model <模型>` 登记，交回后 `athena writer collect`：只做快进，有未跟踪文件就拒绝（`--allow-untracked` 放行）。CLI 不启动外部工具。做法见 `codex-exec`、`grok-exec`。

外部写者的自测不算证据，主 agent 在主仓 `athena run` 复跑。余额耗尽（402）立即停派，记 `athena issue add --type env`。

## 整合

主 agent 是唯一合入者。各工作区分别通过不等于整合通过，在最终代码上重跑再送审。CLI 只写 `.ai_state`、不 stage，提交实现时 `git add -A .ai_state` 一并提交。
