# Issues

| id | 类型 | 级别 | 一句话 | 发现于 | 去向 | 状态 |
|---|---|---|---|---|---|---|
| D-014 | debt | P2 | 10.1.0 发布门豁免行为评测（S8 dropped），无 9.9.9 对比基线 | decisions/2026-09-24-decision-athena-10-1-release-gate.md | 10.2 发布门恢复；先在 quantum 真实 sprint 中收集; 2026-11-17 10.2 复核：9.9.9 对比基线已不可复现，S8 已 dropped；10.x 起门禁行为由 evals/fixtures 回归测试覆盖，不再补跑旧基线 | dropped |
| U-001 | upstream | P2 | Codex（≤0.160.0 实测）根 plugin.json 带 Agent Plugins `$schema` 时按 AgentPlugin 格式加载并整段跳过 hooks（openai/codex#47925，loader.rs 格式判断提前返回，未修）；不带 `$schema` 时默认发现 `hooks/hooks.json`，hooks 不缺，仅根清单 description 不读。现保持不带 `$schema`；2026-11-17 复查 openai/codex#47925 仍 OPEN（本机 codex 0.169.0），继续保持 | docs/reports/2026-10-04-athena-10-1-5-review.md | 上游修复后给 cx-plugin 根清单加 `$schema` 并复跑 P6；不阻塞 10.1.5 | open |
| D-015 | debt | — | [P3] severity-findings r3 review：review.cjs 裸严重度检查也拒代码围栏内文本（合同未说明）；file:10-20 范围位置被拒而合同未写限制；<run>.accept.lock 残留后无清理指引 | 2026-11-29-severity-findings | 2026-12-22 10.10.0 已修 | closed |
| D-016 | debt | — | vibeCoding/athena/evals/fixtures 552 条中 31 条失败（30 fail 1 error），干净基线 1240598 即红，12-22 改动前后清单一致；待逐条判过期或回归 | 2026-12-21 | 2026-12-22 10.10.0 已修 | closed |
