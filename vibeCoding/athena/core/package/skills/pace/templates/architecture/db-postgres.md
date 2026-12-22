---
type: db
slug: postgres
last_updated: ""
triggered_by_sprint: ""
---

# DB: Postgres

## 角色

主数据存储, 包括用户 / 业务实体 / 审计日志.

## 接口

### 对外提供

- 应用层通过 ORM (e.g. SQLAlchemy / Prisma) 访问
- 读副本走 read-only 连接

## 数据模型

[关键 schema / ER 图]

## 关键流程

- 复制、备份、故障切换

## 配置项

- `DB_POOL_SIZE=20`

## 约束与例外

- 不支持: ...
- 限制: ...

## 演进历史 (引用 decisions/)

- {date}: 选 Postgres 不用 MongoDB → `decisions/postgres-vs-mongo.md`
