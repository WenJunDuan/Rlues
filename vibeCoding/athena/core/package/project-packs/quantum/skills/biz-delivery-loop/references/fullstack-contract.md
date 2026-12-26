# 全栈垂直切片准入

> 何时读：要开始前后端加数据库的真实验收。

流程由 biz-delivery-loop 编排 quantum-codegen、quantum-data 与 Convention Pack；并行与整合见 execution（定位当前 `pace` skill 后读取其 `references/execution.md`）。

## 准入

开始真实全栈验收前，在 design 记录：

- 仓库、基线提交、允许改动范围、业务动作与 AC 覆盖。
- Convention Pack / runtime-env 的路径与版本，FE 路由、API / DB 入口与探活。
- 测试角色与权限差异（只写账号引用，不存凭据）；可重复的种子数据与清理步骤。
- 正常、拒绝、越权、失败四类输入及预期的 UI / API / DB / 审计状态。

缺必需条件就保持未准入，先做独立的部分，不用 mock 或文档冒充。

## 实现与运行

先定业务规则、API 与数据合同，再实现 FE / BE / DB。表设计文档与 DDL 分开交付；涉及迁移才加兼容与回滚验证。集成后真实启动，跑四类断言并核对权限与审计。只有 design 要求的环境才必需，本机满足就不用 VM。退出、超时、未知、清理失败分别记录，只清理本次的资源。

## 交付

按「需求 → 产物 → 证据 → 状态 / 遗留」报告。人工确认只在 design 或用户要求时做，已有确认引用原记录。模型用量没有来源就写 unavailable，不阻塞交付。
