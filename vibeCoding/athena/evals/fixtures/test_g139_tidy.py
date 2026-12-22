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


if __name__ == '__main__':
    unittest.main()
