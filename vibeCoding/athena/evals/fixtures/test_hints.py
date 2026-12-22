"""10.10: hints — each reason once per session, inside a byte budget, and only where history said they are right."""
import json
import os
import time
import unittest

from gate_harness import ENV, GOOD_DESIGN, PLATFORMS, athena, call, git, project, set_index, sprint_dir, tmpdir
from test_gate_regressions import raw_hook

LEDGER = '# 刀单\n\n| 刀 | 内容 | 状态 | 指针 |\n|---|---|---|---|\n| KB-1 | 移动文件 | 进行中 | — |\n| KB-2 | 新建文件夹 | 待做 | — |\n'


class Budget(unittest.TestCase):
    def test_once_per_session_and_per_sub_agent(self):
        root = project(tmpdir(self), path='', stage='')
        told = lambda **kw: 'R18' in call('cc', 'bash', root, command='npx vitest run', **kw).raw.stderr
        self.assertEqual([told(session='a'), told(session='a'), told(session='b')], [True, False, True])
        body = {'hook_event_name': 'PreToolUse', 'tool_name': 'Bash', 'cwd': str(root), 'session_id': 'a', 'agent_id': 'w1', 'tool_input': {'command': 'npx vitest run'}}
        self.assertIn('R18', raw_hook('cc', 'PreToolUse', body).stderr, 'a sub-agent has not read what the main session was told')
        self.assertNotIn('R18', raw_hook('cc', 'PreToolUse', body).stderr)

    def test_all_hints_of_a_session_stay_under_the_cap(self):
        root = project(tmpdir(self), path='System', stage='impl')
        (root / '.ai_state/SPRINTS.md').write_text(LEDGER, encoding='utf-8')
        total = 0
        for intent, kw in (('prompt', {}), ('prompt', {}), ('bash', {'command': 'npx vitest run'}), ('bash', {'command': "cat > f <<'E'\nE"}),
                           ('write', {'file': root / 'app.js'}), ('agent', {'type': 'generator'}), ('agent', {'type': 'general-purpose', 'isolation': 'worktree'})) * 3:
            total += len(call('cc', intent, root, session='s', **kw).context.encode())
        self.assertGreater(total, 600, 'they are given')
        self.assertLessEqual(total, 1500)


class Dispatch(unittest.TestCase):
    def spawn(self, root, home, session, **tool_input):
        body = {'hook_event_name': 'PreToolUse', 'tool_name': 'Agent', 'cwd': str(root), 'session_id': session, 'tool_input': {'prompt': 'x', **tool_input}}
        run = raw_hook('cc', 'PreToolUse', body, {'HOME': str(home)})
        self.assertEqual(run.returncode, 0, run.stderr)
        return run.stderr

    def test_model_and_effort_are_asked_for(self):
        base = tmpdir(self)
        root, home = project(base, path='', stage=''), base / 'home'
        (home / '.claude/agents').mkdir(parents=True)
        (home / '.claude/agents/reviewer.md').write_text('---\nname: reviewer\ntools: Read\neffort: high\n---\n')
        self.assertIn('没写 model、effort', self.spawn(root, home, '1', subagent_type='general-purpose'))
        self.assertIn('没写 model，', self.spawn(root, home, '2', subagent_type='reviewer'), 'its definition already states the effort')
        for i, quiet in enumerate(({'subagent_type': 'general-purpose', 'model': 'opus', 'effort': 'medium'}, {'subagent_type': 'reviewer', 'model': 'opus'},
                                   {'subagent_type': 'web-fetch'}, {'subagent_type': 'fork'}, {'subagent_type': 'codex:codex-rescue'})):
            with self.subTest(quiet=quiet):
                self.assertNotIn('dispatch', self.spawn(root, home, f'q{i}', **quiet))


class NewAsk(unittest.TestCase):
    def test_second_prompt_says_how_to_take_it_in_once(self):
        root = project(tmpdir(self), path='', stage='')
        prompts = lambda platform, s: [call(platform, 'prompt', root, session=s).context for _ in range(4)]
        self.assertEqual(prompts('cc', 'x'), [''] * 4, 'no ledger, nothing to say')
        (root / '.ai_state/SPRINTS.md').write_text(LEDGER, encoding='utf-8')
        for platform in PLATFORMS:
            with self.subTest(platform=platform):
                got = prompts(platform, f's-{platform}')
                self.assertEqual(['刀单记一行' in c for c in got], [False, True, False, False])


class AfterCompaction(unittest.TestCase):
    def test_what_was_in_progress_and_a_warning_when_nothing_was_written(self):
        root = project(tmpdir(self), path='Feature', stage='impl', design=GOOD_DESIGN)
        ledger = root / '.ai_state/SPRINTS.md'
        ledger.write_text(LEDGER, encoding='utf-8')
        body = lambda platform: {'cwd': str(root), 'session_id': 's', 'hook_event_name': 'SessionStart', 'source': 'compact'}
        for platform in ('cc', 'cx'):
            with self.subTest(platform=platform):
                out = raw_hook(platform, 'SessionStart', body(platform)).stdout
                self.assertIn('在做：KB-1', out)
                self.assertIn('下一个：KB-2', out)
                self.assertNotIn('一个多小时没更新', out)
        old = time.time() - 7200
        for f in [ledger, *(root / '.ai_state').glob('HANDOFF.md'), *sprint_dir(root).glob('log.md')]:
            os.utime(f, (old, old))
        self.assertIn('一个多小时没更新', raw_hook('cc', 'SessionStart', body('cc')).stdout)
        self.assertNotIn('在做：', call('cc', 'session', root).context, 'a normal start reads status --brief instead')

    def test_codex_hears_it_at_session_start(self):
        """PostCompact output is ignored by Codex (developers.openai.com/codex/hooks); SessionStart with source=compact is not."""
        from gate_harness import ATHENA
        for f in ('adapters/cx/package/hooks.json', 'adapters/cx-plugin/top/hooks/hooks.json'):
            hooks = json.loads((ATHENA / f).read_text())['hooks']
            self.assertNotIn('PostCompact', hooks)
            self.assertIn('compact', hooks['SessionStart'][0]['matcher'].split('|'))


class WriterLimit(unittest.TestCase):
    def test_the_user_can_raise_it_for_a_while(self):
        root = project(tmpdir(self), path='Feature', stage='impl', design=GOOD_DESIGN)
        git(root, 'worktree', 'add', '-q', str(root.parent / 'wt'))
        task = f'worktree: {root.parent / "wt"}\nimplement'
        spawn = lambda: call('cc', 'agent', root, type='generator', task=task)
        set_index(root, parallel_writers=4)
        self.assertIn('athena writer limit', spawn().reason)
        for bad in ('0', '9', 'x'):
            self.assertEqual(athena('writer', 'limit', bad, cwd=root).returncode, 2)
        self.assertEqual(athena('writer', 'limit', '5', cwd=root).returncode, 0)
        self.assertFalse(spawn().blocked)
        set_index(root, parallel_writers=5)
        self.assertTrue(spawn().blocked)
        self.assertEqual(athena('writer', 'limit', '5', '--until', '2020-01-01', cwd=root).returncode, 0)
        set_index(root, parallel_writers=4)
        self.assertTrue(spawn().blocked, 'an expired change is back to 4')


if __name__ == '__main__':
    unittest.main()
