# 多客户端网络配置

| 目录 | 用途 |
|---|---|
| [conf](../../conf/README.md) | 八份公开模板与已有公开证书。订阅、家庭网络和设备参数由用户在客户端填写，仓库不保存私有副本与备份。 |
| [rule](../../rule/README.md) | 八份模板直接引用 Apple、Google、Twitter 和 Telegram 的上游基础表。Direct、AI 和 Proxy 维护固定选路和例外，Quantumult X 片段与通用列表同步。 |
| [module](../../module/README.md) | Surge 模块和配套脚本。固定提交的脚本地址继续指向该提交中的路径。 |

Surge 优先处理家庭网段例外和通用局域网，再匹配拦截、专用服务及兜底规则。可按模板说明在客户端添加家庭 Wi-Fi 直连与外网 Ponte 规则。公共模板不带家庭网络标识。

AppleProxy、Apple 大陆与 CDN 表、AppleDirect 先于通用媒体。Sukka 的 Apple 通用服务表排在媒体之后，避免提前直连 Apple TV 视频入口。普通 iCloud 与 Apple 下载服务保持直连。先核对实际首条命中，仅对误拦和指定出口补例外，普通网站沿用通用表、CN 和最终策略。

Mac 通过本地符号链接加载 General、News 和定位模块，通过订阅加载 DNS 模块。Mac 运行配置独立维护本机证书、进程规则和开关。修改模板不会自动覆盖运行配置。目录迁移发布后，使用旧模块和旧 Mihomo 地址的客户端需要更新订阅路径。
