'use strict';
// H3 independent review (design §5.3, §6): a non-blocking review.json bound to the current source tree.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REVIEW_PATHS = new Set(['Bugfix', 'Feature', 'Refactor', 'System']);
const SEVERITIES = new Set(['P0', 'P1', 'P2', 'P3']);
const ALIAS = { claude: 'anthropic', cc: 'anthropic', codex: 'openai', cx: 'openai', gpt: 'openai', grok: 'xai' };
const RECORD_AUTHOR = 'accept the same reviewer output again with `athena review accept --run <run> --file <output> --family <reviewer> --author-family <author>[,<author>]`, or prepare a new run';

/** Lower-case family name with the common tool names folded in; '' when unknown. */
function familyName(value) {
  const name = String(value || '').trim().toLowerCase();
  return name === 'unknown' ? '' : ALIAS[name] || name;
}

/**
 * Families that wrote the sprint: every external-writer window plus what `accept --author-family` stored.
 * Never guessed from the calling platform (a Claude session may ship what Codex wrote); '' = an unknown author.
 */
function authorFamilies(ctx, data) {
  const out = (data?.author?.families || []).map(familyName);
  try {
    const writer = JSON.parse(fs.readFileSync(path.join(ctx.sprintDir, 'external-writer.json'), 'utf8'));
    for (const window of [writer, ...(writer.previous || [])]) out.push(familyName(window.family));
  } catch (error) { if (error.code !== 'ENOENT') out.push(''); }
  return out.length ? [...new Set(out)] : [''];
}

/** cross_family_review: null or a held verdict (the Stop breaker never releases it), the same for ship and Stop. */
function crossFamily(ctx, data) {
  if (!ctx.flags.cross_family_review) return null;
  const refuse = why => ({ rule: 'H3', hold: true, reason: `H3 review: cross_family_review is on ${why}` });
  const reviewer = familyName(data?.reviewer?.family);
  if (!reviewer) return refuse('but the reviewer family is unknown (accept with --family)');
  const authors = authorFamilies(ctx, data);
  if (authors.includes(reviewer)) return refuse(`and reviewer family ${reviewer} equals the author's; get a review from another family, or \`athena sprint pause\``);
  if (authors.includes('')) return refuse(`but the author family is unknown; ${RECORD_AUTHOR}`);
  return null;
}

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
  const family = crossFamily(ctx, data);
  if (family) return family;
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
  return null;
}

module.exports = { check, crossFamily, familyName, readReview, REVIEW_PATHS };
