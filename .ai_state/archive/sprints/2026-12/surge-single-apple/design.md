---
sprint: "surge-single-apple"
path: "Refactor"
created: "2026-12-16"
req: ".ai_state/docs/requirements/surge-single-apple.md"
roadmap: ""
item: ""
base_commit: "ca221ca"
review_ignore: []
---

# Design — surge-single-apple

## 背景与方案

远端 ca221ca 已删除 tests 和 Python，两个 iRingo 模块的文件和显示名均已改。基线有五个额外 Apple 选择器，News 模块优先指定了其中两个，旧的 Apple 智能和 Siri 分走不同出口。保留用户设定的常用分流苹果服务单一入口，固定规则直接指定出口，模块保留脚本及解密范围。与全量复制外部规则相比，只维护必须先于大范围规则的例外和缺项。

## 验收标准

- AC1: 保留 ca221ca 的模块文件名与显示名，三个本地模块在 Mac 各启用一次，原定位及 News 脚本可用，无已删除的 Python、测试或私有文件进入 Git。验证: athena run --covers AC1 -- python3 -m unittest discover -s .ai_state/.runtime/apple-check -p check_files.py
- AC2: iOS、Mac、TV、Mac 实例及三份本地工作副本均可解析，常用分流仅保留原  苹果服务（默认直连）作为 Apple 开关，原五组及专用订阅移除，其他组名、订阅、登录、证书与设备差异保留。验证: athena run --covers AC2 -- python3 -m unittest discover -s .ai_state/.runtime/apple-check -p check_files.py
- AC3: 固定直连与可切换规则分区，复用外部规则且优先保留服务例外。实机切换苹果服务前后，普通 iCloud、网关、推送和账户固定 DIRECT，8 个新闻域名固定美国，智能、Siri 及中继跟随组，影音和广告各走原策略，最后恢复默认直连。验证: athena run --covers AC3 -- python3 -m unittest discover -s .ai_state/.runtime/apple-check -p check_live.py

## 边界与实测

公开变更限 surge 规则、News 模块、说明及忽略项。工作目录只存放公开材料，私有配置在本机单独生效。测试与临时工具不提交。保留现有的内联规则部署能力，不要求先发布。保留非 Apple 服务及设备原有优先关系。Mac 实测短暂切换苹果服务到原美国组并恢复默认，iOS、TV 验收到文件解析。应用登录、地区资格、代理节点 UDP 支持不由选路证明。无推送，无新备份。
