'use strict';
// The `athena-export/1` task line (design CK §4): one JSON line of at most MAX bytes, for any input.
//
// The row has two kinds of fields:
//   fixed — schema, kind, scene, id, opened, closed, result, artifacts, counts, each AC's id and met.
//           Written whole or not at all: a cut path or id points nowhere.
//   free  — title, goal, each AC's text and evidence, stretch goal and baseline. Human text, cut to fit.
//
// Why the line never exceeds MAX. The skeleton is the row with every free field empty. build()
// throws when the skeleton without ACs is over MAX and keeps the longest AC prefix whose skeleton
// still fits, so size(skeleton) ≤ MAX. JSON.stringify writes a string code point by code point, each
// at a cost that does not depend on its neighbours, so putting text t into an empty free field adds
// exactly cost(t) bytes. share() hands out at most MAX − size(skeleton) bytes in total, fit() returns
// text costing no more than it was handed, and the second pass spends only what is still unspent.
// So size(row) = size(skeleton) + Σ cost(free) ≤ MAX. When any text is cut, under 6 bytes stay unused.
const MAX = 2048;
const TITLE_CHARS = 160;
const GOAL_CHARS = 200;
const TEXT_CHARS = 160;

const size = (row) => Buffer.byteLength(JSON.stringify(row));
/** Bytes a string adds inside a JSON string literal (escapes included). */
const cost = (text) => Buffer.byteLength(JSON.stringify(text)) - 2;
const chars = (value, n) => [...String(value === undefined || value === null ? '' : value)].slice(0, n).join('');

/** Longest whole-code-point prefix of text whose JSON cost is at most n bytes. */
function fit(text, n) {
  let out = '';
  let used = 0;
  for (const ch of text) {
    const c = cost(ch);
    if (used + c > n) break;
    used += c;
    out += ch;
  }
  return out;
}

/** Split budget over demands: small demands are met in full, the rest share what is left evenly. */
function share(demands, budget) {
  const grant = new Array(demands.length).fill(0);
  const order = demands.map((d, i) => i).sort((a, b) => demands[a] - demands[b] || a - b);
  let left = Math.max(0, budget);
  order.forEach((i, k) => {
    grant[i] = Math.min(demands[i], Math.floor(left / (order.length - k)));
    left -= grant[i];
  });
  return grant;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:?\d{2})?)?/;
/** A date in a fixed format — `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS.sssZ` (at most 24 chars) — or null. */
function date(value) {
  if (value instanceof Date) { const iso = Number.isNaN(value.getTime()) ? '' : value.toISOString(); return iso.length === 24 ? iso : null; }
  const m = String(value === undefined || value === null ? '' : value).trim().match(DATE);
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  const midnight = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== day) return null;
  if (!m[4] || !m[8]) return day; // no time, or a time without a zone: the day is all that is certain
  const at = new Date(`${day}T${m[4]}:${m[5]}:${m[6] || '00'}.${(m[7] || '').padEnd(3, '0').slice(0, 3)}${m[8].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2')}`);
  return Number.isNaN(at.getTime()) || at.toISOString().length !== 24 ? day : at.toISOString();
}

/** The closing instant, always `YYYY-MM-DDTHH:MM:SS.sssZ`: the given one, or now when it is not an instant. */
const instant = (value) => { const at = date(value); return at && at.length === 24 ? at : new Date().toISOString(); };

const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : 0);

/**
 * input: {id, title, goal, opened, closed, result, acs: [{id, text, met, evidence}], artifacts: [path],
 *         counts: {steps, fails, review_rounds}, stretch: {goal, baseline} | null}
 * Returns {row, omitted}: omitted = ids of the trailing ACs that did not fit (left out, never cut).
 * Throws when the fixed fields alone are over MAX.
 */
function build(input) {
  const acs = (input.acs || []).map(ac => ({ id: String(ac.id), met: Boolean(ac.met), text: chars(ac.text, TEXT_CHARS), evidence: chars(ac.evidence, TEXT_CHARS) }));
  const stretch = input.stretch ? { goal: chars(input.stretch.goal, TEXT_CHARS), baseline: chars(input.stretch.baseline, TEXT_CHARS) } : null;
  const counts = input.counts || {};
  const row = {
    schema: 'athena-export/1', kind: 'task', id: String(input.id), title: '', scene: 'code', goal: '',
    opened: date(input.opened), closed: instant(input.closed), result: input.result === 'done' ? 'done' : 'partial',
    acs: [],
    artifacts: (input.artifacts || []).map(String),
    counts: { steps: count(counts.steps), fails: count(counts.fails), review_rounds: count(counts.review_rounds) },
    stretch: stretch ? { goal: '', baseline: stretch.baseline ? '' : null, result: null } : null,
  };
  // `partial` is the longer word: reserve it now so that omitting an AC below cannot grow the skeleton
  const result = row.result;
  row.result = 'partial';
  if (size(row) > MAX) throw new Error(`digest line: id and artifact paths alone take ${size(row)} bytes (limit ${MAX})`);
  for (const ac of acs) {
    row.acs.push({ id: ac.id, text: '', met: ac.met, evidence: '' });
    if (size(row) > MAX) { row.acs.pop(); break; }
  }
  const omitted = acs.slice(row.acs.length).map(ac => ac.id);
  row.result = result; // omitted ACs are listed by the caller; the task result stays what it was
  const slots = [
    { text: chars(input.title, TITLE_CHARS), set: (t) => { row.title = t; } },
    { text: chars(input.goal, GOAL_CHARS), set: (t) => { row.goal = t; } },
    ...row.acs.flatMap((slot, i) => [
      { text: acs[i].text, set: (t) => { slot.text = t; } },
      { text: acs[i].evidence, set: (t) => { slot.evidence = t; } },
    ]),
    ...(stretch ? [{ text: stretch.goal, set: (t) => { row.stretch.goal = t; } }] : []),
    ...(stretch && stretch.baseline ? [{ text: stretch.baseline, set: (t) => { row.stretch.baseline = t; } }] : []),
  ];
  const grant = share(slots.map(s => cost(s.text)), MAX - size(row));
  const kept = slots.map((s, i) => fit(s.text, grant[i]));
  // Bytes a share could not use (a character did not fit in it) go to the fields still cut, in order.
  let left = MAX - size(row) - kept.reduce((sum, t) => sum + cost(t), 0);
  slots.forEach((s, i) => {
    const more = fit(s.text.slice(kept[i].length), left);
    left -= cost(more);
    s.set(kept[i] + more);
  });
  return { row, omitted };
}

module.exports = { build, date, fit, share, cost, size, MAX };
