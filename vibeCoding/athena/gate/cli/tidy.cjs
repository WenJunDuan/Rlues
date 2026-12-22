'use strict';
// athena tidy [--dry-run]: the self-healing ledger (ai-state-v2 X7) — issues month-close,
// monthly packing, hot-layer limit, .runtime retention (KEEP_DAYS / CAP_MB, archived evidence included),
// accepted review packets, empty .runtime dirs, findings.jsonl hot window (90 days / 128 KB), dead links,
// HANDOFF.md old sections → archive/handoff-<month>.md (advisory over 6 KB).
const fs = require('fs');
const path = require('path');
const { requireCtx, flags, today, atomicWrite } = require('./lib/common.cjs');
const archive = require('./lib/archive.cjs');
const issues = require('../lib/issues.cjs');
const ledger = require('../lib/ledger.cjs');
const frontmatter = require('../lib/frontmatter.cjs');
const advisory = require('../rules/advisory.cjs');

const ledgers = require('./lib/hot-ledgers.cjs');

const HOT_MAX = 3;
const FINISHED = new Set(['shipped', 'dropped', 'done']);
// .runtime retention, the single source of the docs.md rule `.runtime 20 MB / 14 天` (G-051).
const KEEP_DAYS = 14;
const CAP_MB = 20;
const KEEP_MS = KEEP_DAYS * 24 * 3600 * 1000;
const CAP = CAP_MB * 1024 * 1024;
const FINDINGS_MAX = 128 * 1024;
const FINDINGS_KEEP_MS = 90 * 24 * 3600 * 1000;
// Never aged out: probe.json, migration keep-sakes, snapshots and baselines (review S4 P2). A baseline
// is anything under a directory named baseline/ (build-spec r3: 删 >14 天且非 `baseline/`) or a file
// named baseline (baseline, baseline.json, baseline-perf.tsv, …). Evidence files are named after
// sprints, so nothing under evidence/ or archive/evidence/ is a baseline (slug baseline-check), and a
// name that merely holds the word is not one either (not-a-baseline.bin).
const PROTECTED = /(^|\/)(probe\.json|_index\.v1\.md)$|^snapshots\/|^(?!(?:archive\/)?evidence\/)(?:[^/]+\/)*baseline(?:\/[\s\S]+|[-_.][^/]*)?$/;
const ARCHIVED = /^archive\//;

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
  report.push(`issues: ${moving.length} closed row(s) → archive/issues-${today().slice(0, 7)}.md`);
  if (dry) return;
  const target = path.join(ctx.aiState, 'archive', `issues-${today().slice(0, 7)}.md`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const prior = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : `# Closed issues ${today().slice(0, 7)}\n\n| id | 类型 | 级别 | 一句话 | 发现于 | 去向 | 状态 |\n|---|---|---|---|---|---|---|\n`;
  atomicWrite(target, prior + `${moving.map(issues.archiveRow).join('\n')}\n`);
  atomicWrite(file, lines.filter(l => !moving.includes(l)).join('\n'));
  touched.push(archive.stateRel(ctx, 'issues.md'), archive.stateRel(ctx, path.relative(ctx.aiState, target)));
}

/**
 * Hot layer > HOT_MAX: archive only finished sprints left in sprints/ (design status shipped /
 * dropped / done). Paused sprints are in flight — waiting on their resume_when — and are never
 * archived or deferred here (quantum-links G-011); they are only listed.
 */
function hotLimit(ctx, dry, report, touched) {
  let dirs = [];
  try { dirs = fs.readdirSync(path.join(ctx.aiState, 'sprints'), { withFileTypes: true }).filter(d => d.isDirectory() && d.name !== 'archive').map(d => d.name).sort(); } catch (_) { return; }
  if (dirs.length <= HOT_MAX) return;
  const status = (slug) => {
    try { return String(frontmatter.parse(fs.readFileSync(path.join(ctx.aiState, 'sprints', slug, 'design.md'), 'utf8')).status || ''); } catch (_) { return ''; }
  };
  const finished = dirs.filter(slug => slug !== ctx.sprint && FINISHED.has(status(slug)));
  let excess = dirs.length - HOT_MAX;
  for (const slug of finished) {
    if (excess <= 0) break;
    const blockers = [...archive.archiveProblems(ctx, slug), ...archive.runtimeReads(ctx, `sprints/${slug}`).map(h => `read by ${h}`)];
    if (blockers.length) { report.push(`hot layer: cannot archive ${slug}: ${blockers.join('; ')}`); continue; }
    excess -= 1;
    report.push(`hot layer > ${HOT_MAX}: archive ${status(slug)} ${slug}`);
    if (dry) continue;
    touched.push(...archive.archiveSprint(ctx, slug).stage);
  }
  if (excess > 0) {
    const paused = dirs.filter(slug => slug !== ctx.sprint && status(slug) === 'paused');
    report.push(`hot layer still ${dirs.length} > ${HOT_MAX}: in-flight sprints are never auto-archived${paused.length ? ` (paused: ${paused.join(', ')} — resume and ship, or \`athena sprint resume <slug>\` then \`athena sprint drop <slug> --reason …\`)` : ''}`);
  }
}

// Seal the inode in one rename. Appenders that already opened it finish in the
// sealed segment; subsequent opens create the next segment at the live path.
function rotateSubagents(ctx, dry, report) {
  const file = path.join(ctx.runtime, 'subagents.jsonl');
  const st = fs.statSync(file, { throwIfNoEntry: false });
  if (!st || (st.size <= 1024 * 1024 && Date.now() - st.mtimeMs <= KEEP_MS)) return;
  report.push(`subagents.jsonl: rotate ${st.size} B`);
  if (dry) return;
  const target = path.join(ctx.runtime, `subagents-${Date.now()}-${process.pid}.jsonl`);
  try { fs.renameSync(file, target); return target; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function runtimeRetention(ctx, dry, report, justRotated) {
  const files = [];
  const walk = (dir) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) { const st = fs.statSync(full); files.push({ full, rel: path.relative(ctx.runtime, full), size: st.size, mtime: st.mtimeMs }); }
    }
  };
  walk(ctx.runtime);
  // evidence of every hot sprint (active or paused) stays: resume needs it for H2
  let hot = [];
  try { hot = fs.readdirSync(path.join(ctx.aiState, 'sprints')); } catch (_) { /* none */ }
  const live = new Set(hot.map(slug => `evidence/${slug}.jsonl`));
  const subagentLive = f => f.full === justRotated || f.rel === 'subagents.jsonl' || (ledger.subagentSegment(f.rel)
    && ledger.readJsonl(f.full).some(row => hot.includes(row.sprint) || (ctx.sprint && ctx.sprint === row.sprint)));
  const slash = f => f.rel.split(path.sep).join('/');
  const now = Date.now();
  // archived evidence (ship wrote its digest line) inside KEEP_DAYS is kept even over the size cap
  const candidates = files.filter(f => !subagentLive(f) && !PROTECTED.test(slash(f)) && !live.has(slash(f))
    && !(ARCHIVED.test(slash(f)) && now - f.mtime <= KEEP_MS)).sort((a, b) => a.mtime - b.mtime);
  let total = files.reduce((n, f) => n + f.size, 0);
  const drop = [];
  for (const f of candidates) {
    if (now - f.mtime > KEEP_MS || total > CAP) { drop.push(f); total -= f.size; }
  }
  if (!drop.length) return;
  report.push(`.runtime: remove ${drop.length} file(s) (>${KEEP_DAYS} days or over ${CAP_MB} MB)`);
  if (!dry) for (const f of drop) fs.rmSync(f.full, { force: true });
}

/** An accepted review run needs only its packet: files.json (the whole tree listing) goes. */
function acceptedPackets(ctx, dry, report) {
  const dir = path.join(ctx.runtime, 'review');
  const runs = ledger.readJsonl(path.join(dir, 'accepted.jsonl')).map(row => String(row.run || '')).filter(run => /^[0-9a-f-]{8,40}$/.test(run));
  const files = [...new Set(runs)].map(run => path.join(dir, run, 'files.json')).filter(f => fs.existsSync(f));
  if (!files.length) return;
  report.push(`.runtime/review: remove files.json of ${files.length} accepted run(s)`);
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
  if (removed.length) report.push(`.runtime: remove ${removed.length} empty dir(s)`);
}

/**
 * findings.jsonl keeps 90 days and at most 128 KB; older rows move to archive/findings-<month of at>.jsonl.
 * Runs under the lock review accept takes to append, so no accepted finding is lost.
 */
function rotateFindings(ctx, dry, report, touched) {
  if (dry) { rotateFindingsLocked(ctx, dry, report, touched); return; }
  if (archive.withLock(archive.findingsLock(ctx), () => rotateFindingsLocked(ctx, dry, report, touched)).busy) {
    report.push('findings.jsonl: locked by a review accept; rotation skipped, run `athena tidy` again');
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
  report.push(`findings.jsonl: archive ${n} row(s) → ${[...months.keys()].map(m => `archive/findings-${m}.jsonl`).join(', ')}`);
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
    report.push(`HANDOFF.md: archive ${starts.filter((h, k) => k > first && h.handoff).length} old section(s) → archive/handoff-${month}.md`);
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
  if (size > HANDOFF_MAX) report.push(`advisory handoff: HANDOFF.md ${size} B > ${HANDOFF_MAX} B after archiving; trim the top section`);
}

function main(argv, io) {
  const { flags: f } = flags(argv, { 'dry-run': 'bool' });
  const ctx = requireCtx(io);
  const dry = Boolean(f['dry-run']);
  const packMonths = archive.packable(ctx);
  const report = [];
  const touched = [];
  // Validate every ledger plan before the first ledger mutation.
  const plans = ledgers.NAMES.map(name => [name, ledgers.plan(ctx.aiState, name)]).filter(([, p]) => p);
  const before = ledgers.summary(ctx.aiState);
  for (const [name, p] of plans) {
    report.push(`${name}: archive ${p.moved} finished entries; ${p.remaining} B hot (limit ${ledgers.MAX_BYTES} B)`);
    if (p.remaining > ledgers.MAX_BYTES) report.push(`${name}: unfinished/unknown content retained above limit; manual triage needed`);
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
    report.push(`ledger counts (total/unfinished) unchanged: ${JSON.stringify(after)}`);
  }
  closeMonth(ctx, dry, report, touched);
  archiveHandoff(ctx, dry, report, touched);
  rotateFindings(ctx, dry, report, touched);
  for (const name of packMonths) {
    const why = archive.packProblems(ctx, name);
    if (why.length) { report.push(`pack skipped: ${why.join('; ')}`); continue; }
    report.push(`pack ${path.relative(ctx.aiState, archive.packSource(ctx, name))}/ → ${path.relative(ctx.aiState, archive.packDestination(ctx, name))}`);
    if (!dry) touched.push(...archive.pack(ctx, name).stage);
  }
  hotLimit(ctx, dry, report, touched);
  const justRotated = rotateSubagents(ctx, dry, report);
  acceptedPackets(ctx, dry, report);
  runtimeRetention(ctx, dry, report, justRotated);
  emptyDirs(ctx, dry, report);
  for (const w of advisory.run(ctx, { platform: 'cli' }, ['A6', 'A7', 'A8'])) report.push(`advisory ${w.rule}: ${w.message}`);
  io.stdout.write(`${report.length ? report.join('\n') : 'tidy: nothing to do'}${dry ? '\n(dry-run: nothing changed)' : ''}\n`);
  return 0;
}

module.exports = { main };
