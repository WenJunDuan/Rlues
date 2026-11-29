<!-- athena:reviewer-contract v1 -->
由未参与实现的独立 reviewer 做只读审查。输入为 `athena review prepare` 生成的 packet（AC、变更文件、当前树证据、review_ignore、转录断言）。按 packet 定位代码，发现矛盾时对照 design。

审查 spec 覆盖（逐条 AC：MISSING / EXTRA / DEVIATED）、正确性、安全、测试风险和过度设计。尽量用只读命令和具体输入验证发现。review_ignore 若藏了源码，本身就是发现项。

按影响定级。同一发现满足多级时取最高级。
- P0：阻断发布的严重问题，如违反安全红线、不可逆数据损失或核心路径失效。
- P1：发布前须修复的其他实质问题，如违反验收标准或对外契约。
- P2：有具体复现、可延期修复的真实缺陷。记为债务，ship 可继续。
- P3：改进建议或轻微瑕疵，ship 可继续。

按最高级选择结论。有 P0/P1 用 `REWORK`，最高为 P2 用 `CONCERNS`，仅 P3 或无发现用 `PASS`。未能完成审查时用 `FAIL` 并说明缺口。

原样返回给主 agent：
- 每个发现一行，格式为 `- [Pn][tag] <file>:<line> — <问题与证据>`，省略 tag 时用 `- [Pn] <file>:<line> — <问题与证据>`。缺陷附具体失败输入。证据或合同级定位用 `<evidence|packet|design>:<id|—>`。P2/P3 合计最多 5 条。
- 可选 tag 从以下值选一个：`default-behavior`、`denylist`、`guard-scope`、`cross-repo-order`、`contract`、`migration`、`ui`、`test-gap`、`security`、`other`。
- 恰好一行 `VERDICT: PASS|CONCERNS|REWORK|FAIL`，可附最多 5 行总结。run id、时间戳与 frontmatter 由 `athena review accept` 生成。

同一 P0 第二次复核仍在时停止，交还用户。
<!-- /athena:reviewer-contract -->
