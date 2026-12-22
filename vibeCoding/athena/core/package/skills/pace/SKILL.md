---
name: pace
description: 选路径、派写者、验证审查、门禁拦截。
---

# PACE（Athena {{athena:ATHENA_VERSION}}）

一件事从头做到尾的主干。项目自己的命令与授权看项目 rules；一个会话怎么开、怎么交、怎么收看 [athena-session](../athena-session/SKILL.md)。

## 主干

| 段 | 做什么 | 过了才往下 | 命令 | 细节 |
|---|---|---|---|---|
| 0 收任务 | 新要求当场记一行，再定插队、并入还是排队 | 刀单里有它，带来源 | `athena status --check` | [intake](references/intake.md) |
| 1 定目标 | 复述目标，写 AC；查同类实现 | 每条 AC 都想得出一个会失败的检查 | `athena sprint start` | [routes](references/routes.md)、[method](references/method.md) |
| 2 选路径与技术栈 | 按任务形状选最短的走法 | 路径、开几个、要交的证据定了 | `… --path <P>` | [routes](references/routes.md)、[stack](references/stack.md) |
| 3 拆分并行 | 切成能单独验证的单元 | 写集不相交；每个写者有简报和独立检出 | `athena writer dispatch` | [writers](references/writers.md)、[execution](references/execution.md) |
| 4 实现与监督 | 行为改动先红后绿；看写者的第一分钟 | 交回的是命令输出或产物 | `athena sprint stage impl` | [supervise](references/supervise.md) |
| 5 验证 | 本刀的检查加一条功能实跑 | 每条 AC 在当前代码上有通过记录；没跑起来的不算过 | `athena run --covers AC1 -- <命令>` | [verify](references/verify.md) |
| 6 审查 | 全新会话只读对照 AC；多刀时结尾集中审 | 没有阻断项，其余记债 | `athena review prepare`、`accept` | [merge-review](references/merge-review.md) |
| 7 发布与观察 | 写好怎么退回再发；回读线上 | 真环境里看过产物 | `athena status --check` | [release](references/release.md) |
| 8 收尾清理 | 记账写完再 ship，之后不改源码；删工作区和被替代的代码 | 账与代码同一提交 | `athena ship`、`athena tidy` | [close](../athena-session/references/close.md) |
| 9 依赖与补丁 | 一次升一个，安全补丁优先 | 受影响的测试通过，绕行代码删了 | `athena run` | [stack](references/stack.md) |

小事能跳哪几段，看 [routes](references/routes.md)「任务形状」。

## 六条路径

只升不降。打法是主 agent 亲自做的事，细节留给写者；能靠跑一下定的分叉做原型定，不问人。

| 路径 | 阶段 | 打法 |
|---|---|---|
| Hotfix | impl → ship | 先留下现场（日志、版本号）；能回滚就回滚；只止血，事后补复现用例或记债 |
| Bugfix | design（三段式）→ impl → review → ship | 在出错的那一面亲手复现，不让用户复现；列候选原因，每步取能排除最多的一刀；复现用例先于修复提交；在同一面看到它转绿 |
| Quick | design → impl → ship | 只读诊断先查后答；定位到故障不等于授权改 |
| Feature | design → impl → [runtime-verify] → review → ship | 先追受影响子系统、命名数据形状；派工前答 [writers](references/writers.md) 的四问 |
| Refactor | design → impl → runtime-verify → polish → review → ship | 先录行为基线；同一波迁完调用方并删旧实现；每单元一检查一提交 |
| System | 同 Refactor | 完成条件写成能被推翻的检查；最危险的未知先做，验证脚手架先于功能；每单元当一次实验：假设 → 改 → 在真实产物上量 → 有进展留，没有回滚；收口用同一检查复核整体，反复出现的纠正落成守卫 |

阶段义务与硬门只看 [stages.md](references/stages.md)。

## 被拦时

| 编号 | 动作 |
|---|---|
| H1（写的时候提示，ship 时拒绝） | 在 design.md 补一条 `- ACn:` |
| H2 | 在当前代码上重跑 `athena run`；记为不可证明的，照 reason 改写命令 |
| H3 | 重新 prepare → 审查 → accept |
| H4 | 给写者独立检出；目标在仓库外用豁免 |
| H5 | 换成写明路径的安全写法；推送等到 ship |
| 觉得误拦 | `athena issue add --type gate` 记一行，请用户放行；不改 `.runtime` 绕过 |

H2 / H3 没有豁免，其余见 [gates.md](references/gates.md)。

别的场景：状态文件、sprint 命令、中断恢复看 [state.md](references/state.md)；上下文、选工具看 [context.md](references/context.md)；真实 VM 验证 [athena-vm](../athena-vm/SKILL.md)；更新架构档 [architect-doc](../architect-doc/SKILL.md)（System 完成、Refactor ≥5 文件、新增子系统）；[决策记录](references/decisions.md)；[全栈切片准入](references/fullstack-contract.md)；[平台差异](references/platform.md)；[给提示词瘦身](references/instruction-audit.md)。
