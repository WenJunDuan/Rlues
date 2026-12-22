---
last_updated: ""
triggered_by_sprint: ""           # 最近触发更新的 sprint
state: "current"                  # current | superseded (旧版本归档时设)
---

# {Project Name} Architecture

> 项目**现状档**, 反映当前系统形态. 不写演进历史 (看 git log + decisions/*.md).
> 由 architect-doc skill 维护. Refactor/System ship 前强制更新.

## 一句话

[项目核心定位, 不超过 1 段]

## 组件总览

```mermaid
graph TD
    User --> Frontend
    Frontend --> API
    API --> DB[(Postgres)]
    API --> Cache[(Redis)]
    API --> Auth[JWT Auth]
```

## 子系统索引

| 子系统 | 档案 | 一句话描述 |
|---|---|---|
| API | `api-rest.md` | REST API + OpenAPI |
| DB | `db-postgres.md` | Postgres 主库 + 读副本 |
| Auth | `auth-jwt.md` | JWT (RS256) + refresh token |

(按实际项目填写)

## 数据流 (主要业务路径)

[mermaid sequence diagram 描述关键业务流]

```mermaid
sequenceDiagram
    User->>Frontend: 请求
    Frontend->>API: 调用
```

## 边界 (本项目**不**做的事)

[明确写出来, 防止 scope creep]

- 不做: ... (原因)

## 关键决策 (引用 decisions/*.md)

[列出 architecture 受影响的历史决策]

- JWT 用 RS256 → `decisions/2026-05-25-jwt-rs256-vs-hs256.md`
