"""Ledger diet (athena-ledger-diet-v AC2, AC3): ship digest line, tidy retention of .runtime and findings."""
import datetime
import json
import os
from pathlib import Path
import time
import unittest

from gate_harness import athena, git, tmpdir
from test_state_cli import MONTH, ok, ship_ready, v2project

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
        archived = root / '.ai_state/.runtime/archive/evidence/s-x.jsonl'
        self.assertLess(time.time() - archived.stat().st_mtime, 600, 'the 30-day window starts at archiving')
        git(root, 'add', '-A', '.ai_state')
        self.assertIn(f'.ai_state/archive/digest-{MONTH}.jsonl', git(root, 'diff', '--cached', '--name-only').stdout, 'digest travels with git')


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
        old = self.write('archive/evidence/old.jsonl', days=31)
        recent = self.write('archive/evidence/recent.jsonl', days=20)
        snapshot = self.write('snapshots/config-events.jsonl', days=400)
        ok(self, athena('tidy', cwd=self.root))
        self.assertFalse(accepted.exists(), 'an accepted run needs no files.json')
        self.assertTrue(packet.exists())
        self.assertTrue(pending.exists(), 'a run not yet accepted keeps its files.json')
        empty = [str(d.relative_to(self.runtime)) for d, subdirs, files in os.walk(self.runtime)
                 for d in [Path(d)] if not subdirs and not files and not d.name.endswith('.lock')]
        self.assertEqual(empty, [])
        self.assertTrue(lock.is_dir(), 'an accept lock is never removed')
        self.assertFalse(old.exists(), 'archived evidence older than 30 days is removed')
        self.assertTrue(recent.exists(), 'archived evidence keeps 30 days, not 14')
        self.assertTrue(snapshot.exists())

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
        self.assertTrue((self.root / f'.ai_state/archive/findings-{old_month}.jsonl').is_file())


if __name__ == '__main__':
    unittest.main()
