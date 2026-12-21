---
sprint: "ponte-routes"
path: "Quick"
created: "2026-12-21"
req: ".ai_state/docs/requirements/ponte-routes.md"
roadmap: ""
item: ""
base_commit: "599458d"
review_ignore: []
---

# Surge 家庭路由与发布检查

公开模板原先只说明了插入位置。根据本次确认，在 Mac 和 iOS 的通用 LAN 之前写入现用三条规则。仅该路由器、网段和 Ponte 设备名获准写入模板，其他本地设置不随之发布。

## 验收标准

- AC1: Mac 和 iOS 模板在指定路由器下直连家庭网段，其他网络通过指定电视转发。第二个网段始终直接连接，其他局域网仍按通用规则处理。电视模板与 Mac 运行文件不变，三份模板可解析。验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/release-599458d -p test_ponte.py
- AC2: 八份模板的本地规则订阅均有对应文件，Google、X 和 Telegram 的专用分流由上游与补充表共同覆盖。没有保留未使用的规则文件。验证: athena run --covers AC2 -- python3 -m unittest discover -s .ai_state/.runtime/release-599458d -p test_publish.py

## 范围

更新两份配置及对应使用说明。设备实机切网不在本次操作内。同地址的其他路由器也会匹配直连条件。
