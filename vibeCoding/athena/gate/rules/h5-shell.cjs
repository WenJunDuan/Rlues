'use strict';
// H5 resolves cd, workdir and git -C before judging the target of rm, reset or push.
const os = require('os');
const path = require('path');
const lex = require('../lib/shell-lex.cjs');
const words = require('../lib/shell-words.cjs');
const vars = require('../lib/shell-vars.cjs');
const project = require('../lib/git-project.cjs');
const context = require('../lib/context.cjs');
const policy = require('./shell-policy.cjs');

const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh']);
const DB_CLIENTS = new Set(['mysql', 'psql', 'sqlite3', 'mariadb']);
// A push of this project is allowed only here; every other (or unknown) stage has code in flight.
const PUSH_OK_STAGES = new Set(['', 'ship', 'brainstorm', 'roadmap']);
// The evidence ledger and review.json are written by athena itself. This catches the plain
// shell forms (redirect, tee, cp/mv/install/ln destination, sed -i, dd of=); interpreter
// one-liners (node -e / python -c) are a declared gap — integrity against accidents, not a sandbox.
const LEDGER = /(?:\.runtime\/evid[^/\s'"]*\/|(?:^|\/)review\.json$|\/review\.json['"]?$)/;
const LEDGER_REDIRECT = /[0-9]?>>?\|?\s*['"]?[^\s;&|'"]*(?:\.runtime\/evid[^\s;&|'"]*|\/review\.json)\b/;

/** The narrow heredoc of a command, or null; a lexer failure means "analyze as before". */
function narrowHeredoc(command) {
  try { return lex.simpleHeredoc(command); } catch (_) { return null; }
}

/** Command text bash actually executes: quoted narrow heredoc body masked, comments stripped. */
function activeText(command) {
  let active = command;
  const heredocs = [];
  // Extend the same closed data-consumer grammar to complete top-level lines after
  // ordinary commands. Never cross quotes, continuations, grouping or unknown heredocs.
  let quote = '', escaped = false, lineStart = 0;
  for (let i = 0; i < active.length; i += 1) {
    const ch = active[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\' && quote !== "'") { escaped = true; continue; }
    if (quote) { if (ch === quote) quote = ''; continue; }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if (ch !== '\n') continue;
    const line = active.slice(lineStart, i);
    const segments = lex.scan(line);
    const header = segments.length ? segments[segments.length - 1].text : '';
    if (line.includes('<<')) {
      const prefix = line.slice(0, line.length - header.length);
      const span = !/[(){}\\`]|\$\(|<</.test(prefix) ? narrowHeredoc(header + active.slice(i)) : null;
      if (!span) break; // unknown shell input remains fully visible
      const offset = i - header.length;
      const body = { start: offset + span.start, end: offset + span.end, quoted: span.quoted };
      heredocs.push(body);
      const close = active.indexOf('\n', body.end);
      const end = close < 0 ? active.length : close;
      active = words.maskBody(active, { start: body.start, end }); // delimiter is data too
      i = end - 1;
    }
    lineStart = i + 1;
  }
  return { heredocs, masked: active, active: words.stripComments(active) };
}

/** Does a parsed command write a ledger path (as its destination, not as a source)? */
function writesLedger(item) {
  const values = item.args.map(token => token.value);
  const plain = values.filter(v => !v.startsWith('-'));
  if (['cp', 'mv', 'install', 'ln', 'rsync'].includes(item.name)) {
    if (plain.length < 2) return false;
    const dest = plain[plain.length - 1].replace(/\/+$/, '');
    const sources = plain.slice(0, -1).map(v => path.basename(v));
    return LEDGER.test(dest) || (/(?:^|\/)\.ai_state\/sprints\/[^/]+$/.test(dest) && sources.includes('review.json'))
      || (/\.runtime\/evid[^/]*$/.test(dest) && sources.some(s => s.endsWith('.jsonl')));
  }
  if (item.name === 'git' && ['checkout', 'restore'].includes(words.gitSubcommand(item.args))) return plain.some(v => LEDGER.test(v));
  if (['curl', 'wget'].includes(item.name)) return values.some(v => !v.includes('://') && LEDGER.test(v.replace(/^--output(?:-document)?=/, '')));
  if (item.name === 'tee') return plain.some(v => LEDGER.test(v));
  if (item.name === 'sed' && values.some(v => /^-[A-Za-z]*i/.test(v) || v.startsWith('--in-place'))) return plain.some(v => LEDGER.test(v));
  if (item.name === 'dd') return values.some(v => v.startsWith('of=') && LEDGER.test(v.slice(3)));
  return false;
}

function hasRecursiveForce(values) {
  const flags = values.filter(v => /^-[A-Za-z]+$/.test(v)).join('');
  const recursive = /[rR]/.test(flags) || values.includes('--recursive');
  return recursive && (flags.includes('f') || values.includes('--force'));
}

/** Index of the script argument after a -c style flag (-c, -ec, -xc, -lc …), or -1. */
function scriptIndex(values) {
  const i = values.findIndex(v => /^-[A-Za-z]*c[A-Za-z]*$/.test(v));
  if (i < 0) return -1;
  let j = i + 1;
  while (j < values.length && /^[-+][A-Za-z]+$/.test(values[j])) j += 1; // bash -c -e 'script'
  return j < values.length ? j : -1;
}

function normalizeTarget(value) {
  let normalized = value.replace(/\/{2,}/g, '/');
  let previous;
  do {
    previous = normalized;
    normalized = normalized.replace(/\/(?:\*\*|\*|\.)$/, '');
  } while (normalized !== previous && normalized.length);
  if (normalized.length > 1) normalized = normalized.replace(/\/$/, '');
  return normalized || '/';
}

function dangerousTarget(value) {
  const normalized = normalizeTarget(value);
  return ['/', '~', '$HOME', '${HOME}'].includes(normalized) || normalized.startsWith('$HOME/') || normalized.startsWith('${HOME}/');
}

function pushError(values) {
  const force = values.some(v => v === '--force' || /^--force-with-lease(?:=|$)/.test(v)
    || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(v) || v.startsWith('+') || /^--mi(?:r(?:r(?:or?)?)?)?$/.test(v)); // --mirror forces every ref and deletes the rest
  if (force) return 'git push 强制推送会改写远端历史';
  const deleting = values.includes('--delete') || values.includes('-d');
  if (values.some(v => /^:(?:refs\/heads\/)?(?:main|master)$/.test(v)
    || (deleting && /^(?:refs\/heads\/)?(?:main|master)$/.test(v)))) return 'git push 禁止删除默认分支';
  return null;
}

function heredocSubstitutions(body) {
  const spans = [];
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === '\\' && /[$`\\\n]/.test(body[i + 1] || '')) { i += 1; continue; }
    if (body[i] !== '`' && body.slice(i, i + 2) !== '$(') continue;
    const span = words.findSubstitutions(body.slice(i))[0];
    if (!span) continue;
    spans.push({ ...span, start: i + span.start, end: span.end < 0 ? -1 : i + span.end });
    if (span.end < 0) break;
    i += span.end - 1;
  }
  return spans;
}

const shellQuote = value => "'" + value.replace(/'/g, "'\\''") + "'";

function commandPrefix(parsed, index) {
  return parsed.slice(0, index).map(item => item.segment.words.map(t => shellQuote(t.value)).join(' ') + (item.segment.after || '')).join(' ');
}

function analyzeSubstitutions(command, depth, policyState, heredocBody = false) {
  const actions = [];
  for (const span of (heredocBody ? heredocSubstitutions(command) : words.findSubstitutions(command))) {
    if (span.end < 0) return { danger: '反引号或 $( 没有配对，无法判断会执行什么', fix: '文本里的反引号放进单引号；长文本先用 Write 写成文件再引用' };
    const nested = analyze(span.inner, depth + 1, policyState);
    if (nested.danger) return nested;
    for (const action of nested.actions) actions.push({ ...action, contexts: [...(heredocBody ? [] : [command.slice(0, span.start)]), ...(action.contexts || [])] });
  }
  return { actions };
}

/** Collect actions needing repository or filesystem state after resolving nested shells. */
function analyze(command, depth = 0, policyState = {}) {
  if (depth > 2) return { danger: 'nested shell depth exceeds policy' };
  const { heredocs, masked, active } = activeText(command);
  if (/:\s*\(\s*\)\s*\{[^}]*:\s*\|\s*:/.test(active)) return { danger: 'fork bomb' };
  if (LEDGER_REDIRECT.test(active)) return { danger: 'shell write to the evidence ledger or review.json (only athena writes them)' };
  const substitution = analyzeSubstitutions(active, depth, policyState);
  if (substitution.danger) return substitution;
  const actions = substitution.actions;
  // An unquoted body is expanded by bash: scan it on its own as well (findings only added).
  for (const span of heredocs.filter(h => !h.quoted)) {
    const body = analyzeSubstitutions(command.slice(span.start, span.end), depth, policyState, true);
    if (body.danger) return body;
    actions.push(...body.actions.map(p => ({ ...p, contexts: [words.stripComments(masked.slice(0, span.start)), ...(p.contexts || [])] })));
  }
  const parsed = vars.annotate(words.parse(active), active, command);
  for (const [itemIndex, item] of parsed.entries()) {
    const name = item.name;
    const values = item.args.map(token => token.value);
    // Every value an argument provably takes (same-command variables, literal loops); unproven words stay as written.
    const seen = item.args.flatMap(token => token.options || [token.value]);
    const state = item.env.ATHENA_SESSION_END === '1' ? { current: policyState.current } : policyState;
    const wrapped = name === 'athena' && values[0] === 'run' && values.includes('--');
    const argv = wrapped ? values.slice(values.indexOf('--') + 1) : [];
    const script = item.forwarded ?? (SHELLS.has(name) ? values[scriptIndex(values)] :
      wrapped ? (argv.length === 1 ? argv[0] : argv.map(shellQuote).join(' ')) : undefined);
    if (script !== undefined) {
      const nested = analyze(script, depth + 1, state);
      if (nested.danger) return nested;
      actions.push(...nested.actions.map(p => ({ ...p, contexts: [commandPrefix(parsed, itemIndex + 1), ...(p.contexts || [])] })));
    }
    if (item.forwarded != null) continue;
    // One argv per loop round: a second model hidden behind a permitted first one is still judged.
    const rounds = Math.max(1, ...item.args.map(token => token.options?.length || 1));
    const argvs = Array.from({ length: rounds }, (_, n) => item.args.map(token => (token.options ? token.options[n % token.options.length] : token.value)));
    const launch = argvs.map(argv => policy.launchError(name, argv, state.current)).find(Boolean);
    if (launch) return { danger: launch, fix: '--model 写字面型号；型号要查时先单独跑 `grok models`' };
    const broad = state.warnings && policy.broadCheck(name, argvs[0]);
    if (broad && !state.warnings.length && state.current()?.stage !== 'ship') {
      state.warnings.push({ rule: 'R18', message: broad + ' 会跑整组。会话中途只跑本刀单点，根全量留到会话末。' });
    }
    if (writesLedger(item)) return { danger: 'shell write to the evidence ledger or review.json (only athena writes them)' };
    if (name === 'rm' && hasRecursiveForce(values)) {
      if ([...values, ...seen].some(dangerousTarget)) return { danger: 'recursive force removal of root/home', fix: '写出要删的具体子目录' };
      const end = values.indexOf('--');
      const targets = item.args.filter((t, i) => (end >= 0 && i > end) || !t.value.startsWith('-'))
        .flatMap(t => t.options || [t.value]);
      actions.push({ command: active, index: itemIndex, kind: 'rm', targets });
    }
    if (name === 'find' && values.includes('-delete')) actions.push({ command: active, index: itemIndex, kind: 'find', targets: policy.findStarts(item.args) });
    if (name === 'dd' && values.some(value => /^of=\/dev\/(?:sd|nvme|xvd|disk)/.test(value))) return { danger: 'raw block-device write' };
    if (name === 'dropdb') return { danger: 'dropdb 将执行 DROP DATABASE' };
    if (DB_CLIENTS.has(name)) {
      const input = item.segment.before === '|' ? parsed[itemIndex - 1]?.args.map(t => t.value).join(' ') : '';
      const sql = values.some(v => v.startsWith('<<')) ? active : [input, ...values].join(' ');
      if (/\bdrop\s+(?:table|database|schema)\b/i.test(sql)) return { danger: 'DROP TABLE / DATABASE / SCHEMA 禁止执行' };
    }
    if (name === 'git' && words.gitSubcommand(item.args) === 'reset' && values.includes('--hard')) {
      actions.push({ command: active, index: itemIndex, kind: 'reset' });
    }
    if (name === 'git' && words.gitSubcommand(item.args) === 'push') {
      const danger = pushError(seen.slice(seen.indexOf('push') + 1));
      if (danger) return { danger, fix: '改推普通快进；确需改写远端历史请用户执行' };
      actions.push({ command: active, index: itemIndex, kind: 'push', allowPush: item.env.ATHENA_ALLOW_PUSH === '1' });
    }
  }
  for (let i = 0; i + 1 < parsed.length; i += 1) {
    if (parsed[i].segment.after === '|' && ['curl', 'wget'].includes(parsed[i].name) && SHELLS.has(parsed[i + 1].name)) {
      return { danger: 'network response piped to shell' };
    }
  }
  const gitPushes = actions.filter(p => p.kind === 'push');
  return { actions, push: gitPushes.length > 0, allowPush: gitPushes.every(p => p.allowPush) };
}

const UNRESOLVED_FIX = '写绝对路径（git -C /abs …）；变量在命令最前面用字面值赋一次（S=/abs; …），不接在 && 后面；循环写 for x in a b；'
  + '$(…) 取值、source 之后的变量和循环体里的 cd 认不出，拆成单独一条命令';

/**
 * Every directory a `find -delete` may start in when its cds sit in a subshell or loop: each earlier cd
 * taken or not (`(cd src && find . -delete)`). null = a cd that cannot be read.
 */
function sweepDirs(action, start) {
  let dirs = [start];
  for (const [command, index] of [...(action.contexts || []).map(c => [c, Infinity]), [action.command, action.index]]) {
    const parsed = vars.annotate(words.parse(command), command);
    const looped = parsed[index]?.segment.depth > 0;
    for (const [i, item] of parsed.entries()) {
      if (item.name !== 'cd' || (i > index && !looped)) continue;
      const to = item.args.length ? item.args[0].options : ['~'];
      if (!to || to.some(v => /[$`]/.test(v))) return null;
      if (to[0] === '-') continue; // back to a directory already listed
      dirs = [...new Set([...dirs, ...dirs.flatMap(dir => to.map(v => path.resolve(dir, v.replace(/^~(?=\/|$)/, os.homedir()))))])];
      if (dirs.length > 64) return null;
    }
  }
  return dirs;
}

/** Only pushes need the target project's sprint stage. */
function actionTargets(action, cwd, start, ctx) {
  if (action.targets && action.targets.every(value => path.isAbsolute(value) && !/[$`]/.test(value))) return [{ ctx, dir: start }];
  let dirs = [start];
  for (const prefix of action.contexts || []) {
    const targets = dirs.map(dir => project.commandTarget(prefix, cwd, dir));
    if (targets.some(t => t.uncertain)) return [{ uncertain: true }];
    dirs = [...new Set(targets.flatMap(t => t.dirs || [t.dir]))];
  }
  const targets = dirs.map(dir => project.commandTarget(action.command, cwd, dir, action.index));
  if (targets.some(t => t.uncertain)) return [{ uncertain: true }];
  return targets.flatMap(target => (target.dirs || [target.dir]).map(dir => ({
    ctx: action.kind !== 'push' || dir === cwd || project.sameProject(dir, cwd, target.dest) ? ctx : context.load(dir), dir,
  })));
}

/** Hard gate. ev.tool === 'bash' at pre_tool. */
function check(ev, current, warnings = []) {
  const command = String(ev.command || '');
  if (!command) return null;
  const verdict = analyze(command, 0, { current, warnings });
  if (verdict.danger) return { rule: 'H5', reason: `H5 shell safety: ${verdict.danger}。改法：${verdict.fix || '换不破坏数据的写法；确需执行请用户来做'}` };
  for (const action of verdict.actions) {
    if (action.allowPush) continue;
    const ctx = action.kind === 'push' ? current() : null;
    let targets = actionTargets(action, ev.cwd, ev.workdir || ev.cwd, ctx);
    if (action.kind === 'find' && targets[0].uncertain) targets = sweepDirs(action, ev.workdir || ev.cwd)?.map(dir => ({ dir })) || targets;
    for (const target of targets) {
      if (target.uncertain) return { rule: 'H5', reason: `H5 ${action.kind}: 看不出目标目录（target is unresolved），整条命令未执行。改法：${UNRESOLVED_FIX}` };
      const { ctx: owner, dir } = target;
      if (action.kind !== 'push') {
        const error = action.kind === 'reset' ? policy.resetError(dir)
          : policy[action.kind === 'find' ? 'sweepError' : 'removalError'](dir, action.targets, context.git(ev.cwd, ['rev-parse', '--show-toplevel']));
        if (error) return { rule: 'H5', reason: `H5 shell safety: ${error}` };
        continue;
      }
      if (owner && (owner.invalid || !PUSH_OK_STAGES.has(owner.stage))) {
        const why = owner.invalid ? `state unknown (${owner.invalid})` : `stage=${owner.stage}`;
        return { rule: 'H5', reason: `H5 push: ${why}; pushing this project waits for ship (or idle). Unrelated repositories are judged by their own stage; entire command was not executed. 改法：先 athena ship（或 sprint pause），再单独一条命令推送` };
      }
    }
  }
  return null;
}

module.exports = { check, analyze, activeText, PUSH_OK_STAGES };
