'use strict';
// athena ship: strict H2/H3 → runtime-read check → evidence.yaml → archive + digest line → items done →
// queue → _index idle → monthly pack. Never stages or commits: the state goes into the agent's
// commit with `git add -A .ai_state` (a pre-staged index made a plain `git merge` refuse). Nothing is touched on refusal.
const tracker = require('../lib/tracker.cjs');
const fs = require('fs');
const path = require('path');
const { requireCtx, flags, today, UsageError } = require('./lib/common.cjs');
const state = require('./lib/state.cjs');
const archive = require('./lib/archive.cjs');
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

function summary(ctx, criteria, valid, review) {
  const last = valid[valid.length - 1];
  const lines = [`sprint: ${yq(ctx.sprint)}`, `shipped: ${yq(new Date().toISOString())}`, `tree_sha: ${yq(ctx.tree)}`,
    `review: {run: ${yq(review && review.run)}, verdict: ${yq(review && review.verdict)}}`,
    `final: {id: ${yq(last.id)}, command: ${yq(last.command)}, kind: ${yq(last.kind)}, exit: ${last.exit}}`, 'acceptance:'];
  const uncovered = [];
  for (const ac of criteria) {
    const ids = valid.filter(r => (r.covers || []).includes(ac.id)).map(r => r.id);
    if (!ids.length) uncovered.push(ac.id);
    lines.push(`  - {id: ${ac.id}, text: ${yq(ac.text.slice(0, 160))}, evidence: ${JSON.stringify(ids)}}`);
  }
  return { text: `${lines.join('\n')}\n`, uncovered };
}

const DIGEST_MAX = 2048;
const cut = (v, n) => [...String(v || '')].slice(0, n).join('');
/** At most n UTF-8 bytes, never splitting a character. */
const cutBytes = (v, n) => {
  let out = '';
  for (const ch of v) { if (Buffer.byteLength(out + ch) > n) break; out += ch; }
  return out;
};
const KEEP_WHOLE = new Set(['schema', 'kind', 'id', 'result', 'opened', 'closed']);
/** Copy with every free-text string cut to n bytes (identity fields kept whole). */
const capStrings = (value, n, key) => (typeof value === 'string' ? (KEEP_WHOLE.has(key) ? value : cutBytes(value, n))
  : Array.isArray(value) ? value.map(v => capStrings(v, n))
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, capStrings(v, n, k)])) : value);

/** The `athena-export/1` task line (design CK §4) for the digest; rows = this sprint's evidence. */
function exportRow(ctx, design, fm, criteria, valid, rows, uncovered, archivedRel) {
  const body = design.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '');
  const heading = (body.match(/^#\s+(.+)$/m) || [])[1] || '';
  const title = heading.replace(/^Design\s*[—–-]\s*/i, '').trim() || ctx.sprint;
  const goal = body.split('\n').map(l => l.trim()).find(l => l && !/^(?:#|- AC\d|[-*]\s*$)/.test(l)) || title;
  const field = (key) => ((body.match(new RegExp(`^[ \\t]*(?:[-*][ \\t]*)?${key}[ \\t]*:[ \\t]*(\\S.*)$`, 'im')) || [])[1] || '').trim();
  const log = (() => { try { return fs.readFileSync(path.join(ctx.sprintDir, 'log.md'), 'utf8'); } catch (_) { return ''; } })();
  const row = {
    schema: 'athena-export/1', kind: 'task', id: ctx.sprint, title: cut(title, 160), scene: 'code', goal: cut(goal, 200),
    opened: String(fm.created || '') || null, closed: new Date().toISOString(), result: uncovered.length ? 'partial' : 'done',
    acs: criteria.map(ac => {
      const hit = valid.filter(r => (r.covers || []).includes(ac.id)).pop();
      return { id: ac.id, text: cut(ac.text, 160), met: Boolean(hit), evidence: hit ? cut(`${hit.kind} exit ${hit.exit}: ${hit.command}`, 160) : '' };
    }),
    artifacts: [`${archive.stateRel(ctx, archivedRel)}/`],
    counts: { steps: rows.length, fails: rows.filter(r => Number.isInteger(r.exit) && r.exit !== 0).length, review_rounds: (log.match(/^- \S+ review [0-9a-f]{8}: /gm) || []).length },
    stretch: field('stretch') ? { goal: cut(field('stretch'), 160), baseline: cut(field('baseline'), 160) || null, result: null } : null,
  };
  // athena-export/1: one line ≤ 2 KB (bytes) — cut every free-text field to 256, 128, … bytes, then drop trailing ACs
  const size = (r) => Buffer.byteLength(JSON.stringify(r));
  let out = row;
  for (let n = 256; size(out) > DIGEST_MAX && n >= 0; n = n > 16 ? n >> 1 : n - 16) out = capStrings(row, n);
  while (size(out) > DIGEST_MAX && out.acs.length) out = { ...out, acs: out.acs.slice(0, -1) };
  return out;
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
  if (verdict) { io.stderr.write(`athena ship: refused — ${withRef(verdict).reason}\n`); return 1; }
  const reads = archive.runtimeReads(ctx, `sprints/${ctx.sprint}`);
  if (reads.length) {
    io.stderr.write(`athena ship: refused — code outside .ai_state reads this sprint's path; repoint it first:\n${reads.slice(0, 20).map(r => `  ${r}`).join('\n')}\n`);
    return 1;
  }
  for (const w of advisory.run(ctx, { platform: 'cli' }, advisory.AT.ship)) io.stderr.write(`advisory ${w.rule}: ${w.message}\n`);
  const design = fs.readFileSync(path.join(ctx.sprintDir, 'design.md'), 'utf8');
  const fm = frontmatter.parse(design);
  const valid = evidence.valid(ctx, ctx.tree, { anyProvableKind: ctx.path === 'Hotfix', ignore });
  const review = h3.readReview(ctx).data || null;
  const { text, uncovered } = summary(ctx, h1.criteria(design), valid, review);
  if (uncovered.length) io.stderr.write(`advisory evidence: no \`athena run --covers\` record for ${uncovered.join(', ')}\n`);
  const slug = ctx.sprint;
  const roadmap = String(fm.roadmap || '');
  const item = String(fm.item || '');
  // Every check that can fail runs before the first write (review S4 P1: no half-shipped state).
  const problems = archive.archiveProblems(ctx, slug);
  const itemsPath = roadmap && item ? state.itemsFile(ctx.aiState, roadmap) : null;
  if (itemsPath && (!fs.existsSync(itemsPath) || !state.readItems(itemsPath).items.some(it => it.slug === item))) {
    problems.push(`design names ${roadmap}/${item} but roadmap/${roadmap}/items.yaml has no such item`);
  }
  if (problems.length) { io.stderr.write(`athena ship: refused — ${problems.join('; ')}\n`); return 1; }
  const months = archive.packable(ctx).filter(name => {
    const why = archive.packProblems(ctx, name);
    for (const w of why) io.stderr.write(`advisory pack: ${w}\n`);
    return !why.length;
  });
  if (opts['dry-run']) { io.stdout.write(`dry-run: would archive ${slug}${months.length ? ` and pack ${months.join(', ')}` : ''}\n${text}`); return 0; }
  fs.writeFileSync(path.join(ctx.sprintDir, 'evidence.yaml'), text, 'utf8');
  fs.appendFileSync(path.join(ctx.sprintDir, 'log.md'), `- ${today()} shipped (evidence ${valid[valid.length - 1].id}${review ? `, review ${review.run || 'PASS'}` : ''})\n`);
  if (itemsPath) {
    // `after`: the commit this ship lands on top of (the agent commits the state with the change).
    state.setItem(itemsPath, item, { status: 'done', done: { after: git(ctx.mainRoot, ['rev-parse', '--short', 'HEAD']) || '', review: (review && review.run) || '' } });
  }
  const row = exportRow(ctx, design, fm, h1.criteria(design), valid, evidence.read(ctx), uncovered, archive.archiveRel(slug));
  const moved = archive.archiveSprint(ctx, slug);
  archive.digest(ctx, row);
  state.queueRemove(ctx.aiState, slug, itemsPath ? `${roadmap}/${item}` : '');
  state.setFields(path.join(ctx.aiState, '_index.md'), { path: '', stage: '', sprint: '', next_action: '', route_push: `${today()} shipped ${slug}` });
  const packed = months.map(name => archive.pack(ctx, name));
  io.stdout.write(`shipped ${slug} → ${moved.rel}${packed.length ? `; packed ${packed.map(p => p.rel).join(', ')}` : ''}\nstate changed (not staged); commit it with the change: git add -A .ai_state\n`);
  if (fm.issue) {
    const [provider, number] = String(fm.issue).split('#');
    let t;
    const body = `sprint ${slug}; AC ${h1.criteria(design).length}; evidence ${valid.map(r => r.id).join(',')}; commit ${git(ctx.root, ['rev-parse', '--short', 'HEAD'])}`;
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
