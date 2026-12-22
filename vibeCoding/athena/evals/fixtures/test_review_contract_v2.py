"""Review contract v2 + baseline metrics + AC shape (K0/K1/K2, sprint athena-review-contract-v2 AC1–AC7)."""
import json
import re
import subprocess
import unittest

from gate_harness import git, ATHENA, GATE, athena, call, check_file, tmpdir
from test_review_cli import accept, ready
from test_state_cli import ok, v2project

CONTRACT_V2 = """只读。输入是 packet（AC、本刀 diff、证据）。只回答：每条 AC 是否被 diff 与证据满足。
- P0：安全红线、不可逆数据损失、核心路径失效。可在 AC 之外，须给可复现输入。
- P1：某条 AC 未满足或被违反。写明 AC 编号与失败输入；没有 AC 编号的发现不能是 P1。
- P2：与某条 AC 相关、有复现、可延期的缺陷。记债，不阻塞。
- P3：其余一切（AC 之外的缺陷、测试缺口、风格）。P2 + P3 合计最多 3 条。
- 不报：base 上已存在的问题、库的默认行为、design 里记为接受的风险。
结论：有 P0/P1 → REWORK；最高 P2 → CONCERNS（直接收，记债）；否则 PASS。
复核轮（packet 带「上轮发现」）：只判上轮每条 P0/P1 是 fixed 还是 not-fixed；修复 diff 新破坏某条 AC 可报 P1，其余新发现记 P3。复核只有一轮，仍 not-fixed 交还用户。
一次报全：先把每条 AC 都判完再下结论；P0 / P1 不限条数，同一缺陷的其他位置一并列出，不留到复核轮。
预算：只读 diff 文件及其直接依赖；不跑全量。"""

REWORK_OUT = '- [P1] app.js:1 — AC1: add(1,1) returns 1\n- [P2] app.js:1 — AC1 edge case\nVERDICT: REWORK\n'
SPRINT = '.ai_state/sprints/s-x'


def prepared(testcase, root, *extra):
    out = ok(testcase, athena('review', 'prepare', *extra, cwd=root)).stdout
    run = re.search(r'^run (\S+)', out, re.M).group(1)
    return run, (root / f'.ai_state/.runtime/review/{run}/packet.md').read_text(encoding='utf-8')


def fix_source(testcase, root, body='module.exports = 2; // fixed\n'):
    (root / 'app.js').write_text(body, encoding='utf-8')
    ok(testcase, athena('run', '--covers', 'AC1', '--', 'node', '--test', check_file(root), cwd=root))


class P1NeedsAc(unittest.TestCase):
    """AC1: a P1 finding line without an `AC<n>` reference is refused."""

    def test_p1_without_ac_reference_is_refused(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        prepared(self, root)
        result = accept(root, '- [P1] app.js:1 — returns wrong value\nVERDICT: REWORK\n')
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertIn('P1 finding without an AC reference', result.stderr)
        self.assertIn('downgrade to P2/P3', result.stderr)
        self.assertFalse((root / SPRINT / 'review.json').exists())
        self.assertFalse((root / '.ai_state/findings.jsonl').exists())

    def test_p1_with_ac_reference_in_text_or_location_is_accepted(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        for output in (REWORK_OUT, '- [P1] design:AC1 — add(1,1) returns 1\nVERDICT: REWORK\n'):
            with self.subTest(output=output):
                prepared(self, root)
                result = accept(root, output)
                self.assertEqual(result.returncode, 3, result.stderr)


class AffectedTests(unittest.TestCase):
    """D-2241 / D-2263: old tests that import a changed file are named until some evidence runs them."""

    HEADING = 'Existing tests that import changed files'

    def test_uncovered_importers_are_listed_and_disappear_once_run(self):
        root = v2project(tmpdir(self))
        (root / 'tests').mkdir()
        (root / 'tests/app.test.js').write_text("require('node:test')('a', () => require('../app.js'));\n", encoding='utf-8')
        (root / 'tests/other.test.js').write_text("// app is only mentioned here\nrequire('node:test')('b', () => {});\n", encoding='utf-8')
        (root / 'tests/deep.test.js').write_text("jest.mock('../lib/app'); // another module of the same name\n", encoding='utf-8')
        git(root, 'add', '-A')
        git(root, 'commit', '-qm', 'tests')
        ready(self, root)
        out = ok(self, athena('review', 'prepare', cwd=root))
        self.assertIn('tests/app.test.js', out.stderr)
        self.assertNotIn('other.test.js', out.stderr)
        self.assertNotIn('deep.test.js', out.stderr)
        _, packet = prepared(self, root)
        self.assertIn(self.HEADING, packet)
        ok(self, athena('run', '--covers', 'AC1', '--', 'node', '--test', '--test-name-pattern=a', 'tests/app.test.js', cwd=root))
        self.assertIn('tests/app.test.js', ok(self, athena('review', 'prepare', cwd=root)).stderr, 'a filtered run is not the whole file')
        ok(self, athena('run', '--covers', 'AC1', '--', 'node', '--test', 'tests/app.test.js', cwd=root))
        out = ok(self, athena('review', 'prepare', cwd=root))
        self.assertNotIn('app.test.js', out.stderr)
        self.assertNotIn(self.HEADING, prepared(self, root)[1])


class AffectedCoverage(unittest.TestCase):
    """Which commands prove an old test ran: anything narrowed by a filter does not."""

    def covered(self, cases):
        driver = ("const a=require(process.argv[1]);const c=JSON.parse(require('fs').readFileSync(0,'utf8'));"
                  "process.stdout.write(JSON.stringify(c.map(([cmd,test])=>a.covers(cmd,test))));")
        run = subprocess.run(['node', '-e', driver, str(GATE / 'cli/lib/affected-tests.cjs')], input=json.dumps(cases), text=True, capture_output=True, check=True)
        return json.loads(run.stdout)

    def test_filtered_runs_do_not_cover(self):
        js, py = 'tests/app.test.js', 'evals/test_app.py'
        cases = [
            ('pytest -k smoke', py), ('pytest -ksmoke', py), ('pytest -qk smoke evals', py), ('python -m pytest -m fast', py), ('pytest --lf', py),
            ('pytest evals/test_app.py -k smoke', py), ('pytest evals/test_app.py::test_one', py), ('pytest --deselect evals/test_app.py::test_x', py),
            ('pytest --ignore=evals/test_app.py', py), ('python -m unittest -k smoke', py), ("python -m unittest discover -s evals -p 'test_z*.py'", py),
            ('python -m unittest test_app.Case.test_one', py), ('PYTEST_ADDOPTS="-k smoke" pytest', py),
            ('vitest run -t login', js), ('npx vitest run tests/app.test.js -t login', js), ('vitest run --testNamePattern=login', js),
            ('npx vitest run tests/app.test.js:12', js), ('vitest run --shard=1/2', js), ('vitest --changed main', js), ('vitest run --project web', js),
            ('vitest run panel', js), ('npm test -- -t login', js), ('jest -t login', js), ('jest --testPathPattern=login', js), ('jest -o', js),
            ('bun test -t login', js), ('node --test --test-name-pattern=login tests/app.test.js', js), ('node --test --test-name-pattern login', js),
            ('node --test-skip-pattern=slow --test tests/', js), ('node --test --test-only tests/app.test.js', js), ('node --test tests/other.test.js', js),
            ('mocha test --grep login', js), ('npm test -- -t a && node --test tests/other.test.js', js),
        ]
        for case, got in zip(cases, self.covered(cases)):
            with self.subTest(case=case):
                self.assertFalse(got)

    def test_unfiltered_runs_still_cover(self):
        js, py = 'tests/app.test.js', 'evals/test_app.py'
        cases = [
            ('pytest', py), ('pytest -q -x', py), ('python -m pytest', py), ('pytest evals', py), ('pytest evals/test_app.py -q > /tmp/k.log', py),
            ('python3 -m unittest discover -s evals', py), ('python3 -m unittest discover -s evals -t .', py), ('python -m unittest test_app -v', py),
            ("python -m unittest discover -s evals -p 'test*.py'", py), ('python -m unittest discover -s evals -p test_app.py', py),
            ('npm test', js), ('npm run test', js), ('npm test --workspace web', js), ('npx vitest run', js), ('vitest run --maxWorkers 2', js),
            ('vitest run --project web tests/app.test.js', js), ('npx vitest run tests --maxWorkers=2', js), ('bun run test', js),
            ('node --test', js), ('node --test ./tests/app.test.js', js), ('node --test --test-concurrency=2 tests/', js),
            ('npm test -- -t a && npm test', js), ('CI=1 npm test 2>&1 | tail -5', js),
        ]
        for case, got in zip(cases, self.covered(cases)):
            with self.subTest(case=case):
                self.assertTrue(got)


class ReworkNeedsBlocker(unittest.TestCase):
    """AC2: VERDICT REWORK without a P0/P1 finding is refused with a hint to use CONCERNS."""

    def test_rework_without_blocker_is_refused(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        prepared(self, root)
        for output in ('VERDICT: REWORK\n', '- [P2] app.js:1 — AC1 edge case\nVERDICT: REWORK\n',
                       '- [P3] app.js:1 — naming\nVERDICT: REWORK\n'):
            with self.subTest(output=output):
                result = accept(root, output)
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertIn('VERDICT: REWORK requires a P0/P1 finding', result.stderr)
                self.assertIn('CONCERNS', result.stderr)
                self.assertFalse((root / SPRINT / 'review.json').exists())

    def test_rework_with_p0_is_accepted(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        prepared(self, root)
        self.assertEqual(accept(root, '- [P0] app.js:1 — deletes user data\nVERDICT: REWORK\n').returncode, 3)


class DeferredFindingLimit(unittest.TestCase):
    def test_accept_requires_merging_four_p2_p3_and_stores_three(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        prepared(self, root)
        blocker = '- [P1] app.js:1 — AC1 returns the wrong value\n'
        debt = ('- [P2] app.js:2 — AC1 edge case\n'
                '- [P3] app.js:3 — naming\n'
                '- [P3] app.js:4 — test gap\n')
        output = blocker + debt + '- [P2] app.js:5 — another AC1 edge case\nVERDICT: REWORK\n'
        refused = accept(root, output)
        self.assertEqual(refused.returncode, 2, refused.stderr)
        self.assertIn('merge', refused.stderr.lower())
        self.assertIn('P2/P3', refused.stderr)
        self.assertFalse((root / SPRINT / 'review.json').exists())
        self.assertFalse((root / '.ai_state/findings.jsonl').exists())

        accepted = accept(root, blocker + debt + 'VERDICT: REWORK\n')
        self.assertEqual(accepted.returncode, 3, accepted.stderr)
        review = json.loads((root / SPRINT / 'review.json').read_text())
        self.assertEqual([f['sev'] for f in review['findings']], ['P1', 'P2', 'P3', 'P3'])


class Recheck(unittest.TestCase):
    """AC3: `prepare --recheck <run>` carries the previous P0/P1 lines and the diff since its tree."""

    def test_recheck_packet_has_previous_findings_and_incremental_diff(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        first, _ = prepared(self, root)
        self.assertEqual(accept(root, REWORK_OUT).returncode, 3)
        old_tree = json.loads((root / SPRINT / 'review.json').read_text())['tree_sha']
        fix_source(self, root)
        (root / 'extra.js').write_text('x\n', encoding='utf-8')
        _, packet = prepared(self, root, '--recheck', first)
        previous = packet.split('## 上轮发现')[1].split('\n## ')[0]
        self.assertIn(f'run {first}', previous)
        self.assertIn('- [P1] app.js:1 — AC1: add(1,1) returns 1', previous)
        self.assertNotIn('[P2]', previous)
        self.assertIn('fixed', previous)
        self.assertIn('not-fixed', previous)
        delta = packet.split('## 上轮 tree 以来的增量 diff')[1].split('\n## ')[0]
        self.assertIn(old_tree, delta)
        self.assertEqual(sorted(re.findall(r'^- ([A-Z]\t.+)$', delta, re.M)), ['A\textra.js', 'M\tapp.js'])

    def test_recheck_needs_an_accepted_run(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        run, _ = prepared(self, root)
        for target in (run, 'deadbeef-0000'):
            with self.subTest(target=target):
                result = athena('review', 'prepare', '--recheck', target, cwd=root)
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertIn('--recheck', result.stderr)


class RoundLimit(unittest.TestCase):
    """AC4: a third review round of one sprint needs --user-approved."""

    def test_third_round_is_refused_without_user_approval(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        first, _ = prepared(self, root)
        self.assertEqual(accept(root, REWORK_OUT).returncode, 3)
        fix_source(self, root)
        prepared(self, root, '--recheck', first)
        prepared(self, root)  # re-preparing before an accept is not a new round
        self.assertEqual(accept(root, '- [P1] app.js:1 — AC1 still wrong\nVERDICT: REWORK\n').returncode, 3)
        refused = athena('review', 'prepare', cwd=root)
        self.assertEqual(refused.returncode, 2, refused.stderr)
        self.assertIn('2 review rounds', refused.stderr)
        self.assertIn('--user-approved', refused.stderr)
        self.assertIn('user', refused.stderr)
        prepared(self, root, '--user-approved')
        self.assertIn('user-approved', (root / SPRINT / 'log.md').read_text(encoding='utf-8'))


class ContractText(unittest.TestCase):
    """AC5: the packet carries contract v2 verbatim."""

    def test_packet_carries_contract_v2(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        _, packet = prepared(self, root)
        self.assertIn(CONTRACT_V2, packet)
        self.assertNotIn('over-engineering', packet)
        self.assertIn('VERDICT: PASS|CONCERNS|REWORK|FAIL', packet)


class Metrics(unittest.TestCase):
    """AC6: `accept --tokens N` is booked; `status --metrics` sums rounds, tokens and wall clock."""

    def test_tokens_are_logged_and_summed_per_sprint(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        first, _ = prepared(self, root)
        self.assertEqual(accept(root, REWORK_OUT, '--tokens', '1200').returncode, 3)
        log = (root / SPRINT / 'log.md').read_text(encoding='utf-8')
        self.assertRegex(log, rf'review {first[:8]}: REWORK \(2 findings, tokens 1200\)')
        rows = [json.loads(line) for line in (root / '.ai_state/metrics.jsonl').read_text().splitlines()]
        self.assertEqual([(r['sprint'], r['run'], r['verdict'], r['tokens']) for r in rows], [('s-x', first, 'REWORK', 1200)])
        fix_source(self, root)
        prepared(self, root, '--recheck', first)
        ok(self, accept(root, 'VERDICT: PASS\n', '--tokens', '800'))
        ok(self, athena('ship', cwd=root))
        out = ok(self, athena('status', '--metrics', cwd=root)).stdout
        line = next(l for l in out.splitlines() if l.startswith('s-x'))
        self.assertRegex(line, r'^s-x\s+rounds 2\s+tokens 2000\s+wall \d+m$')

    def test_rolling_two_sessions_p90_and_recheck_share(self):
        """E-工具链-21: sessions split at a ≥4 h gap; the last two give rounds p90 and recheck share."""
        root = v2project(tmpdir(self))
        rows = [('a', 'r1', '2026-12-01T01:00:00Z'), ('a', 'r2', '2026-12-01T02:00:00Z'), ('a', 'r3', '2026-12-01T03:00:00Z'),
                ('b', 'r4', '2026-12-01T13:00:00Z'), ('c', 'r5', '2026-12-01T14:00:00Z'), ('c', 'r6', '2026-12-01T15:00:00Z'),
                ('c', 'r6', '2026-12-01T15:01:00Z'), ('d', 'r7', '2026-12-01T20:00:00Z'), ('e', 'r8', '2026-12-01T21:00:00Z')]
        (root / '.ai_state/metrics.jsonl').write_text(''.join(
            json.dumps({'sprint': sp, 'run': run, 'verdict': 'PASS', 'findings': 0, 'tokens': None, 'at': at}) + '\n'
            for sp, run, at in rows) + 'not json\n', encoding='utf-8')
        out = ok(self, athena('status', '--metrics', cwd=root)).stdout
        self.assertIn('rolling 2 sessions since 2026-12-01T13:00:00Z: 4 sprints, review rounds p90 2, '
                      'recheck 25% (1/4 sprints with ≥2 rounds)', out)

    def test_tokens_must_be_a_count(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        prepared(self, root)
        result = accept(root, 'VERDICT: PASS\n', '--tokens', 'lots')
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertIn('--tokens', result.stderr)


class AcShape(unittest.TestCase):
    """AC7: H1 warns (never blocks) on command-only ACs and on two ACs with the same command."""

    def design(self, root, lines):
        ok(self, athena('sprint', 'start', 'r/x', '--slug', 's-x', cwd=root))
        design = root / SPRINT / 'design.md'
        design.write_text(design.read_text(encoding='utf-8') + '\n' + lines, encoding='utf-8')
        ok(self, athena('sprint', 'stage', 'impl', cwd=root))

    def test_command_only_and_duplicate_commands_warn(self):
        root = v2project(tmpdir(self))
        self.design(root, '- AC1: `node --test a.test.cjs`\n'
                          '- AC2: 空输入返回 400。验证: athena run --covers AC2 -- node --test b.test.cjs\n'
                          '- AC3: 重复输入只建一条。验证: athena run --covers AC3 -- node --test b.test.cjs\n')
        verdict = call('cc', 'write', root, file=root / 'app.js')
        self.assertFalse(verdict.blocked, verdict.reason)
        self.assertIn('AC1', verdict.reason)
        self.assertIn('only a command', verdict.reason)
        self.assertIn('AC2 and AC3', verdict.reason)
        self.assertIn('same verification command', verdict.reason)

    def test_behaviour_sentences_do_not_warn(self):
        root = v2project(tmpdir(self))
        self.design(root, '- AC1: 空输入返回 400。验证: athena run --covers AC1 -- node --test a.test.cjs\n'
                          '- AC2: `add(1,1)` returns 2\n')
        verdict = call('cc', 'write', root, file=root / 'app.js')
        self.assertFalse(verdict.blocked, verdict.reason)
        self.assertNotIn('advisory H1', verdict.reason)

    def test_design_template_example_is_behaviour_plus_verification(self):
        template = (GATE / 'templates/design.md').read_text(encoding='utf-8')
        example = re.search(r'^- AC1: (.+)$', template, re.M).group(1)
        self.assertIn('验证:', example)
        self.assertNotRegex(example.split('验证:')[0], r'^\s*`')
        self.assertNotIn('TODO', example)


WORKFLOW_DRIVER = r"""
const fs = require('fs');
const [src, review, scenario] = process.argv.slice(1);
const { parseOutput } = require(review);
const findings = JSON.parse(scenario);
let output = null;
const agent = async (prompt, opts) => {
  if (opts.label === 'prepare') return { run: 'r1', packet: '/tmp/packet.md' };
  if (opts.label.startsWith('verify')) return { real: true, why: 'reproduced' };
  if (opts.label === 'accept') { output = prompt.split('<<<\n')[1].split('\n>>>')[0]; return { exit: 0, output: '' }; }
  return { findings };
};
const parallel = async (fns) => Promise.all(fns.map(f => f()));
const body = fs.readFileSync(src, 'utf8').replace('export const meta', 'const meta');
new (Object.getPrototypeOf(async function () {}).constructor)('agent', 'parallel', body)(agent, parallel).then(result => {
  let parsed = null, error = null;
  try { parsed = parseOutput(output); } catch (e) { error = e.message; }
  process.stdout.write(JSON.stringify({ result, output, parsed, error }));
});
"""


class Workflow(unittest.TestCase):
    """Follow-up: the cc athena-review workflow emits output that contract v2 accepts."""

    def drive(self, findings):
        src = ATHENA / 'adapters/cc/package/workflows/athena-review.js'
        run = subprocess.run(['node', '-e', WORKFLOW_DRIVER, str(src), str(GATE / 'cli/review.cjs'), json.dumps(findings)],
                             capture_output=True, text=True)
        self.assertEqual(run.returncode, 0, run.stderr)
        return json.loads(run.stdout)

    def test_p1_lines_carry_their_ac_and_orphans_are_downgraded(self):
        out = self.drive([{'sev': 'P1', 'ac': 'AC1', 'loc': 'app.js:1', 'text': 'add(1,1) returns 1'},
                          {'sev': 'P1', 'loc': 'app.js:2', 'text': 'style of a helper'}])
        self.assertIsNone(out['error'], out['output'])
        self.assertIn('- [P1] app.js:1 — AC1: add(1,1) returns 1', out['output'])
        self.assertIn('- [P3] app.js:2 — style of a helper', out['output'])
        self.assertEqual(out['parsed']['verdict'], 'REWORK')

    def test_p3_only_is_pass(self):
        out = self.drive([{'sev': 'P3', 'loc': 'app.js:1', 'text': 'naming'}])
        self.assertIsNone(out['error'], out['output'])
        self.assertEqual(out['parsed']['verdict'], 'PASS')


if __name__ == '__main__':
    unittest.main()
