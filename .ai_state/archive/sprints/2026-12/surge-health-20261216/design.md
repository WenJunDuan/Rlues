---
sprint: "surge-health-20261216"
path: "Bugfix"
created: "2026-12-16"
req: ".ai_state/docs/requirements/surge-health-20261216.md"
roadmap: ""
item: ""
base_commit: "e3eb34f"
repro_test: "surge/tests/test_runtime.py"
review_ignore: []
---

# Bugfix — surge-health-20261216

## 当前行为

Mac 的 Surge 和独立 Tailscale 共用 UDP 41641。Surge 事件记录绑定失败，双栈退回随机端口。删掉备份还会导致五项原有的本机验收跳过或读取失败。两条 News 事件上报偶发断流，普通网关已有实际直连成功记录。

## 期望行为

Mac 保留固定端口功能，Home 段原用 41641 时改到实测空闲的 41642，独立客户端不变。依据 https://manual.nssurge.com/policies/tailscale.html 的 listen-port 说明。完整验收仅需现用目录。验证后按用户要求移除本轮专用备份目录与其中的工作副本。

## 不变行为

iOS 保留原端口。TV 不增加 Tailscale。其他段及自选端口、证书、认证、订阅、进程、Ponte、媒体和 Apple 分流保留。未出现可复现证据时不扩大 News 范围，不改节点订阅。设备端业务仍需真机确认。

## 验收标准

- AC1: 两份 Mac 配置仅将 Home 原默认端口改为 41642，运行实例双栈绑定该端口且在线，其他设备及用户自定端口保持原样。验证: athena run --covers AC1 -- python3 -m unittest surge.tests.test_runtime
- AC2: 无需任何备份即可完成四份配置的解析、分流、模块、脚本与 Mac 实际运行检查，News 走美国组，iCloud 与共享网关默认直连，私有字段和其他功能保留。验证: athena run --covers AC2 -- python3 -m unittest surge.tests.test_apple
- AC3: 验收后上轮专用备份与其中的工作副本全部移除，现用配置和模块独立可用。验证: athena run 检查目录不存在并重跑本机全套验收。

## 范围

surge/apple.py、surge/tests、surge/README.md、两份 Mac 配置。仅清理本次任务生成的专用备份树。无发布、无推送、无新备份，不擅改其他设备的系统设置。
