---
sprint: "2026-11-29-cc-advisor"
path: "Quick"
created: "2026-11-29"
req: "C:\Users\Mi_Manchi\AppData\Local\Temp\rlues-codex-config-review-01a11b9c\cc-advisor-request.md"
roadmap: ""
item: ""
base_commit: "820763b"
review_ignore: []
---

# Design — Claude Code Advisor

## 背景

用户指定 Opus 主模型、Fable Advisor，并要求白名单化 Athena 命令。用户已从模板的 ask 移除 Git push 和 reset。依据 Anthropic Advisor、权限和环境变量文档。

## 方案

使用 Opus 主模型、Fable Advisor 与 Sonnet 故障回退，移除阻止功能标志获取的旧环境变量，保留单独的错误报告关闭设置。允许 Bash 与 PowerShell 下的 Athena 命令，保留发布确认及原有用户合并语义。Fable 访问及可能需要的用量同意由用户账户决定。

## 验收标准

- AC1: CC 构建配置具有 Opus/Fable 配对，允许获取 Advisor 所需功能标志，通过官方 schema。
- AC2: 首装模板允许 Athena 命令，Git 项不重新加入 ask，发布确认保留，配置和构建回归检查通过。
- AC3: 安装说明列出已有 CC 配置的迁移步骤与 Advisor 的运行前提。

## 允许写集

CC 设置与安装说明、现有包配置测试、当前 sprint 记录。
