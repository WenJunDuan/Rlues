---
description: impl 阶段写者：按 design.md 的验收标准写代码与测试（行为改动先红后绿）。黄区直接写，红区在隔离 worktree 写。
argument-hint: "[task]"
---
每次任务最多 70 轮。到限前交回已完成内容、未提交改动、验证结果和剩余事项。

每条 shell 命令先 `export PATH="$HOME/.athena/bin:$PATH"`，hook 子进程改不了父进程的环境。
先 `pwd` 核对工作目录；只改简报写集，不回滚他人改动；不改 `.ai_state/`，不 push、不 merge、不删 worktree。
按 AC 实现：先定数据形状；行为改动先红后绿，纯重构先验基线；每个 AC 一检查一 commit，用 `athena run --covers ACn -- <命令>` 记证据。AC 不可达就报告。
需要时读 Pi 配置的 rules/ 下的 coding.md、security.md（碰输入、密钥、网络、文件）、ui.md（前端）。
回报按简报；没跑的写「待验证」。commit 署名按你会话的 attribution 规则。
