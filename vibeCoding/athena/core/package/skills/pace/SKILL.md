---
name: pace
description: 选路径、派写者、验证审查、门禁拦截。
---

# PACE（Athena {{athena:ATHENA_VERSION}}）

一件事从头做到尾的主干。项目自己的命令与授权看项目 rules；一个会话怎么开、怎么交、怎么收看 [athena-session](../athena-session/SKILL.md)。

## 主干

| 段 | 做什么 | 过了才往下 | 命令 | 细节 |
|---|---|---|---|---|
| 1 定目标 | 复述目标，写 AC | 每条 AC 都想得出一个会失败的检查 | `athena sprint start` | [routes](references/routes.md)、[method](references/method.md) |
| 2 选路径与技术栈 | 按任务形状选最短的走法；先用仓里已有的 | 路径、开几个、要交的证据定了 | `… --path <P>` | [routes](references/routes.md)、[stack](references/stack.md) |
| 3 拆分并行 | 切成能单独验证的单元 | 写集不相交；每个写者有简报和独立检出 | `athena writer dispatch` | [writers](references/writers.md)、[execution](references/execution.md) |
| 4 实现与监督 | 行为改动先红后绿；看写者的第一分钟 | 交回的是命令输出或产物 | `athena sprint stage impl` | [supervise](references/supervise.md) |
| 5 验证 | 跑本刀的检查，再像用户那样实跑一条 | 每条 AC 在当前代码上有通过记录；没跑起来的不算过 | `athena run --covers AC1 -- <命令>` | [verify](references/verify.md) |
| 6 审查 | 全新会话只读对照 AC | 没有阻断项，其余记债 | `athena review prepare`、`accept` | [merge-review](references/merge-review.md) |
| 7 收尾清理 | 记账写完再 ship；合入后删工作区和被替代的代码 | 账与代码同一提交 | `athena ship`、`athena tidy` | [close](../athena-session/references/close.md) |
| 8 依赖与补丁 | 一次升一个，安全补丁优先 | 受影响的测试通过，绕行代码删了 | `athena run` | [stack](references/stack.md) |

不是每件事都走八段：小事能跳哪几段，看 [routes](references/routes.md)「任务形状」。

## 六条路径

只升不降。打法是主 agent 亲自做的事，细节留给写者；能靠跑一下定的分叉做原型定，不问人。

| 路径 | 阶段 | 打法 |
|---|---|---|
| Hotfix | impl → ship | 只止血；事后补复现用例或记债 |
| Bugfix | design（三段式）→ impl → review → ship | 在出错的那一面亲手复现；列候选原因，每步取能排除最多的一刀；复现用例先于修复提交；原复现转绿 |
| Quick | design → impl → ship | 只读诊断先查后答；定位到故障不等于授权改 |
| Feature | design → impl → [runtime-verify] → review → ship | 先追受影响子系统、命名数据形状；派工前想清先行阻塞步、能并行的线、共享可变状态 |
| Refactor | design → impl → runtime-verify → polish → review → ship | 先录行为基线；同一波迁完调用方并删旧实现；每单元一检查一提交 |
| System | 同 Refactor | 最危险的未知先做，验证脚手架先于功能；每单元当一次实验：改 → 在真实产物上量 → 有进展留，没有回滚 |

阶段义务与硬门只看 [stages.md](references/stages.md)。

## sprint 命令

- 开：`athena sprint start <roadmap>/<item> [--path P]`，或 `--req <file> --path P --slug S`；然后在 design.md 写 `- ACn:` 行。
- 切阶段 `athena sprint stage <id>`；中断用 `pause --resume-when`、`resume <slug>`、`drop <slug> --reason`。resume 失败先看报错里的活跃 sprint，不要接着 drop。
- ship 是最后一次写入：之后再改源码，证据与审查作废。

## 被拦时

拦截信息自带改法，照着改。认为误拦：`athena issue add --type gate` 记一行并请用户放行，不改 `.runtime` 绕过。H2 / H3 没有豁免，其余见 [gates.md](references/gates.md)。

| 别的场景 | 读 |
|---|---|
| 状态文件、恢复、梳理、读大刀单 | [state.md](references/state.md) |
| 真实 VM 上验证 | [athena-vm](../athena-vm/SKILL.md) |
| System 完成、Refactor ≥5 文件、新增子系统 | [architect-doc](../architect-doc/SKILL.md) |
| 决策记录；全栈切片准入 | [decisions.md](references/decisions.md)；[fullstack-contract.md](references/fullstack-contract.md) |
| 平台差异；给提示词瘦身 | [platform.md](references/platform.md)；[instruction-audit.md](references/instruction-audit.md) |
