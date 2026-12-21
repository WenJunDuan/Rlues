# 多客户端配置

**请先复制到本地，替换一次 `https://example.invalid/subscription`，再导入客户端。** 这个占位地址不会提供任何节点。不同客户端需要各自能解析的订阅格式。若订阅中没有名称包含 `US-Frontier` 的节点，请在「人工智能」中手动选择可用地区。Mihomo 专用组为空时会拒绝连接。

| 平台 | 模板 | 导入前检查 |
|---|---|---|
| Surge | [iOS](SurgePro.conf) · [Mac](SurgeProMac.conf) · [Apple TV](SurgeProTV.conf) | 在「我的节点」填写订阅。家庭网段、Ponte、Tailscale 和 CA 证书留在设备上，按需配置[模块](../module/README.md)。 |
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

## 本地设置

仓库只维护公开模板。使用时在客户端填写订阅、家庭网络、控制密钥和证书。请勿把这些参数写回仓库。

若需要通过 Surge Ponte 回家，在 Mac 和 iOS 的 `[Rule]` 通用 LAN 规则之前插入以下两行。把三个尖括号占位符替换为自己的 Wi-Fi 名称、网段和设备名。电视本机沿用 LAN 直连。

```ini
AND,((SUBNET,SSID:<家庭 Wi-Fi 名称>), (IP-CIDR,<家庭网段>,no-resolve)),DIRECT
IP-CIDR,<家庭网段>,DEVICE:<Ponte 设备名>,no-resolve
```

[SSID 匹配](https://manual.nssurge.com/rules/protocol-and-network.html)区分大小写，同名 Wi-Fi 也会命中。若希望 Mac 仅在 Wi-Fi 为主接口时匹配，在 `[General]` 中将 [subnet-exp-wifi-always-match](https://manual.nssurge.com/profile/general.html#subnet-exp-wifi-always-match) 设为 `false`。

Loon 可选插件和脚本、Quantumult X 重写和附加脚本在公开版默认停用，启用前请审核来源和解密范围。不要直接用模板覆盖含登录态的设备配置。
