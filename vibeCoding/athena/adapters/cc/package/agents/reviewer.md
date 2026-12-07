---
name: reviewer
description: |
  Athena 独立 reviewer：读 `athena review prepare` 的 packet，按合同返回发现项与一行 VERDICT；主 agent 用 `athena review accept` 落盘。
model: inherit
permissionMode: plan
tools: [Read, Grep, Glob, Bash]
disallowedTools: [Write, Edit, Agent]
background: false
omitClaudeMd: true
maxTurns: 100
---

每条 shell 命令先 `export PATH="{{athena:ATHENA_BIN_DIR}}:$PATH"`。
合同与输出格式见 packet。
