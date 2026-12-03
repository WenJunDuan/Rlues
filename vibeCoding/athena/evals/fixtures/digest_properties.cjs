'use strict';
// Property check of gate/cli/lib/digest.cjs, run by test_tidy_retention.py:
//   node digest_properties.cjs <path to digest.cjs> <cases>
// Seeded generator (reproducible): random and extreme-length inputs. For every input the line is
// ≤ 2048 bytes, ids / paths / dates are whole, and free text is only ever a prefix of what came in.
const assert = require('assert');
const digest = require(process.argv[2]);
const CASES = Number(process.argv[3] || 2000);

let seed = 0x1ed9e7;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const pick = (list) => list[int(0, list.length - 1)];

// alphabets by JSON cost: 1 byte, 3 bytes, 4 bytes (astral), 2-byte escapes, 6-byte escapes, lone surrogates
const ALPHABETS = ['abcXYZ019 -_./', '验收条款目标题拔基', '😀🧪𝒜', '"\\\n\t', '\u0000\u0001\u001f', '𐀀\udfff\ud83d', 'é¥ßЖ'];
const LENGTHS = [0, 1, 2, 7, 40, 159, 160, 161, 200, 201, 700, 3000, 20000];
const SHORT = [0, 1, 40, 159, 160, 161, 400];
function text(lengths = LENGTHS) {
  const n = rnd() < 0.5 ? pick(lengths) : int(0, 300);
  const sets = rnd() < 0.4 ? [pick(ALPHABETS)] : ALPHABETS;
  let out = '';
  for (let i = 0; i < n; i += 1) { const set = [...pick(sets)]; out += pick(set); }
  return out;
}
const slug = () => { let s = 'a'; const n = pick([1, 8, 40, 120, 200, 255]); while (s.length < n) s += pick([...'abcXYZ019._-']); return s; };
const DATES = [undefined, null, '', '2026-12-03', '"2026-12-03"', '2026-12-03T10:11:12Z', '2026-12-03T10:11:12.123456+08:00', '2026-12-03 10:11',
  '2026-13-45', '2026-02-30', 'yesterday', 20261203, {}, [], new Date(0), new Date(NaN), new Date(8.64e15), new Date(-8.64e15), '2026-12-03' + '尾'.repeat(900), '开'.repeat(700), '+275760-09-13T00:00:00Z', '9999-12-31T23:59:59-23:59'];
const OPENED = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}\.\d{3}Z)?$/;
const CLOSED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const KEYS = ['schema', 'kind', 'id', 'title', 'scene', 'goal', 'opened', 'closed', 'result', 'acs', 'artifacts', 'counts', 'stretch'];
// what the builder may keep of a free text: a prefix of its first 160 / 200 code points
const prefixOf = (out, source, chars) => [...String(source)].slice(0, chars).join('').startsWith(out);

function input() {
  const id = slug();
  const acCount = pick([0, 1, 3, 8, 12, 40, 200]);
  const idDigits = rnd() < 0.05 ? pick([30, 300, 2500]) : 0;
  return {
    id, title: text(), goal: text(), opened: pick(DATES), closed: rnd() < 0.8 ? new Date(int(0, 4e12)) : pick(DATES),
    result: pick(['done', 'partial', 'done', 'weird'.repeat(500)]),
    acs: Array.from({ length: acCount }, (_, i) => ({ id: `AC${idDigits ? '9'.repeat(idDigits) : ''}${i + 1}`, text: text(SHORT), met: rnd() < 0.5, evidence: rnd() < 0.5 ? text(SHORT) : '' })),
    artifacts: [`${rnd() < 0.1 ? 'deep/'.repeat(pick([1, 30, 500])) : ''}.ai_state/archive/sprints/2026-12/${id}/`],
    counts: { steps: pick([0, 3, 1e15, -1, 1.5, NaN, 'x'.repeat(5000), Number.MAX_SAFE_INTEGER]), fails: int(0, 99), review_rounds: pick([0, 2, undefined]) },
    stretch: rnd() < 0.5 ? null : { goal: text(), baseline: rnd() < 0.5 ? text() : '' },
  };
}

let capped = 0;
let omittedCases = 0;
let refused = 0;
for (let n = 0; n < CASES; n += 1) {
  const given = input();
  let built;
  try { built = digest.build(given); } catch (error) {
    // only when the fixed fields alone cannot fit: nothing is written, nothing is cut
    const fixed = Buffer.byteLength(given.id) + Buffer.byteLength(given.artifacts[0]);
    assert.ok(/^digest line: /.test(error.message) && fixed > 1700, `case ${n}: refused a line whose id and path take ${fixed} bytes: ${error.message}`);
    refused += 1;
    continue;
  }
  const { row, omitted } = built;
  const line = JSON.stringify(row);
  const where = `case ${n} (${Buffer.byteLength(line)} bytes)`;
  assert.ok(Buffer.byteLength(line) <= 2048, `${where}: over the cap`);
  assert.deepStrictEqual(JSON.parse(line), row, `${where}: the line does not round-trip`);
  assert.deepStrictEqual(Object.keys(row), KEYS, where);
  assert.deepStrictEqual([row.schema, row.kind, row.scene, row.id], ['athena-export/1', 'task', 'code', given.id], `${where}: identity`);
  assert.deepStrictEqual(row.artifacts, given.artifacts, `${where}: artifact path cut`);
  assert.ok(row.opened === null || OPENED.test(row.opened), `${where}: opened ${row.opened}`);
  assert.ok(CLOSED.test(row.closed), `${where}: closed ${row.closed}`);
  assert.ok(['done', 'partial'].includes(row.result), where);
  for (const key of ['steps', 'fails', 'review_rounds']) assert.ok(Number.isSafeInteger(row.counts[key]) && row.counts[key] >= 0, `${where}: counts.${key}`);
  // ACs: a whole-id prefix of the input, the rest reported as omitted
  assert.deepStrictEqual([...row.acs.map(ac => ac.id), ...omitted], given.acs.map(ac => ac.id), `${where}: AC ids`);
  if (omitted.length) omittedCases += 1;
  // the task result is the task's, whether or not every AC fits on the line (review r4 P2)
  assert.strictEqual(row.result, given.result === 'done' ? 'done' : 'partial', where);
  row.acs.forEach((ac, i) => {
    assert.strictEqual(ac.met, given.acs[i].met, where);
    assert.ok(prefixOf(ac.text, given.acs[i].text, 160) && prefixOf(ac.evidence, given.acs[i].evidence, 160), `${where}: ${ac.id} text is not a prefix`);
  });
  assert.ok(prefixOf(row.title, given.title, 160) && prefixOf(row.goal, given.goal, 200), `${where}: title / goal`);
  assert.strictEqual(row.stretch === null, given.stretch === null, where);
  if (row.stretch) {
    assert.ok(prefixOf(row.stretch.goal, given.stretch.goal, 160), where);
    assert.ok(given.stretch.baseline ? prefixOf(row.stretch.baseline, given.stretch.baseline, 160) : row.stretch.baseline === null, where);
  }
  // the budget is used: text is cut only when the next character (at most 6 bytes) would not fit
  const free = [row.title, row.goal, ...row.acs.flatMap(ac => [ac.text, ac.evidence]), ...(row.stretch ? [row.stretch.goal, row.stretch.baseline || ''] : [])];
  const wanted = [[given.title, 160], [given.goal, 200], ...row.acs.flatMap((ac, i) => [[given.acs[i].text, 160], [given.acs[i].evidence, 160]]),
    ...(row.stretch ? [[given.stretch.goal, 160], [given.stretch.baseline || '', 160]] : [])].map(([t, c]) => [...String(t)].slice(0, c).join(''));
  const cut = free.some((t, i) => t !== wanted[i]);
  if (cut) { capped += 1; assert.ok(2048 - Buffer.byteLength(line) < 6, `${where}: text cut with ${2048 - Buffer.byteLength(line)} bytes to spare`); }
}
// a full instant keeps its milliseconds (review r4 P2)
assert.strictEqual(digest.date('2026-12-03T10:11:12.123Z'), '2026-12-03T10:11:12.123Z');
assert.strictEqual(digest.date('2026-12-03T18:11:12.5+08:00'), '2026-12-03T10:11:12.500Z');
assert.ok(capped > CASES / 10 && omittedCases > 0 && refused > 0, `generator too tame: ${capped} capped, ${omittedCases} omitted, ${refused} refused`);
process.stdout.write(`ok ${CASES} cases, ${capped} at the cap, ${omittedCases} with omitted ACs, ${refused} refused\n`);
