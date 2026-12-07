---
sprint: "{{sprint}}"
path: "{{path}}"
created: "{{date}}"
req: "{{req}}"
roadmap: "{{roadmap}}"
item: "{{item}}"
base_commit: "{{base_commit}}"
review_ignore: []
---

# Design — {{title}}

## 背景

<!-- 为什么做；链接 req / roadmap。 -->

## 方案

<!-- 最小可行方案；取舍与反对理由。 -->

## 验收标准

<!-- 每行一条：行首 `- ACn:`，先写行为句（输入/操作 → 可观测结果），句末附 `验证: athena run --covers ACn -- <命令>`。
只写命令不算行为；两条 AC 不共用同一条验证命令（H1 会提示）。示例（围栏内，H1 不认）：
```text
- AC1: 空购物车提交结账返回 400，且不创建订单。验证: athena run --covers AC1 -- <测试命令>
```
-->

## 允许写集

## 不做

<!-- 可选：拔高目标。只在上面的 AC 锁定之后追加，不替换 AC；五行写全才开工，达不到也算完成。
需要时把下面的块移到注释外；不需要就整段删掉。写法见 pace/references/method.md「拔高目标四件套」。

## Stretch

- stretch: <目标，例：同一夹具下导入耗时降到 1/100>
- baseline: <开工前量到的现状：数字 + 重复次数 + 极差，或录下的输出>
- check: <会失败的命令，前后用同一条>
- counter: <哪种情况说明「达标」是假的，出现时怎么办>
- budget: <能改的范围；停手条件>
-->
