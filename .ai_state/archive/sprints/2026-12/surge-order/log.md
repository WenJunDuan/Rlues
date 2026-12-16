# Log — surge-order

- 2026-12-16 start: path=Refactor item= at=2026-12-16T14:49:28.261Z
- 隔离写者 public_order 完成 8b6fdfc，仅发布六个公共文件。三端按原内容独立生成，运行前比较来源和候选摘要。
- runtime-verify: Surge 6.13 在 Mac 以等价内联直连规则预演，103 项、4 进程、17 私人规则及定位通过，DNS 243 条，11 模块。恢复基线后才发布。移动端为离线验证。
- polish: 无临时代码和调试输出，简化变更史注释，已合并同出口规则，清除八处重复映射，旧订阅仅作兼容，没有新加订阅或中间层。
- 候选生成和私有验收入口 .ai_state/.runtime/order/。公开发布前实测使用内联直连，公开后部署用正式远端规则复测。临时工具不进入 Git。
- 2026-12-16 review eb372f7a: PASS (0 findings)
- 2026-12-16 shipped (evidence fca165ed5281, review eb372f7a-85e9-4f81-9f69-2be1828fbcb4) at=2026-12-16T14:57:48.888Z
