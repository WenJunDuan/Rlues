'use strict';
// Reading a big SPRINTS.md without loading it: its sections, one section, the next rows, where a row sits.
const fs = require('fs');
const path = require('path');
const { records, headings, cells } = require('./hot-ledgers.cjs');

const OPEN_MARK = '<!-- athena:index 由 athena tidy --layout 生成，勿手改；取一个分区：athena status --section "<名>" -->';
const CLOSE_MARK = '<!-- /athena:index -->';
const WAITING = /^(暂停|待验证|已合入|已发布|paused|deferred|blocked)/i;
const ACTIVE = /^(进行中|active|in[ -]progress)/i;
const plain = (text) => String(text).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').trim();
/** 「1 本机 athena（用户点名…）」→「1 本机 athena」 */
const short = (title) => plain(title).split(/[（(；;]/)[0].trim() || plain(title);

const file = (aiState) => {
  const sprints = path.join(aiState, 'SPRINTS.md');
  return fs.existsSync(sprints) ? sprints : path.join(aiState, 'queue.md');
};
const load = (aiState) => { try { return fs.readFileSync(file(aiState), 'utf8'); } catch (error) { if (error.code === 'ENOENT') return ''; throw error; } };

/** Rows with a status column, in file order: {name, status, text, line, section, done}. */
function rows(text) {
  const { lines, entries } = records(text, true);
  const heads = headings(text).filter(h => h.level > 1);
  return entries.filter(r => r.statusCol >= 0).map(r => {
    const c = cells(r.text);
    const section = heads.filter(h => h.line <= r.start).pop();
    return {
      name: plain(c[0]), status: plain(c[r.statusCol]), text: plain(c.find((v, i) => i > 0 && i !== r.statusCol && v) || ''),
      cells: c, statusCol: r.statusCol, header: cells(lines[r.tableStart]), line: r.start + 1, section: section ? section.title : '', done: r.done,
    };
  });
}

/** Level-2 / level-3 sections with their line range, size and unfinished rows (a parent includes its children). */
function sections(text) {
  const lines = text.split(/(?<=\n)/);
  const heads = headings(text).filter(h => h.level === 2 || h.level === 3);
  const open = rows(text).filter(r => !r.done);
  const loose = records(text, true).entries.filter(r => r.statusCol === -1); // table rows nobody gave a status
  return heads.map((h, i) => {
    const next = heads.slice(i + 1).find(n => n.level <= h.level);
    const end = next ? next.line : lines.length;
    return { ...h, start: h.line + 1, end, bytes: Buffer.byteLength(lines.slice(h.line, end).join('')), open: open.filter(r => r.line > h.line && r.line <= end).length, loose: loose.filter(r => r.start >= h.line && r.start < end).length };
  });
}

/** Sections named by the query: exact short title first, then substring. A child of a hit is not repeated. */
function find(text, query) {
  const all = sections(text);
  const q = plain(query).toLowerCase();
  const exact = all.filter(s => [plain(s.title), short(s.title), short(s.title).replace(/^\d+\s+/, '')].some(t => t.toLowerCase() === q));
  const hits = exact.length ? exact : all.filter(s => plain(s.title).toLowerCase().includes(q));
  return hits.filter(s => !hits.some(p => p !== s && p.start < s.start && p.end >= s.end));
}

const size = (s) => `${s.open}${s.loose ? `+${s.loose} 无状态列` : ''}`;
const body = (text, s) => text.split(/(?<=\n)/).slice(s.start - 1, s.end).join('').trimEnd();
const line = (r, max = 90) => `${short(r.name)} [${r.status}] ${[...r.text].slice(0, max).join('')}${[...r.text].length > max ? '…' : ''}`;

/** What to do next: rows in progress, then the rest in file order; waiting and finished rows are left out. */
function next(text) {
  const open = rows(text).filter(r => !r.done && !WAITING.test(r.status));
  return [...open.filter(r => ACTIVE.test(r.status)), ...open.filter(r => !ACTIVE.test(r.status))];
}

/** Position of a row in that order: {at, total, before, after, now} or null. */
function where(text, name) {
  const order = next(text);
  const q = plain(name).toLowerCase();
  const at = [r => short(r.name).toLowerCase() === q, r => r.name.toLowerCase().includes(q)].map(f => order.findIndex(f)).find(i => i >= 0);
  if (at === undefined) return null;
  return { at: at + 1, total: order.length, row: order[at], before: order[at - 1] || null, after: order[at + 1] || null, now: order.filter(r => ACTIVE.test(r.status)) };
}

/** The index block. Plain lines only: a table or a list here would count as ledger entries. */
function indexBlock(text) {
  const all = sections(text);
  const out = [];
  for (const s of all.filter(x => x.level === 2)) {
    const kids = all.filter(x => x.level === 3 && x.start > s.start && x.start <= s.end);
    out.push(`${short(s.title)}：未完 ${size(s)}${kids.length ? `（${kids.map(k => `${short(k.title)} ${size(k)}`).join('，')}）` : ''}  `);
  }
  return [OPEN_MARK, ...out, CLOSE_MARK].join('\n') + '\n';
}

/** Text with a fresh index; without one it is inserted before the first section only when `create` is set. */
function withIndex(text, create) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const from = text.indexOf('<!-- athena:index');
  const to = text.indexOf(CLOSE_MARK);
  if (from >= 0 && to > from) {
    const end = to + CLOSE_MARK.length;
    const bare = text.slice(0, from) + text.slice(end);
    return text.slice(0, from) + indexBlock(bare).trimEnd().split('\n').join(eol) + text.slice(end);
  }
  const first = headings(text).find(h => h.level === 2);
  if (!create || !first) return text;
  const lines = text.split(/(?<=\n)/);
  const block = indexBlock(text).split('\n').join(eol) + eol;
  return lines.slice(0, first.line).join('') + block + lines.slice(first.line).join('');
}

module.exports = { file, load, rows, sections, find, size, body, line, next, where, withIndex, short, plain, WAITING, ACTIVE };
