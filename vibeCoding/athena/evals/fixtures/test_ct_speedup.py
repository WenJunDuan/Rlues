"""CT speedup contracts against the source CLI and isolated project/runtime directories."""
import json
import os
from pathlib import Path
import select
import subprocess
import time
import unittest

from gate_harness import CLI, ENV, GATE, athena, check_file, set_index, tmpdir
from test_state_cli import TODAY, ok, ship_ready, snapshot, v2project


class RunLock(unittest.TestCase):
    def setUp(self):
        self.tmp = tmpdir(self)
        self.env = {**ENV, 'XDG_RUNTIME_DIR': str(self.tmp / 'runtime')}
        self.first, self.second = (self.tmp / 'a'), (self.tmp / 'b')
        self.first.mkdir()
        self.second.mkdir()
        self.events = self.tmp / 'events'
        self.release = self.tmp / 'release'

    def start(self, cwd: Path, *cmd: str) -> subprocess.Popen:
        return self.node(cwd, str(CLI), 'run', '--', *cmd)

    def node(self, cwd: Path, *args: str) -> subprocess.Popen:
        proc = subprocess.Popen(['node', *args], cwd=cwd, env=self.env,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        self.addCleanup(proc.stdout.close)
        self.addCleanup(proc.stderr.close)
        self.addCleanup(self.stop, proc)
        return proc

    @staticmethod
    def stop(proc: subprocess.Popen) -> None:
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=5)

    def runner(self, name: str, wait: bool = False, crash: bool = False) -> str:
        file = self.tmp / f'{name}.test.cjs'
        file.write_text(
            "const fs = require('node:fs');\n"
            f"const mark = label => fs.appendFileSync({json.dumps(str(self.events))}, "
            f"{json.dumps(name)} + '-' + label + ' ' + process.hrtime.bigint() + '\\n');\n"
            "require('node:test')('fixture', async () => {\n"
            "  mark('start');\n"
            + (f"  for (let i = 0; i < 250 && !fs.existsSync({json.dumps(str(self.release))}); i++) "
               "await new Promise(resolve => setTimeout(resolve, 20));\n" if wait else '')
            + ("  process.kill(process.pid, 'SIGKILL');\n" if crash else '')
            + "  mark('end');\n});\n", encoding='utf-8')
        return str(file)

    def events_so_far(self) -> dict:
        return {line.split()[0]: int(line.split()[1])
                for line in self.events.read_text().splitlines()} if self.events.exists() else {}

    def until_started(self, name: str) -> None:
        deadline = time.monotonic() + 5
        while name not in self.events_so_far() and time.monotonic() < deadline:
            time.sleep(0.02)
        self.assertIn(name, self.events_so_far())

    def test_parallel_test_runs_wait_across_projects(self):
        one = self.start(self.first, 'node', '--test', self.runner('a', wait=True))
        self.until_started('a-start')
        two = self.start(self.second, 'node', '--test', self.runner('b'))
        # An unlocked run reliably gets to start during this window. The final ordering uses
        # monotonic timestamps from both processes, independent of Athena's captured output.
        try:
            two.wait(timeout=0.8)
        except subprocess.TimeoutExpired:
            pass
        self.release.touch()
        for proc in (one, two):
            stdout, stderr = proc.communicate(timeout=5)
            self.assertEqual(proc.returncode, 0, stdout + stderr)
        events = self.events_so_far()
        self.assertGreaterEqual(events['b-start'], events['a-end'])
        self.assertIn('等待测试锁', stderr)

    def test_nested_test_run_reuses_outer_lock(self):
        inner = self.runner('nested')
        outer = self.first / 'outer.cjs'
        cmd = [str(CLI), 'run', '--', 'node', '--test', inner]
        outer.write_text(
            "const { spawnSync } = require('node:child_process');\n"
            f"const nested = spawnSync(process.execPath, {json.dumps(cmd)}, "
            "{ stdio: 'inherit', timeout: 3000 });\n"
            "if (nested.error) throw nested.error;\n"
            "require('node:assert/strict').equal(nested.status, 0);\n", encoding='utf-8')
        (self.first / 'package.json').write_text(json.dumps({'scripts': {'test': 'node outer.cjs'}}))
        proc = self.start(self.first, 'npm', 'test')
        stdout, stderr = proc.communicate(timeout=5)
        self.assertEqual(proc.returncode, 0, stdout + stderr)
        self.assertIn('nested-end', self.events_so_far(), stdout + stderr)
        self.assertNotIn('等待测试锁', stdout + stderr)

    def test_unavailable_lock_warns_and_preserves_runner_exit(self):
        script = self.tmp / 'exit.test.cjs'
        script.write_text("console.log('ran without lock'); process.exit(23);\n", encoding='utf-8')
        # A recognized test invocation without the test supervisor's exit-code translation.
        cmd = ('npm', 'test')
        (self.first / 'package.json').write_text(json.dumps({'scripts': {'test': f'node "{script}"'}}))
        unwritable = self.tmp / 'unwritable-runtime'
        unwritable.mkdir(mode=0o500)
        self.addCleanup(unwritable.chmod, 0o700)
        unsafe = self.tmp / 'unsafe-runtime'
        (unsafe / f'athena-{os.getuid()}').mkdir(parents=True, mode=0o755)
        for runtime in (unsafe, unwritable):
            with self.subTest(runtime=runtime.name):
                if runtime == unwritable and os.access(runtime, os.W_OK):
                    self.skipTest('filesystem privileges override directory mode')
                self.env['XDG_RUNTIME_DIR'] = str(runtime)
                proc = self.start(self.first, *cmd)
                stdout, stderr = proc.communicate(timeout=5)
                self.assertEqual(proc.returncode, 23, stdout + stderr)
                self.assertIn('ran without lock', stdout)
                self.assertEqual(stderr.count('测试锁不可用，未加锁'), 1, stderr)

    def test_watch_modes_run_while_test_lock_is_held(self):
        (self.second / 'package.json').write_text(json.dumps({'scripts': {
            'test': 'node -p 42 --', 'test:watch': 'node -p 42',
        }}))
        holder = self.start(self.first, 'node', '--test', self.runner('holder', wait=True))
        self.until_started('holder-start')
        try:
            for cmd in (('npm', 'test', '--', '--watch'), ('npm run test:watch',)):
                with self.subTest(cmd=cmd):
                    proc = self.start(self.second, *cmd)
                    stdout, stderr = proc.communicate(timeout=2)
                    self.assertEqual(proc.returncode, 0, stdout + stderr)
                    self.assertIn('42', stdout.splitlines())
                    self.assertNotIn('等待测试锁', stderr)
        finally:
            self.release.touch()
        stdout, stderr = holder.communicate(timeout=5)
        self.assertEqual(holder.returncode, 0, stdout + stderr)

    def test_check_scripts_lock_but_non_tests_pass_through(self):
        for name, script in (('check:full', 'a'), ('check:slice', 'b'), ('test', 'c')):
            folder = self.first if script == 'a' else self.second
            file = folder / 'package.json'
            scripts = json.loads(file.read_text())['scripts'] if file.exists() else {}
            scripts[name] = f'node --test {self.runner(script, wait=script == "a")}'
            file.write_text(json.dumps({'scripts': scripts}))
        one = self.start(self.first, 'npm', 'run', 'check:full')
        self.until_started('a-start')
        two = self.start(self.second, 'npm', 'run', 'check:slice')
        three = self.start(self.second, 'npm', 'test')
        fast = self.start(self.second, 'node', '-p', '42')
        stdout, stderr = fast.communicate(timeout=3)
        self.assertEqual((fast.returncode, stdout.strip()), (0, '42'), stderr)
        self.assertNotIn('等待测试锁', stderr)
        try:
            two.wait(timeout=0.8)
        except subprocess.TimeoutExpired:
            pass
        self.release.touch()
        for proc in (one, two, three):
            stdout, stderr = proc.communicate(timeout=5)
            self.assertEqual(proc.returncode, 0, stdout + stderr)
        events = self.events_so_far()
        self.assertGreaterEqual(events['b-start'], events['a-end'])
        self.assertGreaterEqual(events['c-start'], events['a-end'])

    def test_runner_crash_releases_test_lock(self):
        crash = self.start(self.first, 'node', '--test', self.runner('crash', crash=True))
        crash.communicate(timeout=5)
        self.assertNotEqual(crash.returncode, 0)
        next_run = self.start(self.second, 'node', '--test', self.runner('next'))
        stdout, stderr = next_run.communicate(timeout=5)
        self.assertEqual(next_run.returncode, 0, stdout + stderr)

    def test_dead_lock_owner_is_reaped_by_concurrent_waiters(self):
        module = GATE / 'lib/pid-lock.cjs'
        holder = self.node(self.first, '-e',
                           "const p = require(process.argv[1]); "
                           "const lock = require('path').join(p.runtimeDir(process.env), 'test.lock'); "
                           "if (!p.prepare(lock).tryAcquire()) process.exit(1); "
                           "console.log('locked'); setInterval(() => {}, 1000);", str(module))
        self.assertTrue(select.select([holder.stdout], [], [], 5)[0])
        self.assertEqual(holder.stdout.readline().strip(), 'locked')
        self.stop(holder)
        one = self.start(self.first, 'node', '--test', self.runner('a', wait=True))
        two = self.start(self.second, 'node', '--test', self.runner('b', wait=True))
        deadline = time.monotonic() + 5
        while not self.events_so_far() and time.monotonic() < deadline:
            time.sleep(0.02)
        self.assertEqual(len(self.events_so_far()), 1)
        self.release.touch()
        for proc in (one, two):
            stdout, stderr = proc.communicate(timeout=5)
            self.assertEqual(proc.returncode, 0, stdout + stderr)
        events = self.events_so_far()
        if events['a-start'] < events['b-start']:
            self.assertGreaterEqual(events['b-start'], events['a-end'])
        else:
            self.assertGreaterEqual(events['a-start'], events['b-end'])

    def test_killed_candidate_dirs_are_reaped_and_wait_names_the_lock(self):
        """D-2193: kill -9 left test.lock.XXXXXX candidates; the next run clears them and names the lock."""
        runtime = self.tmp / 'runtime' / f'athena-{os.getuid()}'
        runtime.mkdir(parents=True, mode=0o700)
        stale = runtime / 'test.lock.dead01'
        stale.mkdir()
        (stale / '999999.owner').write_text('')
        one = self.start(self.first, 'node', '--test', self.runner('a', wait=True))
        self.until_started('a-start')
        self.assertFalse(stale.exists(), 'a candidate whose owner is dead is removed')
        two = self.start(self.second, 'node', '--test', self.runner('b'))
        self.assertTrue(select.select([two.stderr], [], [], 5)[0])
        self.assertIn(str(runtime.resolve() / 'test.lock'), two.stderr.readline())
        self.release.touch()
        for proc in (one, two):
            stdout, stderr = proc.communicate(timeout=5)
            self.assertEqual(proc.returncode, 0, stdout + stderr)

    def test_cli_crash_does_not_unlock_a_live_runner(self):
        one = self.start(self.first, 'node', '--test', self.runner('a', wait=True))
        self.until_started('a-start')
        self.stop(one)
        two = self.start(self.second, 'node', '--test', self.runner('b'))
        self.assertTrue(select.select([two.stderr], [], [], 5)[0])
        self.assertIn('等待测试锁', two.stderr.readline())
        self.assertNotIn('b-start', self.events_so_far())
        self.release.touch()
        stdout, stderr = two.communicate(timeout=5)
        self.assertEqual(two.returncode, 0, stdout + stderr)
        events = self.events_so_far()
        self.assertGreaterEqual(events['b-start'], events['a-end'])


class ShipCoverageAndSprints(unittest.TestCase):
    def setUp(self):
        self.root = v2project(tmpdir(self))
        self.state = self.root / '.ai_state'
        self.slug = 's-x'
        self.env = {'XDG_RUNTIME_DIR': str(self.root.parent / 'runtime')}
        ok(self, athena('sprint', 'start', 'r/x', '--slug', self.slug, cwd=self.root))
        ship_ready(self, self.root, self.slug)

    def cli(self, *args: str) -> subprocess.CompletedProcess:
        return athena(*args, cwd=self.root, env=self.env)

    def test_ship_refuses_and_lists_all_uncovered_acs(self):
        design = self.state / 'sprints' / self.slug / 'design.md'
        with design.open('a', encoding='utf-8') as handle:
            handle.write('- AC2: returns a greeting\n- AC3: handles blank name\n')
        ok(self, self.cli('run', '--covers', 'AC2', '--', 'node', '-p', 'true'))
        before = snapshot(self.root)
        for args in (('ship', '--dry-run'), ('ship',)):
            run = self.cli(*args)
            self.assertEqual(run.returncode, 1, run.stdout + run.stderr)
            self.assertIn('refused', run.stderr)
            self.assertIn('AC2, AC3', run.stderr)
            self.assertIn('--key skip_ac_coverage', run.stderr)  # D-2193: the refusal names the exemption
            self.assertEqual(snapshot(self.root), before)
        ok(self, self.cli('run', '--covers', 'AC2,AC3', '--', 'node', '--test', check_file(self.root)))
        ok(self, self.cli('ship'))

    def test_audited_coverage_exemption_preserves_h2(self):
        design = self.state / 'sprints' / self.slug / 'design.md'
        with design.open('a', encoding='utf-8') as handle:
            handle.write('- AC2: returns a greeting\n')
        set_index(self.root, exemptions=json.dumps([
            {'key': 'skip_ac_coverage', 'until': '2020-01-01', 'reason': 'expired fixture'}
        ]))
        self.assertEqual(self.cli('ship', '--dry-run').returncode, 1)
        ok(self, self.cli('exemption', 'add', '--key', 'skip_ac_coverage',
                          '--until', TODAY, '--reason', 'fixture waiver'))
        self.assertIn('skip_ac_coverage', ok(self, self.cli('ship', '--dry-run')).stderr)
        (self.root / 'app.js').write_text('module.exports = 3;\n')
        refused = self.cli('ship', '--dry-run')
        self.assertEqual(refused.returncode, 1)
        self.assertIn('H2', refused.stderr)

    def test_ship_checks_only_matching_sprint_row(self):
        ledger = self.state / 'SPRINTS.md'
        pending = b'1. [ ] `s-x`  keep this note  \r\n'
        text = (b'# s-x notes\r\n\r\n1. [ ] s-x-other\r\n- [ ] s-x.extra\r\n- [x] s-x\r\n\r\n'
                b'```md\r\n- [ ] s-x fake entry\r\n```\r\n\r\n' + pending + b'\r\n- [ ] another sprint')
        ledger.write_bytes(text)
        before = snapshot(self.root)
        ok(self, self.cli('ship', '--dry-run'))
        self.assertEqual(snapshot(self.root), before)
        shipped = ok(self, self.cli('ship'))
        self.assertIn('SPRINTS.md', shipped.stdout)
        self.assertIn('1. [x] `s-x`', shipped.stdout)
        self.assertEqual(ledger.read_bytes(), text.replace(pending, pending.replace(b'[ ]', b'[x]')))

    def test_ship_updates_sprint_table_status(self):
        ledger = self.state / 'SPRINTS.md'
        text = '| Sprint | Status | Notes |\n|---|---|---|\n| `s-x` | pending | keep this |\n| s-x-next | open | leave |\n'
        ledger.write_text(text)
        ok(self, self.cli('ship'))
        self.assertEqual(ledger.read_text(), text.replace('| pending |', '| done |'))

    def test_ship_skips_matching_rows_in_tables_without_status(self):
        ledger = self.state / 'SPRINTS.md'
        statusless = '| Sprint | Notes |\n|---|---|\n| `s-x` | keep this |\n\n'
        tracked = '| Sprint | Status |\n|---|---|\n| `s-x` | pending |\n'
        ledger.write_text(statusless + tracked)
        ok(self, self.cli('ship'))
        self.assertEqual(ledger.read_text(), statusless + tracked.replace('pending', 'done'))

    def test_ship_marks_plain_sprint_row(self):
        ledger = self.state / 'SPRINTS.md'
        text = '1. s-x — keep this note  \n2. leave this'
        ledger.write_text(text)
        ok(self, self.cli('ship'))
        self.assertEqual(ledger.read_text(), text.replace('note', 'note — status: done'))


class IssueClaims(unittest.TestCase):
    def test_claim_conflict_list_and_close_on_legacy_ledger(self):
        root = v2project(tmpdir(self))
        ledger = root / '.ai_state/issues.md'
        ledger.write_text(
            '# Issues\n\n| id | 类型 | 级别 | 一句话 | 发现于 | 去向 | 状态 |\n'
            '|---|---|---|---|---|---|---|\n| D-002 | debt | P2 | old | here | next | open |\n'
            '\nKeep my notes.\n', encoding='utf-8')
        ok(self, athena('issue', 'claim', 'D-002', '--by', 'Alice Chen', cwd=root))
        self.assertIn('Alice Chen', ok(self, athena('issue', 'list', cwd=root)).stdout)
        self.assertIn('Alice Chen', ok(self, athena('issue', 'list', '--export', cwd=root)).stdout)
        ok(self, athena('issue', 'claim', 'D-002', '--by', 'Alice Chen', cwd=root))
        claimed = ledger.read_bytes()
        conflict = athena('issue', 'claim', 'D-002', '--by', 'Bob', cwd=root)
        self.assertNotEqual(conflict.returncode, 0)
        self.assertIn('Alice Chen', conflict.stderr)
        self.assertEqual(ledger.read_bytes(), claimed)
        ok(self, athena('issue', 'close', 'D-002', '--note', 'fixed', cwd=root))
        all_rows = ok(self, athena('issue', 'list', '--all', cwd=root)).stdout
        self.assertIn('closed', all_rows)
        self.assertNotIn('Alice Chen', all_rows)
        self.assertIn('Keep my notes.', ledger.read_text())
        self.assertNotIn('Alice Chen', ledger.read_text())
        self.assertNotEqual(athena('issue', 'claim', 'D-002', '--by', 'Bob', cwd=root).returncode, 0)

    def test_parallel_claims_have_one_winner(self):
        root = v2project(tmpdir(self))
        issue = ok(self, athena('issue', 'add', '--type', 'debt', '--text', 'pending', cwd=root)).stdout.strip()
        with subprocess.Popen(['node', str(CLI), 'issue', 'claim', issue, '--by', 'Alice'],
                              cwd=root, env=ENV, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) as first:
            second = athena('issue', 'claim', issue, '--by', 'Bob', cwd=root)
            stdout, stderr = first.communicate(timeout=5)
        self.assertEqual([first.returncode, second.returncode].count(0), 1)
        winner, rejection = ('Alice', second.stderr) if first.returncode == 0 else ('Bob', stderr)
        self.assertIn(f'claimed by {winner}', rejection, stdout + second.stdout)
        self.assertIn(winner, ok(self, athena('issue', 'list', cwd=root)).stdout)


if __name__ == '__main__':
    unittest.main()
