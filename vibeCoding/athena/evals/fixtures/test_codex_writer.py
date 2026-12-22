"""Run the shipped writer recipe with an offline Codex stand-in and a real git history."""
import os
import subprocess
import unittest

from gate_harness import ATHENA, ENV, git, tmpdir

SKILL = ATHENA / 'core/package/skills/codex-exec'


class CodexWriter(unittest.TestCase):
    def setUp(self):
        root = tmpdir(self)
        self.wt = root / 'writer worktree'
        self.wt.mkdir()
        gitdir = root / 'writer.gitdir'
        git(self.wt, 'init', '-q', '--separate-git-dir', str(gitdir))
        git(self.wt, 'commit', '-qm', 'base', '--allow-empty')
        self.brief = root / 'writer brief.md'
        self.out = root / 'reply'
        cli = root / 'codex'
        cli.write_text("""#!/bin/sh
while [ "$#" -gt 1 ]; do
    case "$1" in
        -C) cd "$2" || exit 1; shift ;;
        --output-last-message) reply=$2; shift ;;
    esac
    shift
done
printf '%s\n' "$1" > "$reply"
test "$ATHENA_QUIET" = 1 || exit 1
git commit -qm first --allow-empty
echo pending > pending.txt
exit 7
""")
        cli.chmod(0o755)
        self.env = dict(ENV, wt=str(self.wt), gitdir=str(gitdir), brief=str(self.brief), out=str(self.out),
                        PATH=f"{root}:{os.environ['PATH']}", skill=str(SKILL))

    def launch(self, body):
        self.brief.write_text(body)
        recipe = (SKILL / 'SKILL.md').read_text().split('```sh\n', 1)[1].split('```', 1)[0]
        recipe = recipe.split(' [-c ', 1)[0]  # omit the documented optional arguments
        return subprocess.run(['sh', '-c', recipe], cwd=self.wt, env=self.env, text=True, capture_output=True)

    def test_ac2_invalid_brief_stops_before_launch(self):
        for body in ('# 缺项样例\n迁移号：取当前最大 +1', '## 验证\n## 回报\n`npm test`',
                     '## 验证\n**不要跑 check:full**。', '验证：bun run check:full',
                     '## 验证\n待定', '## 验证\n`npm test`\nbun run check:full',
                     '## 验证\n`bun run check:slice`；`bun run check:full`'):
            with self.subTest(body=body):
                self.out.unlink(missing_ok=True)
                result = self.launch(body)
                self.assertFalse(self.out.exists())
                self.assertEqual(result.returncode, 1)
                self.assertIn('验证', result.stderr)

    def test_ac2_scoped_verification_needs_no_project_specific_script(self):
        for text in ('## 验证\n`npm test`；**不要跑 links 的 check:full**。',
                     '验证：python3 -m unittest test_build', '## 验证\n按本仓 README 找测试命令并实跑。'):
            with self.subTest(text=text):
                run = subprocess.run(['node', str(SKILL / 'scripts/brief-lint.mjs')], input=text,
                                     text=True, capture_output=True)
                self.assertEqual(run.returncode, 0, run.stderr)

    def test_ac2_partial_success_retains_evidence_and_exit(self):
        brief = '## 8 验证命令\n本刀测试；`bun run check:slice`；**不要跑 check:full**。'
        base = git(self.wt, 'rev-parse', 'HEAD').stdout.strip()
        result = self.launch(brief)
        self.assertEqual(result.returncode, 7, result.stderr)
        self.assertIn(brief, self.out.read_text())
        self.assertIn(base, self.out.read_text())
        self.assertIn('不跑全量', self.out.read_text())
        self.assertIn(git(self.wt, 'rev-parse', '--short', 'HEAD').stdout.strip(), result.stdout)
        self.assertIn('?? pending.txt', result.stdout)
