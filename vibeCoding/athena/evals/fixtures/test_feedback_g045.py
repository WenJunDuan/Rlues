"""G-045: resume copied the design front matter `path` into _index; a hand-written design without it
left _index.path empty, and H1 then refused every writer. resume now refuses until the design names a path.
"""
import re
import unittest

from gate_harness import athena, tmpdir
from test_state_cli import fm, ok, v2project


class ResumeNeedsDesignPath(unittest.TestCase):
    def setUp(self):
        self.root = v2project(tmpdir(self))
        ok(self, athena('sprint', 'start', 'r/x', '--slug', 's-x', '--path', 'Bugfix', cwd=self.root))
        ok(self, athena('sprint', 'pause', '--resume-when', 'later', cwd=self.root))
        self.design = self.root / '.ai_state/sprints/s-x/design.md'

    def test_resume_restores_path(self):
        ok(self, athena('sprint', 'resume', 's-x', cwd=self.root))
        self.assertEqual(fm(self.root / '.ai_state/_index.md')['path'], 'Bugfix')

    def test_resume_without_design_path_is_refused_and_changes_nothing(self):
        self.design.write_text(re.sub(r'^path: .*\n', '', self.design.read_text(), count=1, flags=re.M))
        run = athena('sprint', 'resume', 's-x', cwd=self.root)
        self.assertEqual(run.returncode, 2)
        self.assertIn('front matter path', run.stderr)
        self.assertEqual(fm(self.root / '.ai_state/_index.md')['sprint'], '')
        self.assertEqual(fm(self.design)['status'], 'paused')


if __name__ == '__main__':
    unittest.main()
