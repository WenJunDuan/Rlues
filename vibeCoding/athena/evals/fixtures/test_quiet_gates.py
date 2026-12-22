"""Advisory noise and the ship-stage Stop (RLUES-AUDIT 2026-12-22).

Counts behind each case (quantum-links .runtime, 12-04…12-22): R18 1,526 rows, most for a single named
file; 73 breaker releases from one sprint.
"""
import json
import unittest
from unittest import mock

from gate_harness import GOOD_DESIGN, PLATFORMS, call, green, project, set_index, tmpdir


def advised(verdict, platform='cc'):
    return '\n'.join(verdict.raw.get('warnings', [])) if platform == 'pi' else verdict.raw.stderr + verdict.context


class BroadCheck(unittest.TestCase):
    def test_single_files_are_not_a_whole_group(self):
        root = project(tmpdir(self), path='', stage='')
        for command in (
            'bunx vitest run tests/a.test.ts --maxWorkers=2 > /tmp/x.log 2>&1',
            '(npx vitest run a.test.ts b.test.tsx > "$S/x.log" 2>&1; echo $?)',
            'T=apps/web/tests; bunx vitest run $T/a.test.ts',
            'npx vitest run --maxWorkers=2 $F', 'npx vitest run ${=T}', 'npx vitest run $(git diff --name-only | grep test)',
            'npx vitest run --project web mesh-bot-panel.browser -t 390', 'npx vitest run "tests/approval*.test.ts"',
            'npx vitest run tests/guards/{layout,layers}.test.ts', 'for i in 1 2; do npx vitest run a.test.ts > /tmp/$i.log; done',
            'npx vitest run --changed main', "cat > a.test.ts <<'E'\nimport { it } from 'vitest'\nE", 'V=node_modules/.bin/vitest',
            'npx tsc --noEmit -p apps/web', 'npx vitest --version',
        ):
            with self.subTest(command=command):
                self.assertNotIn('R18', advised(call('cc', 'bash', root, command=command)))

    def test_whole_groups_still_warn(self):
        root = project(tmpdir(self), path='', stage='')
        for command in ('npx vitest run', 'npx vitest run > /tmp/x.log 2>&1', 'bun run test --maxWorkers=2', 'npx vitest run tests/guards --maxWorkers=2',
                        'npx vitest run "tests/**/*.test.ts"', 'npx vitest run "tests/*.test.ts"', 'bun run typecheck', 'npx tsc --noEmit',
                        'D=tests/guards; npx vitest run $D', 'npm run check:slice', 'node tools/affected-tests.mjs --run'):
            with self.subTest(command=command):
                self.assertIn('R18', advised(call('cc', 'bash', root, command=command)))

    def test_a_shown_hint_is_not_repeated_on_the_next_prompt(self):
        root = project(tmpdir(self), path='', stage='')
        self.assertIn('R18', advised(call('cc', 'bash', root, command='npx vitest run')))
        self.assertNotIn('会跑整组', call('cc', 'prompt', root).context)
        self.assertIn('"rule":"R18"', (root / '.ai_state/.runtime/advisories.jsonl').read_text())


class TidyNotice(unittest.TestCase):
    ROW = '| old-{} | done | ' + '归档' * 100 + ' |\n'

    def root(self, rows):
        root = project(tmpdir(self), path='', stage='')
        (root / '.ai_state/SPRINTS.md').write_text('| id | status | notes |\n|---|---|---|\n' + rows, encoding='utf-8')
        return root

    def test_only_when_something_can_be_archived_and_once_a_day(self):
        pending = ''.join(f'| p-{i} | pending | ' + '待做' * 100 + ' |\n' for i in range(60))
        self.assertNotIn('A7', call('cc', 'session', self.root(pending)).context, 'a big ledger of open work is not a mess')
        root = self.root(pending + self.ROW.format(1))
        self.assertIn('A7', call('cc', 'session', root).context)
        (root / '.ai_state/SPRINTS.md').write_text((root / '.ai_state/SPRINTS.md').read_text() + self.ROW.format(2), encoding='utf-8')
        self.assertNotIn('A7', call('cc', 'session', root).context, 'the same notice waits a day')
        notice = root / '.ai_state/.runtime/tidy-notice.json'
        data = json.loads(notice.read_text())
        notice.write_text(json.dumps({**data, 'at': '2026-01-01T00:00:00.000Z'}))
        self.assertIn('A7', call('cc', 'session', root).context)


class ShipStop(unittest.TestCase):
    """G-135 / G-098: the Stop reminds; `athena ship` keeps refusing."""

    def test_a_released_reason_stays_released_until_a_pass(self):
        root = project(tmpdir(self), path='Feature', stage='ship', design=GOOD_DESIGN)
        for platform in PLATFORMS:
            with self.subTest(platform=platform):
                session = f's-{platform}'
                blocked = [call(platform, 'stop', root, session=session).blocked for _ in range(6)]
                self.assertEqual(blocked, [True, True, False, False, False, False])
                (root / 'app.js').write_text(f'// {platform}\n', encoding='utf-8')   # a hotfix after the review: same reason, new tree
                self.assertFalse(call(platform, 'stop', root, session=session).blocked)
        rows = [l for l in (root / '.ai_state/issues.md').read_text(encoding='utf-8').splitlines() if l.startswith('| G-')]
        self.assertEqual(len(rows), 1, 'one ledger row per sprint and reason')

    def test_a_different_reason_and_a_pass_block_again(self):
        root = project(tmpdir(self), path='Feature', stage='ship', design=GOOD_DESIGN)
        [call('cc', 'stop', root, session='x') for _ in range(3)]
        self.assertEqual(green(root).returncode, 0)                                   # H2 satisfied → H3 speaks up
        third = call('cc', 'stop', root, session='x')
        self.assertTrue(third.blocked)
        self.assertIn('H3', third.reason)
        set_index(root, path='Quick')                                                  # no review needed → pass
        self.assertFalse(call('cc', 'stop', root, session='x').blocked)
        (root / 'app.js').write_text('changed\n', encoding='utf-8')
        self.assertTrue(call('cc', 'stop', root, session='x').blocked, 'a pass re-arms the gate')

    def test_each_sprint_counts_its_own_blocks(self):
        root = project(tmpdir(self), path='Feature', stage='ship', design=GOOD_DESIGN)
        stop = lambda: call('cc', 'stop', root, session='x').blocked
        self.assertEqual([stop(), stop()], [True, True])
        other = root / '.ai_state/sprints/2026-09-25-t'
        other.mkdir()
        (other / 'design.md').write_text(GOOD_DESIGN, encoding='utf-8')
        set_index(root, current_sprint_slug='2026-09-25-t')
        self.assertEqual([stop() for _ in range(4)], [True, True, False, False], 'a new sprint starts at zero')
        set_index(root, path='Quick')
        self.assertEqual(green(root).returncode, 0)
        self.assertFalse(stop())                                                       # t passes
        set_index(root, current_sprint_slug='2026-09-24-s', path='Feature')
        self.assertEqual([stop(), stop()], [False, False], 'the third in s: its count and release are its own')
        set_index(root, current_sprint_slug='2026-09-25-t')
        (root / 'app.js').write_text('changed\n', encoding='utf-8')
        self.assertTrue(stop(), 'the pass re-armed t')

    def test_read_only_session_is_not_held_at_ship(self):
        root = project(tmpdir(self), path='Feature', stage='ship', design=GOOD_DESIGN)
        for platform in PLATFORMS:
            with self.subTest(platform=platform):
                self.assertFalse(call(platform, 'stop', root, env={'ATHENA_READONLY': '1'}).blocked)
                for command in ('rm -rf /', 'git push -f origin main'):
                    self.assertTrue(call(platform, 'bash', root, command=command, env={'ATHENA_READONLY': '1'}).blocked)
        self.assertFalse((root / '.ai_state/.runtime/gate-ledger.jsonl').exists())
        for platform in PLATFORMS:
            self.assertTrue(call(platform, 'stop', root, session=platform).blocked)

    def test_read_only_pi_settles_without_a_continue(self):
        from test_pi_hard_stop import pi
        root = project(tmpdir(self), path='Feature', stage='ship', design=GOOD_DESIGN)
        with mock.patch.dict('gate_harness.ENV', {'ATHENA_READONLY': '1'}):
            self.assertEqual(pi(root, 'agent_before_settle', outcome='completed'), {'warnings': []})
        self.assertIs(pi(root, 'agent_before_settle', outcome='completed').get('continue'), True)


if __name__ == '__main__':
    unittest.main()
