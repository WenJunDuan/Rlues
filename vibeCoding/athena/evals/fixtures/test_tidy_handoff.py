"""K4 state diet (10.4): tidy keeps only the newest `# 交接` section in HANDOFF.md and archives the rest by month."""
import unittest

from gate_harness import athena, tmpdir
from test_state_cli import MONTH, ok, v2project

TOP = '# 交接 · 2026-12-07 会话 CO 收尾\n\n## 下个会话开场\n- 先做 A\n\n```md\n# 交接 · 代码块里的假标题\n```\n\n'
OLD1 = '# 交接 · 2026-12-06 会话 CN 收尾\n\n## 本会话结果\n- B 已交付\n\n'
OLD2 = '# 交接 · 2026-11-30 会话 CM 收尾\n\n- C 未做\n'
LIMIT = 6 * 1024


class TidyHandoff(unittest.TestCase):
    def setUp(self):
        self.root = v2project(tmpdir(self))
        self.handoff = self.root / '.ai_state/HANDOFF.md'
        self.archive = self.root / f'.ai_state/archive/handoff-{MONTH}.md'

    def test_old_sections_move_to_the_month_archive(self):
        self.handoff.write_text(TOP + OLD1 + OLD2, encoding='utf-8')
        out = ok(self, athena('tidy', cwd=self.root)).stdout
        self.assertEqual(self.handoff.read_text(encoding='utf-8'), TOP, 'top section kept whole, fenced heading included')
        self.assertEqual(self.archive.read_text(encoding='utf-8'), OLD1 + OLD2)
        self.assertIn(f'HANDOFF.md: archive 2 old section(s) → archive/handoff-{MONTH}.md', out)

    def test_archive_is_appended_not_overwritten(self):
        self.archive.parent.mkdir(parents=True, exist_ok=True)
        self.archive.write_text('# 交接 · earlier\n\n- kept\n', encoding='utf-8')
        self.handoff.write_text(TOP + OLD1, encoding='utf-8')
        ok(self, athena('tidy', cwd=self.root))
        self.assertEqual(self.archive.read_text(encoding='utf-8'), '# 交接 · earlier\n\n- kept\n\n' + OLD1)

    def test_preamble_and_single_section_stay(self):
        text = '<!-- ledger -->\n\n' + TOP
        self.handoff.write_text(text, encoding='utf-8')
        out = ok(self, athena('tidy', cwd=self.root)).stdout
        self.assertEqual(self.handoff.read_text(encoding='utf-8'), text)
        self.assertFalse(self.archive.exists())
        self.assertNotIn('HANDOFF', out)

    def test_dry_run_changes_nothing(self):
        self.handoff.write_text(TOP + OLD1, encoding='utf-8')
        out = ok(self, athena('tidy', '--dry-run', cwd=self.root)).stdout
        self.assertIn('HANDOFF.md: archive 1 old section(s)', out)
        self.assertEqual(self.handoff.read_text(encoding='utf-8'), TOP + OLD1)
        self.assertFalse(self.archive.exists())

    def test_advisory_when_top_section_over_6_kb(self):
        big = TOP + '- 细节\n' * 700
        self.handoff.write_text(big + OLD1, encoding='utf-8')
        out = ok(self, athena('tidy', cwd=self.root)).stdout
        size = len(big.encode('utf-8'))
        self.assertGreater(size, LIMIT)
        self.assertIn(f'advisory handoff: HANDOFF.md {size} B > {LIMIT} B', out)

    def test_no_advisory_under_6_kb(self):
        self.handoff.write_text(TOP + OLD1 + OLD2 * 200, encoding='utf-8')
        out = ok(self, athena('tidy', cwd=self.root)).stdout
        self.assertNotIn('advisory handoff', out, 'size is judged after archiving')


if __name__ == '__main__':
    unittest.main()
