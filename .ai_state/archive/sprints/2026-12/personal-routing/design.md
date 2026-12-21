---
sprint: "personal-routing"
path: "Feature"
created: "2026-12-21"
req: ".ai_state/docs/requirements/personal-routing.md"
roadmap: ""
item: ""
base_commit: "f154bd4"
review_ignore: []
---

# 自维护分流与 Apple 外部订阅

保留 Direct、AI、Proxy 的独立维护。用 Steve 的分享、公开附件和 Unbreak 对照各模板的首条匹配。一般站点交给国内域名、境外通用表、CN 与最终策略，原先不存在的追踪放行、强制锁区、UDP 封锁、解密和控制接口不随模板导入。按现有专用组处理微软、Google、Apple、社交和支付。Apple 通用服务、中国服务由 Sukka 维护，原有专用代理例外先匹配，避免普通 iCloud 和定位被扩大代理。沿用已有外部微软和流媒体来源。

## 验收标准

- AC1: 三份自维护表保留已有固定选路。新增规则仅纠正 Google 下载、MEGA 下载的出口，补上 Gamma、Dia、Cursor 与 Copilot 的专用分组。国内支付、开发镜像与普通海外站点沿用上游、CN 和兜底。通用规则与 Quantumult X 的域名一致且无重复。验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/personal-routing -p test_lists.py
- AC2: 八份模板使用 Sukka 维护的 Apple 通用和大陆基础表，原有 Apple 直连范围和美区 News、Siri、Relay、TV 等服务分工保持，已有 Google、微软、流媒体和电报订阅可用。验证: athena run --covers AC2 -- python3 -m unittest discover -s .ai_state/.runtime/personal-routing -p test_apple.py
- AC3: 八份模板首条域名匹配保护腾讯视频播放、下载及重要服务例外。未分类流量按现有 CN 与最终策略处理，保持加密 DNS 和设备安全设置，应用的模板能通过本机可用的解析检查，个人文件不进入仓库。验证: athena run --covers AC3 -- python3 -m unittest discover -s .ai_state/.runtime/personal-routing -p test_clients.py

## 边界

处理分流与相关域名解析。文档说明文章中与现有服务分组冲突的项目，不机械复制他人的访问偏好。实际客户端配置、模块开关和远端不动。第三方规则存在漂移，移动端实机、支付、流媒体解锁和节点可达性另验。
