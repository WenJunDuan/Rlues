---
sprint: "surge-order"
path: "Refactor"
created: "2026-12-16"
req: ".ai_state/docs/requirements/surge-order.md"
roadmap: ""
item: ""
base_commit: "ba3e2c5"
review_ignore: []
---

# 三端规则顺序与公共订阅
三端首段不一致，Mac 实机与云端进程和证书不同。按规则语义重排各自 Rule，保留各自非规则区。统一直连规则、模块去重和说明，保留旧订阅兼容。公开发布基于 origin/main 的隔离提交，排除本地验收记录。
- AC1: 三端及本机候选先 DNS、LAN、拦截、自定义、AI，Apple 例外先于宽泛规则，普通服务按约定后置通用 CDN 和 IP，保留设备特有规则、策略、名称、证书及例外，各端通过本机 Surge 检查。 验证: athena run --covers AC1,AC2 -- python3 -m unittest discover -s .ai_state/.runtime/order
- AC2: 补充直连覆盖原 AppleCore 与 Direct，News、专用代理、拦截、DNS 保持出口语义，兼容旧链接和 Quantumult X。模块不丢名称、功能、映射。公开差异不含个人配置、测试或 Python。 验证: athena run --covers AC1,AC2 -- python3 -m unittest discover -s .ai_state/.runtime/order
- AC3: Mac 实机加载候选后关键 Apple、News、AI、广告、DNS 和媒体命中预期，外部资源就绪，模块和默认策略保持，三端工作副本可同步。 验证: athena run --covers AC3 -- python3 .ai_state/.runtime/order/live.py
## 不做
不改原来停用的选项、不删除存量订阅、不改私人网络/证书、不对 iOS 和 TV 物理设备推断实测结果。公共订阅发布前用本地等价规则测试，发布后回读并切换正式地址。
