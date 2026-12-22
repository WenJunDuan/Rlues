import json
import unittest
from gate_harness import GATE, ENV
import subprocess

class ReviewLocations(unittest.TestCase):
    def parse(self, text):
        code = "try { console.log(JSON.stringify(require(process.argv[1]).parseOutput(process.argv[2]))); } catch(e) { console.error(e.message); process.exit(2); }"
        return subprocess.run(['node', '-e', code, str(GATE / 'cli/review.cjs'), text], capture_output=True, text=True, env=ENV)

    def test_evidence_packet_design_locations_and_empty_id(self):
        for loc in ('evidence:abc123', 'packet:—', 'design:AC1'):
            with self.subTest(loc=loc):
                run = self.parse(f'- [P2] {loc} — explain\nVERDICT: CONCERNS\n')
                self.assertEqual(run.returncode, 0, run.stderr)
                self.assertEqual(json.loads(run.stdout)['findings'][0]['loc'], loc)
        self.assertEqual(self.parse('- [P2] evidence: — missing id\nVERDICT: CONCERNS\n').returncode, 2)

    def test_packet_contract_advertises_nonfile_locations(self):
        self.assertIn('<evidence|packet|design>:<id|—>', (GATE / 'cli/lib/review-packet.cjs').read_text())

    def test_ac3_bare_severity_inside_fences(self):
        for fence in ('```', '~~~'):
            with self.subTest(fence=fence):
                output = f'{fence}text\nP1 = 10\nP2: value\nVERDICT: FAIL\n{fence}\nVERDICT: PASS\n'
                run = self.parse(output)
                self.assertEqual(run.returncode, 0, run.stderr)
                self.assertEqual(json.loads(run.stdout), {'verdict': 'PASS', 'findings': []})
        self.assertIn('malformed finding', self.parse('P1 = 10\nVERDICT: PASS\n').stderr)
        self.assertIn('unterminated code fence', self.parse('```\nP1 = 10\nVERDICT: PASS\n').stderr)

    def test_ac4_range_blocker_still_rejects_pass(self):
        output = '```js\nP1 = 10\n```\n- [P1] app.js:10-20 — AC1 broken\n'
        result = self.parse(output + 'VERDICT: PASS\n')
        self.assertEqual(result.returncode, 2)
        self.assertIn('contradictory', result.stderr)
        result = self.parse(output + 'VERDICT: REWORK\n')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)['findings'][0]['sev'], 'P1')
        result = self.parse('- [P2] app.js:10- — incomplete range\nVERDICT: CONCERNS\n')
        self.assertEqual(result.returncode, 2)
        self.assertIn('malformed finding', result.stderr)
