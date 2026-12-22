---
name: pace
description: 选路径、派写者、验证审查、门禁拦截。
---

# PACE（Athena {{athena:ATHENA_VERSION}}）

路径按 [athena-dev](../athena-dev/SKILL.md)「判定」选，只升不降。阶段义务与硬门只看 [stages.md](references/stages.md)。开场、熬夜、协同、收尾见 [athena-session](../athena-session/SKILL.md)。

## 路径与打法

打法是主 agent 亲自做的事，细节留给写者。能靠跑一下定的分叉做原型定，不问人。

| 路径 | 阶段 | 打法 |
|---|---|---|
| Hotfix | impl → ship | 只止血；事后补复现用例或记债 |
| Bugfix | design（三段式）→ impl → review → ship | 在出错的那一面亲手复现；列候选原因，每步取能排除最多的一刀；复现用例先于修复提交；原复现转绿 |
| Quick | design → impl → ship | 只读诊断先查后答；定位到故障不等于授权改 |
| Feature | design → impl → [runtime-verify] → review → ship | 先追受影响子系统、命名数据形状；派工前想清先行阻塞步、能并行的线、共享可变状态 |
| Refactor | design → impl → runtime-verify → polish → review → ship | 先录行为基线；同一波迁完调用方并删旧实现；每单元一检查一提交 |
| System | 同 Refactor | 最危险的未知先做，验证脚手架先于功能；每单元当一次实验：改 → 在真实产物上量 → 有进展留，没有回滚 |

## 一个 sprint

1. `athena sprint start <roadmap>/<item> [--path P]`，或 `--req <file> --path P --slug S`。
2. design.md 写 `- ACn:` 行。
3. 实现，按区写入（[execution.md](references/execution.md)）。
4. `athena run --covers AC1,AC2 -- <命令>`，证据绑定当前源码树。
5. Refactor / System：runtime-verify → polish，跳过要豁免。
6. `athena review prepare` → 独立 reviewer → `athena review accept`。
7. 记账写完 → `athena ship` → 提交。ship 是最后一次写入，之后再改源码，证据与审查作废。

`athena sprint stage <id>` 切阶段；`pause --resume-when` / `resume <slug>` / `drop <slug> --reason` 管中断。resume 失败先看报错里的活跃 sprint，不要接着 drop。

## 被拦时

拦截信息自带改法，照着改。认为误拦：`athena issue add --type gate` 记一行并请用户放行，不改 `.runtime` 绕过。H2 / H3 没有豁免，其余见 [gates.md](references/gates.md)。

| 场景 | 读 |
|---|---|
| AC 写法、证据定义、三次即停、拔高目标 | [method.md](references/method.md) |
| 门禁细节、证据可证明性、豁免 | [gates.md](references/gates.md) |
| 选技术栈、升依赖、打补丁 | [stack.md](references/stack.md) |
| 拆分并行、写简报 | [writers.md](references/writers.md) |
| 派工字段、隔离、外部写者 | [execution.md](references/execution.md) |
| 监督、续做、返工 | [supervise.md](references/supervise.md) |
| 验证 | [verify.md](references/verify.md)，要真实 VM 时 [athena-vm](../athena-vm/SKILL.md) |
| 合入、送审、推送后 | [merge-review.md](references/merge-review.md) |
| 更新架构档（System 完成、Refactor ≥5 文件、新增子系统） | [architect-doc](../architect-doc/SKILL.md) |
| 给提示词、技能、rules 瘦身 | [instruction-audit.md](references/instruction-audit.md) |
| 状态文件、恢复、梳理 | [state.md](references/state.md) |
| 平台差异 | [platform.md](references/platform.md) |
| 决策记录 | [decisions.md](references/decisions.md) |
| 全栈切片准入 | [fullstack-contract.md](references/fullstack-contract.md) |
