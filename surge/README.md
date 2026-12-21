# Surge 模块与脚本中心

所有跨端核心分流规则（`Direct`、`Proxy`、`AI`、`Twitter`、`Google`、`Telegram`、`AppleProxy`、`AppleDirect`、`Crypto`）已统一收口至仓库根目录的 [`rule/`](../rule/README.md)。本目录仅维护 Surge 专属模块（`module/`）及其配套脚本（`script/`）。

## 模块清单

iOS、Mac 和 Apple TV 上同一功能仅启用一个模块版本。三端主配置的 `[Host]` 维护与分流对应的规则集和社交域名，其他独立域名加密 DNS 映射集中在 `Fries.DNS.sgmodule`（阿里 DoH3/DoQ + 阿里 DoH 防 429）。

| 模块 | 停用旧版 | 用途 |
| --- | --- | --- |
| [`Fries.DNS.sgmodule`](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/surge/module/Fries.DNS.sgmodule) | 同名旧订阅更新即可 | Apple、境外服务、路由器及国内大厂的独立加密 DNS 映射 |
| [`Fries.General.sgmodule`](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/surge/module/Fries.General.sgmodule) | 旧版 Fries General | 系统代理例外、真实 IP 列表及敏感主机 MITM 解密排除 |
| [` iRingo: 📰 News.sgmodule`](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/surge/module/%EF%A3%BF%20iRingo%3A%20%F0%9F%93%B0%20%EF%A3%BFNews.sgmodule) | 上游 iRingo News | 加载 News 3.2.1 请求脚本和解密设置，选路由主配置负责 |
| [` iRingo: 📍 LocationService.sgmodule`](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/surge/module/%EF%A3%BF%20iRingo%3A%20%F0%9F%93%8D%20LocationService.sgmodule) | 上游 iRingo LocationService | 在线加载 [`script/LocationService/1.0.1/`](script/LocationService/1.0.1/) 固定版本定位脚本 |
| [`Claude.CookieCleaner.sgmodule`](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/surge/module/Claude.CookieCleaner.sgmodule) | 旧子目录模块（一次性重置用完即关） | 强制 Claude iOS/Web 返回 `401 session_expired` 并清理登录 Cookie，脚本见 [`script/ClaudeCookieCleaner/`](script/ClaudeCookieCleaner/README.md) |
| [`Task.sgmodule`](https://raw.githubusercontent.com/WenJunDuan/Rlues/main/surge/module/Task.sgmodule) | 按需启用 | B 站每日任务定时脚本 |

## 本地同步与端口约定

- Mac 通过 `~/Library/Application Support/Surge/Profiles/` 的符号链接加载 `Fries.General`、`News` 和 `LocationService` 模块，`Fries.DNS` 使用在线订阅。
- 三端公开模板与其他客户端配置统一在 [conf](../conf/README.md)。完整工作副本在 Git 忽略的 `conf/private/`，旧的 `surge/conf/` 路径可通过本地链接访问。Mac 运行配置另含本机证书、登录态和手动开关，更新前先合并设备差异。
- Mac 的 Surge Tailscale 使用 UDP `41642`，系统/iOS Tailscale 使用 UDP `41641`。
