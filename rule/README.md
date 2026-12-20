# 核心自维护合并分流规则

围绕「核心必用服务自维护收敛、Apple 代理/直连二分、广告与 HTTPDNS 交由线上活跃源、其余走国内外兜底」的原则，本目录提供 9 份无策略纯文本规则（Surge、Loon、Egern、Stash、Mihomo 共用），Quantumult X 使用右栏 `QuantumultX/` 下的原生分流片段。

| 通用订阅 (`.list`) | 合并范围与建议策略组 | Quantumult X (`.snippet`) |
|---|---|---|
| [Direct.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Direct.list) | 国内加密 DNS IP、各大银行网银防风控域名与个人固定直连 → `DIRECT` | [Direct.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Direct.snippet) |
| [Proxy.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Proxy.list) | 境外加密 DNS IP 与个人高频必走代理站点 → `节点选择` | [Proxy.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Proxy.snippet) |
| [AI.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/AI.list) | Anthropic Claude + OpenAI ChatGPT/Codex/Sora + Cursor/OpenRouter/Perplexity 等海外 AI 全家桶 → `人工智能` | [AI.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/AI.snippet) |
| [Twitter.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Twitter.list) | Twitter / X 全量域名、IP/ASN 与 Grok / xAI 合并 → `Grok服务` | [Twitter.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Twitter.snippet) |
| [Google.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Google.list) | Google 搜索/API/推送/Android/Chrome 与 Gemini / AI Studio / NotebookLM / Antigravity 合并（不含 YouTube） → `谷歌服务` | [Google.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Google.snippet) |
| [Telegram.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Telegram.list) | Telegram 全量域名 + MTProto 数据中心 IPv4/IPv6 + 官方 ASN → `电报服务` | [Telegram.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Telegram.snippet) |
| [AppleProxy.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/AppleProxy.list) | Apple 需代理服务（News、Apple Intelligence PCC、Siri 海外增强、Private Relay、Apple TV+） → `苹果服务`（默认美国节点，可自行切区） | [AppleProxy.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/AppleProxy.snippet) |
| [AppleDirect.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/AppleDirect.list) | Apple CDN + 大陆域名 + 账号认证/推送/App Store/系统更新 + 普通 iCloud → `全球直连` | [AppleDirect.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/AppleDirect.snippet) |
| [Crypto.list](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/Crypto.list) | 加密货币与 Web3 全量规则（主流 CEX App/CDN、Perp/Spot DEX、链上终端、DeFi/跨链桥、钱包/RPC/安全仿真、公链/浏览器、Polymarket 等） → `加密货币` | [Crypto.snippet](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/rule/QuantumultX/Crypto.snippet) |

## 分流顺序与零泄漏设计

1. **局域网与线上拦截优先**：先放行私网/Ponte/Tailscale，再由线上维护源（`GetSomeFries/HTTPDNS.Block` + `AWAvenue-Ads-Rule`）拦截国内 App 私有 HTTPDNS 绕过与广告追踪。
2. **基础设施直连与必走代理**：`Direct.list` 先于进程规则执行，保护网银、国内加密 DNS 与直连中转不被桌面端进程规则抢走；`Proxy.list` 确保境外 DoH 连接走代理。
3. **核心代理服务与 Apple 二分**：依次匹配 `AI`、`Twitter`、`Google`、`Telegram`，随后先匹配 `AppleProxy`（自由选节点）再匹配 `AppleDirect`（满速直连），未列出的冷门域名自然交由后续通用规则与 `FINAL` 兜底。
4. **DNS 防泄漏闭环**：`Proxy`、`AI`、`Twitter`、`Google`、`Telegram`、`AppleProxy`、`Crypto` 均在 Surge `[Host]`、Egern `dns.forward` 和 Mihomo `nameserver-policy` 中绑定境外加密 DoH（`1.1.1.1` / `8.8.8.8`），杜绝海外核心域名向国内 DNS 抢答泄漏。
