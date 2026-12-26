# Athena rules provenance（不安装，不进上下文）

每条规则都要追溯到一次具体失败（ratchet）。追不到出处的规则要被质疑；删改前先读懂当初的坑。
「位置」：宪法 = core/package/AGENTS.md；rules/x = core/package/rules/x.md；skill = 对应 SKILL.md；门禁 = gate/rules。
审查方式：harness-iteration（Kirby 审）逐条执行——删除条件成立即删，并在此表注明。

## 宪法

| id | 规则 | 补偿的失败（出处） | 删除条件 | 位置 |
|---|---|---|---|---|
| K1 | 先读 `_index.md`，按指针只读所需 | 全量 glob 把上下文烧光；状态多处矛盾（compound 2026-07-13 index-field-audit） | 平台原生提供项目状态索引 | 宪法 |
| K2 | 分诊；无 AC → brainstorm；≥2 切片 → roadmap | 凭感觉选路径，改动面超限无人回头（compound 2026-07-08 hook-order） | 路由由 CLI 机械判定 | athena-dev（10.4 移出宪法） |
| K3 | AC 有证据 + 门禁放行才算完成；收尾前自检末段 | 无证据「静默假过」（compound 2026-07-08 token-usage-null）；以说明代替完成；泛化的「继续做」不如点名早停形态（Anthropic Fable 5.1 / Opus 5.5 指南 2026-09） | 模型实测不再提前收工 | 宪法 + H2/H3 |
| K4 | 写入分区（黄区默认直做，10.1.5）；review 窗口内并行写者隔离 | 并行 generator 主 checkout 互相覆盖（compound 2026-07-11 worktree-ledger-gap）；review 窗口并行文档写者使 bind 恒拒（NV-C2） | — | stages.md + execution.md + H4（10.4 移出宪法） |
| K5 | `athena run` 做验证 | 证据缺失当作通过（compound 2026-07-10 codex-wire-evidence） | — | 宪法 + H2 |
| K6 | 误拦记 issue 请放行，不绕过 | 规训写在 prompt 被模型权衡掉（9.9.x 铁律 8） | — | 宪法 + 熔断 |
| K7 | 官方出处；待验证；转述写出处 | 文档层互相矛盾（9.9.6 review）；转录结论无核对（NV-C16/QA-26） | — | 宪法 |
| K8 | 不可逆操作先确认 | 通用安全面 | — | 宪法 + H5 |
| K9 | 记账随代码同一提交 | 记账提交碎片化、孤立记账提交（NV-A4） | CLI 自动归并 | rules/docs（K6 S1 从 rules/git 并入） |
| K12 | 范围即交付物 | 模型悄悄缩小或替换任务范围（Anthropic Fable 5.1 指南 2026-09） | 评测中不再出现 | 宪法 |
| K13 | athena 例行命令直接执行 | 模型逐条请示拖慢流程；auto 模式下状态变更须走 CLI（G-004）（OpenAI GPT-6 指南 2026-10：显式授权例行动作） | — | athena-session（10.4 移出宪法） |
| K14 | 阶段切换给一行进度 | 新模型默认更少进度输出（Anthropic Fable 5.1 指南） | 平台原生进度足够 | 宪法「目标」行（10.9 恢复为开工说计划：Opus 5.6 指南，模型可能先动手后说） |
| K11 | 同一路径失败三次带 stderr 报阻塞 | 同一失败换花样硬试、烧轮数（9.9.x CLAUDE.md 根入口） | 熔断覆盖工具失败 | 宪法 |
| K10 | 电报体 | o200k 实测省 21–30%（9.9.0）；文言歧义被否（9.9.1） | — | 10.9 改为「文风」：完整句子（Opus 5.6 指南：省语法的旧文风规则让文字变差） |
| K15 | 先写一句目标与可判定 AC（AC 写行为，不写命令） | theme AC1–4 都是「测试通过」、AC3 与 AC4 同一命令，3 轮 REWORK 无一挂 AC（quantum-links docs/research/2026-12-07-prompt-framework-wish-audit.md 根因 2） | H1 机械拦命令型 AC | 宪法 + H1 advisory |
| K17 | 无人值守不提问不停等；「先确认」类攒汇总；细则在 athena-session unattended.md（技能描述含「无人值守」触发） | 熬夜会话中途提问停等（用户 11-21 BN、12-10 CV）；宪法超 1200 B 预算（evals test_ac1，v3 收回） | 用户改裁 | 宪法 + athena-session unattended |
| K18 | 能自己跑的检查不交给用户 | 让用户代测本可自测的流程（记忆 e2e-own-test-account 12-05 CM；@poteto poteto-mode「never hand the human a check you could run」，转述待验证） | — | 宪法 |
| K16 | 审查只对 AC，最多 3 轮；多刀会话结尾集中审（10.12 前写「一刀一轮」，与 R44 相顶） | 多轮返工主因是 review 合同无边界（同上根因 1/3/4；7 次 REWORK/CONCERNS 仅 1 次 AC 级） | — | 宪法 + reviewer 合同 v2 + athena review |

## rules

| id | 规则 | 补偿的失败（出处） | 删除条件 | 位置 |
|---|---|---|---|---|
| R1 | P0 DRY/SRP/类型/异常归宿 | 通用工程基线（9.8 coding-standards） | 项目 lint 覆盖 | rules/coding |
| R2 | 反过度工程 | v9.7 一次调研 24 文件无痛点支撑（9.9.3 CHANGELOG） | — | rules/coding |
| R15 | 删除优于兼容 | 模型重构时留 deprecated shim、双写、兼容层（10.1.5 采自社区 CLAUDE.md，对应已知模型倾向） | — | rules/coding |
| R16 | 新增依赖先查已有 | 模型凭印象断定已有库缺功能而新装或重写（同上） | — | rules/coding + deps-check |
| R17 | 测试随 AC | 「每改动必加测试」导致凑数测试；Fable 5.1 指南：只在任务要求处提交测试 | — | rules/coding |
| R3 | 量化 AC 先测基线；多写者绝对相等 | AC「≤300 行」而基线 341 行致 REWORK（2026-07-25）；多写者 `≥` 互相抵消（2026-07-28） | — | rules/coding |
| R4 | 可达性检索式 | `as unknown as` 访问对 tsc 与 import 分析双隐形（2026-07-28） | — | rules/coding |
| R5 | 安全 P0/P1 | 通用 OWASP 基线 | — | rules/security |
| R6 | UI a11y 与四态 | 通用 WCAG AA 基线 | — | rules/ui |
| R7 | `.ai_state` 产物写法（注释节 v3 移到 rules/coding） | 产物字段漂移致门禁误判（9.9.x doc-style） | — | rules/docs |
| R8 | Bugfix 三段式 design | 外部写者 Bugfix 缺三件套、分诊路径不同步（NV-B2/NV-C3） | — | rules/docs + templates/bugfix-design.md |
| R9 | Conventional Commits、禁 force push | 通用 | — | H5 推送保护；提交格式提示 10.9 删除（781 次提示，提交本来就带类型前缀） |
| R10 | 子 agent 署名按子会话 | 子 agent 抄主会话署名（NV-B7） | — | execution.md「派工消息必带」 |
| R11 | `cat`→`bat` alias 写 0 字节 | heredoc 写出空文件（NV-B5/NV-C20） | 用户去掉 alias | H5 warn（K6 S1 删除 rules/shell） |
| R12 | macOS 无 `timeout` | 命令直接失败（NV-C20） | — | docs/INSTALL.md 本机说明 |
| R13 | `!` 前缀无 TTY | sudo 读不到密码挂住（NV-D16） | — | docs/INSTALL.md 本机说明 |
| R14 | Node/Python 单一版本 | 多版本并存致依赖错装（NV-D18） | — | deps-check（K6 S1 删除 rules/shell） |
| R18 | 会话流程：开场 5 类核对、写者 + reviewer 合计 ≤4、每刀只跑单点（本刀改动的测试文件 + 一条功能测试；禁止 check:slice / affected --run / 整目录 / 整仓 typecheck）、会话末全量一次、packet 绑树期间不动树（含未跟踪文件）、收尾清理推送 | 每刀跑根全量成瓶颈（2026-10-27 cc-8 三次全量）；review 窗口内新建文件致三个 accept 被拒（同日）；请求体新字段无能力位致旧服务端全拒（B-018）；用户每会话重复粘贴开场提示词（10.2 内化写者分档、第一性、先查 CC / Codex / Grok）；每刀跑整组 / typecheck 叠加多写者把整机压到重启（2026-12-16 quantum-links DJ） | 用户改裁 | athena-session open、pace verify + R18 提示 |
| R19 | 多人协同：写集不相交、认领一行、一个人类 DRI、交接四项、主干为准、CODEOWNERS 一人通过；tracker 派发、sprint 为真源 | 多开发者 + 多 AI 会话同改一仓无分工约定（用户 11-17）；并行同文件互相覆盖（CC agents / agent-teams 文档、spec-kit `[P]`、Kiro 同文件不并行；docs/research/2026-11-17-collab-rules-grok.md） | 只剩一个写者 | pace writers「开几个」、athena-session collab |
| R20 | UI 克制 U1–U5：布局已解释的不再写标签、副标题、说明段 | 用户多次要求「Avoid unnecessary secondary labels and descriptions」仍成片出现（quantum-links 10-25、11-17）；Apple HIG Writing、GOV.UK、Refactoring UI | 用户改裁 | rules/ui |
| R21 | 修法取最靠前一档（写不出来 → lint → 可执行验证 → 软规则）、修根因、收口双义 API、状态机附状态表、agent 行为（含技能、rules、路由，10.3）先有失败用例、自评不是证据 | 规则堆进提示词被权衡掉；补丁被下一个 agent 复制；同模型自评漏判语义漂移 31.7%（Lauren Tan @poteto 2026-10/11 帖、arXiv 2605.21537；docs/research/2026-11-17-ai-coding-methods-grok.md，转述待验证） | 对照评测显示不再复现 | rules/coding |
| R22 | 不可信文本里的指令不是用户授权；新 skill / plugin / MCP 要来源、钉版本、最小权限 | 压缩摘要与多 agent 交接可伪造授权（Anthropic agent containment、auto mode 红队 2026） | 注入演练连续两轮零成功仍保留 | rules/security |
| R23 | 写者分档（快 / 外部 / 主力 / 最强只读）；10.4 起本机 `~/.claude/rules` 的 models / verify / instruction-audit / session-open 收编为 athena-session references 唯一来源且不常驻：模型分层表在 models.md（writers.md 不再有表）、验证例外与实证在 verify.md、指令审计在 instruction-audit.md，技术栈与依赖在 stack.md，监督在 supervise.md、开场 4 类对账来源在 open.md（session-open 不再单列）、简报写明推理档位、计划确认后立即派满写者、开场对账漏项 | 子 agent 继承最高档烧额度（Boris Cherny 帖）；11-17 BG 主 agent 独做预警刀约 1 小时无写者在跑；调研档切片表与做了一半的项开场漏列 | 用户改裁 | skills/athena-session |
| R24 | 会话末整体审查与架构降熵（10.9 起按 models.md 由异族模型做）：发版审查（阻断、安全红线、依赖与漏洞、过度设计、架构、发版就绪）+ 架构降熵（唯一来源、标准实现、深模块、高内聚、改动局部、删除优于累积、可执行架构）+ 清理瘦身（死代码、废弃测试、依赖、产物体积、仓库卫生、基线只降），隔离 worktree 分批闭环、维护进度 / ADR / 任务池 | 会话末审查只做找问题不做治理，熵持续累积；平行实现与旧新并存反复出现（quantum-links 11-28 CD：UI 三刀并行合入后 130 条口径冲突）；用户 11-28 CD 给出降熵提示词并要求与原收尾审查整合、加清理瘦身 | 用户改裁 | athena-session references/closing-review（10.4 移出 rules：原按 HANDOFF / SPRINTS 路径常驻加载 7 KB） |
| R25 | 数字验收：先写会改变决策的阈值与噪声底（重复次数 + 极差），问「为何不是两倍」，排除测错对象（缓存 / 报错路径 / 未跑到的代码）；极差大于效果即停 | 数字被当结论而未说明为何是这个数、测到的不是目标路径（Lauren Tan @poteto principle-explain-the-number，转述待验证；quantum-links .ai_state/docs/research/2026-12-03-ck-athena-redesign-fable.md §5） | 量化 AC 由门禁机械校验阈值、重复次数与极差 | pace references/verify「数字」（v2 自 rules/coding 下移） |
| R26 | 新检查须在一个真实旧错上变红才算数；workaround 不靠注释守，改类型或 lint | 新加的 lint / 测试从未红过、实际拦不住原错；注释守的 workaround 被下一个 agent 复制（@poteto `/correct`、comments 帖，转述待验证；同上 §5） | 门禁对新检查自动回放修复前父提交并要求变红 | rules/coding 修法节 + 注释节 |
| R27 | 拔高目标（快 100 倍 / 删一半 / bug→属性测试 / 不变量证明或反例）必须带四件套（基准 / 检查 / 反例 / 预算），缺一不开工；达不到也算完成，交回卡点与数字；提示项 A11（design 有 `stretch:` 无 `baseline:` / `budget:`） | 狂想式目标无收敛步骤，线程内有人照做未成（@poteto 狂想帖，转述待验证；同上 §6） | A11 升为门禁硬拦且一个版本内无误拦，或用户改裁 | pace/method + athena-session closing-review 可选批次 + 门禁 A11 |
| R28 | pace 路径表带打法：Bugfix 亲手复现与逐步排除、Feature 吞吐四问、Refactor 先录基线、System 实验循环 | 路径只定阶段不定做法，复现推给用户、凭猜测修（@poteto pstack poteto-mode playbooks，转述待验证；用户 12-10 CV 要求并入 pace） | 用户改裁 | pace SKILL |
| R29 | 交叉破坏档：可选、prepare 前、不计轮次、只留实跑复现的发现；原型择优先写判据再移植 | 多模型盲评与对抗评审默认开会超并发、加返工（用户 12-08 CT 反对过度 review）；@poteto /arena、/interrogate 只收「发现须实跑证实」（转述待验证） | 用户改裁 | athena-review + pace writers |
| R30 | 推送 / 发版后：提交一分钟简报、自底向上合、盯 CI 与部署、回读线上版本 | 部署命令成功但未上线、CI 偶发红被当真修（@poteto babysit / shipping playbook，转述待验证；用户 12-10 CV） | 部署由 CLI 自动回读校验 | pace merge-review |
| R31 | 注释只留「为什么」，约束类注释先编码；注释规则随代码文件加载 | docs.md 只在碰 *.md 时加载，写代码时注释规则不在上下文；「公开 API 都要 docstring」与用户「仅保留少量重要注释」相顶（用户 12-09 CV；@poteto /no-comments，转述待验证） | 用户改裁 | rules/coding 注释节 + polish |
| R32 | 返工轮换全新写者；推理档位按活定、第二意见换族 | 返工续旧上下文被上轮思路锚定（@poteto poteto-mode Subagents，转述待验证） | 对照评测显示续旧不更差 | pace supervise、athena-session models |
| R33 | Codex 写者默认 gpt-6.2-sol high（较难 / 跨仓 / 返工 ≥2 轮用 gpt-6.3-astra high），限本刀验证，按基线核实提交与未提交项 | 12-12 DB 误跑全量、后置失败归属不清、索引锁拒写后漏报已有提交 | 用户改裁或派工工具自动核验 | athena-session + codex-exec + cx agents |
| R34 | 开场只读在途（status --brief、交接顶段、grep 定位后 sed 读 SPRINTS 在途分区），命令输出只取结论行；账本只留在途与待做、列 ≤5、状态格一个词、随做随改；收尾的检查 / 审查 / 清理各写明管与不管；每刀做法、测法、验收取最快一种 | 开场读交接与排 sprint 耗掉 11% 上下文：SPRINTS 67 KB，完成行的状态格带说明，tidy 认不出终态而不归档；open.md 只写「不整读」没给读法（quantum-links 用户 12-15 DJ） | status --brief 直接输出在途分区且 tidy 能识别带说明的终态 | athena-session open / close / closing-review、pace verify + rules/docs |
| R35 | 看第一分钟；同一处纠正两次换全新写者；完成要带命令输出或截图；其他 agent 的警告当线索核实 | 写者只写计划不动手（12-21 实测 36 次中 11 次）；续旧上下文反复错；把别的 agent 的警告当禁令而停工（Claude Code 最佳实践、Opus 5.6 指南） | 模型评测不再出现 | pace supervise；警告一条在宪法「范围」 |
| R36 | 合入与检查写在同一条命令时首行 `set -e` | 12-22 合并失败后检查照跑，带进一次循环依赖 | writer collect 自带合入检查 | pace merge-review |
| R37 | 依赖一次升一个、每次跑测试；升完删绕行代码；技术栈先用仓里已有的，新库查当前官方文档 | 模型凭记忆写旧 API；批量升级后分不清是谁弄坏的（Context7、Lee Robinson 2026-01） | — | pace stack |
| R38 | 审查简报写清不变量与安全的改法；合同要求一次报全 | 12-22 复审才查出 5 条真问题，多花约 1 小时；OpenAI 实测必找项 58.3% → 98%（Hari Srikanth 2026-07） | 复审率连续两会话低于 10% | merge-review + reviewer 合同 |
| R39 | 慢命令拆成互不依赖的几份同时跑，核对总数 | 整套用例串行约 5 分钟，4 片并行 80–90 秒（12-22 实测）；Opus 5.6 指南 | — | pace supervise + verify |
| R41 | 任务当场记一行；离开刀单只有完成、作废、并入、暂停四种，各写依据；合入、发布、看过分三步 | 12-18 重写刀单掉了 16 项论文优化，四天后才发现；余项只写在回报里；落地未验证攒到 37 项（docs/2026-12-22-pace-core.md §6） | `athena status --check` 连续一个月 0 条 | pace intake + status --check / --report / --said |
| R42 | 新要求三选一：现在做并写明让位的、并入同处的刀、排队并告诉用户排第几 | 12-22 原定任务一直被插队往后推；17 个会话全部有运行中插入 | 用户改裁 | pace intake + 提示 |
| R43 | 动手前列同类实现与入口，两处以上定一个主人、同一刀迁完并删旧；每刀答性能、出错、被滥用三问 | 平行实现反复出现，每次收尾审查都要再收一遍（用户 12-22） | 用户改裁 | pace routes + writers |
| R44 | 多刀会话快写快合，结尾集中审最多 3 轮（Opus、异族、Opus） | 逐刀送审拖慢，审查加到第 8、9 轮（用户 12-22） | 用户改裁 | pace routes + review 轮数上限 |
| R45 | 发布前写四样，发布后走一遍真实路径看产物 | 命令成功但没上线；Wiki 0 页却报成功（12-22） | 部署自动回读并验产物 | pace release |
| R46 | 主会话读入先截断，大批阅读派出去；压缩前落三样 | 12-19 一小时读掉约 60 万 token | 平台自动截断并保留任务状态 | pace context |
| R47 | 报数先用命令核；没查到写「没核实」；说「先给我看」就停在那一步 | 12-22 向用户报错数；看过清单再开工却直接开工 | 用户改裁 | athena-session user |
| R48 | 硬拦只留给不可逆、对外、泄密、伪造完成；提示每会话一次并有字节上限；新钩子先回放，误报超过一成不上 | 30 天 17 次 H4 拦截里 8 次误拦；一个会话被注入 32.5 KB 提示 | — | gate/rules + gate/lib/hints |
| R49 | 界面做法收进一个 ui-design 技能：入口一屏，专题按需读，项目特有的留在项目仓且只写位置不抄数值；间距由「8px 网格」改成 4px 档位、大块落 8 | 布局规则原来只有一句「8px 网格」，图标与小控件用不了；完整的规范只在 links 项目包里，别的项目读不到；同一份存两仓，3 个文件已对不上，抄的数值和路径一个多月就过期（用户 12-26 给出 Apple HIG、Material 3、Fluent 2 三份，并要求合并、渐进式披露） | 三家规范合并出公认的一份，或用户改裁 | skill ui-design + rules/ui |
| R50 | 在当前代码上通过的检查不重跑，没要求不做新旧对比；简报写明怎么评、上限、有没有人答疑，截图直接附上；多份资料先列对不上的地方；返工只改点名处并沿用原清单；给人看的成品请没参与的代理挑一遍，最多两轮 | Opus 5.6 默认检查更多、更久（官方《Getting the most out of Opus 5.6》2026-12-21；用户 12-26 要求加入） | 模型换代后重核 | pace verify / writers / routes / supervise；ui-design audit |
| R51 | 写者例外适用于所有被派发的代理，不只 `codex exec` | 只读子代理也拿到整份宪法，按「先复述、写 AC」走了一遍（12-26 Fable 审查自身遇到） | 平台给子代理单独的宪法 | 宪法 |
| R52 | 带一大批代理或连续几天无人值守的主会话用 Fable 5.2 | 官方指南：带其他代理仍首选它；用户 12-26 放开 12-22 的「默认不用」 | 用户改裁 | athena-session models |
| R40 | H5 按可证明的值判断目标；停止钩子同一原因只提醒一次；没有动作的提示不留 | 30 天 80 条不同命令被 H5 拦，39 条误拦；同一 sprint 停止时拦 160 次；见 docs/2026-12-22-audit.md | — | gate/rules |

## 10.1 删除的内容

| 内容 | 理由 |
|---|---|
| 9 条编号铁律全文 | 门禁已机械强制（H1–H5），宪法不复述；编号引用规则一并删 |
| 「INTJ 风格」 | 对行为无可观察影响 |
| 「CC 无原生 /goal」 | 与 CC ≥2.1.269 冲突 |
| tdd-evidence backfill 记法 | 证据改为 `athena run` 记录（S2），tdd-evidence.yaml 退役 |
| Sisyphus / checklist.yaml | 由 H2 证据 + AC 取代 |
| review-packet / cleanup-pass / route-note 产物表 | 产物退役（S3/S4） |
| `attach_to_stages` / `attach_to_subagents` 字段 | 无消费者（9.9.9 hook 已删） |
| README 标准集细项、注释格式样例 | 教科书内容，模型已知 |
| 5 条 9.9.6「待立」候选 | 常驻预算 → 本文件 + 测试预算；全局 env → platform.md；原子写 → 门禁核单写者；文档非一手 → K7；护栏匹配权限面 → H5 |

## K6 S1 规则退役

| 文件 | 去向 |
|---|---|
| `rules/git.md` | 提交格式由 H5 提示。`.ai_state` 记账并入 rules/docs，改写已推送历史的确认要求并入宪法，分支与 PR 格式随文件退役 |
| `rules/shell.md` | `gtimeout` 和 `!` 无 TTY 并入 docs/INSTALL.md。空 heredoc 已由 H5 提示，后台命令由证据守卫处理，版本检查见 deps-check |

## 加载方式

CC 安装的 rules 均有 `paths`，只在读到匹配文件时加载。Codex / Pi 无路径作用域，按 `_index.md` 表需要时读。会话流程由 skill `athena-session` 提供。补偿的失败：9.9.6 实测常驻预算超标（K 表外的「常驻预算是一等约束」）。删除条件：平台原生按需加载覆盖全部三端。

## 10.9 删除的内容

| 内容 | 理由 |
|---|---|
| athena-session/principles.md（18 条原则名录） | 30 天打开 0 次；每条正文都在 rules 或 closing-review |
| pace/plugins.md | 30 天打开 0 次；有用的部分并入 stack.md |
| platform.md 的 10-04 本机验证记录 | 过期的验证流水，见 docs/releases |
| A1、A10、兜底证据采集、子 agent 与配置事件记录、提交格式提示 | 触发数据见 docs/2026-12-22-audit.md |
