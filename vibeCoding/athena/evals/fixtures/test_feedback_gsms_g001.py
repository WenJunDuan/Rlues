"""G-001 (Government Service Management System): lint / style / format / structure checks and an
aggregate `npm run verify` were kind=lint/other, provable=false, so a quality-gate AC could never be
covered. Lint now proves an AC; `npm run <script>` with no recognised name is judged by its
package.json body; a lint-only Feature sprint still fails the H2 minimum.
"""
import json
from pathlib import Path
import subprocess
import unittest

from gate_harness import ENV, GATE, GOOD_DESIGN, athena, call, check_file, git, project, set_index, tmpdir

SPRINT = '2026-09-24-s'


def records(root):
    path = Path(root) / '.ai_state/.runtime/evidence' / f'{SPRINT}.jsonl'
    return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


def checks_project(testcase, path='Feature', stage='impl'):
    base = tmpdir(testcase)
    test = check_file(base / 'proj')
    scripts = {
        'lint': 'node -e 0', 'lint:style': 'node -e 0', 'lint:structure': 'node -e 0', 'format:check': 'node -e 0',
        'verify': f'npm run lint && npm run lint:style && npm run format:check && node --test {test}',
        'loose': 'npm run lint; node -e 0', 'swallow': 'npm run lint || true', 'hello': 'node -e 0',
        'outer': 'npm run verify',
    }
    root = project(base, path=path, stage=stage, design=GOOD_DESIGN, commit=False)
    (root / 'package.json').write_text(json.dumps({'name': 'p', 'private': True, 'scripts': scripts}), encoding='utf-8')
    git(root, 'add', '-A')
    git(root, 'commit', '-qm', 'base')
    return root


def run(root, *cmd, covers='AC1'):
    proc = athena('run', '--covers', covers, '--', *cmd, cwd=root)
    return proc, records(root)[-1]


class LintProves(unittest.TestCase):
    def test_lint_family_records_provable_and_covers(self):
        root = checks_project(self)
        for cmd in (('npm', 'run', 'lint'), ('npm', 'run', 'lint:style'), ('npm', 'run', 'lint:structure'),
                    ('npm', 'run', 'format:check'), ('npm run lint && npm run format:check',)):
            with self.subTest(cmd=cmd):
                proc, row = run(root, *cmd)
                self.assertEqual(proc.returncode, 0, proc.stderr)
                self.assertEqual((row['kind'], row['provable']), ('lint', True), proc.stderr)
        data = json.loads(athena('status', '--json', cwd=root).stdout)
        self.assertEqual({ac['id']: ac['state'] for ac in data['acs']}, {'AC1': 'covered'})

    def test_classify_recognises_style_and_format_tools(self):
        code = ("const e=require(process.argv[1]);for(const c of ['stylelint \"src/**/*.css\"','npx stylelint x',"
                "'prettier --check .','npm run format:check','pnpm run fmt:check','biome check .','npx biome ci'])"
                "console.log(e.classify(c))")
        out = subprocess.run(['node', '-e', code, str(GATE / 'lib/evidence.cjs')], capture_output=True, text=True, env=ENV)
        self.assertEqual(out.stdout.split(), ['lint'] * 7, out.stderr)

    def test_unprovable_lint_forms_stay_unprovable(self):
        root = checks_project(self)
        proc, row = run(root, 'npm run lint || true')
        self.assertFalse(row['provable'], proc.stderr)


class ScriptBody(unittest.TestCase):
    def test_verify_chain_is_provable(self):
        root = checks_project(self)
        for cmd in (('npm', 'run', 'verify'), ('npm run verify',), ('npm', 'run', 'outer')):
            with self.subTest(cmd=cmd):
                proc, row = run(root, *cmd)
                self.assertEqual(proc.returncode, 0, proc.stderr)
                self.assertTrue(row['provable'], proc.stderr)
                self.assertIn(row['kind'], ('lint', 'test'))

    def test_body_that_can_hide_a_failure_is_unprovable(self):
        root = checks_project(self)
        for name in ('loose', 'swallow'):
            with self.subTest(script=name):
                proc, row = run(root, 'npm', 'run', name)
                self.assertFalse(row['provable'], proc.stderr)

    def test_body_without_a_check_stays_other(self):
        root = checks_project(self)
        proc, row = run(root, 'npm', 'run', 'hello')
        self.assertEqual((row['kind'], row['provable']), ('other', False), proc.stderr)

    def test_extra_arguments_are_not_resolved(self):
        root = checks_project(self)
        proc, row = run(root, 'npm', 'run', 'hello', '--', '--fix')
        self.assertEqual(row['kind'], 'other', proc.stderr)


class H2Minimum(unittest.TestCase):
    def test_lint_only_feature_sprint_is_refused(self):
        root = checks_project(self)
        set_index(root, stage='ship')
        run(root, 'npm', 'run', 'lint')
        verdict = call('cc', 'stop', root, session='s-1')
        self.assertTrue(verdict.blocked)
        self.assertIn('H2', verdict.reason)
        self.assertIn('lint', verdict.reason)

    def test_lint_only_hotfix_passes_h2(self):
        root = checks_project(self, path='Hotfix')
        set_index(root, stage='ship')
        run(root, 'npm', 'run', 'lint')
        verdict = call('cc', 'stop', root, session='s-1')
        self.assertFalse(verdict.blocked, verdict.reason)


if __name__ == '__main__':
    unittest.main()
