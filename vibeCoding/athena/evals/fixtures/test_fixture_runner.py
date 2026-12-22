import subprocess
import sys
import unittest
from pathlib import Path

from gate_harness import ENV


class FixtureRunner(unittest.TestCase):
    def test_ac2_missing_pyyaml_stops_before_discovery(self):
        runner = Path(__file__).with_name('run_fixtures.py')
        run = subprocess.run([sys.executable, '-S', str(runner)], env=ENV, capture_output=True, text=True)
        self.assertEqual(run.returncode, 2, run.stderr)
        self.assertIn('PyYAML', run.stderr)
        self.assertIn('uv run --no-project --with pyyaml', run.stderr)
        self.assertNotIn('Traceback', run.stderr)
        self.assertNotIn('Ran ', run.stderr)

    def test_ac2_node_fixtures(self):
        source = Path(__file__).with_name('dj33.test.cjs')
        run = subprocess.run(['node', '--test', '--test-reporter=tap', str(source)], env=ENV, capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
        self.assertRegex(run.stdout, r'(?m)^# pass [1-9]\d*$')
        self.assertIn('# fail 0', run.stdout)
