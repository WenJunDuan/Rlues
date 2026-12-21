# 多客户端配置

**请先复制到本地，替换一次 `https://example.invalid/subscription`，再导入客户端。** 这个占位地址不会提供任何节点。不同客户端需要各自能解析的订阅格式。若订阅中没有名称包含 `US-Frontier` 的节点，请在「人工智能」中手动选择可用地区。Mihomo 专用组为空时会拒绝连接。

| 平台 | 模板 | 导入前检查 |
|---|---|---|
| Surge | [iOS](SurgePro.conf) · [Mac](SurgeProMac.conf) · [Apple TV](SurgeProTV.conf) | 在「我的节点」填写订阅。Mac 和 iOS 已启用[家庭路由](#家庭路由)，导入前核对网段和 Ponte 设备名。Tailscale、证书和[模块](../module/README.md)按设备设置。 |
| Loon | [loon.lcf](loon.lcf) | 填写 Remote Proxy，保留名称 Subscription 供筛选器引用。基础 HTTPDNS 拦截已放在远程规则。 |
| Quantumult X | [quantumult_x.conf](quantumult_x.conf) | 在 server_remote 填写订阅，保留资源解析器以转换非原生规则。 |
| Egern | [EgernPro.yaml](EgernPro.yaml) | 替换「我的节点」的外部订阅，家庭路由按需添加。 |
| Stash | [StashPro.yaml](StashPro.yaml) | 替换 Airport 的 URL。Tailnet 默认为直连，内置 Tailscale 节点需自行配置。 |
| Mihomo | [MihomoPro.yaml](MihomoPro.yaml) | 替换 Airport 的 URL。局域网共享和控制器默认关闭。启用控制器前设置独立随机密钥。 |

## 更新现有配置

Apple、Google、Twitter/X 和 Telegram 采用上游基础表加仓库补充表。旧配置请先按照[订阅来源与顺序](../rule/README.md)加入本端基础表和相应 DNS 引用，确认加载成功后再刷新仓库列表。AppleProxy 和 AppleDirect 优先于流媒体，Apple 通用表放在流媒体之后。YouTube 要排在 Google 之前。

## 怎么选出口

普通网站由通用规则处理。剩余流量先判断国内 IP，再交给最终策略。若希望未分类的境外流量走代理，可在「手动选择」中选「节点选择」。客户端可能保留上次的选择。

| 模板 | CN 命中 | 最终策略及模板首选 |
|---|---|---|
| Surge 三端、Egern、Loon、Quantumult X、Stash | 全球直连或 DIRECT | 手动选择，首选直连 |
| Mihomo | 国内流量，首选 DIRECT | 兜底分流，首选节点选择 |

- 测速时选直连测本地宽带，选代理测该出口。国际媒体、TikTok、社交和游戏可独立选区。国服例外与 SteamCN 先于国际游戏，Apple 专用接口与直连例外先于通用媒体，OneDrive 先于微软通用规则。
- Docker、GitLab、Notion、Dropbox 和 Wikipedia 的域名已合入 [Proxy](../rule/Proxy.list)。这些条目随仓库更新，详见[覆盖范围](../rule/README.md#合并规则的覆盖范围)。Stripe 主站、支付脚本和接口跟随 PayPal 组，使用前检查该组当前出口。
- 参考 [Steve 的 Surge 配置](https://2020713.xyz/surge-config-share/)分开订阅、地区和服务。保留现有加密 DNS、Apple 分流与手动兜底。第三方规则会更新，遇到误分流时先查看实际命中的首条规则。

## 家庭路由

Mac 和 iOS 模板的 `[Rule]` 开头已启用以下两条规则。它们优先于通用 LAN，避免家庭网段在外出时被提前直连。Apple TV 本机沿用 LAN 直连。

| 目标网段 | 当前路由器 | 出口 |
|---|---|---|
| `192.168.31.0/24` | `192.168.31.1` | DIRECT |
| `192.168.31.0/24` | 其他地址或蜂窝网络 | 通过 Ponte 设备 `TV-1010` |

其他局域网沿用 [Sukka 的 LAN 表](https://ruleset.skk.moe/List/ip/lan.conf)。其中 `192.168.0.0/16` 已覆盖 `192.168.1.0/24`，无需单独添加直连规则。

[ROUTER 匹配](https://manual.nssurge.com/rules/protocol-and-network.html)依据路由器 IP。其他网络使用相同网关时也会直连。使用不同家庭网络时，请先替换网关、目标网段和设备名。未使用 Ponte 的设备可移除这两条规则，沿用通用 LAN 分流。

## 本地设置

订阅地址、控制密钥和证书私钥只在客户端填写。

Loon 可选插件和脚本、Quantumult X 重写和附加脚本在公开版默认停用，启用前请审核来源和解密范围。不要直接用模板覆盖含登录态的设备配置。
