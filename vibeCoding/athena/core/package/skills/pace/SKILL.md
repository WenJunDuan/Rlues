---
name: pace
description: 查下一步、路径打法、门禁拦截与恢复。
---

# PACE（Athena {{athena:ATHENA_VERSION}}）

新任务先按 [athena-dev](../athena-dev/SKILL.md)「判定」选路径（只升不降）。阶段义务与硬门只看 [stages.md](references/stages.md)（由 stages.yaml 生成）。打法是主 agent 在该路径上必须亲自做的事，做法细节留给写者；能靠跑一下定的分叉做原型定，不问人；检查跑不起来算「不确定」，不算过。

## 路径与打法

| 路径 | 阶段 | 打法 |
|---|---|---|
| Hotfix | impl → ship | 只止血，范围限本次；事后补复现用例或记债 |
| Bugfix | design（三段式）→ impl → review → ship | 在出错的那一面亲手复现，不让用户复现；列候选原因，每步取能排除最多的一刀，用运行证据排除；复现用例先于修复提交（A9）；同一面验证，原复现转绿 |
| Quick | design → impl → ship | 只读诊断先查后答；定位到故障 ≠ 授权改 |
| Feature | design → impl → [runtime-verify] → review → ship | 先追受影响子系统、命名数据形状；派工前答吞吐四问：先行阻塞步、可并行的独立线、共享可变状态（先拆开再谈加锁）、最小安全拆分 |
| Refactor | design → impl → runtime-verify → polish → review → ship | 先录行为基线；同一波迁完调用方并删旧实现；每单元一检查一 commit |
| System | 同 Refactor | 完成条件写成可证伪的检查；最危险的未知先做，验证脚手架先于功能；每单元当一次实验：假设 → 改 → 在真实产物上量 → 有进展留，没有回滚；收口用同一检查复核整体，反复出现的纠正落成守卫 |

## 一个 sprint 的最短循环

1. `athena sprint start <roadmap>/<item> [--path P]`，或 `athena sprint start --req <file> --path P --slug S`：建 `sprints/<slug>/`（design.md + log.md），切 `_index`。
2. 写 design.md 的 `- ACn:` 行（H1：没有非占位 AC，仓库内写入被拦）。
3. 实现。按区写入（[execution.md](references/execution.md)）。
4. `athena run --covers AC1,AC2 -- <命令>`：证据绑定当前源码树（H2）。
5. R/S：runtime-verify → polish（跳过要豁免 `skip_runtime_verify` / `skip_polish`）。
6. `athena review prepare` → 独立 reviewer → `athena review accept`（H3，见 athena-review）。
7. 记账全部写完 → `athena ship`（H2/H3 复核、归档、items done、`_index` 归零）→ 提交（`.ai_state` 随代码同一提交）。

`athena sprint stage <id>` 切阶段；`pause --resume-when` / `resume <slug>` / `drop <slug> --reason` 管中断（drop 的 slug 须是活跃 sprint，不符则拒绝；resume 失败时先看报错里的活跃 sprint，不要接着 drop）。ship 必须是最后一次写入：之后再改源码，证据与 review 作废。

## 被拦时

| 信息 | 动作 |
|---|---|
| H1 | 补 design.md 的 `- ACn:` 行 |
| H2 | `athena run` 在当前树上重跑检查；unprovable 按 reason 改写命令 |
| H3 | 重新 `review prepare` → reviewer → accept |
| H4 | 写者子 agent 用隔离 worktree；repo 外目标用豁免 `harness_target_outside_repo` |
| H5 | 危险命令换安全写法；推送等 ship |
| 认为误拦 | 按宪法「阻塞」记一行并请用户放行；同一拦截连续 3 次自动熔断并记 G 行 |

豁免：`athena exemption add --key <key> --until <YYYY-MM-DD> --reason "<理由>"`，≤14 天；`list` 查看、`remove --key <key>` 撤销，增删写审计。H2/H3 没有豁免。细节 [gates.md](references/gates.md)。

## References

| 场景 | Read |
|---|---|
| 阶段、硬门、提示项 | references/stages.md |
| AC 写法、证据定义、三次即停、拔高目标 | references/method.md |
| 门禁细节、豁免、熔断 | references/gates.md |
| 派工、隔离、外部写者、整合 | references/execution.md |
| 状态文件、恢复、梳理 | references/state.md |
| 平台差异（CC / CX / Pi） | references/platform.md |
| 决策记录（ADR） | references/decisions.md |
| 全栈切片准入 | references/fullstack-contract.md |
| 插件、MCP | references/plugins.md |
