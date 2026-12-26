# Athena CHANGELOG

## 10.12.0 — 按 Opus 5.6 的特点修矛盾、补上限

依据：官方《Unhobbling agent harnesses》（2026-12-08）、《Getting the most out of Opus 5.6》（2026-12-21）和 `/claude-api prompt-audit` 的判据，加一轮 Fable 5.2 只读审查。没有做前后成本对比。

- 修互相矛盾的：无人值守「卡住就停」改成「转做别的，全部卡住才停」；审查「一刀一轮」改成与多刀会话一致的「最多 3 轮、结尾集中审」；清理代理与 polish 技能用同一张检查表；写者能不能执行 athena 分清外部与本端。
- 写者例外扩到所有被派发的代理，不再只认 `codex exec`。
- 补上限：通过的检查不重跑，没要求不做新旧对比，难复现的 bug 与迁移例外；简报写明怎么评、时间或轮数上限、有没有人答疑；三端代理都写明轮数上限。
- 补做法：多份资料先列对不上的地方；截图直接附上；返工只改点名处、沿用原验收清单；给人看的成品先做粗版再挑刺，最多两轮；无人值守时环境问题要记下来。
- 主会话要带一大批代理或连续几天无人值守时用 Fable 5.2，写者不变。
- `ui-consistency` 并进 `ui-design`：入口一屏，布局、元素、动效、对话、网页平台、审查六份专题按需读；项目特有的留在项目仓。`modern-web-guidance` 的用法收进 web-platform，不再另装技能。
- 删去重复与过时的：runtime-verify 的强调与重复条目、roadmap 的伪代码、grok-exec 里已删规则的编号；grok-exec 补联网检索的写法。
- Codex 与 Pi 的 architect、Pi 的 generator 与 Claude 版对齐。
- 全栈切片准入只服务 Quantum 项目包，移进该包的 biz-delivery-loop。
- 安全边界、先确认的规定、完成条件都没动。

## 10.11.0 — 通用界面设计技能

- 新增技能 `ui-design`：骨架、间距、断点、层级、点按区与交付前检查。融合 Apple HIG、Material 3、Fluent 2 的布局规范，加上 Quantum 项目包 `ui-consistency` 里与项目无关的部分。三家原数、出处和取舍写在 `references/layout.md`。
- Material 3 官网四页读不到，数字取自 Android 官方文档的对应页，文中注明。
- `rules/ui.md`：间距由「8px 网格」改为 4px 档位、大块落 8；做布局时指向 `ui-design`。
- 项目包 `ui-consistency` 照旧只管 links，加一行：自己没写到的布局问题按 `ui-design`。

## 10.10.0 — pace 重新当主干，`.ai_state` 分层

依据与逐条处置见 [记录](2026-12-22-pace-core.md)。

- pace/SKILL.md 一屏讲完整条开发链，每段写做什么、过了才往下的条件、命令、细节读哪份。选栈、并行、监督、验证、合入审查、指令审计六份从 athena-session 移到 pace/references；athena-session 只管开场、分工、无人值守、协同和收尾。
- 新增 routes.md：十种常见任务各走哪条路径、开几个、谁写谁审、最少交什么证据、哪几段能跳。
- 补回派工四问、System 的可推翻完成条件、H1–H5 各一句动作、缺工具时的降级。
- `athena status` 加 `--sections`、`--section <名>`（可加 `--brief`）、`--where <刀>`；开场队列改读 SPRINTS.md，没有它才读 queue.md。
- `athena tidy` 按「归档 / 直接删 / 留下和原因」报告。了结满一周的刀单行、sprint、一次性文档移到 `archive/`；没做完或还被引用的留下。`.runtime` 里不是 athena 写的过期文件只列出，加 `--purge` 才删。`--layout` 给刀单加分区索引、并掉 queue.md，不加时只提示。
- 新项目只建 SPRINTS.md。旧项目不用迁移。
- 任务不丢：`athena status --check` 逐行比对近 7 天的刀单，没做完的行消失又没写去向就点名并返回 1，`tidy` 遇到未提交的丢行拒绝整理；同时列出做了一半的、可能早做完的和写法不清的。`--report <文件>` 把回报里的余项对照刀单，`--said latest` 列出用户在会话里说过的每一句，运行中插入的也在内。`athena ship` 在中文刀单里写「已合入」，不再直接算完成。
- 新增 intake.md（任务进出与插队）、release.md（数据、发布、观察）、context.md（上下文预算与工具）、user.md（与用户的约定）。每份参考开头写「何时读」。
- 一个会话做多刀时默认快写快合、结尾集中审最多 3 轮。动老功能先列同类实现，两处以上定一个主人并迁完；简报与回报各加一行。
- 门禁：没写 AC 从拦写文件改成提示，由 `athena ship` 拒绝；Refactor / System 的第一个写者没隔离只提示，第二个仍拦；审查 3 轮内直接走。不可逆、对外、泄密、伪造完成照旧硬拦。
- 新提示三条：派工没写 model / effort、用户中途新说的事先记刀单、压缩后列出在做的。全部提示同一原因每会话一次，合计不超过 1,500 字节。
- `athena writer limit <n>` 临时调写者上限，默认到第二天。Codex 的 hook 事件 5 → 4：PostCompact 改挂 SessionStart 的 `compact`。

## 10.9.0 — 按触发数据瘦身，流程按开发链重排

依据与逐条处置见 [审计记录](2026-12-22-audit.md)。

- H5 按能证明的值判断目标：同一条命令里赋过字面值的变量、字面循环、写文件的 heredoc 正文不再误拦；证明不了的照旧拦，每条拦截都写改法。重放 18,239 条历史命令，放行 39、新增拦截 0。
- 停止钩子同一 sprint 同一原因只提醒到熔断为止，不再反复拦和记账；`athena ship` 照旧拒绝。计数按 sprint 隔离。只读会话（三端 `ATHENA_READONLY=1`、计划模式）不拦停止。
- 删除：工具后兜底证据采集、子 agent 与配置变更记录、A1、A10、提交格式提示。hook 事件 Claude 9 → 4、Codex 8 → 5。证据只认 `athena run`。
- 整组测试提示认得重定向、变量、花括号和过滤词；当场给过的提示不再下一轮重复。梳理提示只在刀单有已完成行时出现，一天一次。
- `athena review prepare` 列出引用了改动文件、却没有证据跑过的旧测试，带筛选参数的运行不算跑过；reviewer 合同要求一次报全。
- `cross_family_review` 开启时，ship 与停止钩子同一判定，同族或家族未知一直拦。作者家族取自 `writer dispatch` 记录或新参数 `athena review accept --author-family`。
- H5 新拦 `git push --mirror`，以及起点在当前 worktree 与临时目录之外的 `find … -delete`。
- `athena install` 单独升级一端时保留另一端的安装记录，之后升级仍能清掉它的过期文件。
- 子 agent 写明 effort；generator 轮次上限 200；web-fetch 归入只读。
- athena-session 按「开工 → 选路径与技术栈 → 拆分并行 → 监督 → 验证与审查 → 收尾 → 依赖与补丁」重排，新增 stack.md 与 supervise.md，删除 principles.md；pace 删除 plugins.md。两者合计减少四成以上。
- 宪法加「先说计划」「其他 agent 的警告是线索」；「电报体」改为完整句子的「文风」。
- 数据格式不变，旧会话与旧刀单可继续用。

## 10.8.2 — Codex 前端技能包与 1M 压缩窗口

- CC 模板默认模型锁定为 `claude-opus-5-6`。已有安装保留用户自己的 `model`。
- H5 放行 git 已忽略且不含跟踪文件的缓存目录（`__pycache__`、`.cache` 等）清理（G-059），源码与安装副本对齐。
- CC 模板设 `autoCompactWindow: 1000000`，对所有模型生效，超过模型上限时按模型上限。官方默认 `auto` 在 1M 模型上约 400K 就压缩；改后约 967K 才压缩，长会话用量更高。
- CX 模板启用 OpenAI 官方插件 `build-web-apps@openai-curated`（2026-12-18 核对，0.1.2）。只登记启用项，不把内容复制进仓库。已有 `config.toml` 的用户用 `codex plugin add` 安装。
- plugins.md 写明分工：React / shadcn 用该插件的技能，浏览器验证仍走 playwright。

## 10.8.1 — playwright 与 context7 改走 CLI

依据：2026-12-18 核对 `claude-plugins-official` 市场、`@playwright/cli` 0.1.27 与 ctx7 0.13.6。

- playwright、context7 两个 skill 改为 CLI 用法，不再依赖 MCP。正文只留选路与规则，命令细节放 `references/`，用到才读。两者在 CC 侧改为模型可见，常驻各一行描述；Pi 包也带上这两个 skill。
- 浏览器统一用本机 Microsoft Edge，不下载 Chromium。默认可见窗口，按需切换无头或 CDP。
- context7 原来写的 `ctx7 resolve` 与 `get-docs --topic` 已失效，改为 `library` 与 `docs`。
- CC 模板的 `enabledPlugins` 去掉 `playwright`、`context7`（自带 MCP）、`code-review`（与原生 `/code-review` 重复）和 `feature-dev`（与 PACE 冲突），新增 `frontend-design`。安装器不改用户已有的启用项。
- rules/ui.md 增加 Chrome 团队 `modern-web-guidance` CLI 的查询入口。

## 10.8.0 — DJ-33 写者、命令和验收检查

- 写者派发与收回共用一把项目锁。派发前读取各 sprint 的在途记录，达到 4 个时拒绝。派发参数、Codex 写者和外部写者命令共用模型清单。
- H5 按实际命令目录和 Git 目标检查递归强删、强推、脏树硬重置与数据库删除。R18 在运行前提示整组检查，单点与收尾不提示。
- H1 与证据共用 AC 编号和行为行解析。review prepare 在写审查包之前拒绝错行。run 在启动子进程之前拒绝空、重复、畸形或未声明的覆盖编号。
- 会话提示固定中文回复。无项目或静默启动时由用户提示钩子补入。
- quantum-links 的 `commit-msg` 独立检查提交首行和暂存文件，安装方式见该仓 README。Athena 的通用提交提示不替代 Git 钩子。

## 10.7.0 — 每刀只跑单点

依据：quantum-links 用户 12-13 起四次重申「每刀只允许单点测试和功能测试，全量放会话末」；12-16 DJ 因每刀跑整组 / typecheck 叠加多写者把整机压到重启。

- R18 与 verify.md 分层表：每刀只跑本刀新增 / 改动的测试文件 + 一条功能测试 + 被改动直接碰到的单个守卫文件；整目录、整仓 typecheck / lint、check:slice、affected --run 明列在「不管」。
- writers.md 简报删「宽回归」一段（十段 → 九段），「验证命令」段改为只列单点并明令禁止批量跑法；回报改报单点命令与退出码。

## 10.6.0 — 开场读取协议、账本格式、收尾三个范围

依据：quantum-links 用户 12-15 DJ（开场读交接与排 sprint 耗掉 11% 上下文；收尾审查、清理、检查的范围要写清）。只改规则与技能文字，门禁与 CLI 行为不变。

- 开场读取（open.md「读」）：`athena status --brief`、交接顶段、`grep -n` 定位后 `sed -n` 只读 SPRINTS 在途分区；不读已完成分区、归档、决策日志与 issues 全表；命令输出只取结论行。漏项对账的来源超过约 10 KB 就交只读写者，只带回判定表。
- 账本格式（rules/docs.md）：SPRINTS / queue 只留在途与待做，一行一刀、列 ≤5，`状态` 格只写一个词（带说明的终态 `athena tidy` 认不出、不归档），证据与长说明放详情文件；派发、合入、走死、改范围当下改行。HANDOFF 只留顶段。表格不做列对齐填充。
- 收尾三个范围（close.md）：检查、审查、清理各写明管什么、不管什么；closing-review 第一段只审本会话 diff 对 AC 加跨刀缺口，第二段另算预算；verify.md 的分层表加「不管」列。
- 每刀的做法、测法、验收取能判定 AC 的最快一种（verify.md、athena-session SKILL）。
- athena-session SKILL.md 2,915 B → 2,395 B：阶段表去掉与各 reference 重复的「要点」列。
- rules/docs.md 的 `paths` 不收窄：账本写法正要在读写 `.ai_state` 时在场；文件 1,829 B → 2,496 B。
- 宪法不变（1 KB，每行对应一条 K 规则）。provenance 新增 R34。

## 10.5.2 — review 门禁、tidy 口径、锁与写者收口

- G-049：`review accept` 只把以严重级开头的行（`- [P1]`、`1. [P0]`、`**P1**` 等）当发现行；总结、正文里提到 P0–P3 的行不再报 malformed。
- G-050：`review prepare` 的暂停区间里，只保留能归到本 sprint 的提交（提交信息、合并分支、写者派发记录、本 sprint 状态目录），归属不明的也排除，并列在 packet「Excluded commits」。取代 G-024 的「归属不明保留」。links 归档 sprint 复算：motion-feel 的 Changes 从 298 个文件降到 57 个，ui-wish-debt 从 235 个降到 65 个。
- G-051：`tidy` 的 `.runtime` 保留改为 20 MB / 14 天，归档证据同样按 14 天，与 rules/docs.md 一致。两个值只在 `tidy.cjs` 的 `KEEP_DAYS` / `CAP_MB` 定义，报告文案由它们生成。
- D-2193：测试锁或账本锁的持有者被 kill -9 后，遗留的 `<lock>.XXXXXX` 候选目录会在下次加锁时清理（owner 进程已死才删）。等锁提示带出锁路径。ship 的逐 AC 覆盖拒绝信息给出 `athena exemption add --key skip_ac_coverage`；pace gates.md 的豁免 key 列表补上 `skip_ac_coverage`。
- E-工具链-17：`writer collect` 列出写者 worktree 里的未跟踪文件，有则拒绝（非零退出）；`--allow-untracked` 放行，这种情况下保留 worktree。`--keep-worktree` 不再放行未跟踪文件。
- E-工具链-21：`status --metrics` 末行给出滚动两会话指标。会话按 metrics.jsonl 里 ≥4 小时无 review 的间隔切分；内容包括 sprint 数、review 轮次 p90、复审占比（≥2 轮的 sprint 占比）。
- `athena --version` 输出版本号，依次取构建 manifest、安装记录、源码 VERSION。

## 10.5.1 — lint 与聚合脚本可作证据

- G-001（政务服务管理系统）：lint 类检查成为可证明证据，可 `--covers` AC。新增识别 stylelint、`biome check|lint|ci`、`npm run format:check|fmt:check`；`npm run lint*` 原已识别。
- 裸 `npm run <name>` 名字认不出时（如 `verify`），按 package.json 里的脚本体判定种类与可证明性，最多跟 3 跳；脚本体有 `;` 或 `||` 时不可证明，带额外参数时不解析。脚本体在源码树内，tree_sha 绑定它。
- H2 最低要求不变：非 Hotfix 的 sprint 只有 lint 证据时仍拒绝，并提示补 test、typecheck、build 或 docs 证据；Hotfix 照旧认 lint。旧账本里 reason 为空的 lint PASS 对所有路径都有效。

## 10.5.0 — CT 提速

- `athena run` 的测试命令跨项目共享用户级测试锁，排队时显示「等待测试锁」。`ship` 拒绝缺少当前有效证据的 AC 并列出编号，可用有期限的 `skip_ac_coverage` 走审计豁免。新增 `issue claim <D-id> --by <name>`，列表显示认领人，关闭时清除。成功 ship 后标记 `SPRINTS.md` 中首条匹配的未完成记录。

## 10.4.1 — A7 不再误报 athena 自产归档

- A7「跟踪文件 >200 KB」豁免 athena 自己产出的归档：按月包、`<账>-YYYY-MM` / `-YYYY-qN` 包与月度 jsonl / md、`archive/README.md` 重定向表；截图、dump 等仍提示（quantum-links G-052）。

## 10.4.0 — review 合同 v2、指标、根瘦身

依据：quantum-links `.ai_state/docs/research/2026-12-07-prompt-framework-wish-audit.md`（K0–K4）。

- review 合同 v2：P1 必须挂 AC 编号，REWORK 必须有 P0/P1，`accept` 机械拒收违者；`prepare --recheck <run>` 带上轮发现与增量 diff，复核只判 fixed / not-fixed；每 sprint 第 3 轮 review 须用户放行（`--user-approved`）。reviewer 定义、review packet 与 `athena-review` workflow 同步。
- 指标：`accept --tokens N` 记 reviewer token；`athena status --metrics` 汇总 review 轮次、token 与墙钟。
- AC 形状：H1 提示 AC 只有命令、或多条 AC 共用同一验证命令（advisory）。
- 根瘦身：宪法 2,325 B → 约 1 KB（目标与行为式 AC、一刀一轮只对 AC、状态入口指针）；记账移到 rules/git，例行命令与隔离移到 `athena-session`；closing-review 从按路径加载的 rules 移到 `athena-session` 参考（原随 HANDOFF / SPRINTS 加载 7 KB）；CC 常驻指令守卫 ≤6 KB。
- 用户规则收编：本机 `~/.claude/rules` 的 models / verify / instruction-audit 收编为 `athena-session` 参考的唯一来源且不常驻（session-open 已由 open.md 覆盖）；writers.md 不再有第二张模型表；写者上限、简报必写项各只留一处。
- HANDOFF 归档：`athena tidy` 只留最新 `# 交接` 段，旧段追加到 `archive/handoff-<月>.md`；归档后仍 >6 KB 时给 advisory。
- 升级提示：本机 `~/.claude/rules/{models,verify,instruction-audit,session-open}.md` 是用户自建文件，安装器不删；装 10.4 后手动移走，避免与参考重复常驻。

## 10.3.0

- G-048：H4 不再误拦只读子 agent——architect 与 `permissionMode: plan` 定义归只读；general-purpose 等可写类型任务含单独一行 `readonly: true`（只读调研 / 只写仓库外）时放行；无标记、未隔离的主仓写者照拦。
- R24：收尾审查加入发布就绪、架构熵减与清理，按路径加载。
- R25–R27：验收可量化、检查先用旧缺陷跑红、拔高目标写明基准、检查、反例与预算；本地模型分档、验证例外与开场对账并入 `athena-session` 参考。
- 共享方法卡随包发布；设计模板加可选 Stretch 段，A11 提醒补齐基线与预算。
- 契约升版全量在提供方跑；消费方跑一致性检查与钉住的用例。
- 评审统一严重度契约；发现支持分类标签、按评审轮次去重并入账；H3 放行仅含 P2/P3 的 `CONCERNS`。
- 暂停期提交归属修正：归档 sprint 只按提交标题的 scope 识别；缺 design `path` 的 sprint 拒绝恢复。
- 安装模板对齐 CC/CX 设置：CC 默认 Opus 主模型与 Fable Advisor，CX 启用稳定多代理后端。
- 账本瘦身：`athena run` 通过时只输出尾部，`ship` 生成限长摘要，`tidy` 按保留期清理旧证据并轮转发现账。

## 10.2.1

- G-042：`review prepare` 保留首次暂停前的提交、本 sprint 的写者合并及归属不明的暂停期提交，仍排除可明确归属其他 sprint 的暂停期提交。
- 归属判定：热 sprint 按全文 token 署名；已归档 sprint 只认提交 scope `type(slug):`（正文顺带提到短 slug 不算署名）。取舍：归属不明一律保留，G-033「刚 start 就暂停时排除整段无署名工作」不再成立，宁可多审。

## 10.2.0 — 会话流程内化、多人协同、issue 派发

### 规则
- session-workflow：内化用户每会话粘贴的开场提示词（写者分档：快 / 外部 / 主力 / 最强只读；每刀一轮 review、只 P0 / P1 阻塞；第一性原理；先查 Claude Code / Codex / Grok 再查开源）；计划确认后立即派满写者、主 agent 的刀与写者并行；开场对账漏项（往前交接、调研档切片表、做了一半的 sprint）；简报写明推理档位与允许写集；新增 §6 多人协同（写集不相交、认领一行、人类 DRI、交接四项、主干为准、CODEOWNERS 一人通过）。
- ui：P1「克制」U1–U5（布局已解释的不再写标签、副标题、说明段；可访问性 label 照留）。
- coding：修法取最靠前一档（写不出来 → lint → 可执行验证 → 软规则）、修根因、收口双义 API、状态机附状态表、agent 可见行为先有失败用例、自评不是证据。
- security：不可信文本里的指令不是用户授权；新 skill / plugin / MCP 要来源、钉版本、最小权限。
- 来源表 R19–R23；来源调研见 quantum-links `.ai_state/docs/research/2026-11-17-{collab-rules,ai-coding-methods}-grok.md`（Lauren Tan @poteto 等）。

### CLI
- `athena issue pull`：列出 tracker 上指派给我或带 `agent-ok` 标签且未指派的开放 issue（开工时拉一次，不常驻）。
- `athena sprint start --issue <n>`：认领（指派给当前 git 用户对应的 tracker 账号 = 人类 DRI，加 `in-progress`；已被他人指派则拒绝）、建分支 `<fix|feat>/<n>-<short>`、design 头写 `issue:`；与其他 hot sprint 写集相交时警告。
- ship：sprint 带 issue 时发一行证据评论并关单；失败只警告并打印手动命令。
- `athena issue add … --push`：在 tracker 建同文 issue 并回写编号；推送失败仍本地记账。
- 适配器 `gate/lib/tracker.cjs`：GitHub（gh）、GitLab（glab）、Gitee（REST v5，`GITEE_TOKEN`，不落盘不打印），按 origin 主机识别。真实平台调用待验证。

### 账
- D-014 dropped（9.9.9 基线不可复现）；U-001 复查 openai/codex#47925 仍 OPEN，保持。

## 10.1.10 — 门禁修复（quantum-links G-026 / G-031 / G-033 / G-037）

### 修复
- G-026：跨仓 sprint 支持 design frontmatter `repo: "<路径>"`（绝对路径或相对主检出；`base_commit` 须为该仓的提交）。设了 `repo:` 时，源码树 sha（`athena run` 证据、`review prepare/accept/show`、H2/H3、`status`、`ship`）按该仓计算；packet 的 Changes 为该仓 `base_commit` → 当前树并多一行 `source repo:`，不做暂停区间排除（log 里的 head 属账本仓）；账本仓源码或 `.ai_state` 改动都不使证据与 review 失效。`repo:` 指向仓内子目录时按其 Git 工作树顶层计算；不是 Git 工作树时 `review prepare` 报错退出 2、H2 拦 ship。
- G-031：`athena sprint resume <slug>` 在另一 sprint 活跃时退出 2，报出活跃 sprint 与下一步（先 `pause` 再 `resume <slug>`）。`athena sprint drop` 必须显式带 slug：`athena sprint drop <slug> --reason "…"`；缺 slug 或 slug 不是活跃 sprint 一律拒绝、不归档任何东西。
- G-037：docs 证据（`athena run -- grep -F -q '<text>' <file>.md`）除源码树内的 markdown 外，也认 `.ai_state/docs/**` 下的 `.md`（如 `.ai_state/docs/research/` 调研档）；`.ai_state` 其他文件、经符号链接逃出 `.ai_state/docs` 的目标、以及整个 `.ai_state/docs` 是指向别处的符号链接时，仍不可证明。`docsAssertion` 拆到 `gate/cli/lib/docs-assertion.cjs`。
- G-033：`review prepare` 的暂停区间排除补一条：sprint 在该次暂停前还没有自己的提交（`base..暂停 head` 内无保留提交）时，区间内只保留命名本 sprint 的提交（提交信息 / 合并分支 / 第二父链），归属不明的也排除并列在 packet「Excluded commits」。原因：开局即暂停的 sprint，暂停期间别的 sprint 已 ship（离开热层），其提交归属不明被 G-024 规则保留，Changes 列出别人的旧提交。已有自己提交后的暂停区间仍按 G-024（归属不明保留）。无暂停时 Changes 仍是 `base_commit` → 当前树（`--no-ff` 合并后同样正确，有夹具）。Changes 计算拆到 `gate/cli/lib/review-changes.cjs`。

## 10.1.9 — H4 认跨仓 linked worktree（quantum-links G-027）

### 修复
- G-027：写者任务声明的 `worktree: /abs/path` 只要是**任一**仓库的 linked worktree（`git rev-parse --git-dir` ≠ `--git-common-dir`）即算隔离，不再只认当前仓 `git worktree list`。跨仓写者（如 links 账本下在 `../quantum-agent-*` 施工）不再依赖 `h4_worktree` 豁免；声明别的仓的主检出仍拦。

## 10.1.8 — 跨仓证据归发起仓（quantum-links G-025）

### 修复
- G-025：`athena run` 的目标目录落在另一个有 Athena 账本的 Git 仓（主仓不同；同仓 linked / 内嵌 worktree 不算）时，证据记给发起方 cwd 按原规则归属的 sprint，不再记进目标仓的活跃 sprint；发起方无活跃 sprint 则不记。与 G-015/G-016 无账本目标同一路径：证据行带 `target_repo`（目标仓顶层绝对路径，无账本目标也带）/ `target_head` / `target_dirty` / `target_tree`，运行前后变化判 tree_changed_during_run；H2/ship 核对发起仓树并核对目标仓当前内容树，目标改动后证据失效。发起方 cwd 无账本时维持按目标归属。post_tool 采集器对这类命令不记（不再记进目标仓 sprint；采集器无目标树绑定）。
- 新增 `athena run --sprint <slug> -- <cmd…>`：证据记给发起方项目的热层 sprint（active 或 paused）；slug 不是热层 sprint 时报错退出 2，不运行命令。目标的 git toplevel 不是所记 sprint 的根（兄弟 worktree，或主仓内嵌的 `.claude/worktrees/*`）时同样绑定目标树，目标 worktree 改动后证据失效。`--rebind` 默认只重放 cwd 归属 sprint 的账本；`--sprint` 记进其他 sprint 的证据用 `athena run --rebind --sprint <slug>` 重放（重放仍记给该 sprint）。
- 同仓判定按 git common dir（`rev-parse --git-common-dir` realpath）：bare 仓的多个 worktree 是同一仓，按原 worktree 规则归属，不算跨仓。非 Git 项目回落主根目录比较：两个非 Git 的 Athena 项目互跑算跨仓，证据记给发起方，`target_repo`/`target_tree` 为 null，`provable=false`（`target_tree_unknown`）。
- 已知限制：`target_repo` 是目标仓 toplevel 的 realpath（符号链接路径会被解析）；bare 布局下各 worktree 的 `.ai_state` 仍各自加载（`mainRoot` 退化为各自 toplevel，G-025 之前即如此）。

## 10.1.7 — hotfix4：review 门禁（quantum-links G-019 / G-021 / G-024）

### 修复
- G-019：`review accept` 重放保护对无发现输出放宽。无发现的 `VERDICT: PASS` 每次同文；以 `--file` 给出且文件晚于本 run 的 packet（原有 mtime 检查）时不按同文判重放。带发现的输出、或经 stdin 给出的无发现输出，仍按输出全文 sha 只接受一次。
- G-021/G-024：`review prepare` 不再把暂停区间内的全部提交排除。只排除可归属到另一个热层 sprint 的提交：提交信息整词含其 slug（或去日期前缀的 slug）；合并提交的分支名（直接或经 `sprintForWorktree` 的 design `branch:` / `external-writer.json` 映射）或第二父链提交信息指向它；或提交只改动 `.ai_state/sprints/<其 slug>/`。提交信息、合并分支或第二父链命名本 sprint 的，以及归属不明的，一律保留在 Changes。

## 10.1.6 — 证据按 worktree 归属（quantum-links 反馈）

### 修复
- G-014：install 仅合并同表头、且不属于新旧发行版的用户索引行；只删除有上一版发行内容证明的退役行。安装清单保存原发行版索引；旧清单缺少发行内容时保留未知行，不将用户备份视作发行版。其他用户表格与段落原样追加，表头不匹配时保留自加内容。
- G-015/G-016：run 的目标无 Athena 账本时，证据回落调用方所属 sprint；有账本目标维持原归属。run 记录解析后的目标目录 `target`；仅在无账本回落时额外记录目标运行后的 `target_head` / `target_dirty` / `target_tree`（非 Git 目录均为 null），前后 HEAD、porcelain 或内容树变化标记为 tree_changed_during_run；H2/ship 同时核对目标当前内容树，目标改动后旧证据失效；kind/provability 判定维持原规则。
- G-008/G-009/G-012/G-013：`athena run` 与 CC/CX/Pi 采集器不再把命令记到「主仓当前活跃 sprint」。目标目录 = cwd，经前置 `cd X &&` 与检查命令自己的 `--prefix`/`-C`/`--dir`/`--cwd`/`--manifest-path` 移动；目标在独立 worktree 时按 design frontmatter `worktree:`/`branch:` → `external-writer.json` → 分支名/目录名整词含 slug（或去日期前缀的 slug）映射到热层 sprint（暂停中的也记给它）；映射不到且不在主仓目录内 → 不记并在 stderr 说明。新增 `gate/lib/attribution.cjs`。
- G-010：H1 对 worktree 内写入按该 worktree 映射到的 sprint（含暂停）的 design 判 AC；映射不到才回落主仓活跃 sprint。

## 10.1.5 — 安装器形态收尾 + 插件壳 experimental（候选，2026-10-04）

基线 10.1.0（含其后 main 上的未发布项）。一句话：门禁报错自带修法，rebind / writer / status 三个 CLI，Pi 拿到硬 Stop，提示词 v3；CC / Codex 插件壳随包构建，experimental。**候选**：无 tag、未装机；发布门见 RELEASE.md。

### 新增
| 项 | 说明 |
|---|---|
| CC 插件壳（experimental） | `dist/claude-plugin/<ver>/`：`.claude-plugin/plugin.json`、`hooks/hooks.json`（9 事件 → `${CLAUDE_PLUGIN_ROOT}/gate/hook.cjs --platform cc`）、vendored `gate/`（与 `dist/athena` 同字节）、`bin/athena`、skills + agents；宪法经 SessionStart 注入（`ATHENA_CONSTITUTION`） |
| Codex 插件壳（experimental） | `dist/codex-plugin/<ver>/`：根 `plugin.json`（不带 `$schema`，避开 openai/codex#47925）、`hooks/hooks.json` → `${PLUGIN_ROOT}/gate/hook.cjs --platform cx`、vendored `gate/`、skills；hooks 须在 `/hooks` 受信 |
| Pi 硬 Stop | `agent_before_settle` → `{entries, continue: true}`；同因熔断上限；Pi < 0.87 回退 followUp。codemode 外层放行、脚本内工具照常过门；peer `*` |
| `athena run --rebind` | 当前树重跑最后一条 test/typecheck 证据，记新 tree_sha；失败不记 PASS |
| `athena writer dispatch/collect` | worktree + `external-writer.json` + `parallel_writers`；merge-tree 探冲突、`--ff-only`、还原 |
| `athena status` | AC 覆盖矩阵 + ship 预检 |
| `athena issue --type gate` | 追加到上游反馈账（`ATHENA_FEEDBACK` / `~/.athena/config.json` 的 `feedback`），缺配置不失败 |
| `athena doctor` | 插件形态报告；同端双装 WARN；只有插件形态 → WARN `plugin form only` + 安装器才带的部分（CC：rules、CLAUDE.md；CX：config.toml、AGENTS.md、`/hooks` 受信），不算 FAIL；两种形态都没有仍 FAIL `not installed` |

### 修复
- 10-07 候选内 hotfix：Codex 包 `config.toml` 删除 `[features.multi_agent_v2]` 表（官方 config-reference 无此表，9.9.6 research 已判删，一直未删；`features.multi_agent` 官方默认开，不重复写），并发上限改写为官方 `[agents] max_concurrent_threads_per_session = 9`。真机此前未暴露：安装器对已有 `~/.codex/config.toml` 只改版本号，包内这份从未被本机 Codex 加载。
- 10-07 候选内 hotfix：CC 包 env 加回 `CLAUDE_CODE_ATTRIBUTION_HEADER=0`（官方 env-vars 有文档；部分推翻 574231b 的"个人偏好归用户文件"）。`DISABLE_INSTALLATION_CHECKS`（官方无文档）与 `API_TIMEOUT_MS=600000`（等于默认值）不进包；`test_package_config` 禁止列表同步。
- G-018：嵌套 worktree 的 `<wt>/.ai_state/…` 被算实现写入 → 按任一已登记 worktree 根的 `.ai_state` 排除；worktree 内源码无 AC 仍拦。
- 报错带修法：`run` 不可证明、`review accept` 拒收、covers 格式错时 stderr 给修正样例与下一步命令。
- 复核修复：rebind 改用完整执行参数去重，补 AC 覆盖时实际重跑；status 校验 design 引用的 roadmap item。
- writer 绑定目标 checkout/ref；自动 FF 前拒绝写者对主仓状态的更改，允许 rebase 继承主 agent 状态；提示记账与实现同交。
- 插件模板路径按形态渲染，CC agents 优先随包 CLI，避免调用旧的全局 Athena。
- writer collect：git < 2.38 回退到旧版 `merge-tree` 时，冲突文件名恒为 `(unnamed path)`（按首字符非空白切块，把文件头和冲突块切开）；改按小写文件头切块。

### 提示词 v3
- 宪法：「完成」改点名早停形态 + 末段自检；范围即交付物；例行 athena 命令预授权；进度更新一句。
- rules：删除优于兼容；新增依赖先查已有；测试跟 AC / 按路径；临时方案写移除条件；P0 行数/常量条降 P1。
- PACE：黄区默认主 agent 直做，子 agent 只为隔离或并行；platform.md 补 Pi 硬停、插件形态、code mode、待验证项。
- 包内去模型钉版与 effort：CC `effortLevel`；Codex `model` / `model_reasoning_effort` / `plan_mode_reasoning_effort`。

### 并入（10.1.0 之后 main 上的未发布项）
- CC / CX 包配置对齐官方文档：官方插件市场名、密钥 deny、危险操作 ask、去掉模型钉版；Codex 首装改官方默认 `on-request` + `workspace-write`。
- 安装器：包 `env` 此前被整体丢弃，改为补缺、用户优先；`permissions.ask` 与 `deny` 同为并集。
- 下游门禁反馈修复（quantum-agent 实用中撞到的 G 账，见 `.ai_state/docs/research/athena-downstream-feedback.md`）：
  - G-004：新增 `athena exemption add|list|remove`，豁免带期限与理由、写入后回读校验，失败回滚（2a1a152、052b416、899d3fa）。
  - G-005 / G-011：`athena run --env K=V` 记录且可重放；凭据名、执行环境族变量（含行内赋值、export、各 runner 自身选择变量）判不可证明；零用例或全跳过判不可证明，取最终计数（7696d6a … 4342ee1）。
  - G-006：review packet 只取本片提交，轮换 sprint 不再混入他片 diff（0a44bdd）。
  - G-007：`review accept` 接受 `evidence:<id>` / `packet` 这类非文件定位的发现（101769c）。
  - G-008：只读文档断言（固定 Markdown 断言）可证明（443b711）。
  - G-009：`athena` CLI 对 hook 子进程与子 agent 可见（0d9ae7d）。
  - G-010：H5 按解析出的每段命令判 `git push`，heredoc 正文不参与；拦截时说明整条未执行（18a9b72）。
  - 其他：VM 上 `athena run -- ssh …` 可证明、review diff 限定范围（5bdd535）；`tidy` 后 issue 编号不回退（d8ae223）；CC 包恢复读密钥 deny 与破坏性 git ask（574231b）。
- 仓库整理：9.9.x 及更早版本归档到 `vibeCoding/old/`；CHANGELOG / INSTALL / MIGRATION / RELEASE 统一放 `vibeCoding/athena/docs/`（构建时仍落到 `dist/athena/<ver>/` 顶层）；删去 `adapters/{cc,cx}/top/` 下 5 个只指向源目录的空壳文档；下游反馈账 FEEDBACK.md 移到 `.ai_state/docs/research/athena-downstream-feedback.md`。

### 破坏性变更
- `.ai_state`：无。schema v2 不变，`_index.md` `version: "10.1"` 是状态代际，`athena init` / `migrate` 继续写 `"10.1"`；`athena migrate --to 10.1` 不变。
- 黄区默认改为主 agent 直做；新装不再带包内模型 / effort 默认（已装用户配置不变）。

### 已知取舍与未做
- 插件壳 experimental：CC 2.1.289 validate / details 通过；CX 0.160.0 临时安装及 skills/hooks 发现通过。根清单带 `$schema` 时 0 hooks 是上游 openai/codex#47925，现不带，不阻塞。P1–P7 顺延下一版；P8 为本版发布门；行为评测（D-014）去向 10.2。
- 插件 templates / CC CLI 路径已修复；path-scoped rules 与全局配置仍按设计由安装器提供；同端不可双装。
- Stop 三连拦熔断保留。

### 回滚
| 要回滚什么 | 怎么做 |
|---|---|
| 本机安装 | `athena rollback` |
| 插件形态 | 停用 / 卸载插件 |
| 项目 `.ai_state` | 不需要（未改） |
| 源码 | 10.1.0 `f4af800`；10.1.5 基线 `1c1cd73` |

## 10.1 — 单一门禁核 + 状态 v2 + 提示词 v2（2026-09-24）

基线 9.9.9。一句话：9.9.x 靠「三端各一套 hook + 长宪法劝导」，10.1 改为「一个 JS 门禁核机械强制 + 一个 CLI 记账 + 一份短宪法」。

### 新增
| 项 | 说明 |
|---|---|
| 单源构建 | `vibeCoding/athena/build.mjs`：core + adapters → claude / codex / pi / athena 四个 dist；`rename` / `core_map` / `{{athena:!VAR}}` 模板；stages.md 与 contracts.json 由 `core/pace/stages.yaml` 生成 |
| 门禁核 | `~/.athena/current/hook.cjs`，三端同一套规则：硬门 H1 design-first、H2 证据、H3 review、H4 红区隔离、H5 shell；提示项 A1–A10；豁免 ≤14 天（H2/H3 无豁免）；Stop 三连拦熔断 |
| 证据 | `athena run [--covers ACn] -- <cmd>`：记录 exit + 源码树 sha，判定可证明性（后台、`||`、遮蔽、无 pipefail 等为 unprovable） |
| review 两步 | `athena review prepare` → 独立 reviewer → `athena review accept`；绑定源码树与 AC 摘要；三端同一 reviewer 合同；CC 可选 workflow |
| 状态 v2 | `_index.md` 路由器（≤3 KB）、sprint = design + log (+ review.json)、`issues.md` 单一问题账、`queue.md`、按月归档；CLI：`init` `status` `sprint` `ship` `issue` `tidy` `migrate` |
| 安装器 | `athena install / rollback / doctor`：`~/.athena/<ver>` + `current` 链接；合并而非覆盖用户 settings/hooks/config；事务式备份；9.9.9 残留移入备份 |
| 提示词 v2 | 宪法三端同源 1.6 KB（原 4 KB+）；rules 637 → ~140 行并带 CC 路径作用域，`core/rules.md` 逐条溯源；skills 单源、每个 ≤60 行；agents 4 个（architect / generator / polish-worker / reviewer），CC `omitClaudeMd` |

### 删除 / 合并
- 9.9.x 全部 CC/CX hook、Pi cc-core、review-binding、REVIEW.md、setup-athena.py、athena-migrate。
- skills：antigravity 删；athena-preferences → athena-init；athena-checkpoint、athena-issue → athena-status；compound → pace/references/decisions.md。
- agents：critic、evaluator、spec-compliance、docs_researcher、pr_explorer。
- 产物：tdd-evidence.yaml、evidence.yaml、checklist.yaml、review-packet.md、cleanup-pass.md、route-note.md、implementation-review.md、session-log.md（由 `athena run` 证据、review.json、log.md 取代）。
- 9 条编号铁律（改由门禁机械强制）、「INTJ 风格」、「CC 无原生 /goal」。

### 破坏性变更
- 项目 `.ai_state` 需迁移：`athena migrate --to 10.1`（见 MIGRATION.md；安装见 INSTALL.md，发布声明见 RELEASE.md）。
- CX 规范目录仍为 `~/.codex/standards/`，文件名改为 coding / security / ui / docs / git / shell。
- 证据只认 `athena run` 的记录；手写证据文件不再被读取。

### 已知取舍与未做
- S7（Pi 0.87 Stop 硬停）、S8（模型实测评测）取消：Pi 仍以 followUp 提示代替硬停。
- test_build 对 prompts 层整体声明 delta，逐文件约束由 test_prompts 承担。
- 行为评测门豁免（`.ai_state/decisions/2026-09-24-decision-athena-10-1-release-gate.md`，债务 D-014，10.2 恢复）。
- 部署范围 CC + CX；Pi 不部署（同上 decision）。

### 回滚
| 要回滚什么 | 怎么做 |
|---|---|
| 本机安装（`~/.claude` `~/.codex` `~/.athena`） | `athena rollback`：事务式，按 install 时备份逐字节恢复到 9.9.9；`athena doctor` 应报 `not installed` |
| 项目 `.ai_state`（v2 → v1） | 回到 tag `pre-athena-10.1-state`（`athena migrate` 实迁前自动打）。**只覆盖 `.ai_state` 迁移**：该 tag 在 10.1 代码合入之后，不能用来回滚代码 |
| 源码（查看或回退到 10.1 之前） | `d42979a`（S0 热修后、`athena-10.1` 合入前的最后一个 main 提交）；10.1 代码合入点为 `cfc76aa` |

### 验证
- `vibeCoding/athena/evals/fixtures`：156 个测试通过；9.9.9 回归（athena999）231 通过。
- 发布前：真机 `athena install --dry-run`、quantum-agent `athena migrate --dry-run`（Blockers 0）；安装后 `athena doctor` no drift。
- 每片独立 review 2–5 轮，结论与处置见各 sprint 的 reviews/。
