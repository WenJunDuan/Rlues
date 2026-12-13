"""Ledger diet (athena-ledger-diet-v AC2, AC3): ship digest line, tidy retention of .runtime and findings."""
import datetime
import json
import os
import re
from pathlib import Path
import subprocess
import time
import unittest

from gate_harness import CLI, ENV, GATE, athena, check_file, git, tmpdir
from test_state_cli import MONTH, TODAY, ok, ship_ready, v2project

TASK_KEYS = {'schema', 'kind', 'id', 'title', 'scene', 'goal', 'opened', 'closed', 'result', 'acs', 'artifacts', 'counts', 'stretch'}
DAY = 24 * 3600


def age(path, days):
    when = time.time() - days * DAY
    os.utime(path, (when, when))


class ShipDigest(unittest.TestCase):
    def test_ship_appends_one_athena_export_task_line(self):
        root = v2project(tmpdir(self))
        ok(self, athena('sprint', 'start', 'r/x', '--slug', 's-x', cwd=root))
        ship_ready(self, root, 's-x')
        ok(self, athena('ship', cwd=root))
        digest = root / f'.ai_state/archive/digest-{MONTH}.jsonl'
        lines = digest.read_text(encoding='utf-8').splitlines()
        self.assertEqual(len(lines), 1)
        self.assertLessEqual(len(lines[0].encode('utf-8')), 2048)
        row = json.loads(lines[0])
        self.assertEqual(set(row), TASK_KEYS)
        self.assertEqual((row['schema'], row['kind'], row['id'], row['result']), ('athena-export/1', 'task', 's-x', 'done'))
        self.assertLessEqual(len(row['goal']), 200)
        self.assertEqual([(a['id'], a['met']) for a in row['acs']], [('AC1', True)])
        self.assertTrue(all(len(a['text']) <= 160 and len(a['evidence']) <= 160 for a in row['acs']))
        self.assertIn(f'.ai_state/archive/sprints/{MONTH}/s-x/', row['artifacts'])
        self.assertEqual(set(row['counts']), {'steps', 'fails', 'review_rounds'})
        self.assertIsNone(row['stretch'])
        self.assertRegex(row['opened'], r'^\d{4}-\d{2}-\d{2}$')
        self.assertRegex(row['closed'], r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$')
        archived = root / '.ai_state/.runtime/archive/evidence/s-x.jsonl'
        self.assertLess(time.time() - archived.stat().st_mtime, 600, 'the 30-day window starts at archiving')
        git(root, 'add', '-A', '.ai_state')
        self.assertIn(f'.ai_state/archive/digest-{MONTH}.jsonl', git(root, 'diff', '--cached', '--name-only').stdout, 'digest travels with git')

    def test_digest_line_capped_at_2_kb_bytes(self):
        root = v2project(tmpdir(self))
        ok(self, athena('sprint', 'start', 'r/x', '--slug', 's-x', cwd=root))
        design = root / '.ai_state/sprints/s-x/design.md'
        design.write_text(design.read_text(encoding='utf-8') + ''.join(f'\n- AC{i}: ' + '验收' * 120 for i in range(2, 6)), encoding='utf-8')
        ship_ready(self, root, 's-x')
        ok(self, athena('exemption', 'add', '--key', 'skip_ac_coverage', '--until', TODAY,
                        '--reason', 'exercise partial digest output', cwd=root))
        ok(self, athena('ship', cwd=root))
        line = (root / f'.ai_state/archive/digest-{MONTH}.jsonl').read_text(encoding='utf-8').splitlines()[0]
        self.assertLessEqual(len(line.encode('utf-8')), 2048)
        row = json.loads(line)
        self.assertEqual(row['result'], 'partial')
        self.assertEqual(row['acs'][0]['id'], 'AC2')

    def test_digest_cap_holds_for_long_title_goal_and_stretch(self):
        root = v2project(tmpdir(self))
        ok(self, athena('sprint', 'start', 'r/x', '--slug', 's-x', cwd=root))
        design = root / '.ai_state/sprints/s-x/design.md'
        text = design.read_text(encoding='utf-8')
        head, rest = text.split('\n# ', 1)
        text = head + '\n# Design — ' + '题' * 160 + '\n\n' + '目' * 200 + '\n' + rest.split('\n', 1)[1]
        text += '\n## Stretch\n\n- stretch: ' + '拔' * 160 + '\n- baseline: ' + '基' * 160 + '\n- budget: x\n'
        text += ''.join(f'\n- AC{i}: ' + '验' * 160 for i in range(2, 6))
        design.write_text(text, encoding='utf-8')
        ship_ready(self, root, 's-x')
        ok(self, athena('run', '--covers', 'AC2,AC3,AC4,AC5', '--', 'node', '--test', check_file(root), cwd=root))
        ok(self, athena('ship', cwd=root))
        line = (root / f'.ai_state/archive/digest-{MONTH}.jsonl').read_text(encoding='utf-8').splitlines()[0]
        self.assertLessEqual(len(line.encode('utf-8')), 2048)
        row = json.loads(line)
        self.assertEqual((row['schema'], row['kind'], row['id']), ('athena-export/1', 'task', 's-x'))
        self.assertTrue(row['title'].startswith('题') and row['goal'].startswith('目'))
        self.assertTrue(row['stretch']['goal'].startswith('拔') and row['stretch']['baseline'].startswith('基'))

    def test_long_slug_and_cjk_acs_keep_the_archive_path_whole(self):
        root = v2project(tmpdir(self))
        slug = 'athena-ledger-diet-tidy-retention-and-month-pack-paths-' + 'v' * 90
        ok(self, athena('sprint', 'start', 'r/x', '--slug', slug, cwd=root))
        design = root / f'.ai_state/sprints/{slug}/design.md'
        design.write_text(design.read_text(encoding='utf-8') + ''.join(f'\n- AC{i}: ' + '验收条款' * 40 for i in range(2, 10)), encoding='utf-8')
        ship_ready(self, root, slug)
        ok(self, athena('run', '--covers', ','.join(f'AC{i}' for i in range(2, 10)), '--',
                        'node', '--test', check_file(root), cwd=root))
        ok(self, athena('ship', cwd=root))
        line = (root / f'.ai_state/archive/digest-{MONTH}.jsonl').read_text(encoding='utf-8').splitlines()[0]
        self.assertLessEqual(len(line.encode('utf-8')), 2048)
        row = json.loads(line)
        self.assertEqual(row['id'], slug)
        self.assertEqual(row['artifacts'], [f'.ai_state/archive/sprints/{MONTH}/{slug}/'])
        self.assertTrue((root / row['artifacts'][0]).is_dir(), 'the digest points at the archived sprint')
        self.assertEqual([a['id'] for a in row['acs']], [f'AC{i}' for i in range(2, 10)] + ['AC1'])
        self.assertTrue(all(a['text'] for a in row['acs']), 'every AC keeps a share of the text budget')

    def test_unvalidated_created_cannot_break_the_cap(self):
        for created, opened in (('开' * 700, None), ('2026-11-30 ' + '尾' * 700, '2026-11-30'), ('"2026-11-30T08:00:00+08:00"', '2026-11-30T00:00:00.000Z')):
            with self.subTest(created=created[:24]):
                root = v2project(tmpdir(self), name=f'proj-{len(created)}')
                ok(self, athena('sprint', 'start', 'r/x', '--slug', 's-x', cwd=root))
                design = root / '.ai_state/sprints/s-x/design.md'
                text, n = re.subn(r'(?m)^created:.*$', lambda m: f'created: {created}', design.read_text(encoding='utf-8'), count=1)
                self.assertEqual(n, 1)
                design.write_text(text, encoding='utf-8')
                ship_ready(self, root, 's-x')
                ok(self, athena('ship', cwd=root))
                line = (root / f'.ai_state/archive/digest-{MONTH}.jsonl').read_text(encoding='utf-8').splitlines()[0]
                self.assertLessEqual(len(line.encode('utf-8')), 2048)
                self.assertEqual(json.loads(line)['opened'], opened)

    def test_digest_builder_properties(self):
        """Any input: line ≤ 2048 bytes, ids / paths / dates whole, free text only ever a prefix."""
        done = subprocess.run(['node', str(Path(__file__).with_name('digest_properties.cjs')), str(GATE / 'cli/lib/digest.cjs'), '4000'],
                              capture_output=True, text=True, env=ENV)
        self.assertEqual(done.returncode, 0, done.stdout[-2000:] + done.stderr[-2000:])
        self.assertRegex(done.stdout, r'^ok 4000 cases, \d+ at the cap, \d+ with omitted ACs, \d+ refused\n$')


class TidyRetention(unittest.TestCase):
    def setUp(self):
        self.root = v2project(tmpdir(self))
        self.runtime = self.root / '.ai_state/.runtime'

    def write(self, rel, text='x\n', days=0):
        path = self.runtime / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')
        if days:
            age(path, days)
        return path

    def test_review_packets_empty_dirs_and_archived_evidence(self):
        accepted = self.write('review/aaaaaaaa-1/files.json', '{}\n')
        packet = self.write('review/aaaaaaaa-1/packet.md')
        pending = self.write('review/bbbbbbbb-2/files.json', '{}\n')
        self.write('review/accepted.jsonl', json.dumps({'run': 'aaaaaaaa-1', 'output_sha': 'x', 'at': 'now'}) + '\n')
        for rel in ('review/cccccccc-3', 'review/empty/nested/deeper', 'evidence'):
            (self.runtime / rel).mkdir(parents=True)
        lock = self.runtime / 'review/bbbbbbbb-2.accept.lock'
        lock.mkdir()
        old = self.write('archive/evidence/old.jsonl', days=15)
        recent = self.write('archive/evidence/recent.jsonl', days=10)
        snapshot = self.write('snapshots/config-events.jsonl', days=400)
        ok(self, athena('tidy', cwd=self.root))
        self.assertFalse(accepted.exists(), 'an accepted run needs no files.json')
        self.assertTrue(packet.exists())
        self.assertTrue(pending.exists(), 'a run not yet accepted keeps its files.json')
        empty = [str(d.relative_to(self.runtime)) for d, subdirs, files in os.walk(self.runtime)
                 for d in [Path(d)] if not subdirs and not files and not d.name.endswith('.lock')]
        self.assertEqual(empty, [])
        self.assertTrue(lock.is_dir(), 'an accept lock is never removed')
        self.assertFalse(old.exists(), 'archived evidence older than 14 days is removed (G-051)')
        self.assertTrue(recent.exists(), 'archived evidence keeps 14 days')
        self.assertTrue(snapshot.exists())

    def test_review_show_latest_after_tidy(self):
        old = self.write('review/aaaaaaaa-1/packet.md', 'OLD PACKET\n', days=2)
        self.write('review/bbbbbbbb-2/packet.md', 'NEW PACKET\n', days=1)
        self.write('review/bbbbbbbb-2/files.json', '{}\n', days=1)
        self.write('review/accepted.jsonl', json.dumps({'run': 'bbbbbbbb-2'}) + '\n')
        ok(self, athena('tidy', cwd=self.root))
        self.assertFalse((self.runtime / 'review/bbbbbbbb-2/files.json').exists())
        self.assertTrue(old.exists())
        self.assertEqual(ok(self, athena('review', 'show', '--run', 'latest', cwd=self.root)).stdout, 'NEW PACKET\n')

    def test_size_cap_spares_archived_evidence_within_14_days(self):
        recent = self.write('archive/evidence/s-a.jsonl', days=2)
        big = self.runtime / 'review/huge.bin'
        big.parent.mkdir(parents=True, exist_ok=True)
        with big.open('wb') as f:
            f.truncate(21 * 1024 * 1024)  # G-051: cap 20 MB
        age(big, 1)
        stale = self.write('archive/evidence/baseline-check.jsonl', days=15)
        kept = self.write('perf/baseline.json', days=400)
        lookalike = self.write('review/not-a-baseline.bin', days=31)
        in_dir = self.write('baseline/baseline-tokens.tsv', days=400)
        nested = self.write('perf/baseline/tokens.bin', days=400)
        newline = self.write('perf/baseline/tokens\nraw.tsv', days=400)
        named = self.write('perf/baseline-tokens.tsv', days=400)
        slug_named = self.write('archive/evidence/baseline.jsonl', days=15)
        ok(self, athena('tidy', cwd=self.root))
        self.assertTrue(recent.exists(), 'the 20 MB cap never removes archived evidence inside 14 days')
        self.assertFalse(big.exists())
        self.assertFalse(stale.exists(), 'a sprint slug with "baseline" in it is not a protected baseline')
        self.assertTrue(kept.exists())
        self.assertFalse(lookalike.exists(), 'only files named baseline.* are protected')
        self.assertTrue(in_dir.exists() and nested.exists(), 'everything under a baseline/ directory is kept (build-spec r3)')
        self.assertTrue(newline.exists(), 'a newline in a file name under baseline/ does not unprotect it (review r4 P1)')
        self.assertTrue(named.exists(), 'a file named baseline-* is kept whatever its extension')
        self.assertFalse(slug_named.exists(), 'evidence of a sprint called baseline is evidence, not a baseline')

    def test_dry_run_changes_nothing(self):
        accepted = self.write('review/aaaaaaaa-1/files.json', '{}\n')
        self.write('review/accepted.jsonl', json.dumps({'run': 'aaaaaaaa-1'}) + '\n')
        (self.runtime / 'review/empty').mkdir()
        old = self.write('archive/evidence/old.jsonl', days=31)
        out = ok(self, athena('tidy', '--dry-run', cwd=self.root)).stdout
        self.assertIn('files.json', out)
        self.assertTrue(accepted.exists() and old.exists() and (self.runtime / 'review/empty').is_dir())

    def test_findings_hot_file_at_most_128_kb(self):
        now = datetime.datetime.now(datetime.timezone.utc)
        rows = []
        for i in range(400):
            at = now - datetime.timedelta(days=120 if i < 100 else 1, seconds=400 - i)
            rows.append(json.dumps({'sprint': f's-{i}', 'run': f'r-{i}', 'severity': 'P2', 'text': 'y' * 900,
                                    'at': at.isoformat().replace('+00:00', 'Z')}))
        findings = self.root / '.ai_state/findings.jsonl'
        findings.write_text('\n'.join(rows) + '\n', encoding='utf-8')
        ok(self, athena('tidy', cwd=self.root))
        hot = findings.read_text(encoding='utf-8').splitlines()
        self.assertLessEqual(findings.stat().st_size, 128 * 1024)
        self.assertTrue(hot and hot[-1] == rows[-1], 'the newest findings stay hot')
        cold = [line for f in sorted((self.root / '.ai_state/archive').glob('findings-*.jsonl'))
                for line in f.read_text(encoding='utf-8').splitlines()]
        self.assertEqual(sorted(cold + hot), sorted(rows), 'no finding is lost')
        old_month = json.loads(rows[0])['at'][:7]
        self.assertFalse((self.root / '.ai_state/.runtime/findings.lock').exists())
        self.assertTrue((self.root / f'.ai_state/archive/findings-{old_month}.jsonl').is_file())

    def test_findings_rotation_waits_for_the_accept_lock(self):
        now = datetime.datetime.now(datetime.timezone.utc)
        old = (now - datetime.timedelta(days=120)).isoformat().replace('+00:00', 'Z')
        findings = self.root / '.ai_state/findings.jsonl'
        findings.write_text(''.join(json.dumps({'run': f'r-{i}', 'at': old}) + '\n' for i in range(3)), encoding='utf-8')
        lock = self.runtime / 'findings.lock'
        lock.mkdir(parents=True)  # a review accept holds the lock while it appends
        tidy = subprocess.Popen(['node', str(CLI), 'tidy'], cwd=str(self.root), env=ENV, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        time.sleep(0.5)
        self.assertIsNone(tidy.poll(), 'tidy waits for the lock instead of rewriting findings.jsonl')
        late = json.dumps({'run': 'late', 'at': now.isoformat().replace('+00:00', 'Z')})
        with findings.open('a', encoding='utf-8') as f:
            f.write(late + '\n')
        lock.rmdir()
        out, err = tidy.communicate(timeout=60)
        self.assertEqual(tidy.returncode, 0, err)
        self.assertEqual(findings.read_text(encoding='utf-8').splitlines(), [late], 'the finding appended under the lock survives')
        self.assertEqual(len((self.root / f'.ai_state/archive/findings-{old[:7]}.jsonl').read_text().splitlines()), 3)

    def test_findings_rotation_skips_when_lock_stays_held(self):
        old = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=120)).isoformat()
        findings = self.root / '.ai_state/findings.jsonl'
        findings.write_text(json.dumps({'run': 'r', 'at': old}) + '\n', encoding='utf-8')
        (self.runtime / 'findings.lock').mkdir(parents=True)
        out = ok(self, athena('tidy', cwd=self.root)).stdout
        self.assertIn('rotation skipped', out)
        self.assertEqual(len(findings.read_text(encoding='utf-8').splitlines()), 1)
        self.assertTrue((self.runtime / 'findings.lock').is_dir())


if __name__ == '__main__':
    unittest.main()
