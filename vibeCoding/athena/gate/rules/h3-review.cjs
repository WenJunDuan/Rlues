'use strict';
// H3 independent review (design §5.3, §6): a non-blocking review.json bound to the current source tree.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REVIEW_PATHS = new Set(['Bugfix', 'Feature', 'Refactor', 'System']);
const SEVERITIES = new Set(['P0', 'P1', 'P2', 'P3']);
const FAMILY = { cc: 'anthropic', cx: 'openai', grok: 'xai' };

function readReview(ctx) {
  const file = path.join(ctx.sprintDir, 'review.json');
  try { return { file, data: JSON.parse(fs.readFileSync(file, 'utf8')) }; }
  catch (error) { return { file, error: error.code === 'ENOENT' ? 'missing' : `unreadable (${error.message})` }; }
}

function check(ev, ctx, tree, ignore = []) {
  if (!REVIEW_PATHS.has(ctx.path)) return null;
  if (!ctx.sprintDir) return { rule: 'H3', reason: 'H3 review: stage=ship without a valid sprint slug in _index' };
  const { file, data, error } = readReview(ctx);
  const rel = path.relative(ctx.mainRoot, file);
  if (error) return { rule: 'H3', reason: `H3 review: ${rel} ${error}; run \`athena review prepare\`, dispatch a reviewer, then \`athena review accept\`` };
  const { verdict, findings = [] } = data || {};
  if (verdict !== 'PASS' && verdict !== 'CONCERNS') return { rule: 'H3', reason: `H3 review: verdict is ${verdict || 'absent'}; fix the findings and review again` };
  if (!Array.isArray(findings) || findings.some(f => !SEVERITIES.has(f?.sev))) {
    return { rule: 'H3', reason: 'H3 review: malformed findings; prepare a new review' };
  }
  const blocker = findings.find(f => f.sev === 'P0' || f.sev === 'P1');
  if (blocker) return { rule: 'H3', reason: `H3 review: verdict ${verdict} has a blocking ${blocker.sev} finding; fix the findings and review again` };
  if (verdict === 'CONCERNS' && !findings.some(f => f.sev === 'P2')) {
    return { rule: 'H3', reason: 'H3 review: verdict CONCERNS requires findings with highest severity P2' };
  }
  if (!tree || data.tree_sha !== tree || JSON.stringify(data.ignore || []) !== JSON.stringify(ignore)) {
    return { rule: 'H3', reason: `H3 review: reviewed tree ${String(data.tree_sha).slice(0, 12)} ≠ current tree ${String(tree).slice(0, 12)}; source changed after review — \`athena review prepare\` a new run` };
  }
  if (data.ac_sha) {
    let design = '';
    try { design = fs.readFileSync(path.join(ctx.sprintDir, 'design.md'), 'utf8'); } catch (_) { /* H1 territory */ }
    const now = crypto.createHash('sha256').update(JSON.stringify(require('./h1-design.cjs').criteria(design))).digest('hex');
    if (now !== data.ac_sha) return { rule: 'H3', reason: 'H3 review: design acceptance lines changed after the review; `athena review prepare` a new run' };
  }
  if (ctx.flags.cross_family_review) {
    const author = FAMILY[ev.platform];
    const reviewer = data.reviewer && data.reviewer.family;
    if (!reviewer || reviewer === 'unknown') return { rule: 'H3', reason: 'H3 review: cross_family_review is on but the reviewer family is unknown (accept with --family)' };
    if (author && reviewer === author) return { rule: 'H3', reason: `H3 review: cross_family_review is on and reviewer family ${reviewer} equals the author's` };
  }
  return null;
}

module.exports = { check, readReview, REVIEW_PATHS, FAMILY };
