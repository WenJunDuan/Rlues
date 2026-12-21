---
sprint: "network-layout"
path: "Refactor"
created: "2026-12-21"
req: ".ai_state/docs/requirements/network-layout.md"
roadmap: ""
item: ""
base_commit: "f3d9525"
review_ignore: []
---

# 网络配置目录与家庭分流

网络资源只保留 module、rule、conf 三个顶级目录，继续用现有的 rule 链接。现用配置与工作副本分开。原有重复的 Mihomo 入口在主工作区已经移除。

## 方案

模块、文档与脚本整体迁移，历史固定版本链接继续使用原提交，变动的 main 链接和本机链接跟随目录更新。保留旧目录的方案会出现两份可编辑入口，用户已选择只留三类。公开文件禁止包含家庭标识、有效凭据或备份。

## 验收标准

- AC1: 模块及配套脚本由 module 提供，配置及已有公开证书由 conf 提供，rule 路径与内容不变，当前说明、模块引用和本机链接可定位到相应资源。验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/network-layout -p test_layout.py
- AC2: 八端模板及本地工作副本移除 Threads、Bluesky 的四个显式域名及 DNS 映射，其他社交策略、远程分流地址和原件保持不变，公开和私有文件隔离。验证: athena run --covers AC2 -- python3 -m unittest discover -s .ai_state/.runtime/network-layout -p test_social.py
- AC3: 本地 Surge 客户端工作副本访问家庭网段仅在指定家庭无线网络直连，其他网络使用原有远程设备，电视端保持直连，其他内网由通用 LAN 处理。既有 Mac 运行文件、订阅与开关不变。验证: athena run --covers AC3 -- python3 -m unittest discover -s .ai_state/.runtime/network-layout -p test_home.py

## 允许写集

原 surge 和 clash 的网络配置资源、module、conf、.gitignore、相关说明、旧本机链接及本地验证记录。私有工作副本仅在本地调整。

## 不做

不推送、不改 Mac 生效配置或客户端开关、不改第三方规则、不更改历史记录和原件、不引入新的订阅。家庭网络及蜂窝实机切换待验证；本次检查配置、规则分支和当前网络实测。新 main 订阅待发布后才可用。
