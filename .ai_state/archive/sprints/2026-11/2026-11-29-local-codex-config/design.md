---
sprint: "2026-11-29-local-codex-config"
path: "Quick"
created: "2026-11-29"
req: "C:\Users\MI_MAN~1\AppData\Local\Temp\rlues-codex-config-review-01a11b9c\request.md"
roadmap: ""
item: ""
base_commit: "fc3e189"
review_ignore: []
---

# Design — 2026-11-29-local-codex-config

## 背景

Athena 安装器合并了本机现有配置。Codex 0.171.0-alpha.13.2 严格模式指出根级 provider 无效，代理表内也混入了全局权限和遗留通知路径。依据 OpenAI 当前 Configuration Reference、Sample Configuration 与官方 schema，结合本机设置验证。

## 方案

修正本机模型供应商和设置层级，使用工作区沙箱及按需审批。保留代理、模型、网络、插件、MCP、桌面设置和 hooks 信任；稳定且默认开的功能交给默认值，明确启用本机标为稳定的多代理 V2。删除过期的通知副本、无效键、过时项目路径和低价值实验项。不改发行包模板。

## 验收标准

- AC1: 本机配置通过官方 JSON schema 和已装客户端严格加载，无未知字段。
- AC2: 代理地址、鉴权方式、模型和 high 推理保留，config/read 返回正确选择、审批和沙箱，多代理 V2 启用，稳定默认能由本机特性列表确认。
- AC3: 当前插件、市场源、MCP、通知和 Athena hooks 信任不受结构整理影响，athena doctor 无漂移。

## 允许写集

本机 ~/.codex/config.toml、本任务临时文件和 Athena sprint 记录。
