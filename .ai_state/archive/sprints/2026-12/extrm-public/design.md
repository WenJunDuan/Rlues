---
sprint: "extrm-public"
path: "Feature"
created: "2026-12-16"
req: ".ai_state/docs/requirements/extrm-public.md"
roadmap: ""
item: ""
base_commit: "525db39"
review_ignore: []
---

# Extrm 跨客户端通用订阅

新增跨客户端通用订阅，保留原有分组、优先级与电视端差异。旧地址兼容已有订阅。仅发布通用规则和用法，不发布私人配置。

- AC1: 通用列表与 Quantumult X 原生订阅逐条对应此前八组规则，三端候选配置保留策略、顺序和全部本地例外，仓库不新增测试、Python 或私有文件。 验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/extrm
