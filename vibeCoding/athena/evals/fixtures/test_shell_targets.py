"""H5 target resolution (RLUES-AUDIT 2026-12-22): same-command variables, literal loops, data heredocs.

The allowed forms come from real false blocks (local transcripts 2026-11-22…12-22); each relaxation
sits next to what the same shape must never let through.
"""
import os
import unittest

from gate_harness import ENV, PLATFORMS, call, project, tmpdir

OUTSIDE = '/opt/athena-fixture'


def decide(root, command, platform='cc'):
    return call(platform, 'bash', root, command=command)


class RemovalTargets(unittest.TestCase):
    def setUp(self):
        self.root = project(tmpdir(self), path='Feature', stage='impl')
        self.tmp = tmpdir(self)

    def test_same_command_variables_resolve(self):
        t = self.tmp
        for command in (
            f'S={t}; rm -rf $S/__pycache__',
            f'S={t}\nrm -rf "$S/a" "${{S}}/b"',
            f'cd {self.root} && D={t}/dd && rm -rf $D && mkdir -p $D',
            f'export S={t}; rm -rf ${{S:?}}/x',
            f'S={t}; W=$S/wt; for k in a b; do rm -rf $W/$k; done',
            f'for d in one two; do rm -rf {t}/$d; done',
            f'[ -d x ] || true; rm -rf {t}/x',                       # absolute target: the cwd is irrelevant
            f'cd {self.root} || exit 1\nrm -rf build',
            f'(cd {self.root} && ls); rm -rf {t}/x',
            f'D=$(mktemp -d {t}/x.XXXX); cd /; rm -rf "$D"',
            f'rm -rf {t}/profile-*',
        ):
            with self.subTest(command=command):
                verdict = decide(self.root, command)
                self.assertFalse(verdict.blocked, verdict.reason)

    def test_unproven_or_outside_values_still_block(self):
        t = self.tmp
        for command in (
            f'S={OUTSIDE}; rm -rf $S/data', 'S=/; rm -rf $S', 'S=/; rm -rf ${S}etc', 'S=; rm -rf $S/etc', 'rm -rf $S/x',
            'S=$HOME; rm -rf $S', f'S={t}; rm -rf $S/../../etc',
            f'false && S={t}; rm -rf $S/etc',                        # may be unset
            f'if false; then S={t}; fi; rm -rf $S/etc',
            f'if true; then S={t}; else rm -rf $S/etc; fi',
            f'S={t} | true; rm -rf $S/etc', f'(S={t}); rm -rf $S/etc', f'S={t} true; rm -rf $S/etc',
            f'rm -rf $S/etc; S={t}',
            f'S={t}; S=/; rm -rf $S/etc', f'S={t}; for i in 1 2; do rm -rf $S/etc; S=/; done',
            f'S={t}; read S; rm -rf $S/etc', f'S={t}; unset S; rm -rf $S/etc', f'S={t}; source env.sh; rm -rf $S/etc',
            f'S={t}; eval "$X"; rm -rf $S/etc', f'S={t}; . ./env.sh; rm -rf $S/etc',
            f'S={t}; rm -rf $S:h/etc', f'S={t}; rm -rf ${{S%/*}}/etc', f"S={t}; rm -rf '$S/etc'",
            f'S={t}; : ${{S:=/}}; rm -rf $S/etc', f'case a in a) S={t};; esac; rm -rf $S/etc',
            'for d in /etc /usr; do rm -rf $d; done', f'for d in {t}/a /etc; do rm -rf $d; done',
            'for d in $(ls /); do rm -rf /$d; done', 'D=$(mktemp -d); rm -rf $D/etc', 'D=$(cat f); rm -rf $D',
            f'D=$(mktemp -d {OUTSIDE}/x.XXXX); rm -rf $D',
            'rm -rf /tmp/*', 'rm -rf *', 'rm -rf .*', f'rm -rf {t}/*/x', f'rm -rf {OUTSIDE}/x-*',
            f'cd {OUTSIDE} || exit 1; rm -rf data', 'cd nowhere || true; rm -rf /etc',
        ):
            with self.subTest(command=command):
                verdict = decide(self.root, command)
                self.assertTrue(verdict.blocked, command)
                self.assertIn('改法', verdict.reason)

    def test_platforms_agree(self):
        for platform in PLATFORMS:
            with self.subTest(platform=platform):
                self.assertFalse(decide(self.root, f'S={self.tmp}; rm -rf $S/x', platform).blocked)
                self.assertTrue(decide(self.root, f'S={OUTSIDE}; rm -rf $S/x', platform).blocked)


class FindDelete(unittest.TestCase):
    """`find <start> -delete` is a recursive removal: its start is judged like the target of rm -rf."""

    def setUp(self):
        self.root = project(tmpdir(self), path='Feature', stage='impl')
        self.tmp = tmpdir(self)
        (self.root / 'src').mkdir()

    def test_outside_the_workspace_blocks(self):
        t = self.tmp
        for command in (
            'find / -name x -delete', 'find ~ -delete', 'find ~/ -type f -delete', 'find "$HOME" -name "*.log" -delete', 'find ${HOME} -delete',
            'H=$HOME; find $H -delete', 'cd ~ && find . -delete', 'cd / && find -delete', 'cd && find . -name x -delete', '(cd ~ && find . -delete)',
            'find -L / -delete', 'find -f / -- -delete', 'find -H -x ~ -delete', 'find ~/* -delete', 'find /* -delete', 'find {/,src} -delete',
            f'find {OUTSIDE} -delete', f'find src {OUTSIDE} -delete', f'cd {OUTSIDE}; find . -delete', f'find {t}/../../../../.. -delete',
            f'find {t}/*/../../../../../.. -delete', 'find $UNKNOWN -delete', 'find $(cat f) -delete', f'for d in {t} /; do find $d -delete; done',
            'sudo find / -delete', "bash -c 'find / -delete'", 'echo $(find ~ -delete)', '/usr/bin/find ~ -depth -delete', 'true; find ~ -print -delete | wc -l',
            f'find {os.path.dirname(ENV["HOME"])} -delete',
        ):
            with self.subTest(command=command):
                verdict = decide(self.root, command)
                self.assertTrue(verdict.blocked, command)
                self.assertIn('改法', verdict.reason)

    def test_workspace_and_temporary_directories_pass(self):
        t = self.tmp
        for command in (
            'find . -name "*.pyc" -delete', 'find -name .DS_Store -delete', 'find src app.js -type f -delete', 'find {src,tests} -name x -delete',
            'find src/* -delete', f'find {self.root} -name x -delete', f'cd {self.root} && find . -name x -delete', 'cd src && find .. -name "*.pyc" -delete',
            '(cd src && find . -name x -delete)', 'for d in src; do (cd $d && find . -name x -delete); done',
            f'find {t} -delete', f'find {t}/a {t}/b* -mindepth 1 -delete', f'S={t}; find "$S" -name x -delete', f'cd {t}; find . -delete',
            'find / -maxdepth 1 -name x', 'find ~ -name "*.log" -print', 'grep -- -delete ~/x', 'echo "find / -delete"',
        ):
            with self.subTest(command=command):
                verdict = decide(self.root, command)
                self.assertFalse(verdict.blocked, verdict.reason)

    def test_a_workspace_without_git_and_all_platforms(self):
        plain = self.tmp / 'plain'
        plain.mkdir()
        self.assertFalse(decide(plain, 'find . -name x -delete').blocked)
        for platform in PLATFORMS:
            with self.subTest(platform=platform):
                self.assertTrue(decide(self.root, 'find ~ -delete', platform).blocked)
                self.assertFalse(decide(self.root, 'find . -name x -delete', platform).blocked)


class PushTargets(unittest.TestCase):
    """G-060: a push target named through a variable or a literal loop is judged by its own project."""

    def setUp(self):
        base = tmpdir(self)
        self.base = base
        self.busy = project(base, 'busy', path='Feature', stage='impl')
        self.idle = project(base, 'idle', path='', stage='')
        self.other = project(base, 'other', path='', stage='')

    def test_resolved_targets_follow_their_stage(self):
        b = self.base
        for command, blocked in (
            (f'Q={b}; git -C $Q/idle push origin main', False),
            (f'Q={b}; for r in idle other; do git -C $Q/$r push origin main; done', False),
            (f'cd {b}; for r in idle other; do echo "== $r"; git -C $r push origin main 2>&1 | tail -1; done', False),
            (f'(git -C {b}/idle push origin main) & (git -C {b}/other push origin main) & wait', False),
            (f'cd {b}; for r in idle other; do git -C $r fetch -q && [ -n x ] && git -C $r push; done', False),
            (f'Q={b}; for r in idle; do git -C $Q/$r push; done; for r in other; do git -C $Q/$r push; done', False),
            (f'Q={b}; for r in idle; do for r in busy; do :; done; git -C $Q/$r push; done', True),
            (f'Q={b}; git -C $Q/busy push origin main', True),
            (f'Q={b}; for r in idle busy; do git -C $Q/$r push origin main; done', True),
            (f'for r in $(ls {b}); do git -C {b}/$r push; done', True),
            (f'for r in idle; do cd {b}/busy; done; git push', True),
            (f'Q={b}; F=--force; git -C $Q/idle push $F origin main', True),
            (f'Q={b}; for r in idle; do git -C $Q/$r push -f origin main; done', True),
            (f'Q={b}; GIT_DIR={b}/busy/.git git -C $Q/idle push', True),
        ):
            with self.subTest(command=command):
                verdict = decide(self.idle, command)
                self.assertEqual(verdict.blocked, blocked, verdict.reason)

    def test_mirror_is_a_forced_push(self):
        for command, blocked in (
            ('git push --mirror', True), ('git push --mirror origin', True), ('git push origin --mirror', True), ('git push --mirr origin', True),
            (f'git -C {self.other} push --mirror backup', True), ('ATHENA_ALLOW_PUSH=1 git push --mirror', True), ('F=--mirror; git push $F origin', True),
            ('git push --no-mirror origin main', False), ('git push origin main', False), ('git clone --mirror a b', False),
            ('git push origin mirror', False),
        ):
            for platform in PLATFORMS:
                with self.subTest(command=command, platform=platform):
                    verdict = decide(self.idle, command, platform)
                    self.assertEqual(verdict.blocked, blocked, verdict.reason)

    def test_reset_through_a_variable_checks_that_tree(self):
        command = f'W={self.other}; git -C $W reset -q --hard HEAD'
        self.assertFalse(decide(self.idle, command).blocked)
        (self.other / 'app.js').write_text('dirty\n', encoding='utf-8')
        verdict = decide(self.idle, command)
        self.assertTrue(verdict.blocked)
        self.assertIn('stash', verdict.reason)

    def test_block_says_how_to_rewrite(self):
        verdict = decide(self.idle, 'git -C $UNKNOWN push origin main')
        self.assertTrue(verdict.blocked)
        self.assertIn('改法', verdict.reason)
        verdict = decide(self.idle, 'm=$(grok models | head -1); grok --prompt-file brief.md -m "$m"')
        self.assertTrue(verdict.blocked)
        self.assertIn('字面', verdict.reason)
        self.assertFalse(decide(self.idle, 'm=grok-5; grok --prompt-file brief.md -m "$m"').blocked)
        self.assertTrue(decide(self.idle, 'for m in grok-5 gpt-9; do grok --prompt-file brief.md -m "$m"; done').blocked)
        self.assertTrue(decide(self.idle, 'm=gpt-9; grok --prompt-file brief.md -m "$m"').blocked)


class DataHeredocs(unittest.TestCase):
    BODY = '误拦：`rm -rf $S/__pycache__` 与 `git push --force`，还有没配对的 ` 和 $(\n'

    def setUp(self):
        self.root = project(tmpdir(self), path='Feature', stage='impl')

    def test_quoted_heredoc_written_to_a_file_is_data(self):
        for head in ("cat > $S/briefs/x.md <<'E'", "S=/tmp/a; cat > $S/x.md <<'E'", 'cat > "$S/a b.md" <<\'E\'',
                     "cat <<'E' > $S/x.md", "cat > ${S}/x.md <<\"E\"", "tee -a $S/x.md <<'E' >/dev/null",
                     "sed -i '' 's/(a)/b/' f\ncat >> '/tmp/中文 名.md' <<'E'"):
            with self.subTest(head=head):
                verdict = decide(self.root, f'{head}\n{self.BODY}E\necho done')
                self.assertFalse(verdict.blocked, verdict.reason)

    def test_executed_heredocs_and_trailing_commands_are_still_judged(self):
        for command in (
            "bash <<'E'\nrm -rf /\nE", "S=/tmp; bash $S/x <<'E'\nrm -rf /\nE", "cat <<'E' | bash\nrm -rf /\nE",
            "cat <<'E' > $S/x | bash\nrm -rf /\nE", "ssh host <<'E'\nrm -rf /\nE", "zsh -s <<'E' > $S/log\nrm -rf /\nE",
            "cat > $S/x.md <<'E'\nok\nE\nrm -rf /", "cat > $S/x.md <<E\n$(rm -rf /)\nE", "cat > $S/x.md <<'E' && rm -rf /\nok\nE",
            "cat > $(rm -rf /) <<'E'\nok\nE", "cat > >(bash) <<'E'\nrm -rf /\nE", "sudo $S/bash <<'E'\nrm -rf /\nE",
            "cat > .ai_state/.runtime/evidence/x.jsonl <<'E'\n{}\nE",
        ):
            with self.subTest(command=command):
                self.assertTrue(decide(self.root, command).blocked, command)

    def test_unparsable_backtick_names_the_fix(self):
        verdict = decide(self.root, 'grep -n "fence|```" x.md')
        self.assertTrue(verdict.blocked)
        self.assertIn('单引号', verdict.reason)


class Isolation(unittest.TestCase):
    def test_web_fetch_is_read_only(self):
        root = project(tmpdir(self), path='Refactor', stage='impl')
        self.assertFalse(call('cc', 'agent', root, type='web-fetch', task='read a page').hint('H4'))
        self.assertTrue(call('cc', 'agent', root, type='general-purpose', task='write code').hint('H4'))


if __name__ == '__main__':
    unittest.main()
