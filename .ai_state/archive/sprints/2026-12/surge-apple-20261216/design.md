---
sprint: "surge-apple-20261216"
path: "Feature"
created: "2026-12-16"
req: "/Users/mi_manchi/Surge-Backups/20261216-204803/work/request.md"
roadmap: ""
item: ""
base_commit: "1a72f29"
review_ignore: []
---

# Design — surge-apple-20261216

## 背景与方案

新增 Surge 单一配置体系的 Apple 独立分流能力，按备份原件生成三端及 Mac 本机副本。旧 News 模块抢先代理共享网关，在线 AI 集包含 9 条误启用的可选规则。先保护原件和登录信息，再分别处理模块和精确分流，最终由同一规则源内联到各端，避免依赖未发布 URL。按设备保留原进程、网关和账户状态。

## 验收标准

- AC1: 三端、Mac 运行副本、仓库规则与模块均有私有可校验备份，四份更新的配置通过 Surge 解析，原订阅、证书、非空密钥、进程、Ponte、Tailscale 及媒体功能保留。验证: athena run --covers AC1 -- python3 -m unittest surge.tests.test_apple.AppleTest.test_profiles
- AC2: 新分流在三端分开普通 iCloud、私有云计算、Siri、专用代理、美区 News 和共享网关。网关及专用代理默认直连且能独立切换，关键 Apple 域名不被通用 CDN、广告、旧 AI 及境外 DNS 抢先，保留其他规则。验证: athena run --covers AC2 -- python3 -m unittest surge.tests.test_apple.AppleTest.test_routes
- AC3: 定制 News 保留 3 条原脚本及必要解密，新闻与共享网关可分别选路。敏感 Apple 中继不解密，Fries DNS 原有映射及原面向的定制功能保留。验证: athena run --covers AC3 -- python3 -m unittest surge.tests.test_apple.AppleTest.test_modules
- AC4: Mac 运行实例实际命中美国 News、普通 iCloud 和网关直连以及独立 AI、专用代理和媒体策略，News 脚本只启用一份。验证: athena run --covers AC4 -- python3 -m unittest surge.tests.test_apple.AppleTest.test_mac

- AC5: Mac 原定位模块的两个失效远端脚本有校验过的原件和本地副本，保持原参数与命中范围，三个脚本绑定各只加载一次。合并后的代理例外列表保留 Ponte 网段切分，系统和配置一致，Tailscale 保持在线。验证: athena run --covers AC5 -- python3 -m unittest surge.tests.test_apple.AppleTest.test_compatibility

## 允许写集

surge/rule、surge/module、surge/tests、必要的生成工具与说明，三份 iCloud 配置、Mac 实际同名配置及本地模块、用户私有备份。单写者串行安装。

## 不做

不推送或对外发布，不更换密钥，不切换系统账户，不直接操作未连接的 iPhone 和电视。TV 保留原 QUIC 兼容策略。验收限配置与 Mac 实例，实际登录、地区资格、订阅权限、私有云计算、专用代理及 News 业务由设备实测，不能用 HTTP 探测替代。
