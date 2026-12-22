'use strict';
// The three-layer half of `athena tidy`: expired .runtime files, one-off documents, one ledger with an index.
const fs = require('fs');
const path = require('path');
const { atomicWrite } = require('./common.cjs');
const archive = require('./archive.cjs');
const ledgers = require('./hot-ledgers.cjs');
const view = require('./ledger-view.cjs');
const retention = require('./retention.cjs');
const state = require('./state.cjs');
const issues = require('../../lib/issues.cjs');

const mb = (bytes) => (bytes < 1 << 20 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1 << 20)).toFixed(1)} MB`);

function runtimeRetention(ctx, dry, report, purge) {
  const { drop, foreign } = retention.runtimePlan(ctx);
  const limit = `>${retention.KEEP_DAYS} days or over ${retention.CAP_MB} MB`;
  if (drop.length) report.drop(`.runtime: remove ${drop.length} file(s) (${limit})`);
  if (!dry) for (const f of drop) fs.rmSync(f.full, { force: true });
  if (foreign.length && !purge) report.stay('.runtime files athena did not write, expired — look, then delete with athena tidy --purge:');
  for (const g of foreign) {
    const what = `.runtime/${g.name}: ${g.files.length} file(s), ${mb(g.size)}`;
    if (!purge) { report.stay(`  ${what}`); continue; }
    report.drop(`${what} (${limit}, not written by athena)`);
    if (!dry) for (const f of g.files) fs.rmSync(f.full, { force: true });
  }
}

/** One-off documents a week after their last change → archive/docs/<month>/; the rest say why they stay. */
function archiveDocs(ctx, dry, report, touched) {
  for (const u of retention.docsPlan(ctx)) {
    if (u.state === 'fresh') continue;
    const target = retention.docTarget(u);
    const to = path.join(ctx.aiState, target);
    const why = u.why || (fs.existsSync(to) ? `${target} already exists` : '');
    if (why) { report.stay(`docs/${u.rel}: ${why}`); continue; }
    report.move(`docs/${u.rel} → ${target}`);
    if (dry) continue;
    const from = path.join(ctx.aiState, 'docs', u.rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
    try { fs.rmdirSync(path.dirname(from)); } catch (_) { /* not empty */ }
    archive.redirect(ctx, `docs/${u.rel}`, target);
    touched.push(...u.files.map(f => archive.stateRel(ctx, `docs/${f}`)), archive.stateRel(ctx, target), archive.stateRel(ctx, 'archive/README.md'));
  }
}

const FOLDED = '# Queue\n\n已并入 [SPRINTS.md](SPRINTS.md)，这里不再登记。\n';

/** queue.md with entries beside a SPRINTS.md: two lists of the same thing. Its body becomes a section, verbatim. */
function foldQueue(ctx, dry, report, touched, apply) {
  const [from, to] = ['queue.md', 'SPRINTS.md'].map(n => path.join(ctx.aiState, n));
  if (!fs.existsSync(from) || !fs.existsSync(to)) return;
  const text = fs.readFileSync(from, 'utf8');
  const n = ledgers.records(text).entries.length;
  if (!n) return;
  if (!apply) { report.note(`queue.md still holds ${n} entr${n === 1 ? 'y' : 'ies'} beside SPRINTS.md — fold it in: athena tidy --layout`); return; }
  report.move(`queue.md: ${n} entr${n === 1 ? 'y' : 'ies'} → SPRINTS.md「自 queue.md 并入」`);
  if (dry) return;
  const heads = new Map(ledgers.headings(text).map(h => [h.line, h]));
  const lines = text.split('\n').flatMap((l, i) => (heads.has(i) ? (heads.get(i).level === 1 ? [] : [`###${l.replace(/^#+/, '')}`]) : [l]));
  const old = fs.readFileSync(to, 'utf8');
  const merged = `${old.trimEnd()}\n\n## 自 queue.md 并入\n\n${lines.join('\n').trim()}\n`;
  const count = (s) => ledgers.records(s, true).entries.length;
  if (count(merged) !== count(old) + n) throw new Error('queue.md: entries do not reconcile after folding; nothing written');
  atomicWrite(to, merged);
  atomicWrite(from, FOLDED);
  const index = path.join(ctx.aiState, '_index.md');
  if (ctx.index.pointers?.queue === 'queue.md') state.setFields(index, { pointers: { ...ctx.index.pointers, queue: 'SPRINTS.md' } });
  touched.push(archive.stateRel(ctx, 'SPRINTS.md'), archive.stateRel(ctx, 'queue.md'));
}

/** The section index at the top of SPRINTS.md: created by --layout, refreshed by every tidy. */
function sectionIndex(ctx, dry, report, touched, create) {
  const file = path.join(ctx.aiState, 'SPRINTS.md');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return; }
  const fresh = view.withIndex(text, create);
  if (fresh === text) {
    if (!text.includes('<!-- athena:index') && Buffer.byteLength(text) > ledgers.MAX_BYTES) report.note('SPRINTS.md has no section index — add one: athena tidy --layout');
    return;
  }
  if (JSON.stringify(ledgers.count(fresh)) !== JSON.stringify(ledgers.count(text))) throw new Error('SPRINTS.md: section index would change the row count; nothing written');
  report.note('SPRINTS.md: section index refreshed');
  if (dry) return;
  atomicWrite(file, fresh);
  touched.push(archive.stateRel(ctx, 'SPRINTS.md'));
}

/** Kept however old: the record of what was decided, what exists and what is still to do. */
function neverCleaned(ctx) {
  const n = (dir) => { try { return fs.readdirSync(path.join(ctx.aiState, dir)).filter(f => !f.startsWith('.')).length; } catch (_) { return 0; } };
  const open = issues.list(ctx.aiState).filter(r => !['closed', 'dropped'].includes(r.status)).length;
  const rows = Object.values(ledgers.summary(ctx.aiState)).reduce((sum, c) => sum + c.unfinished, 0);
  return `decisions ${n('decisions')}, architecture ${n('architecture')}, requirements ${n('requirements')}, roadmap ${n('roadmap')}, unfinished rows ${rows}, open issues ${open}`;
}

module.exports = { runtimeRetention, archiveDocs, foldQueue, sectionIndex, neverCleaned };
