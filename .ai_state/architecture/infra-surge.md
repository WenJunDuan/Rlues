# 多客户端网络配置

| 目录 | 用途 |
|---|---|
| [conf](../../conf/README.md) | 八份公开模板与已有公开证书。Git 忽略的 `conf/private/` 存放带订阅、家庭路由和设备参数的工作副本及迁移原件。 |
| [rule](../../rule/README.md) | 多客户端共用的分流列表与 Quantumult X 片段。沿用原订阅路径。 |
| [module](../../module/README.md) | Surge 模块和配套脚本。固定提交的脚本地址继续指向该提交中的路径。 |

Surge 优先处理家庭网段例外和通用局域网，再匹配拦截、专用服务及兜底规则。私有 Mac 与 iOS 配置仅在指定家庭 Wi-Fi 下直连家庭网段，其他网络通过 Ponte 转给电视。电视本机直连该网段。Loon 和 Egern 的远程出口为已有的 Tailscale 节点。公共模板不带家庭网络标识。

AppleProxy 和 AppleDirect 先于通用媒体匹配，普通 iCloud 与下载服务保持直连。常用开发和协作域名见 Proxy，具体顺序见规则目录。

Mac 通过本地符号链接加载 General、News 和定位模块，通过订阅加载 DNS 模块。Mac 运行配置独立维护本机证书、进程规则和开关。移动仓库工作副本不会自动更新生效配置。目录迁移发布后，使用旧模块和旧 Mihomo 地址的客户端需要更新订阅路径。
