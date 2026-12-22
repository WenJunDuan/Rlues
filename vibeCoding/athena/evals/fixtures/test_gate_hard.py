"""H1–H4 hard gates through cc / cx / pi, plus fail-closed internals (athena-10-1 S2 AC1, AC2).

H5 lives in test_gate_shell.py; evidence (H2 inputs) in test_gate_evidence.py.
"""
import json
from pathlib import Path
import subprocess
import unittest

from gate_harness import (green, red, ENV, GATE, GOOD_DESIGN, PLATFORMS, athena, call, check_file, git, payload, project, set_index, sprint_dir,
                          tmpdir)


class H1DesignFirst(unittest.TestCase):
    def write(self, root, target, platforms=PLATFORMS):
        return {p: call(p, 'write', root, file=target) for p in platforms}

    def assert_all(self, root, target, expected, label):
        for platform, verdict in self.write(root, target).items():
            with self.subTest(label=label, platform=platform):
                self.assertFalse(verdict.blocked, 'design-first is a hint; `athena ship` refuses (10.10)')
                self.assertEqual(verdict.hint('H1'), expected, verdict.reason)

    def test_missing_design_is_told_and_valid_design_is_quiet(self):
        root = project(tmpdir(self), path='Feature', stage='impl')
        self.assert_all(root, root / 'app.js', True, 'no design')
        (sprint_dir(root) / 'design.md').write_text(GOOD_DESIGN, encoding='utf-8')
        self.assert_all(root, root / 'app.js', False, 'design with AC1')

    def test_placeholder_fence_and_prose_do_not_count(self):
        root = project(tmpdir(self), path='Bugfix', stage='design')
        for text in ('## AC\n- AC1: TODO\n- AC2: 功能正常\n', '## AC\n```\n- AC1: example only\n```\n',
                     '## 验收标准\nAC1 is described in prose\n', '- AC1:\n'):
            (sprint_dir(root) / 'design.md').write_text(text, encoding='utf-8')
            self.assert_all(root, root / 'app.js', True, text.splitlines()[-1])
        verdict = call('cc', 'write', root, file=root / 'app.js')
        self.assertIn('合法形态', verdict.reason)

    def test_accepted_line_forms(self):
        root = project(tmpdir(self), path='Quick', stage='impl')
        for text in ('- AC1: returns 2\n', '* AC3：返回 2\n', '- [ ] AC2: returns 2\n', '| AC1 | returns 2 |\n', '- **AC4**: x works for y\n'):
            (sprint_dir(root) / 'design.md').write_text(text, encoding='utf-8')
            self.assert_all(root, root / 'app.js', False, text.strip())

    def test_exempt_targets_paths_and_stages(self):
        tmp = tmpdir(self)
        root = project(tmp, path='System', stage='impl')
        self.assert_all(root, root / '.ai_state/sprints/2026-09-24-s/design.md', False, '.ai_state write')
        self.assert_all(root, tmp / 'outside.txt', False, 'outside the repository')
        self.assert_all(root, Path('/tmp') / 'athena-fixture-scratch.txt', False, '/tmp scratch')
        set_index(root, path='Hotfix')
        self.assert_all(root, root / 'app.js', False, 'Hotfix')
        set_index(root, path='Feature', stage='review')
        self.assert_all(root, root / 'app.js', False, 'stage review (not design/impl)')
        set_index(root, path='', stage='', current_sprint_slug='')
        self.assert_all(root, root / 'app.js', False, 'idle')
        plain = tmp / 'plain'
        plain.mkdir()
        self.assert_all(plain, plain / 'x.js', False, 'no .ai_state')

    def test_cx_apply_patch_any_target_inside_repo_counts(self):
        root = project(tmpdir(self), path='Feature', stage='impl')
        mixed = [str(root / '.ai_state/notes.md'), 'src/new.js']
        self.assertTrue(call('cx', 'write', root, file=mixed).hint('H1'))
        only_state = [str(root / '.ai_state/notes.md')]
        self.assertFalse(call('cx', 'write', root, file=only_state).hint('H1'))
        move = {'hook_event_name': 'PreToolUse', 'cwd': str(root), 'tool_name': 'apply_patch',
                'tool_input': {'input': '*** Begin Patch\n*** Update File: .ai_state/a.md\n*** Move to: lib/a.js\n*** End Patch\n'}}
        proc = subprocess.run(['node', str(GATE / 'hook.cjs'), 'PreToolUse', '--platform', 'cx'], input=json.dumps(move),
                              text=True, capture_output=True, env=ENV)
        self.assertIn('advisory H1:', proc.stderr, 'a Move target inside the repo is an implementation write')

    def test_worktree_write_reads_main_checkout_state(self):
        tmp = tmpdir(self)
        root = project(tmp, path='Feature', stage='impl')
        git(root, 'worktree', 'add', '-q', str(tmp / 'wt'))
        for platform in PLATFORMS:
            with self.subTest(platform=platform):
                self.assertTrue(call(platform, 'write', tmp / 'wt', file=tmp / 'wt/app.js').hint('H1'))
        (sprint_dir(root) / 'design.md').write_text(GOOD_DESIGN, encoding='utf-8')
        for platform in PLATFORMS:
            with self.subTest(platform=platform, design='main'):
                self.assertFalse(call(platform, 'write', tmp / 'wt', file=tmp / 'wt/app.js').hint('H1'))


    def test_told_once_per_session_and_ship_refuses(self):
        root = project(tmpdir(self), path='Quick', stage='impl')
        (sprint_dir(root) / 'design.md').write_text('---\nstatus: active\n---\n\n- AC1: TODO\n', encoding='utf-8')
        for platform in PLATFORMS:
            with self.subTest(platform=platform):
                told = [call(platform, 'write', root, file=root / 'app.js', session=f'one-{platform}') for _ in range(3)]
                self.assertEqual([v.hint('H1') for v in told], [True, False, False])
        self.assertIn('合法形态', call('cc', 'write', root, file=root / 'app.js').context, 'the caller reads it with the call')
        self.assertIn('H1 design-first', call('pi', 'prompt', root).context, 'Pi has no per-call context: next prompt')
        self.assertEqual(green(root).returncode, 0)
        set_index(root, stage='ship')
        ship = athena('ship', cwd=root)
        self.assertEqual(ship.returncode, 1)
        self.assertIn('design.md has no acceptance line', ship.stderr)
        (sprint_dir(root) / 'design.md').write_text(GOOD_DESIGN, encoding='utf-8')
        self.assertNotIn('no acceptance line', athena('ship', cwd=root).stderr)


class H2H3Ship(unittest.TestCase):
    def ship_project(self, path='Feature'):
        root = project(tmpdir(self), path=path, stage='impl', design=GOOD_DESIGN)
        return root

    def stop(self, root, platform='cc', session='s-1'):
        return call(platform, 'stop', root, session=session)

    def test_stop_is_read_only_outside_ship(self):
        root = self.ship_project()
        for platform in PLATFORMS:
            with self.subTest(platform=platform):
                self.assertFalse(self.stop(root, platform).blocked)

    def test_evidence_then_review_then_pass(self):
        root = self.ship_project()
        set_index(root, stage='ship')
        for platform in PLATFORMS:
            with self.subTest(platform=platform, step='no evidence'):
                verdict = self.stop(root, platform, session=f'a-{platform}')
                self.assertTrue(verdict.blocked)
                self.assertIn('H2', verdict.reason)
        self.assertEqual(red(root).returncode, 1)
        self.assertIn('exited 1', self.stop(root, session='b').reason)
        self.assertEqual(green(root).returncode, 0)
        verdict = self.stop(root, session='c')
        self.assertIn('H3', verdict.reason)
        self.assertIn('missing', verdict.reason)
        tree = json.loads((root / '.ai_state/.runtime/evidence/2026-09-24-s.jsonl').read_text().splitlines()[-1])['tree_sha']
        review = sprint_dir(root) / 'review.json'
        review.write_text(json.dumps({'verdict': 'PASS', 'tree_sha': tree, 'reviewer': {'family': 'openai'}}), encoding='utf-8')
        for platform in PLATFORMS:
            with self.subTest(platform=platform, step='pass'):
                self.assertFalse(self.stop(root, platform, session=f'e-{platform}').blocked)
        (root / 'app.js').write_text('module.exports = 2;\n', encoding='utf-8')
        verdict = self.stop(root, session='f')
        self.assertTrue(verdict.blocked, 'source changed after evidence + review')
        self.assertIn('H2', verdict.reason)
        (sprint_dir(root) / 'log.md').write_text('- note\n', encoding='utf-8')
        (root / 'app.js').write_text('module.exports = 1;\n', encoding='utf-8')
        self.assertFalse(self.stop(root, session='g').blocked, '.ai_state edits never invalidate the tree')

    def test_h3_checks_verdict_and_finding_severities(self):
        root = self.ship_project()
        set_index(root, stage='ship')
        self.assertEqual(green(root).returncode, 0)
        tree = json.loads((root / '.ai_state/.runtime/evidence/2026-09-24-s.jsonl').read_text().splitlines()[-1])['tree_sha']
        review = sprint_dir(root) / 'review.json'
        cases = (
            ('PASS', [], None),
            ('CONCERNS', ['P2'], None),
            ('CONCERNS', ['P2', 'P3'], None),
            ('CONCERNS', [], 'highest severity P2'),
            ('CONCERNS', ['P3'], 'highest severity P2'),
            ('CONCERNS', ['P1', 'P2'], 'P1'),
            ('CONCERNS', ['P2', 'P4'], 'malformed findings'),
            ('PASS', [None], 'malformed findings'),
            ('REWORK', ['P2'], 'REWORK'),
            ('PASS', ['P0'], 'P0'),
            ('PASS', ['P1'], 'P1'),
            ('FAIL', [], 'FAIL'),
        )
        for index, (verdict, severities, reason) in enumerate(cases):
            review.write_text(json.dumps({'verdict': verdict, 'tree_sha': tree,
                                          'findings': [{'sev': sev} for sev in severities]}), encoding='utf-8')
            for platform in PLATFORMS:
                with self.subTest(verdict=verdict, severities=severities, platform=platform):
                    result = self.stop(root, platform, session=f'h3-{index}-{platform}')
                    self.assertEqual(result.blocked, reason is not None, result.reason)
                    if reason:
                        self.assertIn('H3', result.reason)
                        self.assertIn(reason, result.reason)

    def test_block_reasons_carry_reference_and_hard_constraint(self):
        """athena-pd-1 AC3: the rule behind H2 / H3 is visible at the block, with the skill reference to read."""
        root = self.ship_project()
        set_index(root, stage='ship')
        for platform in PLATFORMS:
            with self.subTest(platform=platform, rule='H2'):
                reason = self.stop(root, platform, session=f'h2-{platform}').reason
                self.assertIn('skill pace references/verify.md', reason)
                self.assertIn('one `athena run --covers ACn -- <cmd>`', reason)
        ship = athena('ship', cwd=root)
        self.assertEqual(ship.returncode, 1)
        self.assertIn('skill pace references/verify.md', ship.stderr)
        self.assertEqual(green(root).returncode, 0)
        for platform in PLATFORMS:
            with self.subTest(platform=platform, rule='H3'):
                reason = self.stop(root, platform, session=f'h3-{platform}').reason
                self.assertIn('skill pace references/merge-review.md', reason)
                self.assertIn('no commit and no new untracked file', reason)

    def test_quick_and_hotfix_need_no_review(self):
        for path in ('Quick', 'Hotfix'):
            root = self.ship_project(path)
            set_index(root, stage='ship')
            self.assertEqual(green(root).returncode, 0)
            with self.subTest(path=path):
                self.assertFalse(self.stop(root).blocked, self.stop(root).reason)

    def cross_family_project(self):
        root = self.ship_project()
        set_index(root, stage='ship', flags='{cross_family_review: true}')
        self.assertEqual(athena('run', '--covers', 'AC1', '--', 'node', '--test', check_file(root), cwd=root).returncode, 0)
        tree = json.loads((root / '.ai_state/.runtime/evidence/2026-09-24-s.jsonl').read_text().splitlines()[-1])['tree_sha']

        def review(reviewer, author=None, writer=None):
            data = {'verdict': 'PASS', 'tree_sha': tree, 'reviewer': {'family': reviewer}}
            if author:
                data['author'] = {'families': author}
            (sprint_dir(root) / 'review.json').write_text(json.dumps(data), encoding='utf-8')
            record = sprint_dir(root) / 'external-writer.json'
            if writer:
                record.write_text(json.dumps(writer), encoding='utf-8')
            elif record.exists():
                record.unlink()
        return root, review

    def test_cross_family_review_is_judged_alike_by_stop_and_ship(self):
        root, review = self.cross_family_project()
        cases = (
            (('anthropic', ['anthropic']), 'equals the author'),
            (('Claude', ['anthropic']), 'equals the author'),
            (('openai', None, {'family': 'openai'}), 'equals the author'),
            (('openai', None, {'family': 'xai', 'previous': [{'family': 'openai'}]}), 'equals the author'),
            (('anthropic', ['anthropic'], {'family': 'openai'}), 'equals the author'),
            (('openai', None), 'author family is unknown'),
            (('openai', ['unknown']), 'author family is unknown'),
            (('unknown', ['anthropic']), 'reviewer family is unknown'),
            (('openai', ['anthropic']), None),
            (('anthropic', None, {'family': 'openai'}), None),   # a Claude session may review what Codex wrote
        )
        for index, (args, reason) in enumerate(cases):
            review(*args)
            ship = athena('ship', '--dry-run', cwd=root)
            with self.subTest(args=args, by='ship'):
                self.assertEqual(ship.returncode, 1 if reason else 0, ship.stderr)
                self.assertIn(reason or '', ship.stderr)
            for platform in PLATFORMS:
                with self.subTest(args=args, by=platform):
                    verdict = self.stop(root, platform, session=f'{platform}-{index}')
                    self.assertEqual(verdict.blocked, reason is not None, verdict.reason)
                    self.assertIn(reason or '', verdict.reason)
        review('openai')
        self.assertIn('--author-family', athena('ship', '--dry-run', cwd=root).stderr, 'the block says how to record it')

    def test_same_family_review_is_never_released_by_the_breaker(self):
        root, review = self.cross_family_project()
        review('anthropic', ['anthropic'])
        self.assertEqual([self.stop(root, session='held').blocked for _ in range(5)], [True] * 5)
        (root / 'app.js').write_text('// hotfix after the review\n', encoding='utf-8')
        self.assertEqual([self.stop(root, session='held').blocked for _ in range(5)], [True] * 5)
        set_index(root, flags='{cross_family_review: false}')
        (root / 'app.js').write_text('module.exports = 1;\n', encoding='utf-8')
        self.assertFalse(self.stop(root, session='held').blocked, 'the flag stays opt-in')
        self.assertEqual(athena('ship', '--dry-run', cwd=root).returncode, 0)


class H4Isolation(unittest.TestCase):
    def test_red_zone_writer_needs_isolation(self):
        tmp = tmpdir(self)
        root = project(tmp, path='System', stage='impl', design=GOOD_DESIGN)
        for platform in ('cc', 'cx'):
            with self.subTest(platform=platform):
                one = f'writers-{platform}'
                first = call(platform, 'agent', root, type='generator', task='implement AC1', session=one)
                self.assertTrue(first.hint('H4'), 'one writer overwrites nobody: told, not held')
                verdict = call(platform, 'agent', root, type='generator', task='implement AC2', session=one)
                self.assertTrue(verdict.blocked, 'a second one in the same checkout can')
                self.assertIn('H4', verdict.reason)
                self.assertFalse(call(platform, 'agent', root, type='explorer', task='read').blocked)
                self.assertFalse(call(platform, 'agent', root, type='polish-worker').blocked)
        self.assertFalse(call('cc', 'agent', root, type='generator', isolation='worktree').blocked)
        git(root, 'worktree', 'add', '-q', str(tmp / 'wt-gen'))
        task = f'worktree: {tmp / "wt-gen"}\nimplement AC1'
        for platform in ('cc', 'cx'):
            with self.subTest(platform=platform, declared='worktree'):
                self.assertFalse(call(platform, 'agent', root, type='generator', task=task).blocked)
                bogus = f'worktree: {tmp}/not-a-worktree\nimplement'
                self.assertTrue(call(platform, 'agent', root, type='generator', task=bogus).hint('H4'))
        other = tmp / 'other-repo'
        other.mkdir()
        git(other, 'init', '-q')
        git(other, 'commit', '-q', '--allow-empty', '-m', 'init')
        git(other, 'worktree', 'add', '-q', str(tmp / 'other-wt'))
        for platform in ('cc', 'cx'):
            with self.subTest(platform=platform, declared='cross-repo worktree'):
                cross = f'worktree: {tmp / "other-wt"}\nimplement AC1'
                self.assertFalse(call(platform, 'agent', root, type='generator', task=cross).blocked)
                main_checkout = f'worktree: {other}\nimplement AC1'
                self.assertTrue(call(platform, 'agent', root, type='generator', task=main_checkout).hint('H4'))

    def test_yellow_zone_needs_isolation_only_with_parallel_writers(self):
        root = project(tmpdir(self), path='Feature', stage='impl', design=GOOD_DESIGN)
        self.assertFalse(call('cc', 'agent', root, type='generator').blocked)
        set_index(root, parallel_writers=2)
        self.assertTrue(call('cc', 'agent', root, type='generator').blocked)

    def parallel_with_clean_home(self):
        tmp = tmpdir(self)
        root = project(tmp, path='Feature', stage='impl', design=GOOD_DESIGN)
        set_index(root, parallel_writers=2)
        home = tmp / 'home'
        (home / '.claude' / 'agents').mkdir(parents=True)
        return root, home, {'HOME': str(home)}

    def test_read_only_types_pass_without_definition(self):
        """G-048 AC1: built-in read-only types pass; a plan-mode definition is read-only."""
        root, home, env = self.parallel_with_clean_home()
        for kind in ('Explore', 'architect', 'reviewer', 'Plan'):
            with self.subTest(type=kind):
                self.assertFalse(call('cc', 'agent', root, env=env, type=kind, task='survey the repo').blocked)
        (home / '.claude/agents/scout.md').write_text('---\nname: scout\npermissionMode: plan\n---\nread\n', encoding='utf-8')
        self.assertFalse(call('cc', 'agent', root, env=env, type='scout', task='survey').blocked)

    def test_readonly_marker_line(self):
        """G-048 AC2: a writable type with a `readonly: true` line does not write this repo."""
        root, _, env = self.parallel_with_clean_home()
        task = 'readonly: true\n只读梳理任务（不改任何仓库文件；唯一可写位置 /tmp/athena-scan）'
        for platform in ('cc', 'cx'):
            with self.subTest(platform=platform):
                self.assertFalse(call(platform, 'agent', root, env=env, type='general-purpose', task=task).blocked)
                for bad in ('readonly: false\nsurvey', 'survey, not readonly: true', '只读梳理任务（不改任何仓库文件）',
                            'readonly:\ntrue\nsurvey', 'readonly\n: true', 'readonly: \ntrue'):
                    with self.subTest(task=bad):
                        self.assertTrue(call(platform, 'agent', root, env=env, type='general-purpose', task=bad).blocked)

    def test_readonly_marker_yields_to_repo_write_set(self):
        """G-048 review P1: a write_set inside the repo overrides `readonly: true`."""
        root, _, env = self.parallel_with_clean_home()

        def spawn(write_set):
            body = payload('cc', 'agent', root, type='general-purpose', task='readonly: true\nsurvey')
            body['tool_input']['write_set'] = write_set
            proc = subprocess.run(['node', str(GATE / 'hook.cjs'), 'PreToolUse', '--platform', 'cc'], input=json.dumps(body),
                                  text=True, capture_output=True, env={**ENV, **env})
            return proc.returncode

        self.assertEqual(spawn([str(root / 'app.js')]), 2, 'repo write_set blocks despite the marker')
        self.assertEqual(spawn(['/tmp/athena-scan/notes.md']), 0, 'outside-repo write_set passes')

    def test_main_checkout_writer_still_blocked(self):
        """G-048 AC3: unmarked writers without isolation keep the old verdict."""
        root, _, env = self.parallel_with_clean_home()
        for kind in ('generator', 'general-purpose'):
            with self.subTest(type=kind):
                verdict = call('cc', 'agent', root, env=env, type=kind, task='implement AC1 in app.js')
                self.assertTrue(verdict.blocked)
                self.assertIn('parallel_writers=2', verdict.reason)
                self.assertIn('readonly: true', verdict.reason)

    def test_exemption_with_expiry(self):
        from datetime import datetime, timedelta, timezone
        root = project(tmpdir(self), path='Refactor', stage='impl', design=GOOD_DESIGN)
        set_index(root, parallel_writers=2)
        soon = (datetime.now(timezone.utc).date() + timedelta(days=3)).isoformat()
        past = (datetime.now(timezone.utc).date() - timedelta(days=1)).isoformat()
        far = (datetime.now(timezone.utc).date() + timedelta(days=40)).isoformat()
        for until, expected in ((soon, False), (past, True), (far, True)):
            set_index(root, exemptions=f'[{{key: h4_worktree, until: "{until}", reason: "target is ~/.claude"}}]')
            with self.subTest(until=until):
                self.assertEqual(call('cc', 'agent', root, type='generator').blocked, expected)
        set_index(root, exemptions=f'[{{key: h4_worktree, until: "{soon}"}}]')
        self.assertTrue(call('cc', 'agent', root, type='generator').blocked, 'an exemption without reason is void')


class FailClosed(unittest.TestCase):
    """Hard-rule exceptions block; advisory exceptions allow with a warning."""

    DRIVER = r"""
const Module = require('module');
const path = require('path');
const [gate, target, cwd, event, tool] = process.argv.slice(1);
const original = Module._load;
Module._load = function (request, parent, isMain) {
  const resolved = Module._resolveFilename(request, parent, isMain);
  if (resolved === path.join(gate, target)) {
    const real = original.apply(this, arguments);
    return new Proxy(real, { get: (o, k) => (typeof o[k] === 'function' ? () => { throw new Error('boom'); } : o[k]) });
  }
  return original.apply(this, arguments);
};
const core = require(path.join(gate, 'core.cjs'));
const ev = { platform: 'cc', event, tool, cwd, paths: [path.join(cwd, 'app.js')], command: 'ls', session_id: 'x' };
process.stdout.write(JSON.stringify(core.handle(ev)));
"""

    def run_with_broken(self, target, cwd, event, tool=''):
        proc = subprocess.run(['node', '-e', self.DRIVER, str(GATE), target, str(cwd), event, tool],
                              text=True, capture_output=True, env=ENV)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return json.loads(proc.stdout)

    def test_hard_rule_crash_blocks(self):
        root = project(tmpdir(self), path='Feature', stage='impl', design=GOOD_DESIGN)
        self.assertEqual(self.run_with_broken('rules/h1-design.cjs', root, 'pre_tool', 'write')['decision'], 'allow', 'a hint never breaks a write')
        for target, tool in (('rules/h5-shell.cjs', 'bash'),):
            with self.subTest(target=target):
                result = self.run_with_broken(target, root, 'pre_tool', tool)
                self.assertEqual(result['decision'], 'block')
                self.assertIn('internal fail-closed', result['reason'])
        set_index(root, stage='ship')
        result = self.run_with_broken('rules/h2-evidence.cjs', root, 'stop')
        self.assertEqual(result['decision'], 'block')

    def test_advisory_crash_allows_with_warning(self):
        root = project(tmpdir(self), path='Feature', stage='ship', design=GOOD_DESIGN)
        green(root)
        tree = json.loads((root / '.ai_state/.runtime/evidence/2026-09-24-s.jsonl').read_text().splitlines()[-1])['tree_sha']
        (sprint_dir(root) / 'review.json').write_text(json.dumps({'verdict': 'PASS', 'tree_sha': tree}))
        (sprint_dir(root) / 'log.md').write_text('- 残留问题 记 issues\n', encoding='utf-8')  # makes A4 consult issues.md
        result = self.run_with_broken('lib/issues.cjs', root, 'stop')
        self.assertEqual(result['decision'], 'allow')
        self.assertTrue(any('internal error' in w['message'] for w in result['warnings']), result)

    def test_unreadable_payload_blocks_pre_tool_only(self):
        for event, code in (('PreToolUse', 2), ('Stop', 0), ('SessionStart', 0)):
            proc = subprocess.run(['node', str(GATE / 'hook.cjs'), event, '--platform', 'cc'], input='{not json',
                                  text=True, capture_output=True, env=ENV)
            with self.subTest(event=event):
                self.assertEqual(proc.returncode, code, proc.stderr)


if __name__ == '__main__':
    unittest.main()
