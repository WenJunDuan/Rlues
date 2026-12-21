---
sprint: "service-coverage"
path: "Bugfix"
created: "2026-12-21"
req: ".ai_state/docs/requirements/service-coverage.md"
roadmap: ""
item: ""
base_commit: "48d00a2"
repro_test: ".ai_state/.runtime/service-coverage/test_services.py"
review_ignore: []
---

# 服务专用分流

八份模板的专用域名分流只订阅仓库列表。原版漏掉 162 个 Google 地区域名、五个 Gemini 相关主机或后缀、Drive 独立域名和两个 xAI 域名，部分流量会落到通用代理或最终兜底。Twitter 原规则已覆盖所查上游的全部域名记录。Telegram 只补充下载和已有客户端范围的专用主机，不扩展到 TON 服务。

## 方案与验收标准

用户在实现前选择使用第三方基础表。用户随后指定优先采用 Sukka。Telegram 分别订阅 Sukka 的域名、地址段和 ASN 表，Google、Twitter 使用 blackmatrix7 对应客户端的专表。同名仓库文件只保留上游未覆盖的例外，策略组名称不变。上游自带 google、twitter 等关键词，保留优先匹配的服务与广告规则。加密 DNS 覆盖有域名的上游表和补充表。

- AC1: 八份模板各自直接订阅 blackmatrix7 的 Google、Twitter 及 Sukka 的 Telegram 域名、地址段和 ASN 五份基础表，并引用对应的仓库补充表。原有域名、地址段、ASN 和进程匹配范围保留，补充不重复上游，Quantumult X 片段同步。验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/service-coverage -p test_services.py
- AC2: Google 地区域名、Gemini、Drive、FCM、Twitter、xAI 及 Telegram 在八端分配给原服务组，YouTube、Apple、支付、AI 和 TON 等既有例外优先级符合原策略，其他订阅与组名不变。验证: athena run --covers AC2 -- python3 -m unittest discover -s .ai_state/.runtime/service-coverage -p test_routes.py
- AC3: 上游文件可获取，原有按规则集指定加密解析的客户端覆盖两层中的域名，模板和订阅引用可解析，Mac 运行配置及现有远端保持原样。验证: athena run --covers AC3 -- python3 -m unittest discover -s .ai_state/.runtime/service-coverage -p test_clients.py

## 范围

仅更新 Google、Twitter、Telegram 涉及的八份模板、补充表、片段和说明。现有设备发布前须先加入上游，避免旧配置只读到补充项。仅本地验证，不推送、不切换设备，不创建私有副本。离线回放按第一条适用域名规则检查，不能证明全部实机网络行为或保障未来第三方更改。
