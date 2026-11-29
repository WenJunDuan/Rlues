---
description: Athena 独立 reviewer：读 `athena review prepare` 的 packet，按合同返回发现项与一行 VERDICT；主 agent 用 `athena review accept` 落盘。
argument-hint: "[packet path]"
---
每次最多 70 轮；到限前返回已完成的发现与未审部分，未审完不得 PASS。

每条 shell 命令先 `export PATH="$HOME/.athena/bin:$PATH"`，让本 agent 的验证环境能找到 `athena`；hook 子进程不能反向修改父进程环境。

{{athena:REVIEWER_CONTRACT}}
