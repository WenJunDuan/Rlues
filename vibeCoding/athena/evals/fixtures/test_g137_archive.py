"""G-137: project-configured sprint storage and readers."""
import json
import os
import tarfile
import unittest

from gate_harness import athena, git, tmpdir
from test_state_cli import MONTH, ok, ship_ready, snapshot, v2project


def configure(root, value):
    file = root / '.ai_state/_index.md'
    text = file.read_text()
    file.write_text(text.replace('---\n', '---\nsprint_archive: ' + json.dumps(value) + '\n', 1))


class ArchiveLocation(unittest.TestCase):
    def start(self, root, item='x', slug='s-x'):
        ok(self, athena('sprint', 'start', f'r/{item}', '--slug', slug, cwd=root))
        ship_ready(self, root, slug)

    def test_AC1_external_archive_ship_tidy_and_status(self):
        base = tmpdir(self)
        root = v2project(base)
        dest = base / 'cold archive'
        configure(root, str(dest))
        self.start(root)
        ok(self, athena('ship', cwd=root))
        self.assertFalse((root / '.ai_state/archive/sprints').exists())
        archived = dest / MONTH / 's-x'
        self.assertTrue((archived / 'evidence.yaml').is_file())
        self.assertIn(str(archived), ok(self, athena('status', '--archive', cwd=root)).stdout)
        self.assertIn('s-x', ok(self, athena('status', '--metrics', cwd=root)).stdout)
        again = athena('sprint', 'start', 'r/y', '--slug', 's-x', cwd=root)
        self.assertNotEqual(again.returncode, 0)
        self.assertIn('already exists', again.stderr)
        old = dest / '2020-01/old'
        old.mkdir(parents=True)
        (old / 'log.md').write_text('historical log\n')
        ok(self, athena('tidy', cwd=root))
        self.assertFalse(old.exists())
        self.assertTrue((dest / '2020-01.tar.gz').exists())
        self.assertIn('old', ok(self, athena('status', '--archive', cwd=root)).stdout)

    def test_AC1_monthly_pack_multiple_sprints(self):
        root = v2project(tmpdir(self))
        configure(root, 'monthly')
        # Both fixtures use a Feature design (Bugfix supplies AC1 itself).
        item_file = root / '.ai_state/roadmap/r/items.yaml'
        item_file.write_text(item_file.read_text().replace('path: Bugfix', 'path: Feature'))
        for item, slug in [('x', 's-x'), ('y', 's-y')]:
            self.start(root, item, slug)
            ok(self, athena('ship', cwd=root))
        state = root / '.ai_state'
        self.assertFalse((state / 'archive/sprints').exists())
        pack = state / f'archive/{MONTH}.tar.gz'
        with tarfile.open(pack) as tar:
            for slug in ('s-x', 's-y'):
                self.assertIsNotNone(tar.getmember(f'{MONTH}/{slug}/evidence.yaml'))
        status = ok(self, athena('status', '--archive', cwd=root)).stdout
        self.assertIn('s-x', status)
        self.assertIn('s-y', status)
        self.assertIn('s-y', ok(self, athena('status', '--metrics', cwd=root)).stdout)

    def test_AC1_relative_path_and_ignored_files(self):
        root = v2project(tmpdir(self))
        configure(root, '.ai_state/archive/private-sprints')
        self.start(root)
        # Ignore a file only by its old path; moving it must preserve the ignore.
        (root / '.git/info/exclude').write_text('.ai_state/sprints/s-x/local.txt\n')
        (root / '.ai_state/sprints/s-x/local.txt').write_text('local\n')
        ok(self, athena('ship', cwd=root))
        moved = root / f'.ai_state/archive/private-sprints/{MONTH}/s-x/local.txt'
        self.assertEqual(moved.read_text(), 'local\n')
        self.assertEqual(git(root, 'check-ignore', str(moved), check=False).returncode, 0)
        self.assertFalse((root / '.ai_state/archive/sprints').exists())

    def test_AC1_monthly_refuses_ignored_data_before_writes(self):
        root = v2project(tmpdir(self))
        self.start(root)
        configure(root, 'monthly')
        # Use local exclude so the existing evidence remains bound to the source tree.
        (root / '.git/info/exclude').write_text('local.txt\n')
        (root / '.ai_state/sprints/s-x/local.txt').write_text('local\n')
        before = snapshot(root)
        run = athena('ship', cwd=root)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn('ignored files', run.stderr)
        self.assertEqual(snapshot(root), before)

    def test_AC1_reject_unsafe_or_linked_targets_before_ship(self):
        base = tmpdir(self)
        for i, target in enumerate(('home', '/etc/athena-archive', 'other', 'link', 'month-link')):
            with self.subTest(target=target):
                root = v2project(base, f'project-{i}')
                other = v2project(base, f'other-{i}')
                link = base / f'link-{i}'
                link.symlink_to(other, target_is_directory=True)
                cold = base / f'cold-{i}'
                cold.mkdir()
                (cold / MONTH).symlink_to(other, target_is_directory=True)
                dest = {'home': os.environ['HOME'], 'other': str(other / 'cold'),
                        'link': str(link / 'cold'), 'month-link': str(cold)}.get(target, target)
                # Switch configuration only after valid evidence, leaving source tree unchanged.
                self.start(root)
                configure(root, dest)
                before = snapshot(root)
                run = athena('ship', cwd=root)
                self.assertNotEqual(run.returncode, 0, run.stdout)
                self.assertIn('archive', run.stderr)
                self.assertEqual(snapshot(root), before)
                self.assertFalse((other / 'cold').exists())


if __name__ == '__main__':
    unittest.main()
