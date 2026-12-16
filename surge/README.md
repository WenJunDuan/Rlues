# SurgePro 的 Apple 分流

iOS、Mac 和 Apple TV 主配置已在 `[Rule]` 中内联分流规则，可在本机直接加载。要为 Apple 智能、Siri 或 iCloud 专用代理选择出口，在「常用分流」切换 ` 苹果服务`，默认是 `DIRECT`。

| 规则 | 出口 |
| --- | --- |
| `rule/Apple.list` 中的 Apple 智能、Siri 与搜索、iCloud 专用代理 | 跟随 ` 苹果服务` |
| `rule/Direct.list` 中的账户、普通 iCloud 等域名，以及主配置单列的推送服务和 `gateway.icloud.com` | 固定 `DIRECT`，中国大陆 iCloud 域名复用上游 `apple_cn.conf` |
| `rule/AppleNews.list` 中的 8 个 News 专用域名 | 固定 `🇺🇸 美国节点` |

直连和代理分别复用上游 `domestic.conf`、`direct.conf` 和 `global.conf`。保留需要先于通用规则匹配的例外，例如 Siri 先于 Apple CDN，专用代理先于普通 iCloud。影音和广告仍走原有策略。iCloud 专用代理的 UDP 能力取决于所选节点。

## 安装模块

每台设备只启用下面三项各自的一个版本。仓库中的模块集中在 `module/`，TV 可直接使用主配置里的分流。

| 模块 | 停用旧版 | 用途 |
| --- | --- | --- |
| ` iRingo: 📰 News.sgmodule` | 上游 iRingo News | 加载 News 3.2.1 请求脚本和解密设置，主配置负责选路 |
| `Fries.General.sgmodule` | 旧版 Fries General | 系统代理例外及敏感主机解密排除 |
| ` iRingo: 📍 LocationService.sgmodule` | 上游 iRingo LocationService | 使用本地 1.0.1 脚本处理地区检测和地图调度 |

在 iOS 上，从 `module/` 导入模块，并将 `LocationService.request.bundle.js` 和 `LocationService.response.bundle.js` 放在当前配置文件同一目录。文件缺失时保留可用的旧版与缓存。News 和定位沿用设备原有的重写、脚本和受信任证书设置。Fries DNS、天气、TV 和其他现用模块继续由客户端管理。

Mac 通过 Profiles 目录中的符号链接加载这三个模块和两个定位脚本。移动工作目录时同步更新链接。三个配置的本地工作副本位于 `conf/`，修改规则源后要同步更新各端内联规则及工作副本。Mac 本机配置有独立的登录信息和证书，请勿直接用工作副本覆盖。配置、定位脚本和本地验证工具由 Git 忽略。

Mac 的 Surge 使用 UDP 41642，Tailscale 使用 UDP 41641。若路由器为 Mac 的 Surge 设置了端口转发，目标端口使用 41642。其他设备沿用自己的端口设置。
