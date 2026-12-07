'use strict';
// athena review prepare | accept | show (design §6, D4): review binds to the source-tree sha.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { requireCtx, flags, today, UsageError } = require('./lib/common.cjs');
const archive = require('./lib/archive.cjs');
const evidence = require('../lib/evidence.cjs');
const frontmatter = require('../lib/frontmatter.cjs');
const { treeSha, treeFiles, pathspec } = require('../lib/tree-sha.cjs');
const { git } = require('../lib/context.cjs');
const { reviewIgnore, sourceRoot } = require('../core.cjs');
const h1 = require('../rules/h1-design.cjs');
const { excludedCommits, sprintChanges } = require('./lib/review-changes.cjs');

const USAGE = `usage:
  athena review prepare [--scope implementation|design] [--recheck <accepted run id>] [--user-approved]
  athena review accept --run <id|latest> [--file <reviewer output> | stdin] [--reviewer-agent <id>] [--family anthropic|openai|xai|…] [--platform cc|cx|pi]
  athena review show [--run <id|latest>]`;
const FINDING_TAGS = new Set(['default-behavior', 'denylist', 'guard-scope', 'cross-repo-order', 'contract', 'migration', 'ui', 'test-gap', 'security', 'other']);
const SPECIAL_LOCATION = /^(?:evidence|packet|design):/;
const SEVERITY_MARKER = /(?<![a-z0-9])p[0-3](?![a-z0-9])|[[(]\s*p\d+\s*[\])]/i;
const FINDING_LINE = /^- \[(P[0-3])\](?:\[([^\]\s]+)\])? (\S.*?) (?:—|–|--) (\S.*)$/;
// Reviewer contract v2 (core/package/agents/reviewer.md carries the same text; test_review_contract_v2 pins both).
const CONTRACT_V2 = `只读。输入是 packet（AC、本刀 diff、证据）。只回答：每条 AC 是否被 diff 与证据满足。
- P0：安全红线、不可逆数据损失、核心路径失效。可在 AC 之外，须给可复现输入。
- P1：某条 AC 未满足或被违反。写明 AC 编号与失败输入；没有 AC 编号的发现不能是 P1。
- P2：与某条 AC 相关、有复现、可延期的缺陷。记债，不阻塞。
- P3：其余一切（AC 之外的缺陷、测试缺口、风格）。P2 + P3 合计最多 3 条。
- 不报：base 上已存在的问题、库的默认行为、design 里记为接受的风险。
结论：有 P0/P1 → REWORK；最高 P2 → CONCERNS（直接收，记债）；否则 PASS。
复核轮（packet 带「上轮发现」）：只判上轮每条 P0/P1 是 fixed 还是 not-fixed；修复 diff 新破坏某条 AC 可报 P1，其余新发现记 P3。复核只有一轮，仍 not-fixed 交还用户。
预算：只读 diff 文件及其直接依赖；不跑全量。`;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
// Every refusal of `accept` carries the corrected line format and the next command (10.1.5 S1):
// guidance in the tool output is read at the moment it is needed.
const SAMPLE = '- [P1] src/app.js:42 — AC2: <failing input and result>\n- [P2][contract] src/app.js:42 — <what is wrong>\n- [P3] evidence:<id> — <text>   (also packet:— / design:AC1)\nVERDICT: CONCERNS   (exactly one line, one of PASS|CONCERNS|REWORK|FAIL, no markup)';
const PREPARE = 'athena review prepare';
const acceptCmd = (run) => `athena review accept --run ${run || 'latest'} --file <reviewer output>`;

/** UsageError that names the next command (and, for contract errors, the sample lines). */
function refuse(message, next, sample) {
  return Object.assign(new UsageError(message), { next, sample });
}

function runsDir(ctx) { return path.join(ctx.runtime, 'review'); }

function resolveRun(ctx, id) {
  const dir = runsDir(ctx);
  if (!id || id === 'latest') {
    let runs = [];
    try {
      // packet.md is written last by prepare and kept by tidy (which drops files.json of accepted runs)
      runs = fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory() && fs.existsSync(path.join(dir, d.name, 'packet.md')))
        .map(d => ({ n: d.name, t: fs.statSync(path.join(dir, d.name, 'packet.md')).mtimeMs })).sort((a, b) => b.t - a.t);
    } catch (_) { /* none */ }
    if (!runs.length) throw refuse('no prepared review run; run `athena review prepare` first', PREPARE);
    return runs[0].n;
  }
  if (!/^[0-9a-f-]{8,40}$/.test(id) || !fs.existsSync(path.join(dir, id))) throw refuse(`unknown review run ${id}`, acceptCmd('latest'));
  return id;
}

const findingLine = (x) => `- [${x.sev}]${x.tag ? `[${x.tag}]` : ''} ${x.loc} — ${x.text}`;

/** Recheck packet sections: the previous run's P0/P1 lines and the diff since the tree it reviewed. */
function recheckSections(ctx, run, root, tree, ignore) {
  const file = /^[0-9a-f-]{8,40}$/.test(run) ? path.join(runsDir(ctx), run, 'accepted.json') : null;
  if (!file || !fs.existsSync(file)) throw refuse(`--recheck ${run}: no accepted review run with that id (give the run id \`athena review accept\` printed)`, 'athena review show');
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

const MAX_ROUNDS = 2;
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

function prepare(argv, io) {
  const { flags: f } = flags(argv, { scope: 'str', recheck: 'str', 'user-approved': 'bool' });
  const scope = f.scope || 'implementation';
  if (!['implementation', 'design'].includes(scope)) throw new UsageError('--scope implementation|design');
  const ctx = requireCtx(io);
  if (!ctx.sprintDir || !fs.existsSync(path.join(ctx.sprintDir, 'design.md'))) throw new UsageError('no sprint with a design.md in flight');
  const logFile = path.join(ctx.sprintDir, 'log.md');
  const done = rounds(fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '').size;
  if (done >= MAX_ROUNDS) {
    if (!f['user-approved']) {
      throw refuse(`sprint ${ctx.sprint} already has ${done} review rounds (limit ${MAX_ROUNDS} per slice); a further round needs the user's explicit approval — hand the open findings to the user, and only if they approve run \`${PREPARE} --user-approved\``, 'athena review show');
    }
    fs.appendFileSync(logFile, `- ${today()} review round ${done + 1} user-approved\n`);
  }
  const design = fs.readFileSync(path.join(ctx.sprintDir, 'design.md'), 'utf8');
  const base = String(frontmatter.parse(design).base_commit || '');
  const ignore = reviewIgnore(ctx);
  const root = sourceRoot(ctx);
  const tree = treeSha(root, ignore);
  if (!tree) throw new UsageError(`cannot compute the source tree of ${root} (not a git work tree; check design \`repo:\`)`);
  const recheck = f.recheck ? recheckSections(ctx, f.recheck, root, tree, ignore) : [];
  const run = crypto.randomUUID();
  const dir = path.join(runsDir(ctx), run);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'files.json'), `${JSON.stringify({ run, scope, sprint: ctx.sprint, base_commit: base, tree_sha: tree, ignore, ac_sha: acSha(design), files: treeFiles(root, tree) })}\n`);
  const ac = h1.criteria(design);
  // A cross-repo sprint (design `repo:`, G-026): base_commit and Changes are in that repository; the
  // pause/resume heads in log.md are the ledger's, so no paused-interval exclusion applies.
  const excluded = root === ctx.root ? excludedCommits(ctx, base) : [];
  const diff = sprintChanges({ ...ctx, root }, base, tree, ignore, excluded);
  const valid = evidence.valid(ctx, tree, { ignore });
  const claims = design.split('\n').filter(l => /转录|transcribed/i.test(l)).slice(0, 20);
  const packet = [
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
    ...(claims.length ? ['## Transcribed claims (verify, do not trust)', '', ...claims, ''] : []),
    '## Reviewer contract (v2)', '', CONTRACT_V2, '',
    '## Output contract', '', 'Findings lines `- [Pn][tag] <file>:<line> — <text>` or `- [Pn] <file>:<line> — <text>` (P0–P3). Evidence, packet and design locations may use `<evidence|packet|design>:<id|—>`. A P1 line names its AC (`AC2`, or location `design:AC2`).',
    `Optional tags: ${[...FINDING_TAGS].join(', ')}.`,
    'Then exactly one line `VERDICT: PASS|CONCERNS|REWORK|FAIL`. No run id, no timestamps, no frontmatter.', '',
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'packet.md'), packet);
  io.stdout.write(`run ${run}\npacket ${path.relative(io.cwd, path.join(dir, 'packet.md'))}\nnext: give the packet to an independent reviewer, then \`athena review accept --run ${run} --file <its output>\`\n`);
  return 0;
}

/**
 * A severity marker must appear on a valid finding line outside code fences.
 * Only a single exact verdict line outside code fences can select the verdict.
 */
function parseOutput(text) {
  const verdicts = [];
  const findings = [];
  let fence = false;
  for (const line of String(text).split(/\r?\n/)) {
    const delimiter = /^\s*(```|~~~)/.test(line);
    if (delimiter) fence = !fence;
    const outsideFence = !fence && !delimiter;
    if (outsideFence && /^[\s>*_#`~<!-]*verdict\b/i.test(line)) {
      const m = line.match(/^VERDICT: (PASS|CONCERNS|REWORK|FAIL)$/);
      if (!m) throw refuse(`malformed verdict line: "${line.trim().slice(0, 80)}" (must be exactly \`VERDICT: PASS|CONCERNS|REWORK|FAIL\`)`, null, SAMPLE);
      verdicts.push(m[1]);
    }
    if (!SEVERITY_MARKER.test(line.normalize('NFKC'))) continue;
    const m = outsideFence ? line.match(FINDING_LINE) : null;
    const loc = m?.[3];
    const validLocation = SPECIAL_LOCATION.test(loc) ? /^\w+:[^\s:]+$/ : /^.+:\d+(?::\d+)?$/;
    if (!loc || !validLocation.test(loc)) throw refuse(`malformed finding line: "${line.trim().slice(0, 80)}" (expected a severity, optional tag, location and text)`, null, SAMPLE);
    const [, sev, tag, , detail] = m;
    if (tag && !FINDING_TAGS.has(tag)) throw refuse(`unknown finding tag "${tag}" (allowed: ${[...FINDING_TAGS].join(', ')})`, null, SAMPLE);
    findings.push({ sev, loc, text: detail.trim(), ...(tag ? { tag } : {}) });
  }
  if (fence) throw refuse('unterminated code fence in reviewer output', null, SAMPLE);
  if (verdicts.length !== 1) throw refuse(`reviewer output must hold exactly one \`VERDICT: PASS|CONCERNS|REWORK|FAIL\` line (found ${verdicts.length})`, null, SAMPLE);
  const [verdict] = verdicts;
  // Contract v2: a P1 is "an AC is not met", so it names the AC.
  const orphan = findings.find(f => f.sev === 'P1' && !/\bAC\d+\b/.test(`${f.loc} ${f.text}`));
  if (orphan) {
    throw refuse(`P1 finding without an AC reference: "${orphan.loc} — ${orphan.text.slice(0, 60)}" (a P1 names the unmet AC, e.g. \`AC2\` or \`design:AC2\`; otherwise downgrade to P2/P3)`, null, SAMPLE);
  }
  const blocker = findings.some(f => f.sev === 'P0' || f.sev === 'P1');
  if (verdict === 'REWORK' && !blocker) {
    throw refuse('VERDICT: REWORK requires a P0/P1 finding (with only P2 use CONCERNS; with only P3 or none use PASS)', null, SAMPLE);
  }
  if (verdict === 'PASS' && blocker) throw refuse('VERDICT: PASS with P0/P1 findings is contradictory (P0/P1 need REWORK or FAIL; a PASS carries P2/P3 only)', null, SAMPLE);
  if (verdict === 'CONCERNS' && (blocker || !findings.some(f => f.sev === 'P2'))) {
    throw refuse('VERDICT: CONCERNS requires findings with highest severity P2', null, SAMPLE);
  }
  return { verdict, findings };
}

/** sha of the acceptance lines: a review covers these ACs; adding or changing one makes it stale. */
function acSha(designText) {
  return sha(JSON.stringify(h1.criteria(designText)));
}

function appendFindings(ctx, { run, verdict, findings, accepted_at: at }) {
  const file = path.join(ctx.aiState, 'findings.jsonl');
  let previous = [];
  try {
    previous = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)
      .map(line => JSON.parse(line)).filter(row => row.run === run);
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`cannot read ${file}: ${error.message}`, { cause: error });
  }
  const rows = findings.map(({ sev, loc, text, tag }) => {
    // Preserve synthetic locations verbatim, including numeric evidence IDs.
    const source = SPECIAL_LOCATION.test(loc) ? null : loc.match(/^(.+?):(\d+)/);
    return {
      sprint: ctx.sprint, run, severity: sev, file: source ? source[1] : loc, line: source ? Number(source[2]) : null,
      text, tag, verdict,
    };
  });
  if (previous.length) {
    if (rows.length !== previous.length || rows.some((row, i) => Object.entries(row).some(([key, value]) => previous[i][key] !== value))) {
      throw refuse(`run ${run} already recorded different findings; prepare a new run for a different review`, PREPARE);
    }
    return previous[0].at;
  }
  if (rows.length) {
    let writerFamily;
    try { writerFamily = JSON.parse(fs.readFileSync(path.join(ctx.sprintDir, 'external-writer.json'), 'utf8'))?.family; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const batch = rows.map(row => JSON.stringify({ ...row, writer_family: writerFamily, at }));
    // the same lock as tidy's findings rotation, so a rotation never drops this batch
    const locked = archive.withLock(archive.findingsLock(ctx), () => fs.appendFileSync(file, `${batch.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 }));
    if (locked.busy) throw refuse('findings.jsonl is locked (athena tidy running?); retry', acceptCmd(run));
  }
  return at;
}

function publishReview(ctx, record, ledger) {
  const { run, output_sha: outputSha, verdict, findings } = record;
  const lock = path.join(runsDir(ctx), `${run}.accept.lock`);
  try { fs.mkdirSync(lock); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw refuse(`review run ${run} is locked for acceptance`, acceptCmd(run));
  }
  try {
    // A retry can find the batch even when the previous attempt failed to publish the receipt.
    record.accepted_at = appendFindings(ctx, record);
    fs.writeFileSync(path.join(ctx.sprintDir, 'review.json'), `${JSON.stringify(record, null, 2)}\n`);
    // kept by tidy (only files.json goes): `prepare --recheck <run>` reads the reviewed tree and findings
    fs.writeFileSync(path.join(runsDir(ctx), run, 'accepted.json'), `${JSON.stringify(record)}\n`);
    fs.appendFileSync(ledger, `${JSON.stringify({ run, output_sha: outputSha, at: record.accepted_at })}\n`);
    fs.appendFileSync(path.join(ctx.sprintDir, 'log.md'), `- ${today()} review ${run.slice(0, 8)}: ${verdict} (${findings.length} findings)\n`);
  } finally {
    fs.rmdirSync(lock);
  }
}

function accept(argv, io) {
  const { flags: f } = flags(argv, { run: 'str', file: 'str', 'reviewer-agent': 'str', family: 'str', platform: 'str' });
  let ctx;
  try { ctx = requireCtx(io); } catch (error) { throw Object.assign(error, { next: 'athena init' }); }
  if (!ctx.sprintDir) throw refuse('no sprint in flight', 'athena status');
  const run = resolveRun(ctx, f.run || 'latest');
  const filesJson = path.join(runsDir(ctx), run, 'files.json');
  if (!fs.existsSync(filesJson)) throw refuse(`run ${run} was already accepted and tidied (no files.json)`, PREPARE);
  const saved = JSON.parse(fs.readFileSync(filesJson, 'utf8'));
  if (saved.sprint !== ctx.sprint) throw refuse(`run ${run} belongs to sprint ${saved.sprint}, not ${ctx.sprint}`, PREPARE);
  if (!f.file && process.stdin.isTTY) throw refuse('give the reviewer output with --file <path> (or pipe it on stdin)', acceptCmd(run));
  const packetPath = path.join(runsDir(ctx), run, 'packet.md');
  const again = `${acceptCmd(run)}   # after the reviewer has reviewed ${path.relative(io.cwd, packetPath)}`;
  if (f.file && !fs.existsSync(path.resolve(io.cwd, f.file))) throw refuse(`--file ${f.file} not found`, acceptCmd(run));
  if (f.file && fs.statSync(path.resolve(io.cwd, f.file)).mtimeMs < fs.statSync(packetPath).mtimeMs) {
    throw refuse(`${f.file} is older than the packet of run ${run}; it cannot be a review of it`, again);
  }
  const text = f.file ? fs.readFileSync(path.resolve(io.cwd, f.file), 'utf8') : fs.readFileSync(0, 'utf8');
  let parsed;
  try { parsed = parseOutput(text); } catch (error) {
    // The reviewer re-emits; the main agent does not rewrite its output (G-007).
    if (error instanceof UsageError) error.next = `${acceptCmd(run)}   # after the reviewer re-emits its output in the format above`;
    throw error;
  }
  // replay guard: one reviewer output is accepted for one run only (review S3 P1). A findings-free
  // output is the same bytes every time; given as a --file newer than this run's packet (checked
  // above) it is not a replay (G-019). Stdin carries no such proof and keeps the guard.
  const outputSha = sha(text);
  const ledger = path.join(runsDir(ctx), 'accepted.jsonl');
  const used = (() => { try { return fs.readFileSync(ledger, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch (_) { return []; } })();
  const reuse = !(f.file && !parsed.findings.length) && used.find(u => u.output_sha === outputSha && u.run !== run);
  if (reuse) throw refuse(`this reviewer output was already accepted for run ${reuse.run}; a new run needs a new review${parsed.findings.length ? '' : ' (a findings-free output is accepted again only as a --file written after this run\'s packet)'}`, again);
  const ignore = reviewIgnore(ctx);
  const root = sourceRoot(ctx);
  const tree = treeSha(root, ignore);
  if (tree !== saved.tree_sha || JSON.stringify(ignore) !== JSON.stringify(saved.ignore)) {
    const now = treeFiles(root, tree);
    const lines = [];
    for (const file of [...new Set([...Object.keys(saved.files), ...Object.keys(now)])].sort()) {
      if (saved.files[file] !== now[file]) lines.push(`  ${file}: expected ${saved.files[file] ? saved.files[file].slice(0, 12) : '(absent)'} actual ${now[file] ? now[file].slice(0, 12) : '(absent)'}`);
    }
    if (JSON.stringify(ignore) !== JSON.stringify(saved.ignore)) lines.push(`  review_ignore: expected ${JSON.stringify(saved.ignore)} actual ${JSON.stringify(ignore)}`);
    io.stderr.write(`athena review accept: source changed since prepare (run ${run}); the review covers the old tree:\n${lines.slice(0, 50).join('\n')}\nrun \`athena review prepare\` again and re-review.\nnext: ${PREPARE}\n`);
    return 4;
  }
  const packet = fs.readFileSync(packetPath, 'utf8');
  const design = fs.readFileSync(path.join(ctx.sprintDir, 'design.md'), 'utf8');
  if (saved.ac_sha && saved.ac_sha !== acSha(design)) {
    io.stderr.write(`athena review accept: design acceptance lines changed since prepare (run ${run}); prepare again so the reviewer sees them\nnext: ${PREPARE}\n`);
    return 4;
  }
  const record = {
    schema: 1, run, scope: saved.scope, base_commit: saved.base_commit, tree_sha: tree, ignore, packet_sha: sha(packet),
    ac_sha: acSha(design), output_sha: outputSha,
    verdict: parsed.verdict, findings: parsed.findings,
    reviewer: { platform: f.platform || null, agent_id: f['reviewer-agent'] || null, family: f.family || process.env.ATHENA_REVIEWER_FAMILY || 'unknown' },
    accepted_at: new Date().toISOString(),
  };
  publishReview(ctx, record, ledger);
  io.stdout.write(`review ${run}: ${parsed.verdict}, ${parsed.findings.length} finding(s) → sprints/${ctx.sprint}/review.json\n`);
  if (parsed.verdict === 'PASS') return 0;
  const next = parsed.verdict === 'CONCERNS'
    ? 'if current, record findings as debt and continue to ship'
    : `resolve blockers or complete the review, re-run evidence (athena run --rebind) if source changed, then ${PREPARE}`;
  io.stderr.write(`next: athena review show   # ${next}\n`);
  return 3;
}

function show(argv, io) {
  const { flags: f } = flags(argv, { run: 'str' });
  const ctx = requireCtx(io);
  if (f.run) {
    const run = resolveRun(ctx, f.run);
    io.stdout.write(fs.readFileSync(path.join(runsDir(ctx), run, 'packet.md'), 'utf8'));
    return 0;
  }
  const file = ctx.sprintDir && path.join(ctx.sprintDir, 'review.json');
  if (!file || !fs.existsSync(file)) { io.stdout.write('no review.json for the current sprint\n'); return 0; }
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  const current = treeSha(sourceRoot(ctx), reviewIgnore(ctx));
  const acNow = acSha(fs.readFileSync(path.join(ctx.sprintDir, 'design.md'), 'utf8'));
  const state = r.tree_sha !== current ? 'STALE: source changed' : (r.ac_sha && r.ac_sha !== acNow ? 'STALE: acceptance lines changed' : 'current');
  io.stdout.write(`${r.verdict} run ${r.run} tree ${String(r.tree_sha).slice(0, 12)} (${state}) reviewer ${r.reviewer && r.reviewer.family}\n`);
  for (const x of r.findings || []) io.stdout.write(`${findingLine(x)}\n`);
  return 0;
}

function main(argv, io) {
  const [sub, ...rest] = argv;
  const table = { prepare, accept, show };
  if (!table[sub]) { io.stderr.write(`${USAGE}\n`); return 2; }
  try { return table[sub](rest, io); } catch (error) {
    if (error instanceof UsageError) {
      const next = error.next || (sub === 'accept' ? acceptCmd('latest') : null);
      io.stderr.write(`athena review ${sub}: ${error.message}\n${error.sample ? `expected lines:\n${error.sample}\n` : ''}${next ? `next: ${next}\n` : ''}`);
      return 2;
    }
    // Unexpected failure (unreadable run files, …): cli.cjs prints the message and exits 2.
    if (sub === 'accept') error.message += `\nnext: ${PREPARE}`;
    throw error;
  }
}

module.exports = { main, parseOutput, acSha };
