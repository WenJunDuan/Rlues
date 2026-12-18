# ctx7 CLI 补充用法

以 `ctx7 <命令> --help` 为准（2026-12-18 按 0.13.6 核对）。

| 目的 | 命令 |
|---|---|
| 不知道该用哪个库 | `ctx7 search "<问题>"` |
| 升级依赖，查破坏性变更 | `ctx7 get-upgrade-guide <ID> <旧版本> [新版本]` |
| 文档不够，查库源码 | `ctx7 code <ID> [pattern]` |
| 额度不够时登录 | 请用户执行 `ctx7 login` |

## 省 token

输出先落文件再取相关段：`ctx7 docs <ID> "<问题>" > "$TMPDIR/ctx7.md"`，用 `rg -n` 定位后只读那几段。

## 降级

| 情况 | 处理 |
|---|---|
| library 无结果 | 库名拼错或未索引 → 官方文档网页 |
| 网络失败 | 重试 1 次，再改查官方文档网页 |
| 报未知命令或参数 | CLI 过旧 → `npm install -g ctx7@latest` |
| 都找不到 | design 标「无文档支撑，待验证」 |

优先级：ctx7 > 官方文档网页 > 通用搜索。
