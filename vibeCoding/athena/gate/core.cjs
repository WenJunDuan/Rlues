'use strict';
// Gate core: one normalized AthenaEvent in, one decision out
// ({decision: allow|block|warn, reason?, context?, warnings[]}). Platform-free.
const fs = require('fs');
const path = require('path');
const context = require('./lib/context.cjs');
const ledger = require('./lib/ledger.cjs');
const exemptions = require('./lib/exemptions.cjs');
const issues = require('./lib/issues.cjs');
const frontmatter = require('./lib/frontmatter.cjs');
const { treeSha, usableGlob } = require('./lib/tree-sha.cjs');
const h1 = require('./rules/h1-design.cjs');
const h4 = require('./rules/h4-isolation.cjs');
const h5 = require('./rules/h5-shell.cjs');
const { withRef } = require('./lib/refs.cjs');

const allow = (extra = {}) => ({ decision: 'allow', warnings: [], ...extra });
const block = (verdict, warnings = []) => ({ decision: 'block', rule: verdict.rule, reason: withRef(verdict).reason, warnings });

/** Hard rules fail closed: an exception is a block naming the rule. */
function hard(rule, fn) {
  try { return fn(); } catch (error) { return { rule, reason: `${rule} internal fail-closed error: ${error.message}` }; }
}

function designFm(ctx) {
  if (!ctx.sprintDir) return {};
  try { return frontmatter.parse(fs.readFileSync(path.join(ctx.sprintDir, 'design.md'), 'utf8')); } catch (_) { return {}; }
}

function reviewIgnore(ctx) {
  const value = designFm(ctx).review_ignore;
  return Array.isArray(value) ? value.filter(usableGlob).map(g => g.trim()).sort() : [];
}

/**
 * Repository whose tree the sprint's evidence and review bind to: design `repo:` (absolute, or relative
 * to the main checkout) for a cross-repo sprint whose code lives elsewhere (G-026), else ctx.root.
 */
function sourceRoot(ctx) {
  const repo = String(designFm(ctx).repo || '').trim();
  if (!repo) return ctx.root;
  // A subdirectory would hash only itself over the copied whole-repo index: bind its work-tree top.
  const abs = path.resolve(ctx.mainRoot, repo);
  return context.git(abs, ['rev-parse', '--show-toplevel']) || abs;
}

/** Current source tree sha of sourceRoot(ctx) (memoized per event). */
function tree(ctx) {
  if (ctx.tree === undefined) ctx.tree = treeSha(sourceRoot(ctx), reviewIgnore(ctx));
  return ctx.tree;
}

/** The evidence ledger and review.json are written only by athena itself (any stage). */
function ledgerWrite(ev, ctx) {
  const state = context.realExisting(ctx.aiState).toLowerCase();
  const guarded = (ev.paths || []).filter(file => {
    // Symlinks resolved and compared case-insensitively (APFS default) — review r3.
    const rel = path.relative(state, context.realExisting(file).toLowerCase()).split(path.sep).join('/');
    return !rel.startsWith('..') && (/^\.runtime\/evidence\//.test(rel) || /^sprints\/[^/]+\/review\.json$/.test(rel));
  });
  return guarded.length ? { rule: 'H2', reason: `H2 ledger: ${guarded.map(f => path.relative(ctx.mainRoot, f)).join(', ')} is written only by \`athena run\` / \`athena review accept\`` } : null;
}

/** Gate pit "cat alias heredoc 0 bytes": `cat > f <<EOF` with an empty body truncates f (warn only). */
function emptyCatHeredoc(command) {
  try {
    const doc = require('./lib/shell-lex.cjs').simpleHeredoc(String(command || ''));
    const first = String(command).split('\n')[0];
    if (doc && doc.start === doc.end && /^\s*cat\s[^|;&]*>/.test(first)) {
      return [{ rule: 'H5', message: 'cat > file with an empty heredoc body writes 0 bytes — use the edit tool or tee' }];
    }
  } catch (_) { /* advisory only */ }
  return [];
}

function preTool(ev, current) {
  if (ev.tool === 'bash') {
    const warnings = [];
    const verdict = hard('H5', () => h5.check(ev, current, warnings));
    if (verdict) return block(verdict);
    return allow({ context: warnings[0]?.message, warnings: [...warnings, ...emptyCatHeredoc(ev.command), ...h5.commitWarnings(ev.command)] });
  }
  const ctx = current();
  if (ev.tool === 'agent' && ev.agent && h4.isWriter(ev.agent)) {
    const model = ev.platform === 'cx' ? ev.agent.model ?? ev.agent.def?.model : undefined;
    const reason = h4.writerError(model, ctx?.parallelWriters);
    if (reason) return block({ rule: 'H4', reason });
  }
  if (!ctx) return allow();
  if (ev.tool === 'write' && context.idle(ctx)) {
    // idle: the ledger stays athena-only; a mapped linked worktree is judged by its own sprint (review r1)
    const verdict = hard('H2', () => ledgerWrite(ev, ctx)) || hard('H1', () => h1.check(ev, ctx, { mappedOnly: true }));
    return verdict ? block(verdict) : allow();
  }
  if (context.idle(ctx)) return allow();
  if (ev.tool === 'write') {
    const verdict = hard('H2', () => ledgerWrite(ev, ctx)) || hard('H1', () => h1.check(ev, ctx));
    return verdict ? block(verdict) : allow({ warnings: h1.shapeWarnings(ctx) });
  }
  if (ev.tool === 'agent') {
    let result;
    try { result = h4.check(ev, ctx); } catch (error) { result = { verdict: { rule: 'H4', reason: `H4 internal fail-closed error: ${error.message}` } }; }
    const warnings = result.warn ? [{ rule: 'H4', message: result.warn }] : [];
    return result.verdict ? block(result.verdict, warnings) : allow({ warnings });
  }
  return allow();
}

/** Fallback evidence collector: only recognized validation commands, only when a sprint is active. */
function postTool(ev, base) {
  if (!base || ev.tool !== 'bash' || !ev.command || ev.via_athena_run) return allow();
  if (/(^|[\s;&|])athena(\.cjs)?\s+run\b|cli\.cjs\s+run\b/.test(ev.command)) return allow();
  const evidence = require('./lib/evidence.cjs');
  const attribution = require('./lib/attribution.cjs');
  const kind = evidence.classify(ev.command);
  if (!kind) return allow();
  // Charged to the sprint owning the worktree the command ran in / aimed at (G-012/G-013).
  const start = ev.workdir ? path.resolve(ev.cwd, ev.workdir) : ev.cwd;
  const target = attribution.targetDir(ev.command, start);
  if (!target) return allow(); // target_unresolved: never charged to the active sprint
  const targetCtx = path.resolve(target) === path.resolve(ev.cwd) ? base : context.load(target);
  // Another project's ledger (G-025): not that project's evidence, and the collector has no target binding.
  if (attribution.crossRepo(base, targetCtx)) return allow();
  const ctx = attribution.owner(targetCtx, target).ctx;
  if (!ctx || !ctx.sprint) return allow();
  try {
    evidence.append(ctx, { source: 'collector', platform: ev.platform, command: ev.command, kind, exit: ev.exit_code, tree_sha: tree(ctx), ignore: reviewIgnore(ctx) });
  } catch (error) {
    return allow({ warnings: [{ rule: 'evidence', message: `collector failed: ${error.message}` }] });
  }
  return allow();
}

/** Stop: read-only unless stage=ship; at ship H2 + H3 (+ advisories), with the circuit breaker. */
function stop(ev, ctx) {
  if (!ctx || context.idle(ctx)) return allow();
  // Unknown state: writes and pushes are already strict; a read-only Stop only warns (AC7).
  if (ctx.invalid) return allow({ warnings: [{ rule: 'state', message: `project state unknown (${ctx.invalid}); fix .ai_state/_index.md` }] });
  if (ctx.stage !== 'ship') return allow();
  const h2 = require('./rules/h2-evidence.cjs');
  const h3 = require('./rules/h3-review.cjs');
  const advisory = require('./rules/advisory.cjs');
  const verdict = hard('H2', () => h2.check(ev, ctx, tree(ctx), reviewIgnore(ctx))) || hard('H3', () => h3.check(ev, ctx, tree(ctx), reviewIgnore(ctx)));
  const warnings = advisory.run(ctx, ev, advisory.AT.ship);
  if (!verdict) {
    ledger.pass(ctx, ev);
    return allow({ warnings });
  }
  if (ledger.breaker(ctx, ev, verdict.reason) === 'release') {
    return allow({ warnings: [...warnings, { rule: verdict.rule, message: `circuit breaker released a repeated block (issues.md gate row added): ${verdict.reason}` }] });
  }
  return block(verdict, warnings);
}

const CONSTITUTION_MAX = 4096; // bytes

/**
 * Plugin form (a plugin cannot ship CLAUDE.md): ATHENA_CONSTITUTION names the constitution file, set by
 * the plugin's SessionStart hook command. Session start / compaction only → {text?, warning?}.
 */
function constitution(ev) {
  const file = process.env.ATHENA_CONSTITUTION;
  if (!file || !['session_start', 'compact'].includes(ev.event)) return {};
  let buf;
  try { buf = fs.readFileSync(file); } catch (error) { return { warning: { rule: 'constitution', message: `ATHENA_CONSTITUTION unreadable (${error.code || error.message}); not injected` } }; }
  if (buf.length > CONSTITUTION_MAX) return { warning: { rule: 'constitution', message: `${file} is ${buf.length} bytes (> ${CONSTITUTION_MAX}); not injected` } };
  const root = process.env.CLAUDE_PLUGIN_ROOT || process.env.PLUGIN_ROOT;
  const text = buf.toString('utf8').trim();
  return { text: root ? text.split('${CLAUDE_PLUGIN_ROOT}').join(root).split('${PLUGIN_ROOT}').join(root) : text };
}

const LANGUAGE = '回复用户时只用中文。';

/** Context injected at session start / prompt / after compaction. */
function inject(ev, ctx) {
  const quiet = ev.event === 'session_start' && process.env.ATHENA_QUIET === '1';
  // The constitution is capped on its own; the state lines keep their 2000-char cap.
  const head = quiet ? {} : constitution(ev);
  const warn = head.warning ? [head.warning] : [];
  if (!ctx) return allow({ context: ev.event === 'prompt' ? LANGUAGE : head.text, warnings: warn });
  const route = context.idle(ctx) ? '[athena] idle — no sprint in flight.'
    : `[athena] path=${ctx.path || '?'} stage=${ctx.stage || '?'} sprint=${ctx.sprint || '?'}`;
  if (quiet) return allow({ context: route });
  const lines = [route, LANGUAGE];
  if (ctx.index.next_action) lines.push(`next_action: ${String(ctx.index.next_action).slice(0, 160)}`);
  const active = exemptions.review(ctx).filter(x => x.status === 'active');
  for (const x of active) lines.push(`exemption ${x.entry.key} until ${x.entry.until}: ${x.entry.reason}`);
  const advisory = require('./rules/advisory.cjs');
  const warnings = ev.event === 'session_start' ? advisory.run(ctx, ev, advisory.AT.session) : [];
  const queued = ledger.drain(ctx);
  for (const w of [...warnings, ...queued].slice(0, 8)) lines.push(`advisory ${w.rule}: ${w.message}`);
  if (ev.event === 'session_start') {
    for (const q of issues.list(ctx.aiState).filter(r => r.type === 'question' && r.status === 'open').slice(0, 5)) {
      lines.push(`待裁定 ${q.id}: ${q.text}`);
    }
    try { // AC5 (S4): deferred / paused items whose `resume_when: after <item>` is satisfied
      const state = require('./cli/lib/state.cjs');
      const items = state.allItems(ctx.aiState);
      for (const it of items.filter(x => ['deferred', 'paused'].includes(String(x.data.status)))) {
        const when = it.data.deferred && it.data.deferred.resume_when;
        if (state.resumeReady(ctx.aiState, when, items) === true) lines.push(`resume ready ${it.roadmap}/${it.slug}: ${when}`);
      }
    } catch (_) { /* injection is best-effort */ }
  }
  const text = lines.join('\n');
  const state = ev.event === 'prompt' && !queued.length
    ? (process.env.ATHENA_QUIET === '1' ? LANGUAGE : undefined) : text.slice(0, 2000);
  return allow({ context: head.text ? `${head.text}\n\n${state}` : state, warnings: warn });
}

function record(ctx, name, row) {
  if (!ctx) return allow();
  try { ledger.appendJsonl(path.join(ctx.runtime, name), { ts: new Date().toISOString(), sprint: ctx.sprint, ...row }); }
  catch (_) { /* telemetry is best-effort */ }
  return allow();
}

function handle(ev) {
  // Most shell calls need neither project state nor a Git subprocess.
  let ctx;
  const current = () => {
    if (ctx === undefined) ctx = context.load(ev.cwd);
    return ctx;
  };
  let result;
  switch (ev.event) {
    case 'pre_tool': result = preTool(ev, current); break;
    case 'post_tool': case 'post_tool_fail': result = postTool(ev, current()); break;
    case 'stop': result = stop(ev, current()); break;
    case 'session_start': case 'prompt': case 'compact': result = inject(ev, current()); break;
    case 'subagent_start': case 'subagent_stop':
      result = record(current(), 'subagents.jsonl', { event: ev.event, type: ev.agent && ev.agent.type, id: ev.agent && ev.agent.id, platform: ev.platform });
      break;
    case 'config': result = record(current(), 'config-events.jsonl', { event: ev.raw_event, platform: ev.platform }); break;
    default: result = allow();
  }
  if (result.warnings.length && !['session_start', 'prompt', 'compact'].includes(ev.event) && current()) {
    try { ledger.advise(ctx, result.warnings); } catch (_) { /* best-effort */ }
  }
  return result;
}

module.exports = { handle, tree, reviewIgnore, sourceRoot };
