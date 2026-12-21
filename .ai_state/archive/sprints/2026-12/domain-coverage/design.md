---
sprint: "domain-coverage"
path: "Bugfix"
created: "2026-12-21"
req: ".ai_state/docs/requirements/domain-coverage.md"
roadmap: ""
item: ""
base_commit: "69d0fe1"
repro_test: ".ai_state/.runtime/domain-coverage/test_coverage.py"
review_ignore: []
---

# 合并规则覆盖及工作副本清理

与迁移前的 Surge 三份原件比对，Docker、GitLab、Notion、Dropbox、Wikipedia 的 48 条记录有 24 条未直接合入 Proxy。Stripe 原规则匹配任何包含该关键词的主机名。公开模板可以独立使用，用户明确只要手动填写，不保留本地副本或原件。

## 验收标准

- AC1: 五份域名表中的精确主机和后缀都能匹配合并后的代理列表。由服务方确认的额外专用域名能命中相应策略，保持 Stripe 的四条限定后缀与 PayPal 策略，避免扩到共享云后缀。验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/domain-coverage -p test_coverage.py
- AC2: 八份模板按各自规则顺序匹配补充域名，九对自维护列表与 Quantumult X 域名一致，不增加远程订阅，不恢复已移除的社交域名。验证: athena run --covers AC2 -- python3 -m unittest discover -s .ai_state/.runtime/domain-coverage -p test_replay.py
- AC3: 私有工作副本及两组备份均已移除，不生成替代备份。公开模板和文档支持手动填写，Mac 运行配置独立且保持原样。验证: athena run --covers AC3 -- python3 -m unittest discover -s .ai_state/.runtime/domain-coverage -p test_profiles.py

## 边界

只在本地处理。原件清理限用户指定的私有目录。保留 Git 忽略保护与模板命名。上游规则为核对当日公开快照，不承诺第三方未来更新或所有服务域名都能自动同步。回放验证域名分流，不代表各设备实际联网。
