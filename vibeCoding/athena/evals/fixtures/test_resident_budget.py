"""Resident instruction budget (K3): on CC, CLAUDE.md + rules without `paths:` load every session; together ≤ 6 KB."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from gate_harness import ATHENA, ENV, RELEASE

BUDGET = 6 * 1024


def build(src, out):
    run = subprocess.run(['node', str(Path(src) / 'build.mjs'), '--src', str(src), '--out', str(out), '--platform', 'cc'],
                         capture_output=True, text=True, env=ENV)
    if run.returncode:
        raise AssertionError(run.stderr)
    return Path(out) / 'claude' / RELEASE / '.claude'


def resident(claude):
    """Bytes CC loads every session from an Athena install: the constitution and every rule without paths."""
    files = [claude / 'CLAUDE.md', *(f for f in sorted((claude / 'rules').glob('*.md')) if not f.read_text(encoding='utf-8').startswith('---\npaths:'))]
    return {f.name: f.stat().st_size for f in files}


class ResidentBudget(unittest.TestCase):
    def test_cc_resident_instructions_fit_the_budget(self):
        with tempfile.TemporaryDirectory() as tmp:
            sizes = resident(build(ATHENA, Path(tmp) / 'dist'))
        self.assertLessEqual(sum(sizes.values()), BUDGET, sizes)

    def test_guard_turns_red_when_a_resident_rule_grows(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / 'athena'
            shutil.copytree(ATHENA, src, ignore=shutil.ignore_patterns('evals', 'dist', '__pycache__'))
            shell = src / 'core/package/rules/shell.md'
            shell.write_text(shell.read_text(encoding='utf-8') + '- padding\n' * 600, encoding='utf-8')
            sizes = resident(build(src, Path(tmp) / 'dist'))
        self.assertIn('shell.md', sizes)
        self.assertGreater(sum(sizes.values()), BUDGET, sizes)


if __name__ == '__main__':
    unittest.main()
