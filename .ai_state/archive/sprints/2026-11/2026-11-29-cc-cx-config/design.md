---
sprint: "2026-11-29-cc-cx-config"
path: "Quick"
created: "2026-11-29"
req: "C:\Users\MI_MAN~1\AppData\Local\Temp\rlues-codex-config-review-01a11b9c\repo-config-request.md"
roadmap: ""
item: ""
base_commit: "fc3e189"
review_ignore: []
---

# Design — 2026-11-29-cc-cx-config

## 背景

新装模板与已有用户配置分开管理。以 OpenAI Configuration Reference、Sample Configuration、当前 schema 和 Anthropic Settings Reference、Model Configuration、Permissions 为准，并与客户端交叉验证。

## 方案

CC 保持 Opus 首选、Sonnet 备援、本地 HEAD worktree、隐私开关、hooks 和已确认的插件来源；去掉重复备选和冗余授权，从可选代理示例移除官方不支持的 SOCKS 配置，按官方命令前缀语法对推送和发布等操作要求确认。CX 保持官方供应商默认、工作区沙箱和现有桌面插件，明确开启已稳定的多代理 V2 与记忆，清理实验开关和默认值复写。

## 验收标准

- AC1: CC 构建产物通过 Anthropic 官方 settings schema，现有插件 ID 均可在官方市场清单中找到，敏感路径仍拒绝，推送和发布要求确认。
- AC2: CX 构建产物通过 OpenAI 官方 schema 和原生严格加载，工作区沙箱、按需审批、记忆及多代理 V2 符合设计。
- AC3: Athena 构建、配置与安装回归检查通过，变更合入并推送到 origin/main。

## 允许写集

两份平台安装模板、CC 可选代理示例、现有配置回归测试、构建产物与 Athena sprint 记录。
