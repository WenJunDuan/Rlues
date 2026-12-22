"""G-138: ephemeral install recovery."""
import json
import unittest

from gate_harness import athena, tmpdir
from test_install import build, snapshot


class NoBackup(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import tempfile
        cls.tmp = tempfile.TemporaryDirectory()
        from pathlib import Path
        cls.dist = build(Path(cls.tmp.name) / 'dist')

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_AC2_success_and_default(self):
        home = tmpdir(self)
        env = {'HOME': str(home)}
        args = ('install', '--platform', 'cc', '--dist', str(self.dist))
        run = athena(*args, '--no-backup', cwd=home, env=env)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertIn('no backup', run.stdout)
        self.assertFalse((home / '.athena/backups').exists())
        self.assertFalse(list(home.glob('.athena-install-*')))
        self.assertIsNone(json.loads((home / '.athena/installed.json').read_text())['backup'])
        run = athena(*args, cwd=home, env=env)
        self.assertEqual(run.returncode, 0, run.stderr)
        backups = list((home / '.athena/backups').iterdir())
        self.assertEqual(len(backups), 1)
        run = athena(*args, '--no-backup', cwd=home, env=env)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(list((home / '.athena/backups').iterdir()), backups)
        prior = snapshot(home)
        self.assertNotEqual(athena('rollback', cwd=home, env=env).returncode, 0)
        self.assertEqual(snapshot(home), prior)

    def test_AC2_mid_install_failure_restores_previous_install(self):
        home = tmpdir(self)
        args = ('install', '--platform', 'cc', '--dist', str(self.dist))
        env = {'HOME': str(home)}
        self.assertEqual(athena(*args, cwd=home, env=env).returncode, 0)
        before = snapshot(home)
        backups = list((home / '.athena/backups').iterdir())
        # Fail immediately before publishing the new installed.json, after core and adapter writes.
        injector = home.parent / 'fail-install.cjs'
        injector.write_text("""
const fs = require('fs');
const rename = fs.renameSync;
let failed = false;
fs.renameSync = (src, dest) => {
  if (!failed && dest.endsWith('/.athena/installed.json')) { failed = true; throw new Error('injected install failure'); }
  return rename(src, dest);
};
""")
        run = athena(*args, '--no-backup', cwd=home,
                     env={**env, 'NODE_OPTIONS': f'--require={injector}'})
        self.assertNotEqual(run.returncode, 0)
        self.assertIn('injected install failure', run.stderr)
        self.assertEqual(snapshot(home), before)
        self.assertEqual(list((home / '.athena/backups').iterdir()), backups)
        self.assertFalse(list(home.glob('.athena-install-*')))

    def test_AC2_first_install_failure_removes_temporary_state(self):
        home = tmpdir(self)
        injector = home.parent / 'fail-first-install.cjs'
        injector.write_text("""
const fs = require('fs');
const rename = fs.renameSync;
fs.renameSync = (src, dest) => {
  if (dest.endsWith('/.athena/installed.json')) throw new Error('injected install failure');
  return rename(src, dest);
};
""")
        run = athena('install', '--platform', 'cc', '--dist', str(self.dist), '--no-backup',
                     cwd=home, env={'HOME': str(home), 'NODE_OPTIONS': f'--require={injector}'})
        self.assertNotEqual(run.returncode, 0)
        self.assertIn('injected install failure', run.stderr)
        self.assertEqual(list(home.iterdir()), [])


if __name__ == '__main__':
    unittest.main()
