---
sprint: "surge-location-assets"
path: "Quick"
created: "2026-12-16"
req: ".ai_state/docs/requirements/surge-location-assets.md"
roadmap: ""
item: ""
base_commit: "39d2a85"
review_ignore: []
---

# 发布用户指定的 iRingo 定位脚本原件

采用固定版本在线脚本，保留设备差异、用户命名和策略，避免本地路径依赖。只提交公开文件。

- AC1: 两个脚本与已校验的 1.0.1 原件一致、语法有效、无本机配置字段，提供来源及许可说明。 验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/loc-online
