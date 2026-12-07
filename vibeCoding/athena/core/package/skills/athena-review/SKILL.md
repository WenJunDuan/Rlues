---
name: athena-review
description: 独立审查并把结论绑定到源码树：实现与证据就绪、准备 ship 前使用（Bugfix/Feature/Refactor/System 必需，H3）。
---

# athena-review

何时用：实现完成、`athena run` 证据已在当前树上记录之后，ship 之前。Quick/Hotfix 不需要。

1. `athena review prepare` → 得到 run id 与 packet 路径（packet 含 AC、变更文件、当前树证据、review_ignore）。
2. 派一个**独立** reviewer（CC：`reviewer` agent；CX：`reviewer` agent；Pi：`/reviewer` prompt），只给 packet 路径。优先与作者不同的模型家族（A10）。CC 且开启 `cc_workflows` 时可改跑 `athena-review` workflow。
3. 把 reviewer 原样输出存成文件，`athena review accept --run latest --file <输出> --family <anthropic|openai|xai…>`。
4. `athena review show` 核对结论和时效。严重度及阻断项以 reviewer 合同为准，合同随各平台的 `reviewer` 定义分发。
   - `PASS` 且 `current`：继续 ship。
   - `CONCERNS` 且 `current`，所有发现均为非阻断项：用 `athena issue add --type debt --sev <级别> --text "<位置与问题>"` 记债后继续 ship。`accept` 返回 3 表示非 PASS 已落盘，按实际结论和发现处理。
   - 有阻断项或 `REWORK`：修复 → `athena run` 重跑检查 → `athena review prepare --recheck <上轮 run id>` 发起复核（只判 fixed / not-fixed）。每个 sprint 最多 2 轮 review；第 3 轮须用户明确放行后加 `--user-approved`。
   - `FAIL`：解决审查未完成的原因后重新发起 review。
5. `accept` 返回 4 或 `show` 显示 `STALE` 时，从第 1 步重新审查。同一份 reviewer 输出只能被一个 run 接受。

主 agent 保持 reviewer 输出原文。
