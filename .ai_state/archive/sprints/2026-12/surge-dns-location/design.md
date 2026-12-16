---
sprint: "surge-dns-location"
path: "Quick"
created: "2026-12-16"
req: ".ai_state/docs/requirements/surge-dns-location.md"
roadmap: ""
item: ""
base_commit: "9b46002"
review_ignore: []
---

# 合并三端 Host 单域映射到 Fries.DNS，定位模块改用版本固定的在线脚本

采用固定版本在线脚本，保留设备差异、用户命名和策略，避免本地路径依赖。只提交公开文件。

- AC1: 七份配置仅保留原 Host 订阅及其顺序，所有单独映射等效存在于 DNS 模块，Mac 正常解析、定位脚本在线可用，无需本地脚本。 验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/loc-online
