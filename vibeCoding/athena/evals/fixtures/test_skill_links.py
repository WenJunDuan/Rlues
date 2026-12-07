"""The routed skill docs are reachable through real relative links in the built artifacts."""
from pathlib import Path
import re
import tempfile
import unittest

from test_build import RELEASE, build
from test_skill_index import NEWLY_HIDDEN

ROUTERS = ('pace', 'athena-dev', 'athena-session')
SKILL_LINK = re.compile(r'\[[^\]\n]+\]\((\.\./([\w-]+)/SKILL\.md)\)')


def linked_skills(skills: Path) -> set[str]:
    reached = set()
    for name in ROUTERS:
        router = skills / name / 'SKILL.md'
        body = router.read_text(encoding='utf-8').split('---\n', 2)[2]
        for rel, target in SKILL_LINK.findall(body):
            if not (router.parent / rel).is_file():
                raise AssertionError(f'{name}: broken skill link {rel}')
            reached.add(target)
    return reached


class SkillLinks(unittest.TestCase):
    def test_routes_cover_hidden_skills_shipped_by_each_platform(self):
        with tempfile.TemporaryDirectory() as tmp:
            dist = Path(tmp)
            result = build(dist)
            self.assertEqual(result.returncode, 0, result.stderr)
            for platform, package in (
                ('claude', '.claude/skills'), ('claude-plugin', 'skills'),
                ('codex', '.codex/skills'), ('codex-plugin', 'skills'), ('pi', 'plugin/skills'),
            ):
                with self.subTest(platform=platform):
                    skills = dist / platform / RELEASE / package
                    expected = NEWLY_HIDDEN if platform != 'pi' else {
                        'architect-doc', 'athena-requirements', 'athena-vm', 'brainstorm', 'roadmap',
                    }
                    self.assertEqual(expected - linked_skills(skills), set())

    def test_broken_skill_link_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            skills = Path(tmp)
            for name in ROUTERS:
                (skills / name).mkdir()
                body = '[deps-check](../deps-check/SKILL.md)' if name == 'athena-dev' else ''
                (skills / name / 'SKILL.md').write_text(f'---\nname: {name}\n---\n{body}\n', encoding='utf-8')
            with self.assertRaisesRegex(AssertionError, 'athena-dev: broken skill link'):
                linked_skills(skills)
