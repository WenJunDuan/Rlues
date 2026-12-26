---
name: roadmap
description: 用户说「拆分」「路线图」「分阶段」或出现至少两个可独立验收交付切片时用；产出 PACE roadmap 与 items。
{{athena:SKILL_INVOCATION_FLAG}}---

# /roadmap — 大需求拆分

## 什么时候用

用户说拆分、路线图、分阶段，或有 ≥2 个可独立验收的切片时用。模块数只辅助风险等级，不单独触发拆分；不可拆的跨模块不变量可在单 sprint 完成。阶段义务见 [PACE stages](../pace/references/stages.md)，依赖和整合见 [execution](../pace/references/execution.md)。

## 数据结构

```
.ai_state/roadmap/{slug}/
├── roadmap.md          # 主文档: 背景 / 拆解 / 排期
├── items.yaml          # 机器可读子 feature 清单
└── drafts/             # 可选: 调研笔记 / 备选方案
```

## 路径限制

roadmap 只对 Feature / Refactor / System 路径有意义.
Hotfix / Bugfix / Quick **不进 roadmap** (本就是小改动).

## 例外

- 用户显式 "我自己拆": 不进 roadmap stage, 用户直接说"先做 X 再做 Y"

一次只跑一个 roadmap；中途不插新 item，除非用户明确说插队。

## 详细 playbook

完整工作流、模板、schema 与联动细节见 `references/playbook.md` —— 按需 Read, 不进热路径。
