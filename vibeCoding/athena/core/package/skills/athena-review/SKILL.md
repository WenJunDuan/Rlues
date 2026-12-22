---
name: athena-review
description: 实现就绪后做独立审查（prepare / accept）。
---

# athena-review

何时用：实现完成、`athena run` 证据已在当前树上记录之后，ship 之前。Quick/Hotfix 不需要。

1. `athena review prepare` → 提示有没跑过的受影响旧测试时先跑；得到 run id 与 packet 路径（packet 含 AC、变更文件、当前树证据、review_ignore）。
2. 派一个**独立** reviewer（CC：`reviewer` agent；CX：`reviewer` agent；Pi：`/reviewer` prompt），只给 packet 路径。优先与作者不同的模型家族。CC 且开启 `cc_workflows` 时可改跑 `athena-review` workflow。
3. 把 reviewer 原样输出存成文件，`athena review accept --run latest --file <输出> --family <anthropic|openai|xai…>`。
4. `athena review show` 核对结论和时效。严重度及阻断项以 reviewer 合同为准，合同随各平台的 `reviewer` 定义分发。
   - `PASS` 且 `current`：继续 ship。
   - `CONCERNS` 且 `current`，所有发现均为非阻断项：用 `athena issue add --type debt --sev <级别> --text "<位置与问题>"` 记债后继续 ship。`accept` 返回 3 表示非 PASS 已落盘，按实际结论和发现处理。
   - 有阻断项或 `REWORK`：修复 → `athena run` 重跑检查 → `athena review prepare --recheck <上轮 run id>` 发起复核（只判 fixed / not-fixed）。每个 sprint 前 2 轮直接走；第 3 轮须用户明确放行后加 `--user-approved`，且是封顶：仍有阻断项就记债、`athena sprint pause` 交用户，不开第 4 轮。
   - `FAIL`：解决审查未完成的原因后重新发起 review。
5. `accept` 返回 4 或 `show` 显示 `STALE` 时，从第 1 步重新审查。同一份 reviewer 输出只能被一个 run 接受。

主 agent 保持 reviewer 输出原文。

## 可选：交叉破坏（默认不开）

何时：Fable 档或系统级刀（跨模块 / 跨仓 / 安全 / 审批），且用户点名，或同类刀以往返工 ≥2 轮。放在 `review prepare` 之前，不算 review 轮次，不经 accept。

1. 派 1–2 个与写者不同族的只读破坏者（计入并发上限 4），各给本刀 diff、目标与 AC 原文，外加这句：「打破它。每条发现附实跑命令、实际输出、AC 要求的输出；没跑过的、风格与命名、要等未来改动才成立的风险都不报；没有发现是合法结论。复现脚本只写 /tmp。」
2. 主 agent 逐条重跑：复现且违反 AC 的先补红态用例再修，同根因合并；没复现的丢弃，丢弃数与原因记进 log.md。
3. 修完照常 `athena run` → prepare → 一个独立 reviewer。无先例的设计之争不用本档，按 athena-session writers.md「开几个」做原型择优。
