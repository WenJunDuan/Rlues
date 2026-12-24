# 分流规则与订阅来源

八份[客户端模板](../conf/README.md)各自订阅上游基础表。仓库保留 10 份通用列表及对应的 Quantumult X 片段。日常维护集中在 Direct、Claude、AI、Proxy 的固定选路和例外。

**迁移顺序**　旧配置请先按本端模板加好下表的外部订阅与加密 DNS 引用，确认加载成功后再刷新 Google、Twitter、Telegram、AppleDirect。只刷新这四份仓库列表会漏掉已移交上游的规则。Loon 引用 7 份基础表，其他模板各引用 8 份。

| 服务 | 上游基础表（以 Surge 为例） | 仓库补充 |
|---|---|---|
| Apple | Sukka [中国大陆](https://ruleset.skk.moe/List/non_ip/apple_cn.conf)、[通用服务](https://ruleset.skk.moe/List/non_ip/apple_services.conf)、[CDN](https://ruleset.skk.moe/List/domainset/apple_cdn.conf) | AppleProxy 先匹配专用服务，AppleDirect 补独立域名和 CDN 别名。Loon 沿用前两表和本地补充 |
| Telegram | Sukka [域名](https://ruleset.skk.moe/List/non_ip/telegram.conf)、[IP](https://ruleset.skk.moe/List/ip/telegram.conf)、[ASN](https://ruleset.skk.moe/List/ip/telegram_asn.conf) | 额外客户端、下载域名和一个既有网段 |
| Google | blackmatrix7 [Google](https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Surge/Google/Google.list) | Gemini、AI Studio、Antigravity、开发工具和更新域名 |
| Twitter / X | blackmatrix7 [Twitter](https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Surge/Twitter/Twitter.list) | xAI、Grok 相关域名、两个网段及一个 ASN |

[Sukka 发布目录](https://ruleset.skk.moe/)提供 Apple、Telegram、微软、流媒体等规则。Google 和 X 采用 blackmatrix7 的独立服务表，避免把通用代理表中的其他流量一并分到这两个组。上游 Google 表包含关键词匹配，YouTube 及媒体规则应排在它之前。部分共享域名优先匹配巴哈姆特、广告拦截或直连修正规则。

## 什么时候补规则

先看客户端实际命中的首条规则。一般网站交给通用 CDN、境外和国内规则，剩余流量再按 CN 和最终策略处理。遇到误拦、选错出口或需要专用策略组时，优先补准确的主机名。支付宝、常用高校镜像和 Cloudflare 官网已有通用表覆盖。

对照 [Steve 的模板](https://2020713.xyz/surge-config-share/)及其 [Unbreak 列表](https://raw.githubusercontent.com/zxfccmm4/Profiles/refs/heads/main/Surge/Ruleset/Unbreak.list)，保留以下例外。

| 场景 | 处理 |
|---|---|
| 腾讯视频 | 在启用 AWAvenue 的六份模板中仅放行 `vi.l.qq.com`。TV 使用国内表，Quantumult X 已有修正规则。其他播放接口沿用上游 |
| Google 下载 | `dl.google.com`、`dl.l.google.com` 和 `update.googleapis.com` 直连。翻译、Gemini 等仍走谷歌服务 |
| AI 专用服务 | Gamma、Dia、Cursor CDN 和 [Copilot 的两个补全接口](https://docs.github.com/en/copilot/reference/copilot-allowlist-reference) 走人工智能。其余 GitHub 流量沿用原策略 |
| MEGA | 三个域名后缀走代理，避免 Mihomo 的通用下载表先将其分到直连 |

微软、Reddit 和 Apple 专用接口保留原有分组。未引入作者的固定地区偏好、通用统计放行和额外 UDP 拦截。

## 仓库列表

| 通用订阅 (`.list`) | 合并范围与建议策略组 | Quantumult X (`.snippet`) |
|---|---|---|
| [Direct.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Direct.list) | 国内加密 DNS IP、各大银行、国服游戏与固定直连域名 → `DIRECT` | [Direct.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Direct.snippet) |
| [Proxy.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Proxy.list) | 境外加密 DNS IP、协作站点、开发容器及软件包源 → `节点选择` | [Proxy.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Proxy.snippet) |
| [Claude.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Claude.list) | Anthropic / Claude 专用域名、官方 IP 段与 ASN、身份核验和风控遥测（置于 AI 之前） → `人工智能` | [Claude.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Claude.snippet) |
| [AI.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/AI.list) | ChatGPT、Codex、Cursor、Copilot 等专用服务 → `人工智能` | [AI.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/AI.snippet) |
| [Twitter.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Twitter.list) | 补充 X / Grok 域名、IP 和 ASN → `Grok服务` | [Twitter.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Twitter.snippet) |
| [Google.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Google.list) | 补充 Google 与 Gemini 服务 → `谷歌服务` | [Google.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Google.snippet) |
| [Telegram.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Telegram.list) | 补充客户端、下载域名和 IP → `电报服务` | [Telegram.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Telegram.snippet) |
| [AppleProxy.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/AppleProxy.list) | Apple 需代理服务（News、Apple Intelligence PCC、Siri 海外增强、Private Relay、Apple TV+） → `苹果服务`（默认美国节点，可自行切区） | [AppleProxy.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/AppleProxy.snippet) |
| [AppleDirect.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/AppleDirect.list) | 补充普通 iTunes、大陆域名、独立 CDN 和第三方别名 → `全球直连` | [AppleDirect.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/AppleDirect.snippet) |
| [Crypto.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Crypto.list) | 加密货币与 Web3 全量规则（主流 CEX App/CDN、Perp/Spot DEX、链上终端、DeFi/跨链桥、钱包/RPC/安全仿真、公链/浏览器、Polymarket 等） → `加密货币` | [Crypto.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Crypto.snippet) |

## 分流顺序与 DNS

[各客户端模板](../conf/README.md)按本端格式引用以上规则。先保护局域网和固定直连，再按服务选择出口。请保留以下先后关系。

| 优先匹配 | 随后匹配 | 作用 |
|---|---|---|
| Direct、SteamCN | Blizzard、Riot、Steam | 国服和国内下载保持直连 |
| AppleProxy、Apple 大陆与 CDN、AppleDirect | 通用流媒体 → Apple 通用表 | 普通 iTunes 直连，`linear.tv.apple.com` 和 `ocvideo.apple.com` 由媒体表选路 |
| Speedtest、TikTok、YouTube | 通用媒体、Google | 测速和地区选择独立生效 |
| OneDrive、Xbox 专用域名 | 微软通用服务 | 云盘走代理，Xbox 走游戏组，共享登录保留微软策略 |

Quantumult X 的原生片段与通用列表保持相同域名。Surge、Egern 和 Mihomo 分别用 Host、dns.forward 和 nameserver-policy 指定境外核心服务的加密解析。系统引导解析、局域网与应用自带 DNS 仍需按设备核验。

## 合并规则的覆盖范围

[Proxy.list](Proxy.list) 和 [Proxy.snippet](QuantumultX/Proxy.snippet) 已收录下列五份规则在 2026-12-21 核对时的 48 条域名记录。上游新增条目需要另行比对。客户端仍按规则顺序匹配，优先级更高的广告拦截继续生效。

| 原列表 | 合并初期已覆盖 | 本次补齐 | 合并后覆盖 |
|---|---:|---:|---:|
| [Docker](https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Surge/Docker/Docker.list) | 4 | 3 | 7 |
| [GitLab](https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Surge/GitLab/GitLab.list) | 3 | 3 | 6 |
| [Notion](https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Surge/Notion/Notion.list) | 5 | 1 | 6 |
| [Dropbox](https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Surge/Dropbox/Dropbox.list) | 7 | 10 | 17 |
| [Wikipedia](https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Surge/Wikipedia/Wikipedia.list) | 5 | 7 | 12 |

额外根据 [Docker](https://docs.docker.com/desktop/enterprise/allow-list/)、[Notion](https://www.notion.com/help/allowlist-ip) 和 [Dropbox](https://help.dropbox.com/security/official-domains) 的域名清单补充 9 条专用记录。共享云平台只对指定主机或子域选路。[OpenAI 的网络清单](https://help.openai.com/en/articles/9247338-network-recommendations-for-chatgpt-errors-on-web-and-apps)中的 `oaistatsig.com` 由 AI 规则接管。

[Stripe 原表](https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/rule/Surge/Stripe/Stripe.list) 使用关键词匹配。八份模板只将 `stripe.com`、`stripe.network`、`stripecdn.com`、`stripeassets.com` 及其子域交给 PayPal。复查时对照 [Stripe 官方清单](https://docs.stripe.com/ips)，避免把无关域名及共用验证码服务一并交给支付组。
