'use strict';
// athena ship: strict H2/H3 → runtime-read check → evidence.yaml → archive + digest line → items done →
// queue / SPRINTS → _index idle → monthly pack. Never stages or commits: the state goes into the agent's
// commit with `git add -A .ai_state` (a pre-staged index made a plain `git merge` refuse). Nothing is touched on refusal.
const tracker = require('./lib/tracker.cjs');
const fs = require('fs');
const path = require('path');
const { requireCtx, flags, today, atomicWrite } = require('./lib/common.cjs');
const state = require('./lib/state.cjs');
const { sprintCompletion } = require('./lib/hot-ledgers.cjs');
const archive = require('./lib/archive.cjs');
const digest = require('./lib/digest.cjs');
const evidence = require('../lib/evidence.cjs');
const frontmatter = require('../lib/frontmatter.cjs');
const { git, idle } = require('../lib/context.cjs');
const { tree, reviewIgnore } = require('../core.cjs');
const h1 = require('../rules/h1-design.cjs');
const h2 = require('../rules/h2-evidence.cjs');
const h3 = require('../rules/h3-review.cjs');
const { withRef } = require('../lib/refs.cjs');
const advisory = require('../rules/advisory.cjs');

const yq = (v) => JSON.stringify(v === undefined || v === null ? '' : v);

function coverage(criteria, valid) {
  return criteria.map(ac => ({ ...ac, ids: valid.filter(r => (r.covers || []).includes(ac.id)).map(r => r.id) }));
}

function summary(ctx, covered, valid, review) {
  const last = valid[valid.length - 1];
  const lines = [`sprint: ${yq(ctx.sprint)}`, `shipped: ${yq(new Date().toISOString())}`, `tree_sha: ${yq(ctx.tree)}`,
    `review: {run: ${yq(review && review.run)}, verdict: ${yq(review && review.verdict)}}`,
    `final: {id: ${yq(last.id)}, command: ${yq(last.command)}, kind: ${yq(last.kind)}, exit: ${last.exit}}`, 'acceptance:'];
  for (const ac of covered) {
    lines.push(`  - {id: ${ac.id}, text: ${yq(ac.text.slice(0, 160))}, evidence: ${JSON.stringify(ac.ids)}}`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * The `athena-export/1` task line (design CK §4) for the digest; rows = this sprint's evidence.
 * Returns {row, omitted} — see lib/digest.cjs for the size bound; throws when the line cannot be built.
 */
function exportRow(ctx, design, fm, criteria, valid, rows, uncovered, archivedRel, now) {
  const body = design.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '');
  const heading = (body.match(/^#\s+(.+)$/m) || [])[1] || '';
  const title = heading.replace(/^Design\s*[—–-]\s*/i, '').trim() || ctx.sprint;
  const goal = body.split('\n').map(l => l.trim()).find(l => l && !/^(?:#|- AC\d|[-*]\s*$)/.test(l)) || title;
  const field = (key) => ((body.match(new RegExp(`^[ \\t]*(?:[-*][ \\t]*)?${key}[ \\t]*:[ \\t]*(\\S.*)$`, 'im')) || [])[1] || '').trim();
  const log = (() => { try { return fs.readFileSync(path.join(ctx.sprintDir, 'log.md'), 'utf8'); } catch (_) { return ''; } })();
  return digest.build({
    id: ctx.sprint, title, goal, opened: fm.created, closed: now, result: uncovered.length ? 'partial' : 'done',
    acs: criteria.map(ac => {
      const hit = valid.filter(r => (r.covers || []).includes(ac.id)).pop();
      return { id: ac.id, text: ac.text, met: Boolean(hit), evidence: hit ? `${hit.kind} exit ${hit.exit}: ${hit.command}` : '' };
    }),
    artifacts: [`${archive.stateRel(ctx, archivedRel)}/`],
    counts: { steps: rows.length, fails: rows.filter(r => Number.isInteger(r.exit) && r.exit !== 0).length, review_rounds: (log.match(/^- \S+ review [0-9a-f]{8}: /gm) || []).length },
    stretch: field('stretch') ? { goal: field('stretch'), baseline: field('baseline') } : null,
  });
}

async function main(argv, io) {
  let opts;
  try { opts = flags(argv, { 'dry-run': 'bool' }).flags; } catch (error) { io.stderr.write(`athena ship: ${error.message}\n`); return 2; }
  let ctx;
  try { ctx = requireCtx(io); } catch (error) { io.stderr.write(`athena ship: ${error.message}\n`); return 2; }
  if (ctx.invalid) { io.stderr.write(`athena ship: project state unknown (${ctx.invalid}); fix .ai_state/_index.md\n`); return 1; }
  if (idle(ctx) || !ctx.sprintDir) { io.stderr.write('athena ship: no sprint in flight\n'); return 1; }
  const ignore = reviewIgnore(ctx);
  const verdict = h2.check({ platform: 'cli' }, ctx, tree(ctx), ignore) || h3.check({ platform: 'cli' }, ctx, tree(ctx), ignore);
  const designFile = path.join(ctx.sprintDir, 'design.md');
  const design = verdict && !fs.existsSync(designFile) ? '' : fs.readFileSync(designFile, 'utf8');
  const criteria = h1.criteria(design);
  const valid = evidence.valid(ctx, ctx.tree, { ignore });
  const covered = coverage(criteria, valid);
  const gap = h2.coverageGap(ctx, covered.filter(ac => !ac.ids.length).map(ac => ac.id));
  const refusals = [h1.missing(ctx, design), verdict && withRef(verdict).reason, gap && !gap.exemption && gap.reason].filter(Boolean);
  if (refusals.length) { io.stderr.write(`athena ship: refused — ${refusals.join('; ')}\n`); return 1; }
  if (gap?.exemption) io.stderr.write(`advisory evidence: ${gap.reason} (skip_ac_coverage until ${gap.exemption.entry.until})\n`);
  const reads = archive.runtimeReads(ctx, `sprints/${ctx.sprint}`);
  if (reads.length) {
    io.stderr.write(`athena ship: refused — code outside .ai_state reads this sprint's path; repoint it first:\n${reads.slice(0, 20).map(r => `  ${r}`).join('\n')}\n`);
    return 1;
  }
  for (const w of advisory.run(ctx, { platform: 'cli' }, advisory.AT.ship)) io.stderr.write(`advisory ${w.rule}: ${w.message}\n`);
  const fm = frontmatter.parse(design);
  const review = h3.readReview(ctx).data || null;
  const text = summary(ctx, covered, valid, review);
  const slug = ctx.sprint;
  const roadmap = String(fm.roadmap || '');
  const item = String(fm.item || '');
  // Every check that can fail runs before the first write (review S4 P1: no half-shipped state).
  const now = new Date();
  const problems = archive.archiveProblems(ctx, slug, now);
  const itemsPath = roadmap && item ? state.itemsFile(ctx.aiState, roadmap) : null;
  if (itemsPath && (!fs.existsSync(itemsPath) || !state.readItems(itemsPath).items.some(it => it.slug === item))) {
    problems.push(`design names ${roadmap}/${item} but roadmap/${roadmap}/items.yaml has no such item`);
  }
  let line = null;
  if (!problems.length) {
    try { line = exportRow(ctx, design, fm, criteria, valid, evidence.read(ctx), gap?.ids || [], archive.archiveRel(ctx, slug, now), now); } catch (error) { problems.push(error.message); }
  }
  if (problems.length) { io.stderr.write(`athena ship: refused — ${problems.join('; ')}\n`); return 1; }
  if (line.omitted.length) io.stderr.write(`advisory digest: ${line.omitted.join(', ')} left out of the 2 KB digest line (see evidence.yaml in the archive)\n`);
  const months = archive.packable(ctx).filter(name => {
    const why = archive.packProblems(ctx, name);
    for (const w of why) io.stderr.write(`advisory pack: ${w}\n`);
    return !why.length;
  });
  const sprintRow = sprintCompletion(ctx.aiState, slug);
  if (opts['dry-run']) { io.stdout.write(`dry-run: would archive ${slug}${months.length ? ` and pack ${months.join(', ')}` : ''}\n${text}`); return 0; }
  atomicWrite(path.join(ctx.sprintDir, 'evidence.yaml'), text);
  const logFile = path.join(ctx.sprintDir, 'log.md');
  atomicWrite(logFile, (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '') + `- ${today()} shipped (evidence ${valid[valid.length - 1].id}${review ? `, review ${review.run || 'PASS'}` : ''}) at=${now.toISOString()}\n`);
  const moved = archive.archiveSprint(ctx, slug, now);
  if (itemsPath) {
    // `after`: the commit this ship lands on top of (the agent commits the state with the change).
    state.setItem(itemsPath, item, { status: 'done', done: { after: git(ctx.mainRoot, ['rev-parse', '--short', 'HEAD']) || '', review: (review && review.run) || '' } });
  }
  archive.digest(ctx, line.row, now);
  state.queueRemove(ctx.aiState, slug, itemsPath ? `${roadmap}/${item}` : '');
  state.setFields(path.join(ctx.aiState, '_index.md'), { path: '', stage: '', sprint: '', next_action: '', route_push: `${today()} shipped ${slug}` });
  const packed = months.map(name => archive.pack(ctx, name));
  if (sprintRow) {
    atomicWrite(sprintRow.file, sprintRow.text);
    io.stdout.write(`SPRINTS.md: ${sprintRow.row}\n`);
  }
  io.stdout.write(`shipped ${slug} → ${moved.rel}${packed.length ? `; packed ${packed.map(p => p.rel).join(', ')}` : ''}\nstate changed (not staged); commit it with the change: git add -A .ai_state\n`);
  if (fm.issue) {
    const [provider, number] = String(fm.issue).split('#');
    let t;
    const body = `sprint ${slug}; AC ${criteria.length}; evidence ${valid.map(r => r.id).join(',')}; commit ${git(ctx.root, ['rev-parse', '--short', 'HEAD'])}`;
    try {
      t = tracker.detect(ctx.root, io.env);
      if (t.provider !== provider) throw new Error('tracker differs from sprint issue');
      await tracker.comment(t, number, body);
      await tracker.close(t, number);
    } catch (error) {
      const manual = provider === 'github' ? `gh issue comment ${number} --body '${body}' && gh issue close ${number}`
        : provider === 'gitlab' ? `glab issue note ${number} --message '${body}' && glab issue close ${number}`
          : `curl -X PATCH https://gitee.com/api/v5/repos/${t ? t.repo.split('/')[0] : '<owner>'}/issues/${number} -H "Authorization: Bearer $GITEE_TOKEN" --data-urlencode repo=${t ? t.repo.split('/')[1] : '<repo>'} --data-urlencode state=closed`;
      io.stderr.write(`warning: issue ${fm.issue}: ${error.message}; ship succeeded\nmanual: ${manual}\n`);
    }
  }
  return 0;
}

module.exports = { main };
