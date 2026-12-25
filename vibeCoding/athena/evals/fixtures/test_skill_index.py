"""Claude's rendered skill index and the polish-worker preload contract."""
from pathlib import Path
import re
import tempfile
import unittest

from test_build import RELEASE, build
from test_resident_budget import frontmatter

VISIBLE = {
    'athena-dev', 'pace', 'athena-session', 'athena-review', 'athena-status',
    'athena-runtime-verify', 'codex-exec', 'polish',
    'context7', 'playwright', 'ui-design',
}
NEWLY_HIDDEN = {
    'athena-setup', 'athena-vm', 'deps-check', 'grok-exec', 'llm-as-a-verifier',
    'augment', 'brainstorm', 'roadmap', 'athena-requirements',
    'architect-doc',
}
DISABLE = re.compile(r'^disable-model-invocation: (.*)$', re.M)


class SkillIndex(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.dist = Path(tmp.name)
        result = build(cls.dist)
        assert result.returncode == 0, result.stderr

    def test_claude_index_and_polish_preload(self):
        for platform, package in (('claude', '.claude'), ('claude-plugin', '.')):
            root = self.dist / platform / RELEASE / package
            headers = {f.parent.name: frontmatter(f) for f in (root / 'skills').glob('*/SKILL.md')}
            with self.subTest(platform=platform):
                hidden = {name for name, header in headers.items() if DISABLE.findall(header) == ['true']}
                self.assertEqual(hidden, NEWLY_HIDDEN | {'athena-init'})
                self.assertEqual(headers.keys() - hidden, VISIBLE)
                entries = []
                for name in sorted(VISIBLE):
                    description, = re.findall(r'^description: (.+)$', headers[name], re.M)
                    self.assertLessEqual(len(description.encode('utf-8')), 60, name)
                    entries.append(f'{name}: {description}\n')
                self.assertLessEqual(len(''.join(entries).encode('utf-8')), 800)
                self.assertRegex(frontmatter(root / 'agents/polish-worker.md'), r'(?m)^skills: \[polish\]$')

    def test_other_platforms_add_no_invocation_flags(self):
        for platform, package in (('codex', '.codex/skills'), ('codex-plugin', 'skills'), ('pi', 'plugin/skills')):
            root = self.dist / platform / RELEASE / package
            with self.subTest(platform=platform):
                self.assertEqual({f.parent.name for f in root.glob('*/SKILL.md') if DISABLE.search(frontmatter(f))},
                                 {'athena-init'})
