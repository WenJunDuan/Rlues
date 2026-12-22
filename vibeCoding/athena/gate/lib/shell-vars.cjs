'use strict';
// Values a word can take inside one command line, without running a shell. Only what is provable from
// the text resolves: a variable assigned exactly once, unconditionally, before its use; and
// `for NAME in <literals>` (inside that loop). Everything else is null, and the caller keeps its strict answer.
const os = require('os');
const path = require('path');

const PLAIN = /^[\p{L}\p{N}_@%+=:,.\/-][\p{L}\p{N}_@%+=:,.\/~-]*$/u;
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ASSIGN = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/;
const LEAD = new Set(['if', 'while', 'until', 'then', 'else', 'elif', 'do', '{', '!', 'time']);
const OPAQUE = new Set(['eval', 'source', '.', 'trap', 'case']); // may change any variable, or defeat the depth count
const MAX = 64;

/** `$(mktemp -d [-t name | /dir/x.XXXX])` → a path in the directory it creates; else null. */
function mktemp(value) {
  const m = value.match(/^\$\(\s*mktemp\s+-d(?:\s+(?:-t\s+[\w.-]+|(\/[\w@%+=:,.\/-]*X{3,}[\w.-]*)))?\s*\)$/);
  if (!m) return null;
  return m[1] || path.join(os.tmpdir(), 'athena-mktemp');
}

/** All values of a token (≤64), or null when any part is not provable. */
function expand(token, vars) {
  const raw = token.value;
  if (!/[$`]/.test(raw)) return [raw];
  if (token.literal) return null; // a quoted `$` is a character, not an expansion
  const whole = raw.match(/^\$(?:\{(\w+)\}|(\w+))$/);
  let out = [''];
  let at = 0;
  for (const m of raw.matchAll(/\$(?:\{([A-Za-z_]\w*)(?::\?[^}]*)?\}|([A-Za-z_]\w*))/g)) {
    const known = vars.get(m[1] || m[2]);
    // zsh reads `$S:h` and `$S[1]` as modifiers, so what follows a bare name matters.
    if (!known || (known.exact && !whole) || (m[2] && /^[:[]/.test(raw.slice(m.index + m[0].length)))) return null;
    const text = raw.slice(at, m.index);
    out = out.flatMap(head => known.values.map(value => head + text + value));
    if (out.length > MAX) return null;
    at = m.index + m[0].length;
  }
  const tail = raw.slice(at);
  if (/[$`]/.test(tail) || /[$`]/.test(out.join(''))) return null;
  return out.map(head => head + tail);
}

/** How often the text can set NAME; exactly one site is provable. */
function sites(name, text, tokens) {
  const n = name.replace(/[$]/g, '\\$&');
  const assigned = (text.match(new RegExp(`(?<![\\w$])${n}(?:\\[[^\\]]*\\])?\\+?=`, 'g')) || []).length;
  return assigned + tokens.filter(t => t.value === name).length; // `read S`, `unset S`, `for S in`
}

/** Adds `options` (string[] | null) to every argument token of the parsed command. */
function annotate(parsed, active, command = active) {
  const tokens = parsed.flatMap(item => item.segment.words);
  const opaque = parsed.some(item => item.segment.depth < 0
    || item.segment.words.some((w, i, all) => OPAQUE.has(w.value) && all.slice(0, i).every(x => LEAD.has(x.value) || ASSIGN.test(x.value))));
  const vars = new Map();
  if (!opaque) vars.set('HOME', { values: [os.homedir()], depth: 0 });
  if (sites('HOME', active, tokens)) vars.delete('HOME');
  const once = name => sites(name, active, tokens) === 1 && !new RegExp(`\\$\\{${name}:?=`).test(command);
  const loops = name => parsed.filter(({ segment: { words } }) => {
    const at = words.findIndex(w => !LEAD.has(w.value));
    return words[at]?.value === 'for' && words[at + 1]?.value === name && words[at + 2]?.value === 'in';
  }).length;
  for (const item of parsed) {
    const { words, gap, depth, before, after } = item.segment;
    for (const [name, v] of vars) {
      const skipped = v.chained && gap.some(g => g.depth <= v.depth && ![ '&&', '|', '|&', '(', ')' ].includes(g.op));
      const branch = depth === v.depth && v.depth > 0 && ['else', 'elif'].includes(words[0].value);
      if (depth < v.depth || skipped || branch) vars.delete(name);
    }
    for (const word of words) word.options = opaque ? (/[$`]/.test(word.value) ? null : [word.value]) : expand(word, vars);
    if (opaque) continue;
    const lead = words.findIndex(w => !LEAD.has(w.value));
    const body = lead < 0 ? [] : words.slice(lead);
    if (body[0]?.value === 'for' && body[2]?.value === 'in' && NAME.test(body[1].value)) {
      const values = body.slice(3).flatMap(w => w.options || [null]);
      const name = body[1].value;
      // Several loops may reuse the name one after another; a nested reuse is not provable.
      if (vars.has(name)) vars.delete(name);
      else if (values.length && values.length <= MAX && values.every(v => v !== null && PLAIN.test(v)) && sites(name, active, tokens) === loops(name)) vars.set(name, { values, depth });
      continue;
    }
    const sets = body[0]?.value === 'export' ? body.slice(1) : body;
    if (!sets.length || !sets.every(w => ASSIGN.test(w.value)) || ![null, ';', '&&'].includes(before) || ![null, ';', '&&', ')'].includes(after)) continue;
    for (const word of sets) {
      const [, name, value] = word.value.match(ASSIGN);
      if (!once(name)) continue;
      const temp = !word.literal && mktemp(value);
      const values = temp ? [temp] : expand({ value, literal: word.literal }, vars);
      if (values && values.every(v => PLAIN.test(v))) vars.set(name, { values, depth, chained: before === '&&', exact: Boolean(temp) });
    }
  }
  return parsed;
}

module.exports = { annotate };
