"""CC resident budget: CLAUDE.md, unscoped rules and the model-callable skill index."""
from pathlib import Path
import re
import subprocess
import tempfile
import unittest

from gate_harness import ATHENA, ENV, RELEASE

BUDGET = 3_072


def build(src, out):
    run = subprocess.run(['node', str(Path(src) / 'build.mjs'), '--src', str(src), '--out', str(out), '--platform', 'cc'],
                         capture_output=True, text=True, env=ENV)
    if run.returncode:
        raise AssertionError(run.stderr)
    return Path(out) / 'claude' / RELEASE / '.claude'


def frontmatter(file: Path) -> str:
    header = re.match(r'\A---\n(.*?)^---[ \t]*$', file.read_text(encoding='utf-8'), re.M | re.S)
    return header.group(1) if header else ''


def unscoped_rules(claude: Path) -> list[Path]:
    # Rules in this package use a YAML list of paths; an empty or missing list is unscoped.
    paths = re.compile(r'(?m)^paths:[ \t]*(?:\[[ \t]*[^\s\]\n][^\]\n]*\]|\n[ \t]*-[ \t]+\S)')
    return sorted(f for f in (claude / 'rules').rglob('*.md') if not paths.search(frontmatter(f)))


def resident(claude: Path) -> dict[str, int]:
    """Count file bytes and each visible skill's `name: description\n` index entry."""
    files = [claude / 'CLAUDE.md', *unscoped_rules(claude)]
    sizes = {str(f.relative_to(claude)): f.stat().st_size for f in files}
    for skill in sorted((claude / 'skills').glob('*/SKILL.md')):
        header = frontmatter(skill)
        if re.search(r'(?im)^disable-model-invocation:[ \t]+true[ \t]*(?:#.*)?$', header):
            continue
        description = re.search(r'(?m)^description:[ \t]+([^ \t|>\n].*)$', header)
        if not description:
            raise AssertionError(f'{skill}: expected a single-line description in the skill frontmatter')
        entry = f'{skill.parent.name}: {description.group(1)}\n'
        sizes[str(skill.relative_to(claude))] = len(entry.encode('utf-8'))
    return sizes


class ResidentBudget(unittest.TestCase):
    def assert_fits_budget(self, claude):
        sizes = resident(claude)
        total = sum(sizes.values())
        self.assertLessEqual(total, BUDGET, f'{total} B resident: {sizes}')

    def test_cc_resident_instructions_fit_the_budget(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assert_fits_budget(build(ATHENA, Path(tmp) / 'dist'))

    def test_cc_resident_constitution_requires_confirmation_for_rewriting_pushed_history(self):
        with tempfile.TemporaryDirectory() as tmp:
            claude = build(ATHENA, Path(tmp) / 'dist')
            self.assertIn('改写已推送历史先确认', (claude / 'CLAUDE.md').read_text(encoding='utf-8'))
            self.assert_fits_budget(claude)

    def test_cc_has_no_unscoped_rules(self):
        with tempfile.TemporaryDirectory() as tmp:
            claude = build(ATHENA, Path(tmp) / 'dist')
            self.assertEqual([f.relative_to(claude).as_posix() for f in unscoped_rules(claude)], [])

    def test_guard_turns_red_when_any_resident_input_grows(self):
        root = 'CLAUDE.md'
        rule = 'rules/nested/test.md'
        skill = 'skills/visible/SKILL.md'
        initial = {
            root: '# Athena\n',
            rule: '# Unscoped\n',
            skill: '---\nname: visible\ndescription: Visible\n---\n',
            'rules/scoped.md': '---\npaths:\n  - "**/*.md"\n---\n' + 'x' * BUDGET,
            'skills/hidden/SKILL.md': '---\nname: hidden\ndisable-model-invocation: true\ndescription: ' + 'x' * BUDGET + '\n---\n',
        }
        for target in (root, rule, skill):
            with self.subTest(target=target), tempfile.TemporaryDirectory() as tmp:
                claude = Path(tmp)
                for rel, content in initial.items():
                    dest = claude / rel
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_text(content, encoding='utf-8')
                self.assertEqual(set(resident(claude)), {root, rule, skill})
                self.assert_fits_budget(claude)
                padding = '字' * (BUDGET // 3)
                enlarged = initial[target].replace('Visible', padding) if target == skill else initial[target] + padding
                (claude / target).write_text(enlarged, encoding='utf-8')
                with self.assertRaisesRegex(AssertionError, 'B resident'):
                    self.assert_fits_budget(claude)


if __name__ == '__main__':
    unittest.main()
