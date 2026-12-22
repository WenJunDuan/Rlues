"""athena review prepare/accept/show + reviewer contract + gate-pit regressions (athena-10-1 S3 AC1–AC5)."""
import json
from pathlib import Path
import re
import subprocess
import tempfile
import unittest

from gate_harness import ATHENA, ENV, GATE, RELEASE, athena, call, check_file, git, tmpdir
from test_state_cli import ok, v2project

PASS_OUT = '- [P3] app.js:1 — naming nit\nVERDICT: PASS\n'


def ready(testcase, root, slug='s-x'):
    ok(testcase, athena('sprint', 'start', 'r/x', '--slug', slug, cwd=root))
    design = root / f'.ai_state/sprints/{slug}/design.md'
    design.write_text(design.read_text(encoding='utf-8') + '\n- AC1: add returns 2\n', encoding='utf-8')
    ok(testcase, athena('sprint', 'stage', 'impl', cwd=root))
    (root / 'app.js').write_text('module.exports = 2;\n', encoding='utf-8')
    ok(testcase, athena('run', '--covers', 'AC1', '--', 'node', '--test', check_file(root), cwd=root))


def accept(root, text, *extra):
    out = root.parent / 'review-out.md'
    out.write_text(text, encoding='utf-8')
    return athena('review', 'accept', '--run', 'latest', '--file', str(out), *extra, cwd=root)


class ReviewFlow(unittest.TestCase):
    def test_prepare_accept_show_and_ship(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        prep = ok(self, athena('review', 'prepare', cwd=root)).stdout
        run = re.search(r'^run (\S+)', prep, re.M).group(1)
        packet = (root / f'.ai_state/.runtime/review/{run}/packet.md').read_text(encoding='utf-8')
        for needle in ('AC1: add returns 2', 'app.js', 'review_ignore', 'VERDICT: PASS|CONCERNS|REWORK|FAIL'):
            self.assertIn(needle, packet)
        ok(self, accept(root, PASS_OUT, '--family', 'openai', '--platform', 'cx'))
        review = json.loads((root / '.ai_state/sprints/s-x/review.json').read_text())
        self.assertEqual((review['run'], review['verdict'], review['reviewer']['family']), (run, 'PASS', 'openai'))
        self.assertEqual(review['findings'], [{'sev': 'P3', 'loc': 'app.js:1', 'text': 'naming nit'}])
        self.assertIn('.ai_state/sprints/s-x/review.json', git(root, 'status', '--porcelain', '--untracked-files=all').stdout)
        self.assertIn('current', ok(self, athena('review', 'show', cwd=root)).stdout)
        ok(self, athena('ship', cwd=root))

    def test_ship_accepts_concerns_with_only_p2_and_p3(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        stored = accept(root, '- [P2] app.js:1 — edge case\n- [P3] app.js:1 — naming nit\nVERDICT: CONCERNS\n')
        self.assertEqual(stored.returncode, 3, stored.stderr)
        self.assertIn('record findings as debt and continue to ship', stored.stderr)
        self.assertIn('CONCERNS', ok(self, athena('review', 'show', cwd=root)).stdout)
        ok(self, athena('ship', cwd=root))

    def test_accept_rejects_malformed_severity_lines(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        valid = '- [P2] app.js:1 — edge case\nVERDICT: CONCERNS\n'
        for name, line in (
            ('unbracketed', '- P1 app.js:1 — broken'),
            ('bold', '- **P1** app.js:1 — broken'),
            ('fullwidth_brackets', '- 【P1】 app.js:1 — broken'),
            ('leading_colon', 'P1: app.js:1 broken'),
            ('markdown_underscores', '- __p1__ app.js:1 — broken'),
            ('fenced', '```text\n- [P1] app.js:1 — broken\n```'),
            ('missing_line_number', '- [P1] app.js — broken'),
        ):
            with self.subTest(name=name):
                result = accept(root, f'{line}\n{valid}')
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertIn('malformed finding line', result.stderr)
                self.assertFalse((root / '.ai_state/sprints/s-x/review.json').exists())
                self.assertFalse((root / '.ai_state/findings.jsonl').exists())

    def test_accept_ignores_severity_words_in_prose(self):
        """G-049: only lines that start with a severity marker are finding lines."""
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        prose = ('## 总结\n- 上轮 P1 已修复，fixed: app.js:1\n- 无新的 P0–P3 问题之外的风险\n'
                 '本轮未见 P2 级缺陷。\n- [P3] app.js:1 — naming nit\nVERDICT: PASS\n')
        result = accept(root, prose)
        self.assertEqual(result.returncode, 0, result.stderr)
        review = json.loads((root / '.ai_state/sprints/s-x/review.json').read_text())
        self.assertEqual(review['findings'], [{'sev': 'P3', 'loc': 'app.js:1', 'text': 'naming nit'}])

    def test_accept_requires_highest_severity_p2_for_concerns(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        for name, findings in (
            ('verdict_only', ''),
            ('p3_only', PASS_OUT.splitlines()[0] + '\n'),
            ('p0_with_p2', '- [P0] app.js:1 — broken\n- [P2] app.js:1 — edge case\n'),
            ('p1_with_p2', '- [P1] app.js:1 — AC1 broken\n- [P2] app.js:1 — edge case\n'),
        ):
            with self.subTest(name=name):
                result = accept(root, f'{findings}VERDICT: CONCERNS\n')
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertIn('highest severity P2', result.stderr)
                self.assertFalse((root / '.ai_state/sprints/s-x/review.json').exists())
                self.assertFalse((root / '.ai_state/findings.jsonl').exists())

    def test_accept_appends_tagged_and_legacy_findings_across_runs(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        state = root / '.ai_state'
        sprint = state / 'sprints/s-x'
        ledger = state / 'findings.jsonl'

        ok(self, athena('review', 'prepare', cwd=root))
        ok(self, accept(root, PASS_OUT, '--family', 'anthropic'))
        first = json.loads((sprint / 'review.json').read_text())
        self.assertTrue(ledger.is_file())
        (sprint / 'external-writer.json').write_text(json.dumps({'family': 'openai'}), encoding='utf-8')

        packet = ok(self, athena('review', 'prepare', cwd=root)).stdout
        run = re.search(r'^run (\S+)', packet, re.M).group(1)
        self.assertIn('[tag]', (state / f'.runtime/review/{run}/packet.md').read_text(encoding='utf-8'))
        output = ('- [P1][contract] src/my file.js:42 — AC1 invalid input is accepted\n'
                  '- [P2] evidence:123 — fixture exercises a different input\nVERDICT: REWORK\n')
        stored = accept(root, output, '--family', 'anthropic')
        self.assertEqual(stored.returncode, 3, stored.stderr)
        second = json.loads((sprint / 'review.json').read_text())
        self.assertNotEqual(first['run'], second['run'])
        self.assertEqual(second['findings'][0], {'sev': 'P1', 'loc': 'src/my file.js:42',
                                                 'text': 'AC1 invalid input is accepted', 'tag': 'contract'})
        self.assertIn(output.splitlines()[0], ok(self, athena('review', 'show', cwd=root)).stdout)
        rows = [json.loads(line) for line in ledger.read_text(encoding='utf-8').splitlines()]
        self.assertEqual(rows, [
            {'sprint': 's-x', 'run': first['run'], 'severity': 'P3', 'file': 'app.js', 'line': 1,
             'text': 'naming nit', 'verdict': 'PASS', 'at': first['accepted_at']},
            {'sprint': 's-x', 'run': second['run'], 'severity': 'P1', 'file': 'src/my file.js', 'line': 42,
             'text': 'AC1 invalid input is accepted', 'tag': 'contract', 'writer_family': 'openai',
             'verdict': 'REWORK', 'at': second['accepted_at']},
            {'sprint': 's-x', 'run': second['run'], 'severity': 'P2', 'file': 'evidence:123', 'line': None,
             'text': 'fixture exercises a different input', 'writer_family': 'openai',
             'verdict': 'REWORK', 'at': second['accepted_at']},
        ])

    def test_tag_must_be_from_the_reviewer_contract(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        result = accept(root, '- [P2][made-up] app.js:1 — edge case\nVERDICT: CONCERNS\n')
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertIn('unknown finding tag', result.stderr)
        self.assertFalse((root / '.ai_state/findings.jsonl').exists())

    def test_finding_location_splits_at_first_line_number(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        result = accept(root, '- [P2] app.js:1:5 — edge case\nVERDICT: CONCERNS\n')
        self.assertEqual(result.returncode, 3, result.stderr)
        state = root / '.ai_state'
        finding = json.loads((state / 'findings.jsonl').read_text(encoding='utf-8'))
        self.assertEqual((finding['file'], finding['line']), ('app.js', 1))
        receipt = json.loads((state / 'sprints/s-x/review.json').read_text(encoding='utf-8'))
        self.assertEqual(receipt['findings'][0]['loc'], 'app.js:1:5')

    def test_ac3_finding_range_is_preserved(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        output = '- [P1] app.js:10-20 — AC1 broken\nVERDICT: REWORK\n'
        result = accept(root, output)
        self.assertEqual(result.returncode, 3, result.stderr)
        receipt = json.loads((root / '.ai_state/sprints/s-x/review.json').read_text())
        self.assertEqual(receipt['findings'][0]['loc'], 'app.js:10-20')
        ledger = json.loads((root / '.ai_state/findings.jsonl').read_text())
        self.assertEqual((ledger['file'], ledger['line'], ledger['severity']), ('app.js', 10, 'P1'))
        self.assertIn(output.splitlines()[0], ok(self, athena('review', 'show', cwd=root)).stdout)

    def test_ac3_stale_accept_lock_hint_and_retry(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        prep = ok(self, athena('review', 'prepare', cwd=root)).stdout
        run = re.search(r'^run (\S+)', prep, re.M).group(1)
        state = root / '.ai_state'
        lock = state / f'.runtime/review/{run}.accept.lock'
        lock.mkdir()
        result = accept(root, PASS_OUT)
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertIn('rmdir', result.stderr)
        self.assertIn(str(lock), result.stderr)
        self.assertIn('no accept is running', result.stderr)
        self.assertTrue(lock.is_dir())
        self.assertFalse((state / 'sprints/s-x/review.json').exists())
        self.assertFalse((state / 'findings.jsonl').exists())
        lock.rmdir()
        ok(self, accept(root, PASS_OUT))
        self.assertFalse(lock.exists())

    def test_accept_refuses_when_findings_cannot_be_written(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        state = root / '.ai_state'
        (state / 'findings.jsonl').mkdir()
        result = accept(root, PASS_OUT)
        self.assertEqual(result.returncode, 2, result.stderr)
        self.assertIn('findings.jsonl', result.stderr)
        self.assertFalse((state / 'sprints/s-x/review.json').exists())
        (state / 'findings.jsonl').rmdir()
        ok(self, accept(root, PASS_OUT))

    def test_accept_deduplicates_findings_by_run_after_receipt_failure(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        state = root / '.ai_state'
        ledger = state / 'findings.jsonl'
        receipt = state / 'sprints/s-x/review.json'
        output = '- [P3] app.js:1 — another nit\n' + PASS_OUT
        receipt.mkdir()
        failed = accept(root, output)
        self.assertEqual(failed.returncode, 2, failed.stderr)
        self.assertIn('review.json', failed.stderr)
        original = ledger.read_text(encoding='utf-8')
        self.assertEqual(len(original.splitlines()), 2)
        receipt.rmdir()

        for _ in range(2):
            ok(self, accept(root, output))
            self.assertEqual(ledger.read_text(encoding='utf-8'), original)
        accepted = json.loads(receipt.read_text(encoding='utf-8'))
        self.assertEqual(accepted['accepted_at'], json.loads(original.splitlines()[0])['at'])
        changed = accept(root, PASS_OUT)
        self.assertEqual(changed.returncode, 2, changed.stderr)
        self.assertIn('different findings', changed.stderr)
        self.assertEqual(ledger.read_text(encoding='utf-8'), original)
        self.assertEqual(json.loads(receipt.read_text(encoding='utf-8')), accepted)

    def test_changes_list_excludes_ai_state_like_the_tree(self):
        # G-003: base tree kept .ai_state (and review_ignore), current tree drops it → every
        # tracked .ai_state file was listed as deleted.
        root = v2project(tmpdir(self))
        ready(self, root)
        (root / '.ai_state/queue.md').write_text('# Queue\n\nunstaged edit\n', encoding='utf-8')
        prep = ok(self, athena('review', 'prepare', cwd=root)).stdout
        run = re.search(r'^run (\S+)', prep, re.M).group(1)
        packet = (root / f'.ai_state/.runtime/review/{run}/packet.md').read_text(encoding='utf-8')
        changes = packet.split('## Changes (base → current tree)')[1].split('## Evidence')[0]
        self.assertNotIn('.ai_state', changes)
        self.assertEqual(re.findall(r'^- (.+)$', changes, re.M), ['M\tapp.js'])

    def test_source_change_after_prepare_is_rejected_file_by_file(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        (root / 'app.js').write_text('module.exports = 3;\n', encoding='utf-8')
        (root / 'new.js').write_text('x\n', encoding='utf-8')
        run = accept(root, PASS_OUT)
        self.assertEqual(run.returncode, 4)
        self.assertRegex(run.stderr, r'app\.js: expected [0-9a-f]{12} actual [0-9a-f]{12}')
        self.assertIn('new.js: expected (absent) actual', run.stderr)
        self.assertIn('review prepare', run.stderr)
        self.assertFalse((root / '.ai_state/sprints/s-x/review.json').exists())

    def test_contract_parser(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        for text, code in (('no verdict here\n', 2), ('VERDICT: PASS\nVERDICT: FAIL\n', 2), ('VERDICT: MAYBE\n', 2),
                           ('- [P1] app.js:1 — broken\nVERDICT: PASS\n', 2), ('- [P1] app.js:1 — AC1 broken\nVERDICT: REWORK\n', 3),
                           ('**VERDICT: FAIL**\nsee:\n```\nVERDICT: PASS\n```\n', 2), ('VERDICT: FAIL — many issues\nVERDICT: PASS\n', 2),
                           ('- [P0] app.js:1: exploit\nVERDICT: PASS\n', 2), ('- **[P0]** app.js:1 — x\nVERDICT: PASS\n', 2),
                           ('* [P1] app.js:1 — x\nVERDICT: PASS\n', 2), ('1. [P0] app.js:1 — x\nVERDICT: PASS\n', 2),
                           ('- [p1] app.js:1 — x\nVERDICT: PASS\n', 2), ('- [P4] app.js:1 — x\nVERDICT: PASS\n', 2),
                           ('- [P2] review.cjs:1 — the verdict regex is loose\nOverall verdict prose is fine.\nVERDICT: CONCERNS\n', 3),
                           ('- [P3] src/my file.js:1 — spaced path ok\nVERDICT: PASS\n', 0)):
            with self.subTest(text=text):
                ok(self, athena('review', 'prepare', '--user-approved', cwd=root))  # one round per accepted case
                self.assertEqual(accept(root, text).returncode, code)
        self.assertEqual(json.loads((root / '.ai_state/sprints/s-x/review.json').read_text())['verdict'], 'PASS')

    def test_usage_errors(self):
        root = v2project(tmpdir(self))
        for args in (('review',), ('review', 'prepare'), ('review', 'accept', '--run', 'nope'), ('review', 'prepare', '--scope', 'x')):
            with self.subTest(args=args):
                self.assertEqual(athena(*args, cwd=root).returncode, 2)


class GatePits(unittest.TestCase):
    """Design §6 table: quantum gate pits #1–#11 as regressions."""

    def test_pit1_fix_findings_then_prepare_again(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        self.assertEqual(accept(root, '- [P1] app.js:1 — AC1 returns wrong value\nVERDICT: REWORK\n').returncode, 3)
        (root / 'app.js').write_text('module.exports = 2; // fixed\n', encoding='utf-8')
        ok(self, athena('run', '--covers', 'AC1', '--', 'node', '--test', check_file(root), cwd=root))
        ok(self, athena('review', 'prepare', cwd=root))
        ok(self, accept(root, 'VERDICT: PASS\n'))
        ok(self, athena('ship', cwd=root))

    def test_pit5_same_reviewer_again_never_blocks(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        for i in range(2):
            ok(self, athena('review', 'prepare', cwd=root))
            ok(self, accept(root, f'- [P3] app.js:1 — note {i}\nVERDICT: PASS\n', '--family', 'anthropic', '--reviewer-agent', 'same-one'))
        ok(self, athena('sprint', 'stage', 'ship', cwd=root))
        self.assertFalse(call('cc', 'stop', root).blocked, 'same reviewer twice never blocks')

    def test_pit6_10_no_tracker_or_receipt_needed_and_pit8_latest(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        ok(self, athena('review', 'prepare', cwd=root))
        ok(self, accept(root, 'VERDICT: PASS\n'))  # --run latest, no dispatch receipt
        runs = sorted((p for p in (root / '.ai_state/.runtime/review').iterdir() if p.is_dir()), key=lambda p: p.stat().st_mtime)
        self.assertEqual(json.loads((root / '.ai_state/sprints/s-x/review.json').read_text())['run'], runs[-1].name)
        self.assertFalse((root / '.ai_state/.runtime/subagents.jsonl').exists())

    def test_pit11_missing_ac_lists_legal_forms_and_cat_heredoc_warns(self):
        root = v2project(tmpdir(self))
        ok(self, athena('sprint', 'start', 'r/x', '--slug', 's-x', cwd=root))
        verdict = call('cc', 'write', root, file=root / 'app.js')
        self.assertTrue(verdict.hint('H1'))
        self.assertIn('合法形态', verdict.context)
        self.assertIn('0 bytes', call('cc', 'bash', root, command="cat > notes.md <<'EOF'\nEOF").context)


class Binding(unittest.TestCase):
    def test_replayed_output_stale_ac_and_old_file_are_refused(self):
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        ok(self, accept(root, PASS_OUT))
        (root / 'app.js').write_text('module.exports = 2; // evil\n', encoding='utf-8')
        ok(self, athena('review', 'prepare', cwd=root))
        replay = accept(root, PASS_OUT)
        self.assertEqual(replay.returncode, 2)
        self.assertIn('already accepted', replay.stderr)
        design = root / '.ai_state/sprints/s-x/design.md'
        ok(self, athena('run', '--covers', 'AC1', '--', 'node', '--test', check_file(root), cwd=root))
        ok(self, accept(root, '- [P3] app.js:1 — fresh look\nVERDICT: PASS\n'))
        design.write_text(design.read_text() + '- AC2: new unreviewed AC\n')
        self.assertIn('acceptance lines changed', ok(self, athena('review', 'show', cwd=root)).stdout)
        ok(self, athena('sprint', 'stage', 'ship', cwd=root))
        self.assertIn('acceptance lines changed', call('cc', 'stop', root).reason)
        ok(self, athena('review', 'prepare', '--user-approved', cwd=root))  # third round: needs no approval since 10.10
        old = root.parent / 'stale-output.md'
        old.write_text('VERDICT: PASS\n')
        import os
        os.utime(old, (1, 1))
        run = athena('review', 'accept', '--run', 'latest', '--file', str(old), cwd=root)
        self.assertEqual(run.returncode, 2)
        self.assertIn('older than the packet', run.stderr)

    def test_unknown_family_fails_cross_family_review(self):
        from test_gate_hard import set_index
        root = v2project(tmpdir(self))
        ready(self, root)
        ok(self, athena('review', 'prepare', cwd=root))
        ok(self, accept(root, PASS_OUT))
        set_index(root, stage='ship', flags='{cross_family_review: true}')
        self.assertIn('family is unknown', call('cc', 'stop', root).reason)

    def test_author_family_is_recorded_at_accept_and_can_be_added_later(self):
        from test_gate_hard import set_index
        root = v2project(tmpdir(self))
        ready(self, root)
        set_index(root, flags='{cross_family_review: true}')
        ok(self, athena('review', 'prepare', cwd=root))
        first = ok(self, accept(root, PASS_OUT, '--family', 'openai'))
        self.assertIn('--author-family', first.stderr, 'said at accept, not only at ship')
        set_index(root, stage='ship')
        self.assertIn('author family is unknown', call('cc', 'stop', root).reason)
        self.assertNotIn('--author-family', ok(self, accept(root, PASS_OUT, '--family', 'openai', '--author-family', 'anthropic')).stderr)
        review = json.loads((root / '.ai_state/sprints/s-x/review.json').read_text())
        self.assertEqual(review['author'], {'families': ['anthropic']})
        self.assertFalse(call('cc', 'stop', root).blocked)
        self.assertEqual(accept(root, PASS_OUT, '--author-family', '../x').returncode, 2)


class Contract(unittest.TestCase):
    def test_workflow_ships_to_cc_and_only_drives_the_cli(self):
        with tempfile.TemporaryDirectory() as tmp:
            run = subprocess.run(['node', str(ATHENA / 'build.mjs'), '--out', tmp], capture_output=True, text=True, env=ENV)
            self.assertEqual(run.returncode, 0, run.stderr)
            wf = Path(tmp) / 'claude' / RELEASE / '.claude/workflows/athena-review.js'
            src = wf.read_text(encoding='utf-8')
            self.assertIn("name: 'athena-review'", src)
            self.assertIn('review prepare', src)
            self.assertIn('review accept', src)
            self.assertNotRegex(src, r'writeFile|\bfs\.|require\(', 'the workflow never writes files itself')
            body = src.replace('export const meta', 'const meta')
            check = subprocess.run(['node', '-e', "new (Object.getPrototypeOf(async function(){}).constructor)('agent','parallel',require('fs').readFileSync(0,'utf8'))"],
                                   input=body, text=True, capture_output=True)
            self.assertEqual(check.returncode, 0, check.stderr)
            self.assertFalse((Path(tmp) / 'codex' / RELEASE / '.codex/workflows').exists())


if __name__ == '__main__':
    unittest.main()
