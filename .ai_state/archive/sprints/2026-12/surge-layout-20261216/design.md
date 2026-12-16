---
sprint: "surge-layout-20261216"
path: "Quick"
created: "2026-12-16"
req: ".ai_state/docs/requirements/surge-layout-20261216.md"
roadmap: ""
item: ""
base_commit: "404e8ac"
review_ignore: []
---

# Surge 文件整理

原配置目录内三份本地模块与仓库相同，另有两个配套脚本。用仓库集中管理本地模块，Mac 保留加载入口。iCloud 不使用指向此 Mac 的符号链接，避免其他设备拿到失效路径。配置原件保留，私有副本与脚本只放本地并排除版本跟踪。

- AC1: 三份 iCloud 配置原件仍在，surge/conf 的三个文件与原件逐字节相同、无组和其他用户权限、Git 已忽略且未跟踪。验证: athena run --covers AC1 -- python3 -m unittest surge.tests.test_apple.AppleTest.test_profiles
- AC2: 三个本地模块与两个定位脚本集中在 surge/module，原 iCloud 配置目录移出这五个文件，Mac 仍能加载三模块及两个脚本，资源与原分流验收通过。验证: athena run --covers AC2 -- python3 -m unittest discover -s surge/tests -v

仅调整本地文件放置、忽略规则、说明和检查。系统内置及在线安装模块继续由 Surge 管理。不给仓库写入可跟踪的私有配置，不改订阅，不动 Mac 实际配置文件和设备认证。
