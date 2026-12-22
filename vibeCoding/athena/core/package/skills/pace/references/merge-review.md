# 5–6 合入与审查

> 何时读：写者交回了要合入；要送审；审查有结论了。

## 合入

合入和检查写在同一条命令里时，第一行必须是 `set -e`，否则合入失败后面照跑：

```sh
set -e
cd <主仓>; git fetch -q <写者工作区> <分支>:<本地分支>
git merge --no-ff --no-commit <本地分支>
<本刀单点测试>
git add -A .ai_state && git commit --no-edit
```

- 检查失败就 `git merge --abort`，退回写者。
- 先 `athena sprint resume <slug>`；`athena writer collect` 非快进时先按上面合入再 collect。`athena run` 进行中不切活跃 sprint。
- 按依赖自底向上合；第一处没过的停住，压在上面的等。换了底，证据重跑。
- 冲突以主线为准，重新应用分支意图；行数基线取实测值，只降不升。
- 跨仓接口升版后消费方立即同步合同；请求体新字段要有能力位，消费方按位下发。

## 审查

- 先跑齐证据和受影响的旧测试再 prepare。简报写清不变量、安全的改法、历轮发现与处理、已接受的风险。
- 审查者用新会话、只读、对照 AC，跳过风格。单刀小审可用同族，发版前一轮必须异族（[models.md](../../athena-session/references/models.md)）。
- packet 发出后到 accept 前，主树不提交任何东西，也不新增未跟踪文件（要写先放树外）。先 accept 落盘（原文逐字），再改代码。同仓同一时刻只有一个 sprint 在审。
- 修之前先复现，把复现用例留下；复现不了的不盲修，记下尝试。不追着修每条小意见，P2 及以下记债。
- 范围外但重要的发现先补成 AC 和证据，再 prepare。
- 返工两轮仍冒新通道：停止补洞，按 security.md「判定收口」重定威胁模型与接受的风险。
- 一个会话多刀时合入不等审查，结尾集中审（[routes.md](routes.md)「一个会话做多刀」）；证据在最后的代码上用 `athena run --rebind` 重跑。
