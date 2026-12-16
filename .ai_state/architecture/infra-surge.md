# Surge 三端分流

三端按 DNS、局域网与 Ponte、拦截、自定义网站、AI 的顺序匹配。DNS 和 LAN 的 IP 集用 no-resolve。服务规则先于通用 CDN、通用代理、国内直连和 IP 兜底。Mac 的进程例外仍使用各自的本机或云端设置。

[通用补充规则](../../rule/README.md) 由 rule 目录维护。News 走美国组，Siri 和专用代理跟随常用分流的苹果服务。两者排在 ExtrmDirect 之前，避免普通 iCloud 直连覆盖专用代理。ExtrmDirect 已合并推送、授权和下载，在媒体前匹配，避免流媒体规则接管 iTunes。旧 AppleCore 地址仅供兼容。Quantumult X 对应列表与通用规则同步。

[模块部署](../../surge/README.md) 中 Fries.DNS 管理单独的 Host 映射，News 和定位模块处理脚本。定位脚本在线加载。Mac 的 General、News 和定位通过本地链接加载，DNS 走安装的订阅。Mac 运行配置与 iCloud 模板有独立证书和进程规则。iOS 向 TV 部署时应包括 DNS 模块。私人配置及验证工具不公开。
