---
sprint: "surge-common-lists"
path: "Quick"
created: "2026-12-16"
req: ".ai_state/docs/requirements/surge-common-lists.md"
roadmap: ""
item: ""
base_commit: "f7273b8"
review_ignore: []
---

# 发布两份通用直连和分流补充规则

使用两份命名规则集保留各端出口和原有顺序，仅公开通用规则。

- AC1: 分段仅含通用 Apple、DNS 和 PCDN 条目，不含自定义域名和 IP，三端应用前后展开的规则与顺序相同。 验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/two-rules
