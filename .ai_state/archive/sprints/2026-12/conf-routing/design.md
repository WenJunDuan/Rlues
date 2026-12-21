---
sprint: "conf-routing"
path: "Feature"
created: "2026-12-21"
req: ".ai_state/docs/requirements/conf-routing.md"
roadmap: ""
item: ""
base_commit: "dad509b"
review_ignore: []
---

# 多客户端分流与公开模板

12 月 20 日的分流草稿未同步 Mihomo。Mac 现用配置有 34 个远程规则集，草稿有 55 个。通用媒体列表覆盖 iTunes，已跟踪的 Mihomo 配置也含本地参数。

按[分享文章](https://2020713.xyz/surge-config-share/)分开订阅和策略。采用局部例外、服务组和地区组，保留原加密 DNS 与手动兜底。五类协作站点并入已有代理列表，支付用明确域名，减少重复下载。相比逐站订阅，维护常用域名需要手动更新，冷门站点继续由通用规则处理。

## 验收标准

- AC1: 八份配置均可在仓库找到，原件可逐字节恢复，完整工作副本保留本地参数且不受 Git 跟踪，公开模板与旧 Mihomo 入口不携带真实订阅、控制密钥、证书或家庭标识。验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/conf-routing -p test_privacy.py
- AC2: 各端能区分测速、社交、国际媒体、TikTok 和游戏，国服保护、Apple 代理与直连优先于重叠的通用规则，协作域名和支付命中预期策略，Surge 远程规则集少于草稿。验证: athena run --covers AC2 -- python3 -m unittest discover -s .ai_state/.runtime/conf-routing -p test_routes.py
- AC3: 公开与本地版本配置可解析，策略、DNS 及规则集引用闭合，所用远端分流资源可读，Mac 现用配置可回读，既有配置不被模板覆盖。验证: athena run --covers AC3 -- python3 -m unittest discover -s .ai_state/.runtime/conf-routing -p test_clients.py

## 允许写集

conf、clash/mihomo_sparkle.yaml、rule、surge/README.md、忽略规则及本地工作副本、iCloud 原件迁移、Athena 记录。

## 不做

公开仓库读者可访问历史。发布面只允许公开模板和共享规则，不提交原件、设备配置或测试数据。不改写历史、不轮换在用凭据、不切换设备配置。原件留在本地忽略目录。客户端实际联网、配置导入及移动端资源占用需另验。
