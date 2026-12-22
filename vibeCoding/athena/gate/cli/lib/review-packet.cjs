'use strict';
// The review packet: everything the independent reviewer gets (design §6, contract v2).
const { CONTRACT_V2 } = require('./review-rounds.cjs');

function packetText({ ctx, scope, tree, base, root, ignore, design, ac, diff, excluded, recheck, valid, stale, tags }) {
  const claims = design.split('\n').filter(l => /转录|transcribed/i.test(l)).slice(0, 20);
  return [
    `# Review packet — ${ctx.sprint} (${scope})`, '',
    `- source tree: ${tree} (base ${base || '—'}); .ai_state excluded`,
    ...(root === ctx.root ? [] : [`- source repo: ${root} (design \`repo:\`; the ledger repo's tree is not reviewed)`]),
    `- review_ignore (also excluded from the tree — challenge it if it hides source): ${ignore.length ? ignore.join(', ') : 'none'}`,
    `- design: .ai_state/sprints/${ctx.sprint}/design.md`, '',
    ...(excluded.length ? ['## Excluded commits (paused intervals)', '', ...excluded.map(c => `- ${c} (committed while ${ctx.sprint} was paused)`), ''] : []),
    '## Acceptance', '', ...(ac.length ? ac.map(a => `- ${a.id}: ${a.text}`) : ['- (none found — that alone is a finding)']), '',
    '## Changes (base → current tree)', '', '```', diff.stat, '```', '', ...diff.names.slice(0, 200).map(n => `- ${n}`), '',
    ...recheck,
    '## Evidence on this tree', '', ...(valid.length ? valid.map(r => `- ${r.id} ${r.kind} exit ${r.exit} covers ${(r.covers || []).join(',') || '—'}: ${r.command}`) : ['- none yet (H2 will refuse ship)']), '',
    ...(stale.length ? [`## Existing tests that import changed files, not run on this tree (${stale.length})`, '', ...stale.slice(0, 20).map(t => `- ${t}`), ''] : []),
    ...(claims.length ? ['## Transcribed claims (verify, do not trust)', '', ...claims, ''] : []),
    '## Reviewer contract (v2)', '', CONTRACT_V2, '',
    '## Output contract', '', 'Findings lines `- [Pn][tag] <file>:<line> — <text>` or `- [Pn] <file>:<line> — <text>` (P0–P3; line ranges like `file:10-20` are accepted). Evidence, packet and design locations may use `<evidence|packet|design>:<id|—>`. A P1 line names its AC (`AC2`, or location `design:AC2`).',
    `Optional tags: ${tags.join(', ')}.`,
    'Then exactly one line `VERDICT: PASS|CONCERNS|REWORK|FAIL`, with up to 5 summary lines. If the review is incomplete, use `VERDICT: FAIL` and explain what is missing. No run id, no timestamps, no frontmatter.', '',
  ].join('\n');
}

module.exports = { packetText };
