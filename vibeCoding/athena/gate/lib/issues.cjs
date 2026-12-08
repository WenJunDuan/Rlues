'use strict';
// issues.md — the one problem ledger (ai-state-v2 §4). Hooks and the CLI append rows;
// only rows are machine-written, the table header is created on first use.
const fs = require('fs');
const path = require('path');
const { withLock } = require('./pid-lock.cjs');

const TYPES = { bug: 'B', gate: 'G', upstream: 'U', env: 'E', debt: 'D', question: 'Q' };
const LEGACY_HEADER = '| id | 类型 | 级别 | 一句话 | 发现于 | 去向 | 状态 |';
const CLAIM_HEADER = `${LEGACY_HEADER} 认领人 |`;
const HEADER = `# Issues\n\n${CLAIM_HEADER}\n|---|---|---|---|---|---|---|---|\n`;
const ROW = /^(\|[ \t]*([BGUEDQ]-\d+)[ \t]*\|[ \t]*([a-z]+)[ \t]*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|)(?:([^|]*)\|)?[ \t]*\r?$/;
const ASSIGNEE = 9;

const cell = (value) => String(value === undefined || value === null || value === '' ? '—' : value)
  .replace(/\r?\n/g, ' ').replace(/\|/g, '/').trim().slice(0, 160);

function file(aiState) { return path.join(aiState, 'issues.md'); }
const edit = (aiState, fn) => withLock(path.join(aiState, '.runtime', 'issues.lock'), fn);
const assignee = (m) => m[ASSIGNEE]?.trim() === '—' ? '' : (m[ASSIGNEE]?.trim() || '');
const closed = status => ['closed', 'dropped'].includes(status);

function rowsFromFile(target) {
  let text;
  try { text = fs.readFileSync(target, 'utf8'); } catch (_) { return []; }
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(ROW);
    if (m) rows.push({ id: m[2], type: m[3], sev: m[4].trim(), text: m[5].trim(), found: m[6].trim(),
      next: m[7].trim(), status: m[8].trim(), assignee: assignee(m) });
  }
  return rows;
}

function list(aiState) { return rowsFromFile(file(aiState)); }

/** Append a row; returns its id. */
function add(aiState, { type, sev, text, found, next, status = 'open' }) {
  return edit(aiState, () => append(aiState, { type, sev, text, found, next, status }));
}

function append(aiState, { type, sev, text, found, next, status }) {
  const prefix = TYPES[type];
  if (!prefix) throw new Error(`unknown issue type ${type}; one of ${Object.keys(TYPES).join(', ')}`);
  const target = file(aiState);
  let body = '';
  try { body = fs.readFileSync(target, 'utf8'); } catch (_) { body = HEADER; }
  const archiveDir = path.join(aiState, 'archive');
  const archives = fs.existsSync(archiveDir)
    ? fs.readdirSync(archiveDir).filter(name => name.startsWith('issues-') && name.endsWith('.md'))
    : [];
  const numbers = [target, ...archives.map(name => path.join(archiveDir, name))]
    .flatMap(rowsFromFile)
    .filter(row => row.id.startsWith(`${prefix}-`))
    .map(row => Number(row.id.slice(2)));
  const id = `${prefix}-${String((numbers.length ? Math.max(...numbers) : 0) + 1).padStart(3, '0')}`;
  const claimCell = body.includes(CLAIM_HEADER) ? ' — |' : '';
  const row = `| ${id} | ${type} | ${cell(sev)} | ${cell(text)} | ${cell(found)} | ${cell(next)} | ${cell(status)} |${claimCell}\n`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, (body.endsWith('\n') ? body : `${body}\n`) + row, 'utf8');
  return id;
}

function editRow(aiState, id, update) {
  return edit(aiState, () => {
    const target = file(aiState);
    if (!fs.existsSync(target)) return `${id} not found`;
    const lines = fs.readFileSync(target, 'utf8').split('\n');
    const at = lines.findIndex(line => line.match(ROW)?.[2] === id);
    if (at < 0) return `${id} not found`;
    const error = update(lines, at, lines[at].match(ROW));
    if (error) return error;
    fs.writeFileSync(target, lines.join('\n'), 'utf8');
    return null;
  });
}

/** Add the claim column to legacy ledgers while leaving notes and other tables alone. */
function addClaimColumn(lines) {
  const at = lines.findIndex(line => line.trimEnd() === LEGACY_HEADER);
  if (at < 0) return;
  lines[at] = lines[at].replace(LEGACY_HEADER, CLAIM_HEADER);
  lines[at + 1] = lines[at + 1].replace(/\|(?=[ \t]*\r?$)/, '|---|');
  for (let i = at + 2; i < lines.length && ROW.test(lines[i]); i += 1) {
    lines[i] = lines[i].replace(/^\s*\|.*\|(?=[ \t]*\r?$)/, line => `${line} — |`);
  }
}

function claim(aiState, id, by) {
  return editRow(aiState, id, (lines, at, row) => {
    if (closed(row[8].trim())) return `${id} is ${row[8].trim()}`;
    if (assignee(row) && assignee(row) !== by) return `${id} already claimed by ${assignee(row)}`;
    if (row[ASSIGNEE] === undefined) addClaimColumn(lines);
    lines[at] = lines[at].replace(ROW, line => `${row[1]} ${by} |${line.slice(line.lastIndexOf('|') + 1)}`);
    return null;
  });
}

function updateCells(aiState, id, update) {
  return editRow(aiState, id, (lines, at) => {
    const cells = lines[at].split('|');
    update(cells);
    lines[at] = cells.join('|');
  });
}

function close(aiState, id, status, note) {
  return updateCells(aiState, id, cells => {
    const next = cells[6].trim();
    cells[6] = ` ${next && next !== '—' ? `${next}; ` : ''}${note} `;
    cells[7] = ` ${status} `;
    if (cells.length === 10) cells[8] = ' — ';
  });
}

function link(aiState, id, reference) {
  const error = updateCells(aiState, id, cells => {
    cells[6] = ` ${cells[6].trim() === '—' ? '' : `${cells[6].trim()}; `}${reference} `;
  });
  if (error) throw new Error(error);
}

function archiveRow(line) { return line.match(ROW)[1]; }

module.exports = { link, add, list, claim, close, closed, edit, archiveRow, file, TYPES };
