'use strict';
// Conservative Markdown ledger parser: only explicit terminal statuses may leave the hot layer.
const fs = require('fs');
const path = require('path');
const MAX_BYTES = 16 * 1024;
const NAMES = ['queue.md', 'SPRINTS.md'];
const DONE = new Set(['done', 'shipped', 'dropped', 'completed', 'closed', '完成', '已完成', '已交付', '已放弃', '作废', '已作废', '并入', '已并入']);
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') return ''; throw error; } };
const cells = line => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(s => s.trim());
const separator = line => /^\|/.test(line || '') && cells(line).every(v => /^:?-+:?$/.test(v));
const clean = text => text.replace(/[`*_]/g, '').trim().toLowerCase();
// Status cells may carry evidence after the word (「已完成 · links abc」); only the leading word decides.
const head = (text, strict) => clean(text).split(strict ? /\s*[·（(:：]\s*/ : /\s*[·（(:：]\s*|\s+/)[0].trim();
const TASK = /^([ \t]*(?:[-*]|\d+[.)])[ \t]+)\[([ xX])\]/;
const STATUS = /([;—][ \t]*status[ \t]*[:=][ \t]*)([\w-]+)(?=[ \t]*$)/i;

/** Line indexes inside (or delimiting) fenced code blocks. */
function fences(lines) {
  const fenced = new Set();
  let fence = null;
  lines.forEach((line, i) => {
    const marker = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      fenced.add(i);
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !line.slice(marker[0].length).trim()) fence = null;
    } else if (marker) { fenced.add(i); fence = marker[1]; }
  });
  return fenced;
}

/** Headings outside code blocks: {level, title, line} (0-based line). */
function headings(text) {
  const lines = text.split(/(?<=\n)/);
  const fenced = fences(lines);
  return lines.flatMap((line, i) => {
    const m = fenced.has(i) ? null : line.match(/^(#{1,6})\s+(.+?)\s*$/);
    return m ? [{ level: m[1].length, title: m[2], line: i }] : [];
  });
}

function records(text, strictTables = false) {
  const lines = text.split(/(?<=\n)/);
  const out = [];
  let statusCol = -1;
  let width = 0;
  let tableStart = -1;
  // Independent pass: list scanning can jump over a fence opener before a blank line.
  const fenced = fences(lines);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fenced.has(i) || /^(?: {4}|\t)/.test(line)) { statusCol = -1; continue; }
    if (/^\|/.test(line)) {
      const c = cells(line);
      if (separator(lines[i + 1])) {
        const cols = c.map((v, col) => /^(status|状态)$/i.test(clean(v)) ? col : -1).filter(col => col >= 0);
        width = c.length;
        tableStart = i;
        statusCol = cols.length === 1 && (!strictTables || cells(lines[i + 1]).length === width) ? cols[0] : -1;
        i += 1; continue;
      }
      if (separator(line)) { statusCol = -1; continue; }
      const col = strictTables && c.length !== width ? -1 : statusCol;
      const done = col >= 0 && DONE.has(head(c[col] || '', strictTables));
      out.push({ start: i, end: i + 1, text: line, done, statusCol: col, tableStart });
    } else if (/^(?:[-*]|\d+[.)])\s+/.test(line) || TASK.test(line)) {
      statusCol = -1;
      let end = i + 1;
      for (let next = end; next < lines.length; next++) {
        if (!lines[next].trim()) continue;
        if (!/^[ \t]+\S/.test(lines[next])) break;
        end = next + 1;
      }
      const block = lines.slice(i, end).join('');
      // Only a simple item's first-line suffix is authoritative. Nested metadata,
      // code examples and continuation blocks are ambiguous and stay hot.
      const status = line.trimEnd().match(STATUS);
      const simple = end === i + 1;
      out.push({ start: i, end, text: block, done: !strictTables && simple && (TASK.exec(line)?.[2].toLowerCase() === 'x' || Boolean(status && DONE.has(clean(status[2])))) });
      i = end - 1;
    } else statusCol = -1;
  }
  return { lines, entries: out };
}

function doneLine(line, statusCol) {
  if (statusCol === -1) return line;
  const eol = line.match(/\r?\n$/)?.[0] || '';
  const body = line.slice(0, line.length - eol.length);
  if (statusCol !== undefined) {
    const parts = body.split(/(?<!\\)\|/);
    const col = statusCol + 1;
    if (parts[col] === undefined) return line;
    // Shipping is a merge, not a release: a ledger kept in Chinese says so, and the row waits in the open part.
    const word = /[\u4e00-\u9fff]/.test(parts[col]) ? '已合入' : 'done';
    parts[col] = parts[col].replace(/^([ \t]*).*?([ \t]*)$/, `$1${word}$2`);
    return parts.join('|') + eol;
  }
  if (TASK.test(line)) return line.replace(TASK, '$1[x]');
  if (STATUS.test(body)) return body.replace(STATUS, '$1done') + eol;
  return body.replace(/[ \t]*$/, space => ` — status: done${space}`) + eol;
}

/** Mark the first pending row naming the sprint, preserving the rest of the handwritten ledger. */
function sprintCompletion(aiState, slug) {
  const file = path.join(aiState, 'SPRINTS.md');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const { lines, entries } = records(text, true);
  const name = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = new RegExp(`(^|[^\\w/.-])${name}(?![\\w-]|\\.[\\w.-])`);
  for (const row of entries) {
    const line = lines[row.start];
    if (row.done || TASK.exec(line)?.[2].toLowerCase() === 'x' || !matches.test(line)) continue;
    const done = doneLine(line, row.statusCol);
    if (done === line) continue;
    lines[row.start] = done;
    return { file, text: lines.join(''), row: done.trimEnd() };
  }
  return null;
}
function counts(text, strictTables) {
  const entries = records(text, strictTables).entries;
  return { total: entries.length, unfinished: entries.filter(r => !r.done).length };
}
function summary(aiState) {
  return Object.fromEntries(NAMES.map(name => {
    const hot = read(path.join(aiState, name));
    const cold = read(path.join(aiState, 'archive', 'ledgers', name));
    const strict = name === 'SPRINTS.md';
    const h = counts(hot, strict), a = counts(cold, strict);
    return [name, { total: h.total + a.total, unfinished: h.unfinished + a.unfinished }];
  }));
}
/** 1-based first lines of the finished entries of a ledger. */
function finishedLines(aiState, name) {
  return records(read(path.join(aiState, name)), name === 'SPRINTS.md').entries.filter(r => r.done).map(r => r.start + 1);
}
/** What leaves the hot ledger: every finished entry of a ledger over MAX_BYTES, else only those in `due` (1-based lines). */
function plan(aiState, name, due = new Set()) {
  const file = path.join(aiState, name), text = read(file);
  const big = Buffer.byteLength(text) > MAX_BYTES;
  if (!big && !due.size) return null;
  const strict = name === 'SPRINTS.md';
  const { lines, entries } = records(text, strict);
  const moving = entries.filter(r => r.done && (big || due.has(r.start + 1)));
  const remove = new Set(moving.flatMap(r => Array.from({ length: r.end - r.start }, (_, n) => r.start + n)));
  const hot = lines.filter((_, i) => !remove.has(i)).join('');
  const target = path.join(aiState, 'archive', 'ledgers', name);
  const prior = read(target);
  // Keep headers with their rows, and preserve boundaries between tables and list blocks.
  const headers = new Set(moving.filter(r => r.tableStart >= 0).flatMap(r => [r.tableStart, r.tableStart + 1]));
  let addition = '';
  for (let i = 0; i < lines.length; i++) {
    if (headers.has(i) && headers.has(i + 1)) addition += '\n';
    if (remove.has(i) || headers.has(i)) addition += lines[i];
    else if (!lines[i].trim()) addition += lines[i];
  }
  const cold = prior + '\n\n' + addition;
  const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const fail = () => { throw new Error(`${name}: ledger line reconciliation failed; nothing written`); };
  // Verify the entire hot file and each archived row, including whitespace and duplicates.
  const retained = hot.split(/(?<=\n)/);
  let at = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!remove.has(i) && lines[i] !== retained[at++]) fail();
  }
  if (at !== retained.length && hot !== '') fail();
  if (!equal(records(addition, strict).entries.map(r => r.text), moving.map(r => r.text))) fail();
  const before = counts(text, strict), old = counts(prior, strict), after = counts(hot, strict), archived = counts(cold, strict);
  if (before.total + old.total !== after.total + archived.total || before.unfinished + old.unfinished !== after.unfinished + archived.unfinished) fail();
  return { file, target, hot, cold, prior, original: text, moved: moving.length, remaining: Buffer.byteLength(hot) };
}
function queue(aiState) {
  return records(read(path.join(aiState, 'queue.md'))).entries.filter(r => !r.done && r.statusCol !== -1).map(r => r.text.trim());
}
module.exports = { MAX_BYTES, NAMES, DONE, head, cells, headings, records, count: (text) => counts(text, true), finishedLines, summary, plan, queue, sprintCompletion };
