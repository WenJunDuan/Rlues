'use strict';
// Review contract v2 rounds (K0/K1): recheck packet sections, the per-sprint round limit, and the
// per-sprint metrics (rounds, reviewer tokens, wall clock) read back from sprint logs.
const fs = require('fs');
const path = require('path');
const { today, UsageError } = require('./common.cjs');
const { pathspec } = require('../../lib/tree-sha.cjs');
const { git } = require('../../lib/context.cjs');
const archive = require('./archive.cjs');
const { readJsonl } = require('../../lib/ledger.cjs');

const MAX_DEFERRED_FINDINGS = 3;

// Reviewer contract v2, supplied to agents in the review packet.
const CONTRACT_V2 = `只读。输入是 packet（AC、本刀 diff、证据）。只回答：每条 AC 是否被 diff 与证据满足。
- P0：安全红线、不可逆数据损失、核心路径失效。可在 AC 之外，须给可复现输入。
- P1：某条 AC 未满足或被违反。写明 AC 编号与失败输入；没有 AC 编号的发现不能是 P1。
- P2：与某条 AC 相关、有复现、可延期的缺陷。记债，不阻塞。
- P3：其余一切（AC 之外的缺陷、测试缺口、风格）。P2 + P3 合计最多 ${MAX_DEFERRED_FINDINGS} 条。
- 不报：base 上已存在的问题、库的默认行为、design 里记为接受的风险。
结论：有 P0/P1 → REWORK；最高 P2 → CONCERNS（直接收，记债）；否则 PASS。
复核轮（packet 带「上轮发现」）：只判上轮每条 P0/P1 是 fixed 还是 not-fixed；修复 diff 新破坏某条 AC 可报 P1，其余新发现记 P3。复核只有一轮，仍 not-fixed 交还用户。
一次报全：先把每条 AC 都判完再下结论；P0 / P1 不限条数，同一缺陷的其他位置一并列出，不留到复核轮。
预算：只读 diff 文件及其直接依赖；不跑全量。`;

/** Verdict vs. severities of parsed reviewer output (contract v2): the refusal message, or null. */
function verdictMismatch(verdict, findings) {
  // a P1 is "an AC is not met", so it names the AC
  const orphan = findings.find(f => f.sev === 'P1' && !/\bAC\d+\b/.test(`${f.loc} ${f.text}`));
  if (orphan) return `P1 finding without an AC reference: "${orphan.loc} — ${orphan.text.slice(0, 60)}" (a P1 names the unmet AC, e.g. \`AC2\` or \`design:AC2\`; otherwise downgrade to P2/P3)`;
  const deferred = findings.filter(f => f.sev === 'P2' || f.sev === 'P3').length;
  if (deferred > MAX_DEFERRED_FINDINGS) return `found ${deferred} P2/P3 findings; merge related findings to at most ${MAX_DEFERRED_FINDINGS} total`;
  const blocker = findings.some(f => f.sev === 'P0' || f.sev === 'P1');
  if (verdict === 'REWORK' && !blocker) return 'VERDICT: REWORK requires a P0/P1 finding (with only P2 use CONCERNS; with only P3 or none use PASS)';
  if (verdict === 'PASS' && blocker) return 'VERDICT: PASS with P0/P1 findings is contradictory (P0/P1 need REWORK or FAIL; a PASS carries P2/P3 only)';
  if (verdict === 'CONCERNS' && (blocker || !findings.some(f => f.sev === 'P2'))) return 'VERDICT: CONCERNS requires findings with highest severity P2';
  return null;
}

/**
 * Books an accepted review: accepted.json in the run dir (tidy drops only files.json, so
 * `prepare --recheck` can read it), the sprint log line and a metrics.jsonl row. Tokens stay out of
 * review.json (schema 1).
 */
function book(ctx, runDir, record, tokens) {
  const { run, verdict, findings } = record;
  fs.writeFileSync(path.join(runDir, 'accepted.json'), `${JSON.stringify(record)}\n`);
  const booked = tokens === undefined ? '' : `, tokens ${tokens}`;
  fs.appendFileSync(path.join(ctx.sprintDir, 'log.md'), `- ${today()} review ${run.slice(0, 8)}: ${verdict} (${findings.length} findings${booked})\n`);
  fs.appendFileSync(path.join(ctx.aiState, 'metrics.jsonl'), `${JSON.stringify({ sprint: ctx.sprint, run, verdict, findings: findings.length, tokens: tokens ?? null, at: record.accepted_at })}\n`);
}

const findingLine = (x) => `- [${x.sev}]${x.tag ? `[${x.tag}]` : ''} ${x.loc} — ${x.text}`;

/** Recheck packet sections: the previous run's P0/P1 lines and the diff since the tree it reviewed. */
function recheckSections(runs, run, root, tree, ignore) {
  const file = /^[0-9a-f-]{8,40}$/.test(run) ? path.join(runs, run, 'accepted.json') : null;
  if (!file || !fs.existsSync(file)) throw Object.assign(new UsageError(`--recheck ${run}: no accepted review run with that id (give the run id \`athena review accept\` printed)`), { next: 'athena review show' });
  const prev = JSON.parse(fs.readFileSync(file, 'utf8'));
  const blockers = prev.findings.filter(x => x.sev === 'P0' || x.sev === 'P1');
  const spec = ['--', ...pathspec(ignore)];
  const stat = git(root, ['diff-tree', '-r', '--stat=120', prev.tree_sha, tree, ...spec]) || '(no changes)';
  const names = (git(root, ['diff-tree', '-r', '--name-status', prev.tree_sha, tree, ...spec]) || '').split('\n').filter(Boolean);
  return [
    '## 上轮发现', '', `- run ${run}: ${prev.verdict} on tree ${prev.tree_sha}`, '',
    ...(blockers.length ? blockers.map(findingLine) : ['- (no P0/P1 findings)']), '',
    '复核轮：只判上面每条 P0/P1 是 fixed 还是 not-fixed。not-fixed 的项原样重报为发现行；fixed 的项不再列为发现，在总结行写 `fixed: <location>`。修复 diff 新破坏某条 AC 可报 P1，其余新发现记 P3。', '',
    '## 上轮 tree 以来的增量 diff', '', `- tree ${prev.tree_sha} → ${tree} (full patch: \`git -C ${root} diff ${prev.tree_sha} ${tree}\`)`, '',
    '```', stat, '```', '', ...names.slice(0, 200).map(n => `- ${n}`), '',
  ];
}

const MAX_ROUNDS = 3; // user 2026-12-22: a session ends with at most three (Opus, another family, Opus)
const REVIEW_LOG = /^- \S+ review ([0-9a-f]{8}): (PASS|CONCERNS|REWORK|FAIL) \((\d+) findings(?:, tokens (\d+))?\)$/;

/** Accepted review rounds of a sprint log: one per run (a retried accept logs the same run again). */
function rounds(log) {
  const runs = new Map();
  for (const line of String(log).split('\n')) {
    const m = line.match(REVIEW_LOG);
    if (m) runs.set(m[1], m[4] === undefined ? null : Number(m[4]));
  }
  return runs;
}

/** Refuse a round after the third of the sprint unless the user approved it (logged). */
function roundGate(ctx, approved) {
  const logFile = path.join(ctx.sprintDir, 'log.md');
  const done = rounds(fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '').size;
  if (done >= MAX_ROUNDS) {
    if (!approved) {
      throw Object.assign(new UsageError(`sprint ${ctx.sprint} already has ${done} review rounds (limit ${MAX_ROUNDS} per slice); a further round needs the user's explicit approval — hand the open findings to the user, and only if they approve run \`athena review prepare --user-approved\``), { next: 'athena review show' });
    }
    fs.appendFileSync(logFile, `- ${today()} review round ${done + 1} user-approved\n`);
  }
}

/** Wall clock of a log: start → shipped, minutes from the `at=` stamps, else whole days from the dates. */
function wall(log) {
  const start = log.match(/^- (\d{4}-\d{2}-\d{2}) start:.*?(?: at=(\S+))?$/m);
  const shipped = log.match(/^- (\d{4}-\d{2}-\d{2}) shipped \(.*?(?: at=(\S+))?$/m);
  if (!start || !shipped) return '—';
  if (start[2] && shipped[2]) return `${Math.round((Date.parse(shipped[2]) - Date.parse(start[2])) / 60000)}m`;
  return `${Math.round((Date.parse(shipped[1]) - Date.parse(start[1])) / 86400000)}d`;
}

/** Per-sprint review rounds, reviewer tokens and wall clock from hot and archived (unpacked) sprint logs. */
function metrics(ctx) {
  const logs = [];
  const add = (dir) => { try { for (const d of fs.readdirSync(dir, { withFileTypes: true })) if (d.isDirectory()) logs.push([d.name, path.join(dir, d.name, 'log.md')]); } catch (_) { /* none */ } };
  add(path.join(ctx.aiState, 'sprints'));
  const entries = archive.archived(ctx, { packed: archive.storage(ctx).configured });
  const out = [];
  const records = [...logs.filter(([, file]) => fs.existsSync(file)).map(([slug, file]) => [slug, fs.readFileSync(file, 'utf8')]),
    ...entries.map(entry => [entry.slug, archive.readArchivedLog(entry)])];
  for (const [slug, log] of records.sort((a, b) => a[0].localeCompare(b[0]))) {
    if (log === null) continue;
    const tokens = [...rounds(log).values()].filter(n => n !== null);
    out.push(`${slug}  rounds ${rounds(log).size}  tokens ${tokens.length ? tokens.reduce((a, b) => a + b, 0) : '—'}  wall ${wall(log)}`);
  }
  return out;
}

const SESSION_GAP_MS = 4 * 3600 * 1000;

/**
 * Rolling two-session line from metrics.jsonl (E-工具链-21): sessions split at a review-free gap of
 * SESSION_GAP_MS; sprints reviewed in the last two count all their accepted runs.
 */
function rolling(ctx) {
  const rows = readJsonl(path.join(ctx.aiState, 'metrics.jsonl')).filter(r => r.sprint && r.run && !Number.isNaN(Date.parse(r.at)))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (!rows.length) return [];
  let start = rows.length - 1;
  for (let sessions = 1; start > 0; start--) {
    if (Date.parse(rows[start].at) - Date.parse(rows[start - 1].at) >= SESSION_GAP_MS && ++sessions > 2) break;
  }
  const runs = new Map();
  for (const r of rows) runs.set(r.sprint, (runs.get(r.sprint) || new Set()).add(r.run));
  const counts = [...new Set(rows.slice(start).map(r => r.sprint))].map(sp => runs.get(sp).size).sort((a, b) => a - b);
  const p90 = counts[Math.ceil(counts.length * 0.9) - 1];
  const rechecked = counts.filter(n => n >= 2).length;
  return [`rolling 2 sessions since ${rows[start].at}: ${counts.length} sprints, review rounds p90 ${p90}, recheck ${Math.round(100 * rechecked / counts.length)}% (${rechecked}/${counts.length} sprints with ≥2 rounds)`];
}

module.exports = { CONTRACT_V2, verdictMismatch, book, findingLine, recheckSections, roundGate, rounds, metrics, rolling };
