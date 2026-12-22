"""G-139: only explicit status rows in SPRINTS may leave."""
import unittest

from gate_harness import athena, tmpdir
from test_state_cli import ok, v2project


class LedgerRows(unittest.TestCase):
    def test_AC3_only_recognized_status_rows(self):
        root = v2project(tmpdir(self))
        file = root / '.ai_state/SPRINTS.md'
        heading = '| sprint | 状态 | notes |\n|---|---|---|\n'
        done = '| a | 已完成 | ' + '旧' * 6000 + ' |\n'
        unknown = ('| damaged | done |\n'
                   '| pending | 进行中 | 已完成 means something else |\n'
                   '\n| 问题 | 去向 |\n|---|---|\n| a | done |\n'
                   '\n| 状态 | status |\n|---|---|\n| done | pending |\n'
                   '\n- [x] 说明文字（进行中）\n')
        file.write_text(heading + done + unknown)
        ok(self, athena('tidy', cwd=root))
        self.assertEqual(file.read_text(), heading + unknown)
        cold = (root / '.ai_state/archive/ledgers/SPRINTS.md').read_text()
        self.assertIn(done, cold)
        self.assertNotIn('damaged', cold)
        self.assertNotIn('说明文字', cold)
        self.assertNotIn('| 问题 | 去向 |', cold)

    def test_AC4_realistic_multitable_ledger_bytes(self):
        root = v2project(tmpdir(self))
        file = root / '.ai_state/SPRINTS.md'
        first = '# Sprint 台账\r\n\r\n| 刀 | 状态 | 验收 |\r\n|---|---|---|\r\n'
        rows = [f'| D-{i:03d} | 已完成 · abc | ' + '历史验收' * 100 + ' |\r\n'
                for i in range(30)]
        retained = ('| D-31 | 进行中 | 说明含已完成和进行中字样 |\r\n'
                    '| D-32 | done is under discussion | 仍须裁定 |\r\n'
                    '\r\n## 问题\r\n| 问题 | 去向 |\r\n|---|---|\r\n'
                    '| D-01 | 已完成 |\r\n'
                    '\r\n## Roadmap\r\n| 路线图 | 说明 |\r\n|---|---|\r\n'
                    '| 进行中 | done |\r\n'
                    '\r\n| 事项 | notes | status |\r\n|---|---|---|\r\n')
        last = '| D-escape \\| x | 完成 | closed |\r\n'
        tail = '| pending | done | pending |'
        text = first + ''.join(rows) + retained + last + tail
        file.write_bytes(text.encode())
        self.assertGreater(file.stat().st_size, 16384)
        ok(self, athena('tidy', cwd=root))
        self.assertEqual(file.read_bytes(), (first + retained + tail).encode())
        cold = (root / '.ai_state/archive/ledgers/SPRINTS.md').read_bytes()
        for row in rows + [last]:
            self.assertEqual(cold.count(row.encode()), 1)
        self.assertNotIn(b'done is under discussion', cold)
        saved = file.read_bytes(), cold
        ok(self, athena('tidy', cwd=root))
        self.assertEqual((file.read_bytes(), (root / '.ai_state/archive/ledgers/SPRINTS.md').read_bytes()), saved)


if __name__ == '__main__':
    unittest.main()
