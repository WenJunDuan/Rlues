"""athena-10-1 S5 prompts-v2: constitution, rules, skills, agents (design §9)."""
import re
from pathlib import Path
import tempfile
import unittest

from test_build import ATHENA, RELEASE, build

STALE = re.compile(r'9\.9\.[0-9]|delivery-gate|spec-gate|review-binding|tdd-evidence|review-packet|cleanup-pass\.md|route-note|route_history|'
                   r'checklist\.yaml|\bcritic\b|evaluator|spec-compliance|docs_researcher|pr_explorer|compound/|current_sprint_slug|'
                   r'evidence\.yaml|implementation-review|session-log|subagent-tracker|athena-checkpoint|athena-issue|athena-preferences|'
                   r'antigravity|gate-contracts|execution-contracts|platform-contracts|state-contract|setup-athena\.py|铁律\[|INTJ')
REMOVED_SKILLS = ('antigravity', 'athena-preferences', 'athena-checkpoint', 'athena-issue', 'compound', 'athena-migrate')
ROOTS = {'claude': '.claude', 'codex': '.codex'}


class Prompts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.dist = Path(cls.tmp.name) / 'dist'
        run = build(cls.dist)
        assert run.returncode == 0, run.stderr

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def out(self, platform):
        return self.dist / platform / RELEASE

    def constitutions(self):
        return {'claude': self.out('claude') / '.claude/CLAUDE.md', 'codex': self.out('codex') / '.codex/AGENTS.md',
                'pi': self.out('pi') / 'plugin/core/IRON.md'}

    def test_ac1_one_constitution_three_platforms(self):
        texts = {p: f.read_text(encoding='utf-8') for p, f in self.constitutions().items()}
        normal = {p: re.sub(r'(?m)^规范：[^\n]+?）；', '', re.sub(r'\S*/skills/', '<SKILLS>/', t))
                  for p, t in texts.items()}
        self.assertEqual(len(set(normal.values())), 1, 'three constitutions differ beyond the platform pointers')
        for p, t in texts.items():
            with self.subTest(platform=p):
                # 2026-12-22 baseline after writer exception and platform rules pointers.
                self.assertLessEqual(len(t.encode()), {'claude': 1322, 'codex': 1427, 'pi': 1460}[p])
                self.assertNotIn('INTJ', t)
                self.assertNotIn('/goal', t)
                self.assertIsNone(re.search(r'\*\*[^*]*[A-Z]{4,}', t), 'no all-caps emphasis')
                self.assertIn('AC 写行为，不写命令', t)          # K15 (10.4): AC shape
                self.assertIn('范围内的后续现在做完', t)         # K3: named early-stop shape
                self.assertIn('不悄悄缩小、扩大或替换', t)     # K12 (10.1.5)
                self.assertIn('只对 AC，最多 3 轮', t)            # K16 (10.12): agrees with the routes.md closing review
                self.assertIn('事实带出处', t)                   # NV-C16
                self.assertIn('.ai_state/_index.md', t)          # K1: state entry pointer

    def test_rules_pointer_only_on_platforms_without_paths(self):
        constitutions = self.constitutions()
        cc_plugin = self.out('claude-plugin') / 'constitution.md'
        for platform, f in [('claude', constitutions['claude']), ('claude-plugin', cc_plugin)]:
            with self.subTest(platform=platform):
                self.assertNotIn('规范：', f.read_text(encoding='utf-8'))
        for platform, directory in [('codex', '~/.codex/standards'), ('pi', '~/.athena/current/pi/config/rules')]:
            with self.subTest(platform=platform):
                text = constitutions[platform].read_text(encoding='utf-8')
                self.assertIn(f'规范：{directory}/（CC 按 paths 自动加载；其他平台按 `_index.md` 需要时读）；', text)

    def test_ac2_rules_budget_and_provenance(self):
        rules = sorted((ATHENA / 'core/package/rules').glob('*.md'))
        self.assertLessEqual(sum(len(f.read_text(encoding='utf-8').splitlines()) for f in rules), 300)
        prov = (ATHENA / 'core/rules.md').read_text(encoding='utf-8')
        rows = [l for l in prov.splitlines() if re.match(r'^\| [KR]\d+ \|', l)]
        self.assertGreaterEqual(len(rows), 20)
        for row in rows:
            with self.subTest(row=row[:20]):
                self.assertEqual(row.count('|'), 6, 'id | rule | failure | delete-when | where')
        self.assertTrue((self.out('codex') / '.codex/standards/coding.md').is_file())
        self.assertTrue((self.out('claude') / '.claude/rules/coding.md').is_file())
        self.assertTrue((self.out('pi') / 'config/rules/coding.md').is_file())
        self.assertFalse((self.out('claude') / '.claude/rules.md').exists(), 'provenance is not installed')

    def test_ac3_skills_shape(self):
        total = 0
        for platform, root in ROOTS.items():
            skills = self.out(platform) / root / 'skills'
            for name in REMOVED_SKILLS:
                self.assertFalse((skills / name).exists(), f'{platform} ships removed skill {name}')
            for skill in sorted(skills.glob('*/SKILL.md')):
                text = skill.read_text(encoding='utf-8')
                with self.subTest(skill=f'{platform}/{skill.parent.name}'):
                    self.assertLessEqual(len(text.splitlines()), 60)
                    self.assertLessEqual(len(skill.read_bytes()), 5000)
                    self.assertEqual(re.search(r'^name:\s*(.+)$', text, re.M).group(1), skill.parent.name)
                    m = re.search(r'^description:\s*(.+)$', text, re.M)
                    self.assertTrue(m)
                    if platform == 'claude':
                        total += len(m.group(1))
        self.assertLessEqual(total, 4500)
        stages = self.out('claude') / '.claude/skills/pace/references/stages.md'
        self.assertIn('由 `core/pace/stages.yaml` 生成', stages.read_text(encoding='utf-8'))

    def test_all_skill_entrypoints_budget(self):
        # Include adapters, project packs, Pi and plugin shells, not only CC/CX.
        roots = [ATHENA / 'core/package', ATHENA / 'adapters', *self.dist.glob('*/*')]
        for root in roots:
            total = 0
            for skill in sorted(root.rglob('SKILL.md')):
                text = skill.read_text(encoding='utf-8')
                with self.subTest(root=str(root), skill=str(skill)):
                    self.assertLessEqual(len(skill.read_bytes()), 5000)
                    self.assertLessEqual(len(text.splitlines()), 60)
                    name = re.search(r'^name:\s*(.+)$', text, re.M)
                    self.assertIsNotNone(name)
                    self.assertEqual(name.group(1), skill.parent.name)
                    description = re.search(r'^description:\s*(.+)$', text, re.M)
                    self.assertIsNotNone(description)
                    total += len(description.group(1))
            self.assertLessEqual(total, 4500, str(root))

    def test_product_pack_scope_and_links(self):
        products = {'quantum-codegen', 'quantum-data', 'biz-delivery-loop'}
        for platform, root, global_dir in (
            ('claude', '.claude', '.claude/skills'), ('codex', '.codex', '.codex/skills'),
            ('pi', '', 'plugin/skills'), ('claude-plugin', '', 'skills'), ('codex-plugin', '', 'skills')):
            base = self.out(platform)
            global_skills = base / global_dir
            self.assertTrue(products.isdisjoint(p.name for p in global_skills.iterdir()))
            index = ''.join(p.parent.name + ': ' + re.search(r'^description: (.*)$', p.read_text(), re.M).group(1) + '\n'
                            for p in global_skills.glob('*/SKILL.md'))
            self.assertLessEqual(len(index.encode()), 3500)
            pack = base / root / 'project-packs/quantum/skills'
            self.assertEqual({p.name for p in pack.iterdir()}, products)
            for f in pack.rglob('*.md'):
                for link in re.findall(r'\]\((?!https?:)([^)#\s]+\.md)', f.read_text()):
                    self.assertTrue((f.parent / link).is_file(), f'{f}: {link}')
            self.assertIn('../quantum-codegen/SKILL.md', (pack / 'biz-delivery-loop/SKILL.md').read_text())

    def test_ac3_no_stale_references_in_dist(self):
        for platform in ('claude', 'codex', 'pi'):
            base = self.out(platform)
            for f in sorted(base.rglob('*')):
                rel = f.relative_to(base).as_posix()
                if not f.is_file() or f.suffix not in {'.md', '.toml', '.yaml'} or rel.startswith(('RELEASE', 'CHANGELOG', 'AI-MIGRATION', 'INSTALL', 'MIGRATION', 'README', 'GENERATED')) \
                        or '/core/gate/' in f'/{rel}' or rel.startswith(('templates/', 'plugin/core/gate/')):
                    continue
                with self.subTest(file=f'{platform}/{rel}'):
                    hit = STALE.search(f.read_text(encoding='utf-8'))
                    self.assertIsNone(hit, hit and hit.group(0))

    def test_ac3_skill_links_resolve(self):
        """Markdown links and bare references/…md / ../skill/…md paths resolve in every dist."""
        for platform, skills in (('claude', '.claude/skills'), ('codex', '.codex/skills'), ('pi', 'plugin/skills')):
            base = self.out(platform) / skills
            for f in sorted(base.rglob('*.md')):
                text = f.read_text(encoding='utf-8')
                links = set(re.findall(r'\]\((?!https?:)([^)#\s]+\.md)', text))
                if f.name == 'SKILL.md':
                    links |= set(re.findall(r'(?<![\w/~.])((?:references|\.\./[\w-]+(?:/references)?)/[\w.-]+\.md)', text))
                for link in sorted(links):
                    with self.subTest(platform=platform, file=f.relative_to(base).as_posix(), link=link):
                        self.assertTrue((f.parent / link).resolve().is_file())

    def test_build_rejects_bad_maps(self):
        import json, shutil
        cases = {
            'dir key to file target': ('cx', 'rename', {'rules/': 'standards'}, 'both end with'),
            'key matches nothing': ('cc', 'rename', {'nope/': 'x/'}, 'matches no core file'),
            'core_map with core true': ('cc', 'core_map', {'rules/': 'r/'}, 'core_map is for platforms'),
            'escaping target': ('pi', 'core_map', {'rules/': '../x/'}, 'invalid core_map entry'),
            'exclude matches nothing': ('cc', 'exclude', ['rules/nope.md'], 'exclude rules/nope.md matches no core file'),
            'exclude on core_map platform': ('pi', 'exclude', ['rules/_index.md'], 'exclude is for platforms'),
        }
        for label, (platform, key, table, message) in cases.items():
            with self.subTest(case=label), tempfile.TemporaryDirectory() as tmp:
                src = Path(tmp) / 'athena'
                shutil.copytree(ATHENA, src, ignore=shutil.ignore_patterns('evals', '__pycache__'))
                cfg = src / 'adapters' / platform / 'platform.json'
                data = json.loads(cfg.read_text(encoding='utf-8'))
                data[key] = table
                cfg.write_text(json.dumps(data), encoding='utf-8')
                run = build(Path(tmp) / 'dist', src)
                self.assertEqual(run.returncode, 2, run.stderr)
                self.assertIn(message, run.stderr)

    def test_rename_collision_with_adapter_file_fails(self):
        import shutil
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / 'athena'
            shutil.copytree(ATHENA, src, ignore=shutil.ignore_patterns('evals', '__pycache__'))
            (src / 'adapters/cc/package/CLAUDE.md').write_text('clash\n', encoding='utf-8')
            run = build(Path(tmp) / 'dist', src)
            self.assertNotEqual(run.returncode, 0)
            self.assertIn('CLAUDE.md', run.stderr)

    def test_ac4_agents(self):
        cc = sorted(p.stem for p in (self.out('claude') / '.claude/agents').glob('*.md'))
        cx = sorted(p.stem for p in (self.out('codex') / '.codex/agents').glob('*.toml'))
        pi = sorted(p.stem for p in (self.out('pi') / 'plugin/prompts').glob('*.md'))
        self.assertEqual(cc, ['architect', 'generator', 'polish-worker', 'reviewer'])
        self.assertEqual(cx, ['architect', 'generator', 'polish_worker', 'reviewer'])
        self.assertEqual(pi, ['architect', 'generator', 'polish-worker', 'reviewer'])
        for name in cc:
            head = (self.out('claude') / '.claude/agents' / f'{name}.md').read_text(encoding='utf-8').split('---')[1]
            with self.subTest(agent=name):
                self.assertIn('omitClaudeMd: true', head)
                if name == 'architect':
                    self.assertNotIn('skills:', head)
                if name == 'polish-worker':
                    self.assertIn('skills: [polish]', head)
                self.assertNotIn('architect-doc', head)
                self.assertNotRegex(head, r'(?m)^model:(?![ \t]*inherit\b)')
                # without it a sub-agent inherits the main session's level (code.claude.com sub-agents)
                self.assertIn({'architect': 'effort: high', 'reviewer': 'effort: high'}.get(name, 'effort: medium'), head)
        execution = (self.out('claude') / '.claude/skills/pace/references/execution.md').read_text(encoding='utf-8')
        self.assertIn('每次写明 model 与 effort', execution)   # user 2026-12-22, models.md
        self.assertIn('commit 署名按你会话的 attribution 规则', execution)

    def test_ac5_consolidation_lines(self):
        skills = self.out('claude') / '.claude/skills'
        read = lambda rel: (skills / rel).read_text(encoding='utf-8')
        grok = read('grok-exec/SKILL.md')
        for needle in ('grok models', '402', '最后一个顶层 JSON 对象', 'cherry-pick', 'tdd-evidence' if False else '不在仓库任何位置写证据'):
            self.assertIn(needle, grok)
        codex = read('codex-exec/SKILL.md')
        for needle in ('< /dev/null', 'read-only', '异族', 'packet 绑树', 'scripts/writer.sh', 'git status'):
            self.assertIn(needle, codex)
        for old in ('commit-tree', 'reset -q', 'danger-full-access'):
            self.assertNotIn(old, codex)
        writers = read('pace/references/writers.md')
        for needle in ('check:slice', '会话末统一跑', '待验证', 'stderr', 'HEAD'):
            self.assertIn(needle, writers)
        deps = read('deps-check/SKILL.md')
        for needle in ('全组件清单', '标来源', '私有或未文档化契约', '一个主版本'):
            self.assertIn(needle, deps)
        vm = read('athena-vm/SKILL.md')
        self.assertIn('apt 源优先级', vm)
        self.assertIn('镜像变量', vm)
        install = (self.out('athena') / 'INSTALL.md').read_text(encoding='utf-8')
        for needle in ('`gtimeout`', '`!` 前缀命令没有 TTY'):
            self.assertIn(needle, install)
        self.assertIn('order_note', (ATHENA / 'core/pace/stages.yaml').read_text(encoding='utf-8'))
        self.assertIn('- AC1:', read('pace/SKILL.md') + (ATHENA / 'core/package/skills/pace/references').joinpath('gates.md').read_text(encoding='utf-8'))

    def test_pd1_rule_indexes_match_platform_loading(self):
        rules = self.out('claude') / '.claude/rules'
        self.assertFalse((rules / 'session-workflow.md').exists())
        self.assertFalse((rules / '_index.md').exists(), 'CC loads rules by paths; the index is for Codex / Pi')
        self.assertIn('严重度', (rules / 'coding.md').read_text(encoding='utf-8'))
        for index in (self.out('codex') / '.codex/standards/_index.md', self.out('pi') / 'config/rules/_index.md'):
            with self.subTest(index=index.parts[-3]):
                text = index.read_text(encoding='utf-8')
                self.assertNotIn('session-workflow', text)
                self.assertIn('athena-session', text)
                for name in ('git.md', 'shell.md'):
                    self.assertNotIn(name, text)
                    self.assertFalse((index.parent / name).exists())
        for p, f in self.constitutions().items():
            with self.subTest(platform=p):
                self.assertIn('athena-session', f.read_text(encoding='utf-8'))

    def test_pd1_session_skill_shape(self):
        # 10.10: athena-session keeps the session layer only; how to work lives in pace.
        refs = ('open', 'models', 'unattended', 'collab', 'user', 'close', 'closing-review')
        work = ('intake', 'routes', 'stack', 'writers', 'supervise', 'verify', 'merge-review', 'release', 'context', 'instruction-audit')
        for platform, skills in (('claude', '.claude/skills'), ('codex', '.codex/skills'), ('pi', 'plugin/skills'),
                                 ('claude-plugin', 'skills'), ('codex-plugin', 'skills')):
            skill = self.out(platform) / skills / 'athena-session'
            with self.subTest(platform=platform):
                text = (skill / 'SKILL.md').read_text(encoding='utf-8')
                self.assertLessEqual(len(text.encode()), 5000)
                self.assertLessEqual(len(text.splitlines()), 60)
                self.assertRegex(text, r'(?m)^name: athena-session$')
                self.assertLessEqual(len(re.search(r'(?m)^description:\s*(.+)$', text).group(1)), 200)
                self.assertIn('开工', text)
                for name in refs:
                    self.assertIn(f'(references/{name}.md)', text)
                self.assertEqual({f.stem for f in (skill / 'references').glob('*.md')}, set(refs))
                pace = skill.parent / 'pace'
                text = (pace / 'SKILL.md').read_text(encoding='utf-8')
                for name in work:
                    self.assertIn(f'(references/{name}.md)', text)
                    self.assertTrue((pace / 'references' / f'{name}.md').is_file())
        root = self.out('claude') / '.claude/skills'
        refs_text = {n: (root / d / 'references' / f'{n}.md').read_text(encoding='utf-8')
                     for d, names in (('athena-session', refs), ('pace', work)) for n in names}
        # Hard constraints the gate reasons point at must survive the move verbatim.
        self.assertIn('packet 发出后到 accept 前，主树不提交任何东西', refs_text['merge-review'])
        self.assertIn('证据命令必须是单条 `athena run --covers ACn -- <cmd>`', refs_text['verify'])
        self.assertIn('合计同时 ≤4', refs_text['writers'])   # user 12-08 CT
        # 10.4 dedup: each of these lives in one place only.
        session = {f.name: f.read_text(encoding='utf-8') for d in ('athena-session', 'pace') for f in (root / d / 'references').glob('*.md')}
        for needle, home in (('合计同时 ≤4', 'writers.md'), ('不过度设计', 'writers.md'), ('| 任务 | 用 | 升级 |', 'models.md')):
            with self.subTest(needle=needle):
                self.assertEqual([n for n, t in session.items() if needle in t], [home])
        self.assertIn('先用表格和用户核对 5 类', refs_text['open'])

    def test_pace_is_the_trunk(self):
        """10.10 AC1 / AC11: one screen, every step of a piece of work, each with an exit condition, an athena command and what to read next."""
        import json
        text = (self.out('claude') / '.claude/skills/pace/SKILL.md').read_text(encoding='utf-8')
        cells = lambda section: [[c.strip() for c in l.strip('|').split('|')] for l in
                                 text.split(f'## {section}\n')[1].split('\n## ')[0].splitlines() if l.startswith('|')][2:]
        steps = cells('主干')
        self.assertEqual([s[0] for s in steps], ['0 收任务', '1 定目标', '2 选路径与技术栈', '3 拆分并行', '4 实现与监督', '5 验证',
                                                    '6 审查', '7 发布与观察', '8 收尾清理', '9 依赖与补丁'])
        for step in steps:
            with self.subTest(step=step[0]):
                self.assertEqual(len(step), 5)
                self.assertTrue(all(step))
                self.assertRegex(step[3], r'`(athena |… --path)')
                self.assertRegex(step[4], r'\]\([^)]+\.md\)')
        # The path table names the same stages the gate enforces.
        data = json.loads(re.sub(r'(?m)^\s*#.*$', '', (ATHENA / 'core/pace/stages.yaml').read_text(encoding='utf-8')))
        rows = {r[0]: r[1] for r in cells('六条路径')}
        self.assertEqual(list(rows), data['paths'])
        for stage in data['stages']:
            if stage['id'] not in ('runtime-verify', 'polish', 'review'):
                continue
            for path, row in rows.items():
                with self.subTest(stage=stage['id'], path=path):
                    row = rows['Refactor'] if row == '同 Refactor' else row
                    self.assertEqual(path in stage['paths'] + stage.get('optional_paths', []), stage['id'] in row)
                    self.assertEqual(path in stage.get('optional_paths', []), f"[{stage['id']}]" in row)
        # and the constitution sends the reader here first
        self.assertRegex((self.out('claude') / '.claude/CLAUDE.md').read_text(encoding='utf-8'), r'流程见 \S+/pace；')

    def test_each_reference_says_when_to_read_it_and_costs_stay_bounded(self):
        """10.10 AC12: resident line → one screen → one file; a session reads no more than it did on 10.9.0."""
        skills = self.out('claude') / '.claude/skills'
        for d in ('pace', 'athena-session'):
            for f in sorted((skills / d / 'references').glob('*.md')):
                if f.name in ('stages.md', 'method.md'):   # generated; the product's shared card, shipped byte for byte
                    continue
                with self.subTest(file=f'{d}/{f.name}'):
                    self.assertRegex(f.read_text(encoding='utf-8').split('\n')[2], r'^> 何时读：')
        source = ATHENA / 'core/package/skills'
        size = sum(f.stat().st_size for d in ('pace', 'athena-session') for f in (source / d).rglob('*') if f.is_file())
        self.assertLessEqual(size, 55_000)
        reads = {'开工': (12_186, ('athena-session/SKILL', 'athena-session/references/open', 'pace/SKILL', 'pace/references/routes')),
                 '派一刀': (8_197, ('pace/references/writers', 'athena-session/references/models', 'pace/references/execution', 'pace/references/supervise')),
                 '收尾': (6_557, ('athena-session/references/close', 'athena-session/references/closing-review', 'pace/references/verify'))}
        for task, (before, files) in reads.items():
            with self.subTest(task=task):
                self.assertLessEqual(sum((source / f'{f}.md').stat().st_size for f in files), before)

    def test_task_shapes_pick_the_way(self):
        """10.10 AC4: each common task maps to a path, agents, writer / reviewer, evidence and what may be skipped."""
        import json
        text = (self.out('claude') / '.claude/skills/pace/references/routes.md').read_text(encoding='utf-8')
        rows = [[c.strip() for c in l.strip('|').split('|')] for l in text.split('## 任务形状')[1].splitlines() if l.startswith('|')][2:]
        for kind in ('修 bug', '小改', '新功能', '重构', '系统级', '调研', '审查', '发版', '依赖升级', '事故止血'):
            self.assertTrue(any(kind in r[0] for r in rows), kind)
        stages = json.loads(re.sub(r'(?m)^\s*#.*$', '', (ATHENA / 'core/pace/stages.yaml').read_text(encoding='utf-8')))['stages']
        reviewed = next(s for s in stages if s['id'] == 'review')['paths']
        for r in rows:
            with self.subTest(task=r[0]):
                self.assertEqual(len(r), 6)
                self.assertTrue(all(r))
                if r[1] in reviewed:   # the gate would refuse the ship
                    self.assertNotIn('审查', r[5])

    def test_each_rule_is_written_once(self):
        """10.10 AC3: no sentence is copied between pace, athena-session and athena-dev; the second place links."""
        seen = {}
        for name in ('pace', 'athena-session', 'athena-dev'):
            for f in sorted((ATHENA / 'core/package/skills' / name).rglob('*.md')):
                if 'templates' in f.parts:
                    continue
                for part in re.split(r'[。；|\n]', re.sub(r'\]\([^)]*\)|[`*\[\]]', '', f.read_text(encoding='utf-8'))):
                    part = part.strip(' -')
                    if len(re.findall(r'[\u4e00-\u9fff]', part)) >= 10:
                        seen.setdefault(part, set()).add(f'{name}/{f.name}')
        self.assertEqual({s: sorted(w) for s, w in seen.items() if len(w) > 1}, {})

    def test_playbooks_match_state_v2(self):
        skills = ATHENA / 'core/package/project-packs/quantum/skills'
        module = (skills / 'quantum-codegen/references/module-playbook.md').read_text(encoding='utf-8')
        page = (skills / 'quantum-codegen/references/page-playbook.md').read_text(encoding='utf-8')
        for playbook in sorted(skills.rglob('*.md')):
            with self.subTest(playbook=playbook.relative_to(skills).as_posix()):
                self.assertNotIn('runtime-verify.md', playbook.read_text(encoding='utf-8'))
        self.assertNotIn('aether/pace', module)
        self.assertNotIn('由 一次独立 review', page)


if __name__ == '__main__':
    unittest.main()

class PromptsV3(unittest.TestCase):
    """athena-10-1-5 S5: wording the 2026-09 model guides advise against stays out of every prompt."""

    BANNED = re.compile(r'think carefully|think step by step|仔细思考|逐步思考|深呼吸|写出(你的)?(完整)?推理|展示(你的)?思考过程', re.I)

    def test_no_reasoning_extraction_or_think_harder(self):
        roots = [ATHENA / 'core/package', ATHENA / 'adapters']
        for root in roots:
            for f in sorted(root.rglob('*')):
                if f.is_file() and f.suffix in ('.md', '.toml'):
                    with self.subTest(file=str(f.relative_to(ATHENA))):
                        self.assertIsNone(self.BANNED.search(f.read_text(encoding='utf-8')))

    def test_codex_writer_defaults(self):
        cx = ATHENA / 'adapters/cx/package'
        skills = ATHENA / 'core/package/skills'
        for name in ('config.toml', 'agents/generator.toml', 'agents/polish_worker.toml'):
            with self.subTest(name=name):
                config = (cx / name).read_text().split('[', 1)[0]
                self.assertRegex(config, r'(?m)^model = "gpt-6\.2-sol"$')
                self.assertRegex(config, r'(?m)^model_reasoning_effort = "high"$')
                self.assertRegex(config, r'(?m)^sandbox_mode = "workspace-write"$')
                self.assertNotIn('plan_mode_reasoning_effort', config)
        models = (skills / 'athena-session/references/models.md').read_text()
        self.assertIn('gpt-6.2-sol', models)
        self.assertIn('gpt-6.3-astra', models)
        self.assertIn('scripts/writer.sh" gpt-6.2-sol high', (skills / 'codex-exec/SKILL.md').read_text())
        writer = (skills / 'codex-exec/scripts/writer.sh').read_text()
        for needle in ('codex exec -m "$model"', 'model_reasoning_effort="$effort"', '-s workspace-write'):
            self.assertIn(needle, writer)
        cc = (ATHENA / 'adapters/cc/package/settings.json').read_text(encoding='utf-8')
        self.assertNotIn('effortLevel', cc)

    def test_yellow_zone_defaults_to_direct(self):
        self.assertIn('主 agent 直做', (ATHENA / 'core/pace/stages.yaml').read_text(encoding='utf-8'))
        self.assertIn('主 agent 直做', (ATHENA / 'core/package/skills/pace/references/execution.md').read_text(encoding='utf-8'))



class Rules103(unittest.TestCase):
    """athena-rules-103-v: R25–R27 provenance; local-only rules folded into athena-session references."""

    REFS = ATHENA / 'core/package/skills/athena-session/references'
    WORK = ATHENA / 'core/package/skills/pace/references'   # 10.10: moved out of athena-session

    def test_ac1_r25_r27_with_source_and_delete_condition(self):
        prov = (ATHENA / 'core/rules.md').read_text(encoding='utf-8')
        for rid, needle in (('R25', '两倍'), ('R26', '变红'), ('R27', 'A11')):
            with self.subTest(rule=rid):
                row = re.search(rf'(?m)^\| {rid} \|.*$', prov)
                self.assertIsNotNone(row)
                cells = [c.strip() for c in row.group(0).strip('|').split('|')]
                self.assertEqual(len(cells), 5)
                self.assertIn(needle, row.group(0))
                self.assertIn('@poteto', cells[2])
                self.assertNotIn(cells[3], ('', '—'), 'delete condition required')
        self.assertIn('四件套', re.search(r'(?m)^\| R27 \|.*$', prov).group(0))
        coding = (ATHENA / 'core/package/rules/coding.md').read_text(encoding='utf-8')
        for needle in ('在一个真实旧错上变红', '技能、rules'):
            self.assertIn(needle, coding)
        verify = (self.WORK / 'verify.md').read_text(encoding='utf-8')
        for needle in ('为何不是两倍', '极差大于效果即停'):   # v2: numbers moved to verify.md
            self.assertIn(needle, verify)

    def test_ac2_session_references_absorb_local_rules(self):
        models = (self.REFS / 'models.md').read_text(encoding='utf-8')
        for needle in ('| 任务 | 用 | 升级 |', 'Opus 5.6 medium', 'Opus 5.6 high', 'Sonnet 5.6 low', 'Fable',
                       '只摘事实带出处', 'design / ADR 由主 agent 写'):
            self.assertIn(needle, models)
        writers = (self.WORK / 'writers.md').read_text(encoding='utf-8')
        self.assertIn('(../../athena-session/references/models.md)', writers)
        self.assertNotIn('| 写者 / 模型 |', writers, 'one model table: models.md')
        verify = (self.WORK / 'verify.md').read_text(encoding='utf-8')
        for needle in ('改共享接口形状', '升合同版本', '删导出', '全量只在会话最后跑一次', '## 实证', '同一用例转绿'):
            self.assertIn(needle, verify)
        self.assertNotIn('reviewer 简报只给本刀', verify, 'packet scope is mechanised by review contract v2')
        audit = (self.WORK / 'instruction-audit.md').read_text(encoding='utf-8')
        for needle in ('## 3. 盲法消融', '预登记', '先机制化，再删文字'):
            self.assertIn(needle, audit)
        skill = (self.REFS.parent / 'SKILL.md').read_text(encoding='utf-8')
        self.assertIn('(references/models.md)', skill)
        for harness_only in ('dep-guard', 'contract-parity'):
            self.assertNotIn(harness_only, verify, 'harness-only lines belong to project rules')
        opened = (self.REFS / 'open.md').read_text(encoding='utf-8')
        for needle in ('往前至少 3 段交接', 'docs/research', 'SPRINTS 的刀名与状态', 'roadmap 中 pending / deferred', '已交付、部分、未做、作废', '对账结论'):
            self.assertIn(needle, opened)

    def test_ac3_no_local_only_rule_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            run = build(Path(tmp) / 'dist')
            self.assertEqual(run.returncode, 0, run.stderr)
            dists = [Path(tmp) / 'dist/claude' / RELEASE / '.claude/rules', Path(tmp) / 'dist/codex' / RELEASE / '.codex/standards',
                     Path(tmp) / 'dist/pi' / RELEASE / 'config/rules']
            for rules in [ATHENA / 'core/package/rules', *dists]:
                for name in ('models.md', 'verify.md', 'session-open.md', 'instruction-audit.md'):   # 10.4: sole source is athena-session references
                    with self.subTest(dir=str(rules), name=name):
                        self.assertTrue(rules.is_dir())
                        self.assertFalse((rules / name).exists())

    def test_docs_security_closing_review_103(self):
        docs = (ATHENA / 'core/package/rules/docs.md').read_text(encoding='utf-8')
        self.assertIn('".athena/**"', docs.split('---')[1])
        self.assertIn('原始日志、大文件、过程叙述', docs)
        self.assertIn('能用类型 / lint 表达就不写注释', (ATHENA / 'core/package/rules/coding.md').read_text(encoding='utf-8'))   # v3: comments load with code
        security = (ATHENA / 'core/package/rules/security.md').read_text(encoding='utf-8')
        self.assertIn('## P0 · agent 通道', security)
        self.assertFalse((ATHENA / 'core/package/rules/closing-review.md').exists(), '10.4: closing review is on demand, not a path-loaded rule')
        closing = (self.REFS / 'closing-review.md').read_text(encoding='utf-8')
        self.assertFalse(closing.startswith('---'), 'no paths frontmatter in a skill reference')
        self.assertIn('(references/closing-review.md)', (self.REFS.parent / 'SKILL.md').read_text(encoding='utf-8'))
        self.assertIn('bug→属性测试', closing)
        self.assertIn('删一半', closing)
        self.assertIn('只记续做状态、AC 与证据摘要、产物路径', docs)   # K9 moved out of the root in 10.4
        session = (ATHENA / 'core/package/skills/athena-session/SKILL.md').read_text(encoding='utf-8')
        self.assertIn('直接执行不用问', session)   # K13 moved out of the root in 10.4
        self.assertIn('review 窗口内还有并行写者', (self.WORK / 'execution.md').read_text(encoding='utf-8'))   # NV-C2
