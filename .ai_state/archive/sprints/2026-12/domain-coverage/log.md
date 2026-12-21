# Log — domain-coverage

- 2026-12-21 start: path=Bugfix item= at=2026-12-21T04:52:15.271Z
- 原件清理前核对三端原件中启用的规则集。iOS 和 Mac 由 55 份降至 49 份，TV 由 54 份降至 48 份，均移除 Docker、GitLab、Notion、Dropbox、Wikipedia、Stripe。Mac 的运行文件单独维护。
- 核验 Git 跟踪、配置引用和 Mac 本机链接后，按要求删除私有目录中的 8 份工作副本、8 份迁移原件和 3 份旧 Surge 文件，无替代备份。忽略保护继续生效。
- 原有 24 个缺口在 Surge Mac 模板的域名回放中有 21 个继续选代理、1 个选直连、2 个落入后续规则。补齐后这 24 个全部选代理。Quantumult X 原有高优先级广告规则仍拦截 BugSnag 脚本。
- 本次仅比对五份域名清单与 Stripe 的旧关键词，并用官方文档补充 10 条专用记录。避免扩展到整片共享云域名。九组列表检查域名一致性与重复项，未尝试收录所有第三方服务和未来域名。
- AC1 609a0692c043、AC2 85a7a50a9df7、AC3 88688775ccec 同树通过。八端离线域名回放 712 项，165 份第三方分流资源可读。三份 Surge 模板、两份手填示例和 Mihomo 离线解析通过。Mac 运行文件摘要不变，31 项外部资源就绪。未推送，未实机切换或测试真实支付。
- 2026-12-21 review f2e0a4f7: PASS (0 findings)
- 2026-12-21 shipped (evidence 88688775ccec, review f2e0a4f7-5478-4381-be23-361d16bb38c4) at=2026-12-21T04:58:20.439Z
