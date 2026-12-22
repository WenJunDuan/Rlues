# 平台差异

> 何时读：换平台时行为不一样；装、查、退回 athena。

门禁核、CLI、stages 三端相同。

| 项 | Claude Code | Codex | Pi |
|---|---|---|---|
| 宪法 | `~/.claude/CLAUDE.md` | `~/.codex/AGENTS.md` | 插件每轮追加 `plugin/core/IRON.md` |
| rules | `~/.claude/rules/`，按 `paths` 加载 | `~/.codex/standards/`，按 `_index.md` 需要时读 | `config/rules/`，同左 |
| 门禁挂载 | settings.json hooks | hooks.json，装后在 `/hooks` 受信 | 扩展进程内调用 |
| 子 agent | Agent + `~/.claude/agents/*.md` | `spawn_agent` + `~/.codex/agents/*.toml` | `/generator` 等 prompt |
| 红区隔离 | `isolation: worktree` | 自建工作区，写 `worktree: /abs/path` | 同左，新 session |
| 续派 | SendMessage | 同一 thread | 同一 session |
| 停止时硬拦 | 支持 | 支持 | ≥0.87 |
| 插件形态带不走 | CLAUDE.md（开场注入）、rules | config.toml、AGENTS.md | — |

- 模型、effort、权限由用户原生配置决定；不设覆盖子 agent 模型的全局环境变量，它会让角色配置失效。
- 同一端不要同时启用安装器形态与插件形态，门禁会跑两遍；`athena doctor` 会告警。
- Codex 的 code mode 内嵌调用是否触发 hooks 仍待验证，未定前不开。
- 安装与检查：`athena install --platform cc,cx[,pi]`、`athena doctor`、`athena rollback`。
