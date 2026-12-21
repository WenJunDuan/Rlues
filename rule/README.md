# 核心自维护合并分流规则

围绕「核心必用服务自维护收敛、Apple 代理/直连二分、广告与 HTTPDNS 交由线上活跃源、其余走国内外兜底」的原则，本目录提供 9 份无策略纯文本规则（Surge、Loon、Egern、Stash、Mihomo 共用），Quantumult X 使用右栏 `QuantumultX/` 下的原生分流片段。

| 通用订阅 (`.list`) | 合并范围与建议策略组 | Quantumult X (`.snippet`) |
|---|---|---|
| [Direct.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Direct.list) | 国内加密 DNS IP、各大银行、国服游戏与固定直连域名 → `DIRECT` | [Direct.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Direct.snippet) |
| [Proxy.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Proxy.list) | 境外加密 DNS IP、协作站点、开发容器及软件包源 → `节点选择` | [Proxy.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Proxy.snippet) |
| [AI.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/AI.list) | Anthropic Claude + OpenAI ChatGPT/Codex/Sora + Cursor/OpenRouter/Perplexity 等海外 AI 全家桶 → `人工智能` | [AI.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/AI.snippet) |
| [Twitter.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Twitter.list) | Twitter / X 全量域名、IP/ASN 与 Grok / xAI 合并 → `Grok服务` | [Twitter.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Twitter.snippet) |
| [Google.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Google.list) | Google 搜索/API/推送/Android/Chrome 与 Gemini / AI Studio / NotebookLM / Antigravity 合并（不含 YouTube） → `谷歌服务` | [Google.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Google.snippet) |
| [Telegram.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Telegram.list) | Telegram 全量域名 + MTProto 数据中心 IPv4/IPv6 + 官方 ASN → `电报服务` | [Telegram.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Telegram.snippet) |
| [AppleProxy.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/AppleProxy.list) | Apple 需代理服务（News、Apple Intelligence PCC、Siri 海外增强、Private Relay、Apple TV+） → `苹果服务`（默认美国节点，可自行切区） | [AppleProxy.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/AppleProxy.snippet) |
| [AppleDirect.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/AppleDirect.list) | Apple CDN + 大陆域名 + 账号认证/推送/App Store/系统更新 + 普通 iCloud → `全球直连` | [AppleDirect.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/AppleDirect.snippet) |
| [Crypto.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Crypto.list) | 加密货币与 Web3 全量规则（主流 CEX App/CDN、Perp/Spot DEX、链上终端、DeFi/跨链桥、钱包/RPC/安全仿真、公链/浏览器、Polymarket 等） → `加密货币` | [Crypto.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Crypto.snippet) |

## 分流顺序与 DNS

[各客户端模板](../conf/README.md)按本端格式引用以上规则。先保护局域网和固定直连，再按服务选择出口。请保留以下先后关系。

| 优先匹配 | 随后匹配 | 作用 |
|---|---|---|
| Direct、SteamCN | Blizzard、Riot、Steam | 国服和国内下载保持直连 |
| AppleProxy、AppleDirect | 通用流媒体 | 专用接口走苹果组，普通 iTunes 与 CDN 保持直连 |
| Speedtest、TikTok、YouTube | 通用媒体、Google | 测速和地区选择独立生效 |
| OneDrive、Xbox 专用域名 | 微软通用服务 | 云盘走代理，Xbox 走游戏组，共享登录保留微软策略 |

常用开发和协作域名并入 Proxy，Quantumult X 的原生片段保持相同域名。Surge、Egern 和 Mihomo 分别用 Host、dns.forward 和 nameserver-policy 指定境外核心服务的加密解析。系统引导解析、局域网与应用自带 DNS 仍需按设备核验。
