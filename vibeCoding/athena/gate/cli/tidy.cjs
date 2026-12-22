'use strict';
// athena tidy [--dry-run] [--layout] [--purge]: the self-healing ledger (ai-state-v2 X7).
//   archives (tracked files, findable in archive/README.md): finished ledger rows, sprints and one-off docs a
//   week after they were done, closed issues, old HANDOFF sections, findings over 90 days / 128 KB, month packs;
//   deletes: athena's own .runtime files over 14 days / 20 MB (lib/retention.cjs);
//   lists and leaves: work that is not finished, documents something in force still names, files athena did
//   not write. --purge deletes the last kind once expired.
//   --layout: fold queue.md into SPRINTS.md and give SPRINTS.md a section index. Without it: a hint only.
const fs = require('fs');
const path = require('path');
const { requireCtx, flags, today, atomicWrite } = require('./lib/common.cjs');
const archive = require('./lib/archive.cjs');
const issues = require('../lib/issues.cjs');
const ledger = require('../lib/ledger.cjs');
const frontmatter = require('../lib/frontmatter.cjs');
const advisory = require('../rules/advisory.cjs');

const ledgers = require('./lib/hot-ledgers.cjs');
const view = require('./lib/ledger-view.cjs');
const retention = require('./lib/retention.cjs');
const state = require('./lib/state.cjs');
const { git } = require('../lib/context.cjs');

const HOT_MAX = 3;
const FINISHED = new Set(['shipped', 'dropped', 'done']);
const FINDINGS_MAX = 128 * 1024;
const FINDINGS_KEEP_MS = 90 * 24 * 3600 * 1000;

/** What a run did, by kind: moved to archive/, deleted, left alone (with the reason), and notes. */
function reporter() {
  const kinds = { move: [], drop: [], stay: [], note: [] };
  const out = { kinds };
  for (const [kind, lines] of Object.entries(kinds)) out[kind] = (line) => { lines.push(line); };
  return out;
}

function closeMonth(ctx, dry, report, touched) {
  if (dry) return closeMonthLocked(ctx, dry, report, touched);
  return issues.edit(ctx.aiState, () => closeMonthLocked(ctx, dry, report, touched));
}

function closeMonthLocked(ctx, dry, report, touched) {
  const file = issues.file(ctx.aiState);
  if (!fs.existsSync(file)) return;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const closedIds = new Set(issues.list(ctx.aiState).filter(r => ['closed', 'dropped'].includes(r.status)).map(r => r.id));
  const moving = lines.filter(l => { const m = l.match(/^\|\s*([BGUEDQ]-\d+)\s*\|/); return m && closedIds.has(m[1]); });
  if (!moving.length) return;
  report.move(`issues: ${moving.length} closed row(s) → archive/issues-${today().slice(0, 7)}.md`);
  if (dry) return;
  const target = path.join(ctx.aiState, 'archive', `issues-${today().slice(0, 7)}.md`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const prior = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : `# Closed issues ${today().slice(0, 7)}\n\n| id | 类型 | 级别 | 一句话 | 发现于 | 去向 | 状态 |\n|---|---|---|---|---|---|---|\n`;
  atomicWrite(target, prior + `${moving.map(issues.archiveRow).join('\n')}\n`);
  atomicWrite(file, lines.filter(l => !moving.includes(l)).join('\n'));
  touched.push(archive.stateRel(ctx, 'issues.md'), archive.stateRel(ctx, path.relative(ctx.aiState, target)));
}

/**
 * Archive finished sprints left in sprints/ (design status shipped / dropped / done) a week after their
 * last commit, or at once while the hot layer is over HOT_MAX. Paused sprints are in flight — waiting on their resume_when — and are never
 * archived or deferred here (quantum-links G-011); they are only listed.
 */
function hotLimit(ctx, dry, report, touched) {
  let dirs = [];
  try { dirs = fs.readdirSync(path.join(ctx.aiState, 'sprints'), { withFileTypes: true }).filter(d => d.isDirectory() && d.name !== 'archive').map(d => d.name).sort(); } catch (_) { return; }
  const status = (slug) => {
    try { return String(frontmatter.parse(fs.readFileSync(path.join(ctx.aiState, 'sprints', slug, 'design.md'), 'utf8')).status || ''); } catch (_) { return ''; }
  };
  const finished = dirs.filter(slug => slug !== ctx.sprint && FINISHED.has(status(slug)));
  let excess = dirs.length - HOT_MAX;
  const old = (slug) => {
    const at = Number(git(ctx.mainRoot, ['log', '-1', '--format=%ct', '--', archive.stateRel(ctx, `sprints/${slug}`)]) || 0) * 1000;
    return at > 0 && Date.now() - at > retention.DONE_DAYS * retention.DAY;
  };
  for (const slug of finished) {
    if (excess <= 0 && !old(slug)) continue;
    const blockers = [...archive.archiveProblems(ctx, slug), ...archive.runtimeReads(ctx, `sprints/${slug}`).map(h => `read by ${h}`)];
    if (blockers.length) { report.stay(`hot layer: cannot archive ${slug}: ${blockers.join('; ')}`); continue; }
    excess -= 1;
    report.move(`${excess >= 0 ? `hot layer > ${HOT_MAX}` : `done over ${retention.DONE_DAYS} days`}: archive ${status(slug)} ${slug}`);
    if (dry) continue;
    touched.push(...archive.archiveSprint(ctx, slug).stage);
  }
  if (excess > 0) {
    const paused = dirs.filter(slug => slug !== ctx.sprint && status(slug) === 'paused');
    report.stay(`hot layer still ${dirs.length} > ${HOT_MAX}: in-flight sprints are never auto-archived${paused.length ? ` (paused: ${paused.join(', ')} — resume and ship, or \`athena sprint resume <slug>\` then \`athena sprint drop <slug> --reason …\`)` : ''}`);
  }
}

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

/** An accepted review run needs only its packet: files.json (the whole tree listing) goes. */
function acceptedPackets(ctx, dry, report) {
  const dir = path.join(ctx.runtime, 'review');
  const runs = ledger.readJsonl(path.join(dir, 'accepted.jsonl')).map(row => String(row.run || '')).filter(run => /^[0-9a-f-]{8,40}$/.test(run));
  const files = [...new Set(runs)].map(run => path.join(dir, run, 'files.json')).filter(f => fs.existsSync(f));
  if (!files.length) return;
  report.drop(`.runtime/review: remove files.json of ${files.length} accepted run(s)`);
  if (!dry) for (const f of files) fs.rmSync(f, { force: true });
}

/** Remove empty directories below .runtime, deepest first; `*.lock` dirs are live locks. */
function emptyDirs(ctx, dry, report) {
  const removed = [];
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return false; }
    let left = 0;
    for (const e of entries) {
      if (e.isDirectory() && !e.name.endsWith('.lock') && walk(path.join(dir, e.name))) continue;
      left += 1;
    }
    if (left || dir === ctx.runtime) return false;
    removed.push(dir);
    if (!dry) fs.rmdirSync(dir);
    return true;
  };
  walk(ctx.runtime);
  if (removed.length) report.drop(`.runtime: remove ${removed.length} empty dir(s)`);
}

/**
 * findings.jsonl keeps 90 days and at most 128 KB; older rows move to archive/findings-<month of at>.jsonl.
 * Runs under the lock review accept takes to append, so no accepted finding is lost.
 */
function rotateFindings(ctx, dry, report, touched) {
  if (dry) { rotateFindingsLocked(ctx, dry, report, touched); return; }
  if (archive.withLock(archive.findingsLock(ctx), () => rotateFindingsLocked(ctx, dry, report, touched)).busy) {
    report.stay('findings.jsonl: locked by a review accept; rotation skipped, run `athena tidy` again');
  }
}

function rotateFindingsLocked(ctx, dry, report, touched) {
  const file = path.join(ctx.aiState, 'findings.jsonl');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return; }
  const lines = text.split('\n').filter(Boolean);
  const parse = (line) => { try { return JSON.parse(line); } catch (_) { return {}; } };
  const cutoff = Date.now() - FINDINGS_KEEP_MS;
  let hot = Buffer.byteLength(text);
  let n = 0;
  while (n < lines.length && (hot > FINDINGS_MAX || Date.parse(parse(lines[n]).at) < cutoff)) {
    hot -= Buffer.byteLength(lines[n]) + 1;
    n += 1;
  }
  if (!n) return;
  const months = new Map();
  for (const line of lines.slice(0, n)) {
    const at = String(parse(line).at || '').slice(0, 7);
    const key = /^\d{4}-\d{2}$/.test(at) ? at : archive.month();
    months.set(key, [...(months.get(key) || []), line]);
  }
  report.move(`findings.jsonl: archive ${n} row(s) → ${[...months.keys()].map(m => `archive/findings-${m}.jsonl`).join(', ')}`);
  if (dry) return;
  fs.mkdirSync(path.join(ctx.aiState, 'archive'), { recursive: true });
  for (const [m, rows] of months) {
    const target = path.join(ctx.aiState, 'archive', `findings-${m}.jsonl`);
    atomicWrite(target, (fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '') + `${rows.join('\n')}\n`);
    touched.push(archive.stateRel(ctx, `archive/findings-${m}.jsonl`));
  }
  atomicWrite(file, lines.slice(n).map(l => `${l}\n`).join(''));
  touched.push(archive.stateRel(ctx, 'findings.jsonl'));
}

const HANDOFF_MAX = 6 * 1024;

/**
 * HANDOFF.md keeps its preamble and the newest `# 交接` section; every later `# 交接` section is appended
 * to archive/handoff-<month>.md (K4 state diet). Headings inside fenced code blocks do not count, and
 * level-1 headings that are not handoffs stay put. Over 6 KB after archiving → advisory only.
 */
function archiveHandoff(ctx, dry, report, touched) {
  const file = path.join(ctx.aiState, 'HANDOFF.md');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return; }
  const lines = text.split(/(?<=\n)/);
  const starts = [];
  let fence = null;
  lines.forEach((line, i) => {
    const marker = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) { if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null; return; }
    if (marker) { fence = marker[1]; return; }
    if (/^#\s/.test(line)) starts.push({ i, handoff: /^#\s+交接/.test(line) });
  });
  const first = starts.findIndex(h => h.handoff);
  const old = new Set();
  if (first >= 0) {
    starts.forEach((h, k) => {
      if (k <= first || !h.handoff) return;
      const end = k + 1 < starts.length ? starts[k + 1].i : lines.length;
      for (let i = h.i; i < end; i++) old.add(i);
    });
  }
  const hot = lines.filter((_, i) => !old.has(i)).join('');
  const size = Buffer.byteLength(hot);
  if (old.size) {
    const month = today().slice(0, 7);
    const target = path.join(ctx.aiState, 'archive', `handoff-${month}.md`);
    report.move(`HANDOFF.md: archive ${starts.filter((h, k) => k > first && h.handoff).length} old section(s) → archive/handoff-${month}.md`);
    if (!dry) {
      let prior = '';
      try { prior = fs.readFileSync(target, 'utf8'); } catch (_) { /* first archive this month */ }
      const sep = !prior || prior.endsWith('\n\n') ? '' : prior.endsWith('\n') ? '\n' : '\n\n';
      fs.mkdirSync(path.dirname(target), { recursive: true });
      atomicWrite(target, prior + sep + lines.filter((_, i) => old.has(i)).join(''));
      atomicWrite(file, hot);
      touched.push(archive.stateRel(ctx, 'HANDOFF.md'), archive.stateRel(ctx, `archive/handoff-${month}.md`));
    }
  }
  if (size > HANDOFF_MAX) report.note(`advisory handoff: HANDOFF.md ${size} B > ${HANDOFF_MAX} B after archiving; trim the top section`);
}

function main(argv, io) {
  const { flags: f } = flags(argv, { 'dry-run': 'bool', layout: 'bool', purge: 'bool' });
  const ctx = requireCtx(io);
  const dry = Boolean(f['dry-run']);
  const packMonths = archive.packable(ctx);
  const report = reporter();
  const touched = [];
  // Validate every ledger plan before the first ledger mutation.
  const due = (name) => {
    const done = ledgers.finishedLines(ctx.aiState, name);
    return new Set([...retention.lineTimes(ctx, name, done)].filter(([, at]) => Date.now() - at > retention.DONE_DAYS * retention.DAY).map(([line]) => line));
  };
  const plans = ledgers.NAMES.map(name => [name, ledgers.plan(ctx.aiState, name, due(name))]).filter(([, p]) => p);
  const before = ledgers.summary(ctx.aiState);
  for (const [name, p] of plans) {
    if (p.moved) report.move(`${name}: ${p.moved} finished entries → archive/ledgers/${name}; ${p.remaining} B hot`);
    if (p.remaining > ledgers.MAX_BYTES) report.note(`${name}: unfinished/unknown content retained above limit; read it by section: athena status --sections`);
    if (!dry && p.moved) {
      fs.mkdirSync(path.dirname(p.target), { recursive: true });
      if (fs.readFileSync(p.file, 'utf8') !== p.original ||
          (fs.existsSync(p.target) ? fs.readFileSync(p.target, 'utf8') : '') !== p.prior) {
        throw new Error(`${name}: ledger changed during planning; nothing written`);
      }
      const existed = fs.existsSync(p.target);
      atomicWrite(p.target, p.cold);
      try { atomicWrite(p.file, p.hot); }
      catch (error) {
        if (existed) atomicWrite(p.target, p.prior);
        else fs.unlinkSync(p.target);
        throw error;
      }
      touched.push(archive.stateRel(ctx, name), archive.stateRel(ctx, path.relative(ctx.aiState, p.target)));
    }
  }
  if (plans.length) {
    const after = ledgers.summary(ctx.aiState);
    if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error('ledger reconciliation failed after tidy');
    report.note(`ledger counts (total/unfinished) unchanged: ${JSON.stringify(after)}`);
  }
  foldQueue(ctx, dry, report, touched, Boolean(f.layout));
  sectionIndex(ctx, dry, report, touched, Boolean(f.layout));
  closeMonth(ctx, dry, report, touched);
  archiveDocs(ctx, dry, report, touched);
  archiveHandoff(ctx, dry, report, touched);
  rotateFindings(ctx, dry, report, touched);
  for (const name of packMonths) {
    const why = archive.packProblems(ctx, name);
    if (why.length) { report.stay(`pack skipped: ${why.join('; ')}`); continue; }
    report.move(`pack ${path.relative(ctx.aiState, archive.packSource(ctx, name))}/ → ${path.relative(ctx.aiState, archive.packDestination(ctx, name))}`);
    if (!dry) touched.push(...archive.pack(ctx, name).stage);
  }
  hotLimit(ctx, dry, report, touched);
  acceptedPackets(ctx, dry, report);
  runtimeRetention(ctx, dry, report, Boolean(f.purge));
  emptyDirs(ctx, dry, report);
  for (const w of advisory.run(ctx, { platform: 'cli' }, ['A6', 'A7', 'A8'])) report.note(`advisory ${w.rule}: ${w.message}`);
  const { move, drop, stay, note } = report.kinds;
  const group = (title, lines) => (lines.length ? [`${title}:`, ...lines.map(l => `  ${l}`)] : []);
  const out = [...group('archive', move), ...group('delete', drop), ...group('left alone', stay), ...note];
  if (dry) out.push(`never cleaned: ${neverCleaned(ctx)}`);
  io.stdout.write(`${out.length ? out.join('\n') : 'tidy: nothing to do'}${dry ? '\n(dry-run: nothing changed)' : ''}\n`);
  return 0;
}

module.exports = { main };
