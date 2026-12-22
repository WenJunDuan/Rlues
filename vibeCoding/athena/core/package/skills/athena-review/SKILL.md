---
name: athena-review
description: 实现就绪后做独立审查（prepare / accept）。
---

# athena-review

何时用：实现完成、`athena run` 证据已在当前树上记录之后，ship 之前。Quick/Hotfix 不需要。

1. `athena review prepare` → 得到 run id 与 packet 路径。提示有没跑过的旧测试时，用 `athena run` 补跑，再重新 prepare，用新 packet 送审（旧的不含补跑证据）。
2. 派一个**独立** reviewer（CC / CX：`reviewer` agent；Pi：`/reviewer` prompt），只给 packet 路径。审查者按 athena-session models.md 选。CC 且开启 `cc_workflows` 时可改跑 `athena-review` workflow。
3. 把 reviewer 原样输出存成文件，`athena review accept --run latest --file <输出> --family <审查者家族>`；开了 `cross_family_review` 再加 `--author-family <作者家族>`。
4. `athena review show` 核对结论和时效。严重度以 packet 里的合同为准。
   - `PASS` 且 `current`：继续 ship。
   - `CONCERNS` 且 `current`：用 `athena issue add --type debt --sev <级别> --text "<位置与问题>"` 记债后继续 ship。`accept` 返回 3 = 非 PASS 已落盘。
   - 有阻断项或 `REWORK`：修复 → `athena run` 重跑检查 → `athena review prepare --recheck <上轮 run id>` 发起复核。每个 sprint 3 轮内直接走，第 3 轮仍有阻断项就记债、`athena sprint pause` 交用户；再审要用户亲口同意后加 `--user-approved`。
   - `FAIL`：解决审查未完成的原因后重新发起 review。
5. `accept` 返回 4 或 `show` 显示 `STALE` 时，从第 1 步重新审查。

## 可选：交叉破坏（默认不开）

何时：Fable 档或系统级刀（跨模块 / 跨仓 / 安全 / 审批），且用户点名，或同类刀以往返工 ≥2 轮。放在 `review prepare` 之前，不算 review 轮次，不经 accept。

1. 派 1–2 个与写者不同族的只读破坏者（计入并发上限 4），各给本刀 diff、目标与 AC 原文，外加这句：「打破它。每条发现附实跑命令、实际输出、AC 要求的输出；没跑过的、风格与命名、要等未来改动才成立的风险都不报；没有发现是合法结论。复现脚本只写 /tmp。」
2. 主 agent 逐条重跑：复现且违反 AC 的先补红态用例再修，同根因合并；没复现的丢弃，丢弃数与原因记进 log.md。
3. 修完照常 `athena run` → prepare → 一个独立 reviewer。无先例的设计之争改做原型（[writers.md](../pace/references/writers.md)「开几个」）。
