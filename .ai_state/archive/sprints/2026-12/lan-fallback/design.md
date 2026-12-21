---
sprint: "lan-fallback"
path: "Quick"
created: "2026-12-21"
req: ".ai_state/docs/requirements/lan-fallback.md"
roadmap: ""
item: ""
base_commit: "893e985"
review_ignore: []
---

# 复用通用 LAN 网段

删除两份 Surge 模板中的单独直连条目。保留家庭分流在通用 LAN 之前，更新使用说明。

## 验收标准

- AC1: Mac 和 iOS 的第二个网段由现有 LAN 表的上级网段匹配并直连，无重复本地条目。家庭网段在指定路由器下仍直连，其他网络仍通过 Ponte。三份 Surge 模板解析通过，电视模板与 Mac 现用配置不变。验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/lan-fallback -p test_lan.py
