# 多客户端配置

**请先复制到本地，替换一次 `https://example.invalid/subscription`，再导入客户端。** 这个占位地址不会提供任何节点。不同客户端需要各自能解析的订阅格式。若订阅中没有名称包含 `US-Frontier` 的节点，请在「人工智能」中手动选择可用地区。Mihomo 专用组为空时会拒绝连接。

| 平台 | 模板 | 导入前检查 |
|---|---|---|
| Surge | [iOS](SurgePro.conf) · [Mac](SurgeProMac.conf) · [Apple TV](SurgeProTV.conf) | 在「我的节点」填写订阅。家庭网段、Ponte、Tailscale 和 CA 证书留在设备上，按需配置[模块](../surge/README.md)。 |
| Loon | [loon.lcf](loon.lcf) | 填写 Remote Proxy，保留名称 Subscription 供筛选器引用。基础 HTTPDNS 拦截已放在远程规则。 |
| Quantumult X | [quantumult_x.conf](quantumult_x.conf) | 在 server_remote 填写订阅，保留资源解析器以转换非原生规则。 |
| Egern | [EgernPro.yaml](EgernPro.yaml) | 替换「我的节点」的外部订阅，家庭路由按需添加。 |
| Stash | [StashPro.yaml](StashPro.yaml) | 替换 Airport 的 URL。Tailnet 默认为直连，内置 Tailscale 节点需自行配置。 |
| Mihomo | [MihomoPro.yaml](MihomoPro.yaml) | 替换 Airport 的 URL。局域网共享和控制器默认关闭。启用控制器前设置独立随机密钥。[原订阅路径](../clash/mihomo_sparkle.yaml)提供相同内容。 |

## 怎么选出口

- 测速时选直连测本地宽带，选代理测该出口。国际媒体、TikTok、社交和游戏可独立选区。国服例外与 SteamCN 先于国际游戏，Apple 专用接口与直连例外先于通用媒体，OneDrive 先于微软通用规则。
- Docker、GitLab、Notion、Dropbox 和维基百科的常用域名合入 [Proxy](../rule/Proxy.list)。未列出的域名仍按后续规则匹配。Stripe 主站、支付脚本和接口跟随 PayPal 组，使用前检查该组当前出口。
- 参考 [Steve 的 Surge 配置](https://2020713.xyz/surge-config-share/)分开订阅、地区和服务。保留现有加密 DNS、Apple 分流与手动兜底。第三方规则会更新，遇到误分流时先查看实际命中的首条规则。

## 本地设置

完整工作副本放在 `conf/private/`，Git 会忽略该目录。请勿把订阅、家庭路由、控制密钥或证书写回公开模板。Loon 可选插件和脚本、Quantumult X 重写和附加脚本在公开版默认停用，启用前请审核来源和解密范围。不要直接用模板覆盖含登录态的设备配置。
