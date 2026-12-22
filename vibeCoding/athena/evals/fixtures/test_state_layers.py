"""10.10: one ledger read by section, finished work archived after a week, nothing unfinished or foreign lost."""
import datetime
import json
import os
import subprocess
import time
import unittest

from gate_harness import ENV, athena, git, tmpdir
from test_state_cli import ok, snapshot, v2project

DAY = 24 * 3600
HEAD = '| 刀 | 内容 | 状态 | 指针 |\n|---|---|---|---|\n'
LEDGER = ('# 刀单\n\n说明。\n\n## 总量\n\n| 层 | 数 |\n|---|---|\n| 今晚 | 3 |\n\n'
          '## 今晚（重排）\n\n### 1 故障（先做）\n\n' + HEAD +
          '| KB-CARD（新） | 确认卡没弹出 | 待做 | D-1 |\n| KB-MOVE | 移动文件 | 进行中 | D-2 |\n\n'
          '### 2 收尾\n\n' + HEAD + '| Z-1 | 清理 | 待做 | — |\n\n'
          '## 验证\n\n### 已上线\n\n' + HEAD + '| V-1 | 看真页面 | 待验证 | — |\n\n'
          '### 更早已上线\n\n| 刀 | 内容 |\n|---|---|\n| V-0 | 旧 |\n')


def day(n):
    return (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=n)).strftime('%Y-%m-%d')


def commit(root, days=0):
    when = f'{int(time.time() - days * DAY)} +0000'
    subprocess.run(['git', '-C', str(root), 'add', '-A'], check=True, env=ENV)
    subprocess.run(['git', '-C', str(root), 'commit', '-qm', f'{days} days ago'], check=True,
                   env={**ENV, 'GIT_AUTHOR_DATE': when, 'GIT_COMMITTER_DATE': when})


def put(root, rel, text='正文\n'):
    path = root / '.ai_state' / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8')
    return path


class ReadBySection(unittest.TestCase):
    def setUp(self):
        self.root = v2project(tmpdir(self))
        put(self.root, 'SPRINTS.md', LEDGER)

    def status(self, *args):
        return athena('status', *args, cwd=self.root)

    def test_sections_section_and_place_in_the_order(self):
        before = snapshot(self.root)
        listed = ok(self, self.status('--sections')).stdout
        self.assertRegex(listed, r'(?m)^今晚  未完 3  \.ai_state/SPRINTS\.md:\d+-\d+')
        self.assertRegex(listed, r'(?m)^  更早已上线  未完 0\+1 无状态列', 'rows without a status column are counted apart, not as none')
        one = ok(self, self.status('--section', '故障')).stdout
        self.assertIn('| KB-CARD（新） | 确认卡没弹出 | 待做 | D-1 |', one)
        self.assertNotIn('Z-1', one)
        whole = ok(self, self.status('--section', '今晚')).stdout
        self.assertTrue('KB-CARD' in whole and 'Z-1' in whole and 'V-1' not in whole)
        self.assertEqual(ok(self, self.status('--section', '故障', '--brief')).stdout,
                         '1 故障  未完 2\n  KB-CARD [待做] 确认卡没弹出\n  KB-MOVE [进行中] 移动文件\n')
        exact = self.status('--section', '已上线')
        self.assertEqual((exact.returncode, 'V-1' in exact.stdout), (0, True), 'an exact name wins over a longer one')
        many = self.status('--section', '上线')
        self.assertEqual((many.returncode, '2 sections match' in many.stdout), (1, True))
        self.assertEqual(self.status('--section', '没有这一节').returncode, 1)
        place = ok(self, self.status('--where', 'kb-card')).stdout
        self.assertIn('在做：KB-MOVE\nKB-CARD [待做] 第 2 / 3', place)
        self.assertIn('前一个：KB-MOVE\n后一个：Z-1', place)
        self.assertEqual(self.status('--where', 'V-1').returncode, 1, 'a row waiting for a check is not in the order')
        self.assertEqual(snapshot(self.root), before, 'reading changes nothing')

    def test_sprints_is_the_queue_and_queue_md_only_without_it(self):
        out = ok(self, self.status('--brief')).stdout
        self.assertLess(out.index('KB-MOVE [进行中]'), out.index('KB-CARD [待做]'))
        self.assertNotIn('r/x', out)
        self.assertNotIn('V-1', out)
        (self.root / '.ai_state/SPRINTS.md').unlink()
        self.assertIn('r/x', ok(self, self.status('--brief')).stdout)


class Layout(unittest.TestCase):
    def test_hint_only_until_asked_then_index_and_one_ledger(self):
        root = v2project(tmpdir(self))
        ledger = put(root, 'SPRINTS.md', LEDGER + '\n' + '说明' * 6000 + '\n')
        queue = put(root, 'queue.md', '# Queue\n\n## 待做\n\n- 等外部：授权切换\n\n```\n## 不是标题\n```\n')
        commit(root)
        plain = ok(self, athena('tidy', cwd=root)).stdout
        self.assertIn('queue.md still holds 1 entry', plain)
        self.assertIn('no section index', plain)
        self.assertEqual((ledger.read_text(), queue.read_text().count('等外部')), (LEDGER + '\n' + '说明' * 6000 + '\n', 1))
        counts = lambda: json.loads(ok(self, athena('status', '--json', cwd=root)).stdout)['ledgers']
        before = counts()
        ok(self, athena('tidy', '--layout', cwd=root))
        after = counts()
        self.assertEqual(sum(c['total'] for c in after.values()), sum(c['total'] for c in before.values()))
        text = ledger.read_text()
        for line in LEDGER.splitlines():
            self.assertIn(line, text)
        self.assertIn('今晚：未完 3（1 故障 2，2 收尾 1）', text)
        self.assertIn('## 自 queue.md 并入\n\n### 待做\n\n- 等外部：授权切换\n\n```\n## 不是标题\n```\n', text)
        self.assertNotIn('等外部', queue.read_text())
        self.assertIn('queue: "SPRINTS.md"', (root / '.ai_state/_index.md').read_text().replace('"queue":', 'queue: ').replace(':  ', ': '))
        stable = snapshot(root)
        ok(self, athena('tidy', '--layout', cwd=root))
        self.assertEqual(snapshot(root), stable, 'a second run changes nothing')
        ledger.write_text(text.replace('| Z-1 | 清理 | 待做 | — |\n', '| Z-1 | 清理 | 待做 | — |\n| Z-2 | 新加 | 待做 | — |\n'))
        ok(self, athena('tidy', cwd=root))
        self.assertIn('今晚：未完 4（1 故障 2，2 收尾 2）', ledger.read_text(), 'an existing index follows the rows')


class OldLayout(unittest.TestCase):
    def test_a_project_from_before_10_10_works_untouched(self):
        """AC6: queue.md only, old _index pointer, a ledger under the size limit: every command runs, no file is rewritten."""
        root = v2project(tmpdir(self))
        index = root / '.ai_state/_index.md'
        index.write_text(index.read_text().replace('queue: "SPRINTS.md"', 'queue: "queue.md"'))
        put(root, 'issues.md', '| id | 类型 |\n|---|---|\n')
        commit(root)
        before = {p: p.read_bytes() for p in sorted((root / '.ai_state').rglob('*')) if p.is_file() and '.runtime' not in p.parts}
        for args in (('status',), ('status', '--brief'), ('status', '--json'), ('status', '--sections'), ('run', '--', 'node', '-e', '0'), ('tidy',), ('tidy', '--layout')):
            with self.subTest(args=args):
                ok(self, athena(*args, cwd=root))
        self.assertNotIn('advisory A6', ok(self, athena('status', cwd=root)).stdout + ok(self, athena('tidy', cwd=root)).stdout)
        self.assertEqual({p: p.read_bytes() for p in before}, before)
        ok(self, athena('sprint', 'start', 'r/x', '--slug', 's-x', cwd=root))
        self.assertFalse((root / '.ai_state/SPRINTS.md').exists(), 'a second ledger is not created beside queue.md')


class FinishedAfterAWeek(unittest.TestCase):
    def test_docs_move_only_when_done_unnamed_and_old(self):
        root = v2project(tmpdir(self))
        d = day(20)
        gone = [f'docs/{d}-overnight-log.md', f'docs/research/{d}-probe.md', f'docs/research/{d}-scan/a.md', 'docs/reports/acceptance.md',
                f'docs/{d}-only-in-done-item.md', f'docs/{d}-merged.md']
        for rel in gone:
            put(root, rel)
        put(root, f'docs/{d}-merged.md', '# 旧清单\n\n> 已并入 [SPRINTS](../SPRINTS.md)\n\n| a | 状态 |\n|---|---|\n| x | 待做 |\n')
        stay = {f'docs/{d}-in-ledger.md': 'named by SPRINTS.md', f'docs/{d}-in-code.md': 'named by the source tree',
                f'docs/{d}-open-rows.md': '1 unfinished row', f'docs/{d}-cited.md': f'named by docs/{d}-open-rows.md',
                f'docs/{d}-tail-wip.patch': 'work in progress'}
        for rel in stay:
            put(root, rel)
        put(root, f'docs/{d}-open-rows.md', f'见 {d}-cited.md\n\n| a | 状态 |\n|---|---|\n| x | 待做 |\n| y | 完成 |\n')
        put(root, 'SPRINTS.md', f'# 刀单\n\n## 在做\n\n{HEAD}| A | 做 | 待做 | docs/{d}-in-ledger.md |\n')
        (root / 'app.js').write_text(f'// 见 .ai_state/docs/{d}-in-code.md\n')
        items = root / '.ai_state/roadmap/r/items.yaml'
        items.write_text(items.read_text() + f'  - slug: z\n    status: done\n    title: "docs/{d}-only-in-done-item.md"\n')
        quiet = [f'docs/requirements/{d}-ask.md', 'docs/model-dispatch.md', 'docs/README.md', f'decisions/{d}-decision-x.md']
        for rel in quiet:
            put(root, rel)
        commit(root, 20)
        put(root, f'docs/{day(2)}-new.md')
        put(root, f'docs/{d}-touched.md', '刚改\n')
        commit(root)
        before = snapshot(root)
        dry = ok(self, athena('tidy', '--dry-run', cwd=root)).stdout
        self.assertEqual(snapshot(root), before)
        for rel, why in stay.items():
            self.assertRegex(dry, rf'{rel}: .*{why}')
        self.assertIn('never cleaned: decisions 1', dry)
        ok(self, athena('tidy', cwd=root))
        state = root / '.ai_state'
        for rel in gone:
            with self.subTest(moved=rel):
                self.assertFalse((state / rel).exists())
                self.assertTrue((state / 'archive/docs' / d[:7] / rel[5:]).exists())
                self.assertIn(rel.split('/a.md')[0], (state / 'archive/README.md').read_text(), 'findable by its old name')
        for rel in [*stay, *quiet, f'docs/{day(2)}-new.md', f'docs/{d}-touched.md']:
            with self.subTest(kept=rel):
                self.assertTrue((state / rel).exists())

    def test_ledger_rows_and_sprint_directories(self):
        root = v2project(tmpdir(self))
        put(root, 'SPRINTS.md', f'# 刀单\n\n{HEAD}| OLD | 做完很久 | 完成 | c1 |\n| DROP | 不做了 | 作废 | 用户 12-01 |\n| GO | 没做完 | 待做 | — |\n')
        put(root, 'sprints/s-old/design.md', '---\nstatus: shipped\n---\n')
        put(root, 'sprints/s-paused/design.md', '---\nstatus: paused\n---\n')
        commit(root, 9)
        put(root, 'SPRINTS.md', (root / '.ai_state/SPRINTS.md').read_text() + '| NEW | 刚做完 | 完成 | c2 |\n')
        put(root, 'sprints/s-new/design.md', '---\nstatus: shipped\n---\n')
        commit(root)
        ok(self, athena('tidy', cwd=root))
        hot = (root / '.ai_state/SPRINTS.md').read_text()
        cold = (root / '.ai_state/archive/ledgers/SPRINTS.md').read_text()
        self.assertEqual([n in hot for n in ('| OLD', '| DROP', '| GO', '| NEW')], [False, False, True, True])
        self.assertTrue('| OLD' in cold and '| DROP' in cold)
        self.assertEqual(sorted(p.name for p in (root / '.ai_state/sprints').iterdir()), ['s-new', 's-paused'])


class RuntimeFiles(unittest.TestCase):
    def test_foreign_files_are_listed_and_deleted_only_on_purge(self):
        root = v2project(tmpdir(self))
        runtime = root / '.ai_state/.runtime'

        def write(rel, size=2, days=0):
            path = runtime / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open('wb') as f:
                f.truncate(size)
            when = time.time() - days * DAY
            os.utime(path, (when, when))
            return path
        packet = write('review/aaaaaaaa-1/packet.md', days=2)
        expired = write('review/bbbbbbbb-2/packet.md', days=15)
        backup = write('main.bundle', size=30 << 20, days=1)
        old = write('probe-run/out.json', days=15)
        out = ok(self, athena('tidy', cwd=root)).stdout
        self.assertFalse(expired.exists())
        self.assertTrue(packet.exists(), "someone else's 30 MB does not cost yesterday's packet")
        self.assertTrue(backup.exists() and old.exists())
        for name in ('main.bundle', 'probe-run'):
            self.assertIn(f'.runtime/{name}', out.split('left alone:')[1])
        ok(self, athena('tidy', '--purge', cwd=root))
        self.assertFalse(backup.exists() or old.exists())
        self.assertTrue(packet.exists())


if __name__ == '__main__':
    unittest.main()
