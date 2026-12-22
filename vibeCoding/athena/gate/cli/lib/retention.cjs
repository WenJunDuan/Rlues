'use strict';
// How long state files stay (single source of the pace state.md table):
//   DONE_DAYS  finished work (sprint directories, ledger rows, docs) moves to archive/ after a week
//   KEEP_DAYS / CAP_MB  .runtime files are deleted after 14 days or over 20 MB (G-051)
const fs = require('fs');
const path = require('path');
const { git } = require('../../lib/context.cjs');
const archive = require('./archive.cjs');
const { records, head, cells } = require('./hot-ledgers.cjs');

const DAY = 24 * 3600 * 1000;
const DONE_DAYS = 7;
const KEEP_DAYS = 14;
const CAP_MB = 20;
const KEEP_MS = KEEP_DAYS * DAY;
const CAP = CAP_MB * 1024 * 1024;
const slash = (rel) => rel.split(path.sep).join('/');

// ---- .runtime -----------------------------------------------------------------------------

// Never aged out: probe.json, migration keep-sakes, snapshots and baselines (review S4 P2). A baseline
// is anything under a directory named baseline/ (build-spec r3: 删 >14 天且非 `baseline/`) or a file
// named baseline (baseline, baseline.json, baseline-perf.tsv, …). Evidence files are named after
// sprints, so nothing under evidence/ or archive/evidence/ is a baseline (slug baseline-check), and a
// name that merely holds the word is not one either (not-a-baseline.bin).
const PROTECTED = /(^|\/)(probe\.json|_index\.v1\.md)$|^snapshots\/|^(?!(?:archive\/)?evidence\/)(?:[^/]+\/)*baseline(?:\/[\s\S]+|[-_.][^/]*)?$/;
const ARCHIVED = /^archive\//;
// What athena itself writes. Anything else was put there by a person or an agent and may be the only copy.
const OWN = /^(?:evidence|review|archive|snapshots)\/|^(?:advisories\.jsonl(?:\.cursor)?|gate-ledger\.jsonl|config-events\.jsonl|subagents[^/]*\.jsonl|tidy-notice\.json|hints\.json(?:\.\d+)?|probe\.json|_index\.v1\.md|[^/]*\.lock)$/;

function runtimeFiles(ctx) {
  const files = [];
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) { const st = fs.statSync(full); files.push({ full, rel: slash(path.relative(ctx.runtime, full)), size: st.size, mtime: st.mtimeMs }); }
    }
  };
  walk(ctx.runtime);
  return files;
}

/**
 * {total, drop, foreign}: drop = expired files of athena's own; foreign = expired files of anyone else,
 * grouped by top-level name [{name, files, size}]. The size cap is charged to each kind by itself, so a
 * big foreign directory never costs yesterday's review packets.
 */
function runtimePlan(ctx, now = Date.now()) {
  const files = runtimeFiles(ctx);
  // evidence of every hot sprint (active or paused) stays: resume needs it for H2
  let hot = [];
  try { hot = fs.readdirSync(path.join(ctx.aiState, 'sprints')); } catch (_) { /* none */ }
  const live = new Set(hot.map(slug => `evidence/${slug}.jsonl`));
  const expired = (kind) => {
    let size = kind.reduce((n, f) => n + f.size, 0);
    const out = [];
    // archived evidence (ship wrote its digest line) inside KEEP_DAYS is kept even over the size cap
    for (const f of kind.filter(f => !PROTECTED.test(f.rel) && !live.has(f.rel) && !(ARCHIVED.test(f.rel) && now - f.mtime <= KEEP_MS)).sort((a, b) => a.mtime - b.mtime)) {
      if (now - f.mtime > KEEP_MS || size > CAP) { out.push(f); size -= f.size; }
    }
    return out;
  };
  const drop = expired(files.filter(f => OWN.test(f.rel)));
  const groups = new Map();
  for (const f of expired(files.filter(f => !OWN.test(f.rel)))) {
    const name = f.rel.split('/')[0];
    const g = groups.get(name) || { name, files: [], size: 0 };
    g.files.push(f);
    g.size += f.size;
    groups.set(name, g);
  }
  return { total: files.reduce((n, f) => n + f.size, 0), drop, foreign: [...groups.values()].sort((a, b) => b.size - a.size) };
}

// ---- docs ---------------------------------------------------------------------------------

const DATED = /^(\d{4}-\d{2})-(\d{2})(?=[-.]|$)/;
const REPORTS = /^(?:reports|verify|runtime|logs)\//;             // undated files here are one-off results too
const KEPT = /^(?:requirements|req|product)\/|(?:^|\/)README\.md$/; // what the user asked for is never cleaned
const OPEN = new Set(['待做', '进行中', '暂停', '待验证', '待办', '待定', '在途', '排队', '未做', '部分', '部分完成', '待裁定', 'pending', 'active', 'paused', 'todo', 'open', 'in progress']);
const CLOSED_DOC = /^status:\s*["']?(?:done|shipped|superseded|dropped|archived)\b|^\s*>?\s*.{0,40}(?:已|逐条核实，)?并入\s*\[?SPRINTS/m;

/** Unfinished rows in a document: a status cell or a checkbox that says so. */
function openRows(text) {
  if (CLOSED_DOC.test(text.split('\n').slice(0, 12).join('\n'))) return 0;
  return records(text, true).entries.filter(r => (r.statusCol >= 0 ? OPEN.has(head(cells(r.text)[r.statusCol] || '', true)) : /^\s*(?:[-*]|\d+[.)])\s+\[ \]/.test(r.text))).length;
}

/** Text of roadmap items that still have to be done: a finished item does not hold its documents. */
function liveText(ctx, rel, text) {
  if (!/^roadmap\/[^/]+\/items\.yaml$/.test(rel)) return text;
  return text.split(/^(?=\s*- (?:slug|id):)/m).filter((block, i) => i === 0 || !/^\s+status:\s*["']?(?:done|completed|dropped)\b/m.test(block)).join('');
}

/**
 * Documents that are one-off work: {rel, files, needle, month, state: 'move' | 'stay' | 'fresh', why}.
 * One unit is a dated file or a dated directory; reports without a date count by their last commit.
 * 'move' needs all of: a week old, no unfinished row, nothing in force naming it, every file tracked.
 */
function docsPlan(ctx, now = Date.now()) {
  const base = archive.stateRel(ctx, 'docs');
  const list = (args) => (git(ctx.mainRoot, args) || '').split('\0').filter(Boolean);
  const tracked = list(['ls-files', '-z', '--', base]).map(f => f.slice(base.length + 1));
  const since = new Date(now - DONE_DAYS * DAY).toISOString();
  const recent = new Set(list(['log', `--since=${since}`, '--name-only', '--format=', '-z', '--', base]).map(f => f.trim().slice(base.length + 1)));
  const loose = list(['status', '--porcelain', '-z', '--untracked-files=all', '--ignored', '--', base]).map(f => f.slice(3 + base.length + 1));
  const units = new Map();
  for (const rel of tracked) {
    if (KEPT.test(rel)) continue;
    const parts = rel.split('/');
    const at = parts.findIndex(p => DATED.test(p));
    if (at < 0 && !REPORTS.test(rel)) continue;
    const unit = at < 0 ? rel : parts.slice(0, at + 1).join('/');
    const u = units.get(unit) || { rel: unit, dated: at >= 0 ? parts[at] : '', files: [] };
    u.files.push(rel);
    units.set(unit, u);
  }
  const text = (abs) => { try { const b = fs.readFileSync(abs); return b.includes(0) ? '' : b.toString('utf8'); } catch (_) { return ''; } };
  const all = [...units.values()].map(u => {
    const needle = u.dated ? u.dated.replace(/\.[a-z0-9]+$/i, '') : path.basename(u.rel);
    const texts = u.files.map(f => text(path.join(ctx.aiState, 'docs', f)));
    const out = { ...u, needle, text: texts.join('\n'), month: (u.dated.match(DATED) || [])[1] || '', state: 'move', why: '' };
    const day = u.dated.match(DATED);
    if ((day && now - Date.parse(day[0]) < DONE_DAYS * DAY) || u.files.some(f => recent.has(f))) return { ...out, state: 'fresh', why: `changed within ${DONE_DAYS} days` };
    if (loose.some(f => f === u.rel || f.startsWith(`${u.rel}/`))) return { ...out, state: 'stay', why: 'changed or untracked files' };
    if (/(?:^|[-_/])wip(?:[-_.]|$)/i.test(u.rel)) return { ...out, state: 'stay', why: 'its name says work in progress' };
    const open = texts.reduce((n, t) => n + openRows(t), 0);
    return open ? { ...out, state: 'stay', why: `${open} unfinished row(s)` } : out;
  });
  // Who names it: every state file still in force, the documents that stay, and code outside .ai_state.
  const force = list(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', archive.stateRel(ctx, '.')])
    .map(f => slash(path.relative(ctx.aiState, path.join(ctx.mainRoot, f))))
    .filter(f => !/^(?:archive|\.runtime|docs)\/|^(?:findings|metrics)\.jsonl$/.test(f) && /\.(?:md|ya?ml|json|tsv|txt)$/.test(f))
    .map(f => ({ name: f, text: liveText(ctx, f, text(path.join(ctx.aiState, f))) }));
  const inUnit = new Set(all.flatMap(u => u.files));
  for (const f of tracked) if (!inUnit.has(f)) force.push({ name: `docs/${f}`, text: text(path.join(ctx.aiState, 'docs', f)) });
  const wanted = all.filter(u => u.state === 'move');
  if (wanted.length) {
    const hits = git(ctx.mainRoot, ['grep', '-h', '-I', '-F', ...wanted.flatMap(u => ['-e', u.needle]), '--', '.', `:(exclude)${archive.stateRel(ctx, '.')}`], { maxBuffer: 64 << 20 });
    if (hits) force.push({ name: 'the source tree', text: hits });
  }
  // A document kept for its own sake keeps what it names; repeat until nothing changes.
  for (let changed = true; changed;) {
    changed = false;
    const holders = [...force, ...all.filter(u => u.state !== 'move').map(u => ({ name: `docs/${u.rel}`, text: u.text }))];
    for (const u of all) {
      if (u.state !== 'move') continue;
      const holder = holders.find(h => h.text.includes(u.needle));
      if (holder) { u.state = 'stay'; u.why = `named by ${holder.name}`; changed = true; }
    }
  }
  for (const u of all) if (u.state === 'move' && !u.month) u.month = (git(ctx.mainRoot, ['log', '-1', '--format=%cs', '--', `${base}/${u.rel}`]) || '').slice(0, 7) || archive.month();
  return all.map(({ text: _text, dated: _dated, ...u }) => u);
}

/** Where a document goes: archive/docs/<month>/<its path under docs>. */
const docTarget = (u) => `archive/docs/${u.month}/${u.rel}`;

/** Commit time (ms) of the given 1-based lines of a tracked file; uncommitted lines count as now. */
function lineTimes(ctx, rel, lines) {
  if (!lines.length) return new Map();
  const out = git(ctx.mainRoot, ['blame', '-M', '--line-porcelain', ...lines.flatMap(n => ['-L', `${n},${n}`]), '--', archive.stateRel(ctx, rel)], { maxBuffer: 64 << 20 });
  const times = new Map();
  let at = 0;
  for (const l of (out || '').split('\n')) {
    const m = l.match(/^[0-9a-f]{40} \d+ (\d+)/);
    if (m) at = Number(m[1]);
    else if (l.startsWith('author-time ')) times.set(at, Number(l.slice(12)) * 1000);
  }
  return times;
}

module.exports = { DAY, DONE_DAYS, KEEP_DAYS, KEEP_MS, CAP_MB, runtimePlan, docsPlan, docTarget, lineTimes };
