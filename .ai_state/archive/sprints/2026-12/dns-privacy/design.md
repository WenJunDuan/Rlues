---
sprint: "dns-privacy"
path: "Quick"
created: "2026-12-16"
req: ".ai_state/docs/requirements/dns-privacy.md"
roadmap: ""
item: ""
base_commit: "098710a"
review_ignore: []
---

# 加密 DNS

公网域名按现有分流用通过证书验证的加密上游。国内默认用 HTTP/3 与 HTTPS，阿里系保留 DoQ 和另一条 HTTPS 通道。境外 DNS 经原代理策略用 HTTPS。路由器、内网和客户端必需的启动解析保留。只发布通用 DNS 模块，客户端配置不入库。客户端外部设置与实际移动网络效果单独说明。

- AC1: 六个客户端的公网指定解析不含明文上游，QUIC 有 HTTPS 并行或回退路径，家庭网络和 Apple 既有分流不变。验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/dns-privacy -p test_config.py
- AC2: Mac 生效模块与交付文件一致，公网抽样得到加密响应，直连和代理出口及家庭网段实际命中符合预期。验证: athena run --covers AC2 -- python3 -m unittest discover -s .ai_state/.runtime/dns-privacy -p test_active.py
