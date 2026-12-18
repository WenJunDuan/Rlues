---
name: playwright
description: 浏览器实操与 E2E 测试，走 playwright-cli。
---

# playwright — 浏览器实跑（CLI）

用命令行，不接 MCP。验收信号依赖真实浏览器时使用：路由、表单、登录、渲染、响应式、上传下载。本 skill 是 `athena-runtime-verify` 的前端执行工具。

## 选一条路

| 目的 | 用什么 | 再读 |
|---|---|---|
| 探索页面、复现问题、找定位器、截图 | `playwright-cli` | [references/cli.md](references/cli.md) |
| 留下可重跑的验收证据 | `npx playwright test` | [references/runtime-patterns.md](references/runtime-patterns.md) |

只读当前要用的那一份。

## 规则

1. 先看项目现状：已有 `playwright.config.*` 就沿用；已用 Cypress 等框架时不整体迁移。
2. 复用 `package.json` 里的启动脚本，端口固定。结束时关掉自己启动的服务和浏览器（`playwright-cli close`）。
3. 测试按用户可见行为写：用 role / text / test-id 定位，用 `await expect(locator)...` 断言。一条测试只验一个行为。
4. 浏览器只用本机 Microsoft Edge，不下载 Chromium；没有 Edge 时先问用户。默认开可见窗口；批量或无人值守用无头；要接管已打开的浏览器用 CDP。切换方法见 references/cli.md。
5. `playwright-cli` 的快照和截图只用于探索，不能代替断言。验收证据来自 `npx playwright test` 的命令、退出码和结果。
6. runtime-verify 至少覆盖正常、边界、失败或空状态。产物放 `.ai_state/.runtime/`，在 sprint `log.md` 追加一行 `runtime-verify:`，写明场景、命令、结果和产物路径。
7. 先失败后修好的，失败现象和通过结果都要记。
