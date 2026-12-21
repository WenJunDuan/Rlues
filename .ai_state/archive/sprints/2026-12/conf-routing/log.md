# Log — conf-routing

- 2026-12-21 start: path=Feature item= at=2026-12-21T04:00:43.524Z

- 已迁移 8 份配置。完整工作副本、迁移前原件和旧 Surge 副本在本地忽略目录。旧 Mihomo 地址与公开模板一致，历史中的本地参数仍需轮换。
- 公开版第三方附加脚本默认关闭。上游已删除两份 Quantumult X 重写，社交图标换为可读地址。Loon 插件在本机有 403，HTTPDNS 基础规则改为独立加载。
- Mac 草稿远程规则集从 55 降至 49。每端 53 个域名正向回放。未部署到设备，保留 Mac 验证期间独立发生的规则开关变化。
- 本地检查位于 .ai_state/.runtime/conf-routing。Surge 使用内置 CLI，Mihomo 使用 1.19.35 和离线示例节点，其他客户端检查配置结构与策略引用。真机与性能待验证。
- 2026-12-21 review 5ba0720b: REWORK (1 findings)
- 审查复现 Xbox 被微软通用规则覆盖。七个模板前置三个专用后缀，Quantumult X 前置 Xbox 订阅并保留四个微软共享主机。每端回放增至 62 项。
- 2026-12-21 review 0ff3ee84: PASS (0 findings)
- 主写者为 Codex，独立复核通过。三条验收均在同一版本的文件上运行。
- 2026-12-21 shipped (evidence c59208fd290f, review 0ff3ee84-87b1-4722-b6eb-90ca245702f9) at=2026-12-21T04:18:17.584Z
