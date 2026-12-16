---
sprint: "surge-live-rules"
path: "Quick"
created: "2026-12-16"
req: ".ai_state/docs/requirements/surge-live-rules.md"
roadmap: ""
item: ""
base_commit: "525db39"
review_ignore: []
---

# 部署并验证三端在线补充规则

使用两份命名规则集保留各端出口和原有顺序，仅公开通用规则。

- AC1: 实际在线缓存与发布原件一致，七份配置可解析，Mac 原有出口及自定义规则保留。 验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/two-rules -p live.py
