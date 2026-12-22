"""10.10 AC8: a row leaves the ledger only through an exit; half-done work and report leftovers are listed."""
import json
import unittest

from gate_harness import athena, git, tmpdir
from test_state_cli import ok, ship_ready, v2project
from test_state_layers import HEAD, commit, put

ROWS = ('| DM-22 | 能力层、时序、论文 16 项 | 暂停 | 盘点 |\n| MEM-9 / J-7（补） | 记忆 | 待做 | — |\n'
        '| 真机测试（并 F5） | 用户自己测 | 待做 | — |\n| GONE | 做完了 | 完成 | c1 |\n')


class Ledger(unittest.TestCase):
    def setUp(self):
        self.root = v2project(tmpdir(self))
        self.write(ROWS)
        commit(self.root, 2)

    def write(self, rows, extra=''):
        put(self.root, 'SPRINTS.md', f'# 刀单\n\n## 在做\n\n{HEAD}{rows}\n{extra}')

    def check(self, *args):
        return athena('status', '--check', *args, cwd=self.root)

    def test_rewrite_that_drops_rows_is_named_and_tidy_refuses(self):
        self.write('| NEW-1 | 重写后的第一行，相关 DM-22 | 待做 | — |\n')
        run = self.check()
        self.assertEqual(run.returncode, 1)
        for name in ('DM-22 [暂停]', 'MEM-9 / J-7 [待做]', '真机测试 [待做]'):
            self.assertIn(name, run.stdout, 'a mention inside another row is not an exit')
        self.assertNotIn('GONE', run.stdout, 'a finished row may leave')
        before = (self.root / '.ai_state/SPRINTS.md').read_bytes()
        tidy = athena('tidy', cwd=self.root)
        self.assertEqual((tidy.returncode, 'DM-22' in tidy.stderr), (1, True))
        self.assertEqual((self.root / '.ai_state/SPRINTS.md').read_bytes(), before)
        commit(self.root)
        self.assertEqual(self.check().returncode, 1, 'committing the loss does not hide it')
        self.assertIn('刀单丢了 3', ok(self, athena('status', '--brief', cwd=self.root)).stdout)

    def test_every_written_exit_counts(self):
        self.write('| J-7 | 拆出来先做 | 待做 | — |\n', '旧刀名去处：DM-22 → J-7；真机测试 作废（用户 12-22）\n')
        run = self.check()
        self.assertEqual(run.returncode, 0, run.stdout)
        self.write(ROWS.replace('GONE', 'GONE2'))
        put(self.root, 'archive/ledgers/SPRINTS.md', HEAD + '| GONE | 做完了 | 完成 | c1 |\n')
        self.assertEqual(self.check().returncode, 0)

    def test_numbered_rows_are_named_by_the_second_cell(self):
        head = '| 序 | 刀 | 状态 | 指针 |\n|---|---|---|---|\n'
        put(self.root, 'SPRINTS.md', f'# 刀单\n\n{HEAD}{ROWS}\n{head}| 10a2 | WG-07 | 进行中 | — |\n')
        commit(self.root)
        put(self.root, 'SPRINTS.md', f'# 刀单\n\n{HEAD}{ROWS}| WG-07 | 换了一张表 | 进行中 | — |\n')
        self.assertEqual(self.check().returncode, 0)

    def test_half_done_work_is_listed(self):
        self.write('| ACT | 动了没做完 | 进行中 | — |\n| HOLD | 等人 | 暂停 | 等用户回来 |\n| M-1 | 合了 | 已合入 | c1 |\n'
                   '| R-1 | 发了 | 待验证 | — |\n| D-1x | 指针都关了 | 待做 | D-010 |\n| y-item | 路线图做完了 | 待做 | — |\n'
                   '| ODD | 状态乱写 | 差不多 | — |\n| STOP | 没说为什么 | 暂停 | — |\n' + ROWS)
        put(self.root, 'issues.md', '| id | 类型 | 级别 | 一句话 | 发现于 | 去向 | 状态 |\n|---|---|---|---|---|---|---|\n| D-010 | debt | P2 | t | s | — | closed |\n')
        items = self.root / '.ai_state/roadmap/r/items.yaml'
        items.write_text(items.read_text() + '  - slug: y-item\n    status: done\n')
        commit(self.root, 4)
        self.root.joinpath('app.js').write_text('2\n')
        git(self.root, 'switch', '-qc', 'nv/paused')
        commit(self.root)
        git(self.root, 'switch', '-q', '-')
        run = self.check()
        self.assertEqual(run.returncode, 0, 'half-done work is information, not an error')
        for want in ('进行中超过 1 天没动（1）：\n  4 天  ACT', '4 天  HOLD', '合入了还没发布（1）：\n  M-1', '还没在真环境看过（1）：\n  R-1',
                     'nv/paused  0 天前  刀单里没提到', 'D-1x [待做]  指针里的问题都关了：D-010', 'y-item [待做]  roadmap r/y-item 是 done',
                     'ODD  状态「差不多」不在固定词里', 'STOP  写了「暂停」，最后一格没写恢复条件'):
            self.assertIn(want, run.stdout)

    def test_report_leftovers_need_a_row(self):
        report = self.root.parent / 'report.md'
        report.write_text('AC1 通过，12 条用例。\n\n## 剩余风险\n\n- Windows 上没试过安装\n- 论文 16 项里第 9 项还没做，见 DM-22\n\n## 改动\n\n- 改了 a.ts\n\n待验证：浏览器里拖拽排序\n\n未做：无\n')
        run = athena('status', '--report', str(report), cwd=self.root)
        self.assertEqual(run.returncode, 1)
        self.assertEqual(run.stdout.splitlines(), ['余项 3 条，没进刀单 2 条', '  [没登记] Windows 上没试过安装',
                                                   '  [DM-22] 论文 16 项里第 9 项还没做，见 DM-22', '  [没登记] 浏览器里拖拽排序'])
        self.write(ROWS + '| WIN | Windows 上安装一遍 | 待做 | 回报 |\n| DRAG | 在浏览器里拖拽排序实跑 | 待做 | 回报 |\n| WIN-2 | 没试过安装的平台 | 待做 | 回报 |\n')
        report.write_text('剩余风险：\n- 浏览器里拖拽排序实跑没做\n')
        ok(self, athena('status', '--report', str(report), cwd=self.root))

    def test_ship_marks_a_chinese_row_merged_not_done(self):
        put(self.root, 'SPRINTS.md', f'# 刀单\n\n{HEAD}| s-x | 一刀 | 进行中 | — |\n{ROWS}')
        ok(self, athena('sprint', 'start', 'r/x', '--slug', 's-x', cwd=self.root))
        ship_ready(self, self.root, 's-x')
        ok(self, athena('ship', cwd=self.root))
        self.assertIn('| s-x | 一刀 | 已合入 | — |', (self.root / '.ai_state/SPRINTS.md').read_text(), 'merged is not released')


class Said(unittest.TestCase):
    def test_messages_sent_mid_run_are_not_missed(self):
        base = tmpdir(self)
        root = v2project(base)
        human, other = {'kind': 'human'}, {'kind': 'task-notification'}
        rows = [{'type': 'user', 'timestamp': '2026-12-22T01:00:00Z', 'origin': human, 'message': {'content': '先做导出'}},
                {'type': 'user', 'origin': other, 'message': {'content': '后台任务完成'}},
                {'type': 'user', 'message': {'content': [{'type': 'tool_result', 'content': 'x'}]}},
                {'type': 'attachment', 'timestamp': '2026-12-22T01:05:00Z', 'attachment': {'type': 'queued_command', 'origin': human, 'prompt': '对了，按钮也改大'}},
                {'type': 'attachment', 'attachment': {'type': 'queued_command', 'origin': other, 'prompt': '通知'}},
                {'type': 'user', 'isMeta': True, 'origin': human, 'message': {'content': 'meta'}}]
        home = base / 'home'
        project = home / '.claude/projects' / ''.join(c if c.isalnum() and c.isascii() else '-' for c in str(root.resolve()))
        project.mkdir(parents=True)
        (project / 'a.jsonl').write_text('\n'.join(json.dumps(r, ensure_ascii=False) for r in rows) + '\n')
        from gate_harness import ENV
        out = ok(self, athena('status', '--said', 'latest', cwd=root, env={**ENV, 'HOME': str(home)})).stdout
        self.assertIn('用户说了 2 句，其中运行中插入 1 句', out)
        self.assertIn('12-22T01:05 插入 对了，按钮也改大', out)
        self.assertNotIn('通知', out)
        codex = base / 'codex.jsonl'
        codex.write_text('\n'.join(json.dumps({'type': 'response_item', 'payload': {'type': 'message', 'role': 'user', 'content': [{'type': 'input_text', 'text': t}]}}, ensure_ascii=False)
                                   for t in ('<environment_context>', '改一下标题')) + '\n')
        out = ok(self, athena('status', '--said', str(codex), cwd=root)).stdout
        self.assertIn('用户说了 1 句', out)
        self.assertIn('改一下标题', out)


if __name__ == '__main__':
    unittest.main()
