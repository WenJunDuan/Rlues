---
name: athena-runtime-verify
description: 实跑接口或流程验证运行时，补驱动命令。
---

# /athena-runtime-verify — 运行时验证环

阶段义务唯一正文为 `../pace/references/stages.md`。本 skill 负责运行场景与证据。

真实执行入口是 `../athena-vm/scripts/runtime-run.py` 的 snapshot/doctor/run，协议见 `athena-vm/references/playbook.md` 与本 skill `references/playbook.md`。

## 什么时候做

单测和审查只说明想到的问题解决了，不说明真实接口跑得通、边界数据不出错、换个环境不挂。Refactor 和 System 都做；Feature 碰外部接口、有状态或多环境时做；其余路径改动小，单测够用。

普通本平台 workflow 就能完成验证。VM 和另一模型平台是可选能力，环境不足只阻塞相应的验收。结论只有 PASS 和 REWORK（回 impl）；没跑过的、只是 SSH 连得上或配置存在的，写「待验证」。它不替代单测。

没有 `/goal` 时用 runtime-run.py 加本会话继续，不另造循环。测试已绿、有 ≥2 个合格候选且开了 `laav_enabled` 时，进 review 前可跑 `/llm-as-a-verifier`。

## 例外

- 项目无可运行环境 (纯库 / 纯算法): 降级为"用真实数据跑示例 + 边界"
- 跳过：豁免 `skip_runtime_verify`（`_index.exemptions`，带 until 与 reason；不推荐 System/Refactor 跳）

## 项目驱动命令（一次建好，随用随修）

项目还没有可复用的运行入口时，第一次 runtime-verify 顺带补齐五条命令，写进项目 rules 或项目的 run / verify 技能：启动、体检（端口在听、健康检查 200）、驱动（经 CLI / API / 浏览器走一个功能）、取证（输出、截图、回读值落 `.runtime/`）、清理。用本仓真实命令与选择器，不留占位；交付前自己从启动到清理跑通一遍，并确认证据在清理后仍在，没跑通的只算草稿。驱动失败若是命令过期，当场修命令；是产品回归就照实报，不改命令掩盖。不设定期维护。

## 详细 playbook

完整工作流见 `references/playbook.md`。
