"""Package settings.json / config.toml: official names, security baseline, and installer merge of env/ask.

Sources (checked 2026-09-24): code.claude.com/docs/en/{permissions,discover-plugins,model-config};
learn.chatgpt.com codex agent-approvals-security; openai/codex config.schema.json.
"""
import json
from pathlib import Path
import re
import subprocess
import unittest

from gate_harness import ENV, GATE

ATHENA = Path(__file__).resolve().parents[2]
CC = ATHENA / 'adapters/cc/package/settings.json'
CX = ATHENA / 'adapters/cx/package/config.toml'
MARKER = re.compile(r'\{\{athena:[A-Z_]+\}\}')
MERGE = ("const p=require(process.argv[1]);const [c,q]=JSON.parse(require('fs').readFileSync(0,'utf8'));"
         "process.stdout.write(p.mergeSettings(c,q,'9.9.9-test'));")


def cc():
    return json.loads(MARKER.sub('x', CC.read_text(encoding='utf-8')))


def merge(current, proposed):
    run = subprocess.run(['node', '-e', MERGE, str(GATE / 'cli/lib/install-plan.cjs')], input=json.dumps([current, proposed]),
                         text=True, capture_output=True, env=ENV)
    if run.returncode:
        raise AssertionError(run.stderr)
    return json.loads(run.stdout)


class ClaudeSettings(unittest.TestCase):
    def test_plugins_use_declared_marketplaces(self):
        s = cc()
        known = {'claude-plugins-official', *s.get('extraKnownMarketplaces', {})}
        for key in s['enabledPlugins']:
            with self.subTest(plugin=key):
                self.assertRegex(key, r'^[a-z0-9-]+@[a-z0-9-]+$')
                self.assertIn(key.split('@', 1)[1], known, 'marketplace must be official or declared')

    def test_plugins_bring_no_mcp_and_do_not_duplicate_native_review_or_pace(self):
        names = {key.split('@', 1)[0] for key in cc()['enabledPlugins']}
        self.assertEqual(names, {'commit-commands', 'frontend-design', 'codex'})

    def test_secrets_are_denied_for_read_and_edit(self):
        deny = set(cc()['permissions']['deny'])
        for path in ('./.env', '**/.env.*', '~/.ssh/**', '~/.aws/**', '**/*.pem'):
            for tool in ('Read', 'Edit'):
                self.assertIn(f'{tool}({path})', deny)

    def test_athena_allowed_and_publish_asks(self):
        permissions = cc()['permissions']
        self.assertIn('Bash(athena *)', permissions['allow'])
        self.assertIn('PowerShell(athena *)', permissions['allow'])
        ask = permissions['ask']
        for rule in ('Bash(npm publish *)', 'Bash(pnpm publish *)',
                     'Bash(yarn publish *)', 'Bash(docker push *)'):
            self.assertIn(rule, ask)
        self.assertFalse(any(rule.startswith(('Bash(git ', 'PowerShell(git ')) for rule in ask))

    def test_template_pins_opus_without_advisor(self):
        settings = cc()
        self.assertEqual(settings['model'], 'claude-opus-5-6')
        self.assertNotIn('advisorModel', settings)
        blockers = {'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', 'CLAUDE_CODE_DISABLE_FEATURE_FLAGS',
                    'DISABLE_GROWTHBOOK', 'DISABLE_TELEMETRY', 'DO_NOT_TRACK', 'CLAUDE_CODE_DISABLE_ADVISOR_TOOL'}
        self.assertFalse(blockers.intersection(settings['env']))

    def test_auto_compact_uses_the_full_1m_window(self):
        self.assertEqual(cc()['autoCompactWindow'], 1_000_000)

    def test_no_pinned_or_undocumented_env(self):
        env = cc()['env']
        for key in ('ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_FABLE_MODEL', 'DISABLE_INSTALLATION_CHECKS', 'API_TIMEOUT_MS'):
            self.assertNotIn(key, env, 'model pins go stale; undocumented or default-valued keys stay in the user file')
        # 10.1.5: CLAUDE_CODE_ATTRIBUTION_HEADER=0 is documented (code.claude.com/docs/en/env-vars) and shipped on purpose.
        self.assertEqual(env.get('CLAUDE_CODE_ATTRIBUTION_HEADER'), '0')


class InstallerMerge(unittest.TestCase):
    def test_package_env_fills_gaps_user_wins(self):
        out = merge(json.dumps({'env': {'A': 'user', 'VIBECODING_ATHENA_VERSION': 'old'}}),
                    json.dumps({'env': {'A': 'pkg', 'B': 'pkg'}}))
        self.assertEqual(out['env'], {'A': 'user', 'B': 'pkg', 'VIBECODING_ATHENA_VERSION': '9.9.9-test'})

    def test_fresh_install_gets_package_env(self):
        out = merge('', json.dumps({'env': {'B': 'pkg'}}))
        self.assertEqual(out['env']['B'], 'pkg')

    def test_deny_and_ask_are_unions_and_user_allow_kept(self):
        out = merge(json.dumps({'permissions': {'allow': ['Bash(x)'], 'deny': ['Read(u)'], 'ask': ['Bash(u)']}}),
                    json.dumps({'permissions': {'allow': ['Bash(p)'], 'deny': ['Read(p)'], 'ask': ['Bash(p)']}}))
        self.assertEqual(out['permissions']['allow'], ['Bash(x)'])
        self.assertEqual(set(out['permissions']['deny']), {'Read(u)', 'Read(p)'})
        self.assertEqual(set(out['permissions']['ask']), {'Bash(u)', 'Bash(p)'})


class CodexConfig(unittest.TestCase):
    def text(self):
        return MARKER.sub('x', CX.read_text(encoding='utf-8'))

    def test_first_install_is_not_full_access(self):
        t = self.text()
        self.assertRegex(t, r'(?m)^approval_policy = "on-request"$')
        self.assertRegex(t, r'(?m)^sandbox_mode = "workspace-write"$')
        self.assertNotRegex(t, r'(?m)^sandbox_mode = "danger-full-access"')

    def test_no_deprecated_or_unknown_root_keys(self):
        t = self.text()
        for key in ('personality', 'provider', 'windows_wsl_setup_acknowledged'):
            self.assertNotRegex(t, rf'(?m)^{key}\s*=')

    def test_official_frontend_plugin_is_enabled(self):
        self.assertIn('[plugins."build-web-apps@openai-curated"]\nenabled = true\n', self.text())

    def test_parses(self):
        try:
            import tomllib
        except ModuleNotFoundError:  # py3.10
            import tomli as tomllib
        tomllib.loads(self.text())


if __name__ == '__main__':
    unittest.main()
