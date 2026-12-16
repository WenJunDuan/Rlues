# Log — surge-single-apple

- 2026-12-16 start: path=Refactor item= at=2026-12-16T13:57:27.698Z
- 先 fast-forward 到 ca221ca。远端已删 Python 和 tests，两个模块名和显示名均有变更。修复本机旧链接并启用新显示名，第三方旧版保持关闭。红态 1de934d3afa8、677b79fe76af。
- 隔离工作树 codex/surge-apple-cleanup 实现公开清单和文档，应用到主树后进行设备侧迁移。用户规则组名保持不变，移除独立 Apple 分类。七份配置替换前检查语法、设备原设置、规则保留与顺序。三端内联 16 条可切换、16 条固定直连、8 条固定新闻。
- 本机已加载的 apple_cn 覆盖 icloud.com.cn，Apple CDN 也含 guzzoni.apple.com，通用 CDN 含 news-assets.apple.com。保留优先例外。通用白名单复用上游国内 1 条和境外 6 条，变更前后 21 次根域和子域对照选路一致。未动独立的 Grok、AI、影音和其他服务组。
- runtime-verify: PASS，macOS 本地场景 feac37ea83d540ff8aa536a07739be6b，.ai_state/.runtime/apple-check/recheck.json，40 条清单及网关走向、就绪资源通过。实际选择器美国和 DIRECT 两轮各 59 项，复位 DIRECT。定位 US、Tailscale 双栈和 32 项外部资源均正常。iOS 和电视仅验证配置，未部署。
- polish: 去过时的维护说明和入口，核对无调试残留、脚本重复、重复引用或不必要的处理逻辑，无新增运行时循环。忽略本地测试、Python 及个人配置。六项本机检查 35414158811e 通过，均为本地工具，不提交。
- 2026-12-16 review 70226fe6: PASS (0 findings)
- 2026-12-16 shipped (evidence 35414158811e, review 70226fe6-1d17-4a54-9611-c2648da28c63) at=2026-12-16T14:04:29.340Z
