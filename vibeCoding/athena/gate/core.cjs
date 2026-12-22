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
const hints = require('./lib/hints.cjs');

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

/** H1 as a hint: never blocks a write, never breaks one either. */
function designFirst(ev, ctx, options) {
  try {
    const verdict = h1.check(ev, ctx, options);
    return verdict ? [{ rule: 'H1', message: `${verdict.reason}。先补 AC 再写更省返工；没有 AC 时 athena ship 会拒绝` }] : [];
  } catch (_) { return []; }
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

/**
 * Hints of a tool call: each rule once per session, inside the session's byte budget. Claude Code and Codex
 * read them with the call; Pi cannot, so they wait for its next prompt.
 */
function tell(ev, current, found) {
  if (!found.length) return allow();
  const ctx = current();
  const fresh = ctx ? found.filter(w => hints.first(ctx, ev.hint_id ?? ev.session_id, w.key || w.rule, w.message)) : found;
  return allow({ context: fresh.map(w => w.message).join('\n') || undefined, warnings: fresh.map(w => ({ rule: w.rule, message: w.message, shown: ev.platform !== 'pi' })) });
}

/** A dispatch that leaves the model or effort to inheritance (the main session's, usually the dearest). */
function unnamedModel(ev) {
  const { type, model, effort, def } = ev.agent;
  if (ev.platform !== 'cc' || type === 'fork' || type.includes(':') || (h4.READ_ONLY_TYPES.has(type.toLowerCase()) && !def)) return [];
  const miss = [!model && 'model', !effort && !def?.effort && 'effort'].filter(Boolean);
  return miss.length ? [{ rule: 'dispatch', message: `派给 ${type || '子代理'} 时没写 ${miss.join('、')}，会继承主会话的档位。按 athena-session 的 models.md 每次写明` }] : [];
}

function preTool(ev, current) {
  if (ev.tool === 'bash') {
    const warnings = [];
    const verdict = hard('H5', () => h5.check(ev, current, warnings));
    if (verdict) return block(verdict);
    return tell(ev, current, [...warnings, ...emptyCatHeredoc(ev.command)]);
  }
  const ctx = current();
  if (ev.tool === 'agent' && ev.agent && h4.isWriter(ev.agent)) {
    const model = ev.platform === 'cx' ? ev.agent.model ?? ev.agent.def?.model : undefined;
    const reason = h4.writerError(model, ctx?.parallelWriters, h4.writerLimit(ctx));
    if (reason) return block({ rule: 'H4', reason });
  }
  if (!ctx) return allow();
  if (ev.tool === 'write' && context.idle(ctx)) {
    // idle: the ledger stays athena-only; a mapped linked worktree is judged by its own sprint (review r1)
    const verdict = hard('H2', () => ledgerWrite(ev, ctx));
    return verdict ? block(verdict) : tell(ev, current, designFirst(ev, ctx, { mappedOnly: true }));
  }
  if (context.idle(ctx)) return ev.tool === 'agent' && ev.agent ? tell(ev, current, unnamedModel(ev)) : allow();
  if (ev.tool === 'write') {
    const verdict = hard('H2', () => ledgerWrite(ev, ctx));
    return verdict ? block(verdict) : tell(ev, current, designFirst(ev, ctx));
  }
  if (ev.tool === 'agent') {
    let result;
    try { result = h4.check(ev, ctx); } catch (error) { result = { verdict: { rule: 'H4', reason: `H4 internal fail-closed error: ${error.message}` } }; }
    if (result.verdict) return block(result.verdict);
    return tell(ev, current, [...(result.warn ? [{ rule: 'H4', message: result.warn }] : []), ...(ev.agent ? unnamedModel(ev) : [])]);
  }
  return allow();
}

/** Stop: read-only unless stage=ship; at ship H2 + H3 (+ advisories), with the circuit breaker. */
function stop(ev, ctx) {
  if (!ctx || context.idle(ctx)) return allow();
  // Unknown state: writes and pushes are already strict; a read-only Stop only warns (AC7).
  if (ctx.invalid) return allow({ warnings: [{ rule: 'state', message: `project state unknown (${ctx.invalid}); fix .ai_state/_index.md` }] });
  // A read-only session (external reviewer, plan mode) cannot ship; holding it only eats its report (G-098).
  if (ctx.stage !== 'ship' || ev.readonly) return allow();
  const h2 = require('./rules/h2-evidence.cjs');
  const h3 = require('./rules/h3-review.cjs');
  const advisory = require('./rules/advisory.cjs');
  const review = hard('H3', () => h3.check(ev, ctx, tree(ctx), reviewIgnore(ctx)));
  // A held verdict (same-family review) comes first, so a released H2 cannot hide it.
  const verdict = review?.hold ? review : hard('H2', () => h2.check(ev, ctx, tree(ctx), reviewIgnore(ctx))) || review;
  const warnings = advisory.run(ctx, ev, advisory.AT.ship);
  if (!verdict) {
    ledger.pass(ctx, ev);
    return allow({ warnings });
  }
  // The Stop only reminds (a held verdict excepted); `athena ship` runs the same H2 / H3 and is never released.
  const outcome = verdict.hold ? 'block' : ledger.breaker(ctx, ev, verdict.reason);
  if (outcome === 'released') return allow();
  if (outcome === 'release') {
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

const INSERTED = '用户中途新说的事：先在刀单记一行，再按 pace 的 intake.md 决定插队、并入还是排队，并回一句「在做 / 下一个 / 你这件排哪」。收尾前用 athena status --said latest 逐句对一遍';

/** A user prompt: what waited since the last one, and — once, from the second prompt on — how to take in new asks. */
function prompted(ev, ctx, route) {
  const quiet = process.env.ATHENA_QUIET === '1';
  const lines = ledger.drain(ctx).slice(0, 8).map(w => `advisory ${w.rule}: ${w.message}`);
  const again = !quiet && fs.existsSync(path.join(ctx.aiState, 'SPRINTS.md')) && !hints.first(ctx, ev.hint_id ?? ev.session_id, 'prompt');
  if (again && hints.first(ctx, ev.hint_id ?? ev.session_id, 'inserted', INSERTED)) lines.push(INSERTED);
  return allow({ context: lines.length ? [route, LANGUAGE, ...lines].join('\n').slice(0, 2000) : quiet ? LANGUAGE : undefined });
}

/** After compaction: what was in progress, and whether anything was written down shortly before. */
function resumeLines(ctx) {
  try {
    const view = require('./cli/lib/ledger-view.cjs');
    const [now, next] = [true, false].map(on => view.next(view.load(ctx.aiState)).filter(r => view.ACTIVE.test(r.status) === on));
    const files = [view.file(ctx.aiState), path.join(ctx.aiState, 'HANDOFF.md'), ...(ctx.sprintDir ? [path.join(ctx.sprintDir, 'log.md')] : [])];
    const minutes = Math.floor((Date.now() - Math.max(0, ...files.map(f => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs || 0))) / 60000);
    return [...(now.length ? [`在做：${now.slice(0, 6).map(r => view.short(r.name)).join('、')}`] : []), ...(next.length ? [`下一个：${view.short(next[0].name)}`] : []),
      ...(minutes > 60 ? ['刀单、交接和日志一个多小时没更新：压缩前的决定可能没落盘，先对着 git log 和在跑的子代理补记，再继续'] : [])];
  } catch (_) { return []; }
}

/** Context injected at session start / after compaction; a prompt gets only what is new. */
function inject(ev, ctx) {
  const quiet = ev.event === 'session_start' && process.env.ATHENA_QUIET === '1';
  // The constitution is capped on its own; the state lines keep their 2000-char cap.
  const head = quiet ? {} : constitution(ev);
  const warn = head.warning ? [head.warning] : [];
  if (!ctx) return allow({ context: ev.event === 'prompt' ? LANGUAGE : head.text, warnings: warn });
  const route = context.idle(ctx) ? '[athena] idle — no sprint in flight.'
    : `[athena] path=${ctx.path || '?'} stage=${ctx.stage || '?'} sprint=${ctx.sprint || '?'}`;
  if (quiet) return allow({ context: route });
  if (ev.event === 'prompt') return prompted(ev, ctx, route);
  const lines = [route, LANGUAGE];
  if (ev.event === 'compact') lines.push(...resumeLines(ctx));
  if (ctx.index.next_action) lines.push(`next_action: ${String(ctx.index.next_action).slice(0, 160)}`);
  const active = exemptions.review(ctx).filter(x => x.status === 'active');
  for (const x of active) lines.push(`exemption ${x.entry.key} until ${x.entry.until}: ${x.entry.reason}`);
  const advisory = require('./rules/advisory.cjs');
  const warnings = ev.event === 'session_start' ? advisory.run(ctx, ev, advisory.AT.session).filter(w => w.rule !== 'A7' || ledger.daily(ctx, w.message)) : [];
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
  const state = text.slice(0, 2000);
  return allow({ context: head.text ? `${head.text}\n\n${state}` : state, warnings: warn });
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
    case 'stop': result = stop(ev, current()); break;
    case 'session_start': case 'prompt': case 'compact': result = inject(ev, current()); break;
    default: result = allow();
  }
  if (result.warnings.length && !['session_start', 'prompt', 'compact'].includes(ev.event) && current()) {
    try { ledger.advise(ctx, result.warnings); } catch (_) { /* best-effort */ }
  }
  return result;
}

module.exports = { handle, tree, reviewIgnore, sourceRoot };
