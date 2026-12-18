---
name: context7
description: 查第三方库官方文档，走 ctx7 CLI。
---

# context7 — 库文档检索（CLI）

用 `ctx7` 命令行，不接 MCP。何时用：design 选型、impl 遇到不确定 API、review 质疑用法是否正确。项目内代码用 augment 或 rg。

## 步骤

1. `ctx7 library <库名> "<问题>"` → 得到 ID（如 `/vercel/next.js`）。已知 ID 时跳过。
2. `ctx7 docs <ID> "<问题>"` → 文档片段。问题写具体，一次只问一件事。
3. 结论写进 design.md 或 log.md，保留 ID + 问题作出处；不重写成无出处的断言。

没有 `ctx7`：`npm install -g ctx7@latest`，或把命令换成 `npx -y ctx7@latest`。不带登录也能查。

要查源码、比较版本或处理查询失败时，再读 [references/cli.md](references/cli.md)。

完成条件：用到的每个外部 API 结论都带出处。
