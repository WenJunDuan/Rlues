'use strict';
// Where an `athena run` command really works, and who owns its evidence. The rules are described in
// lib/attribution.cjs; only the CLI needs this half, so it stays off the hook path.
const fs = require('fs');
const os = require('os');
const path = require('path');
const context = require('../../lib/context.cjs');
const words = require('../../lib/shell-words.cjs');
const lex = require('../../lib/shell-lex.cjs');
const { realpath, toplevel, targetTree, owner, sprintCtx, hotSprints } = require('../../lib/attribution.cjs');

// Options that take a value, per tool (skipped with their value while looking for the directory option).
const VALUED = {
  npm: ['--workspace', '-w'],
  pnpm: ['--filter', '-F', '--filter-prod'],
  yarn: [],
  bun: ['--filter'],
  go: [],
  cargo: [],
  git: ['-c', '--config-env', '--namespace', '--git-dir', '--work-tree'],
};

/** A directory word resolved without the shell; null when it needs expansion or does not exist. */
function resolveDir(raw, base, fileOk = false) {
  if (typeof raw !== 'string' || !raw || /[$`*?]/.test(raw)) return null;
  let value = raw;
  if (value === '~' || value.startsWith('~/')) value = path.join(os.homedir(), value.slice(1));
  else if (value.startsWith('~')) return null;
  const abs = path.resolve(base, value);
  try {
    const st = fs.statSync(abs);
    if (st.isDirectory()) return abs;
    return fileOk && st.isFile() ? path.dirname(abs) : null;
  } catch (_) { return null; }
}

/**
 * A tool's own directory option, per tool (review r1): npm --prefix; pnpm/yarn/bun -C/--dir/--cwd
 * before the script name; go -C after the subcommand; cargo --manifest-path; git -C before the
 * subcommand. Scanning stops at `--`. undefined = none, null = present but unresolvable.
 */
function optionDir(name, values, base) {
  const stop = values.indexOf('--');
  const vals = stop < 0 ? values : values.slice(0, stop);
  const scan = (names, { from = 0, leading = false, file = false } = {}) => {
    for (let i = from; i < vals.length; i += 1) {
      const [flag, inline] = vals[i].startsWith('--') ? vals[i].split(/=(.*)/s) : [vals[i], undefined];
      if (names.includes(flag)) return resolveDir(inline !== undefined ? inline : vals[i + 1], base, file);
      if ((VALUED[name] || []).includes(flag) && inline === undefined) { i += 1; continue; }
      if (leading && !vals[i].startsWith('-')) return undefined;
    }
    return undefined;
  };
  if (name === 'npm') return scan(['--prefix']);
  if (['pnpm', 'yarn', 'bun'].includes(name)) return scan(['-C', '--dir', '--cwd'], { leading: true });
  if (name === 'go') return scan(['-C'], { from: 1, leading: true });
  if (name === 'cargo') return scan(['--manifest-path'], { file: true });
  if (name === 'git') return scan(['-C'], { leading: true });
  return undefined;
}

/**
 * Directory the validation in `command` runs against (see lib/attribution.cjs); null = target_unresolved.
 * Conservative rule (review r3): a background `&` (anywhere, newlines included) or a subshell paren
 * together with any directory move (cd / pushd / popd / a tool directory option), or a move inside
 * a command substitution ($(…) / backticks) → null. Only simple
 * `cd X &&|; …` chains are resolved, so the segment evidence.classify judges (shell-lex) and the one
 * located here (shell-words) cannot diverge in a way that moves the evidence to another worktree.
 */
function targetDir(command, cwd) {
  const line = String(command || '');
  let items;
  let ops;
  try { items = words.parse(line); ops = lex.scan(line).map(s => s.op); } catch (_) { return null; }
  const { classifySegment } = require('../../lib/evidence.cjs');
  const text = (item) => item.segment.words.map(w => w.value).join(' ');
  const moves = (item) => ['cd', 'pushd', 'popd'].includes(item.name);
  const values = (item) => item.args.map(t => t.value);
  const background = ops.includes('&') || items.some(item => item.segment.after === '&' || item.segment.before === '&');
  const paren = items.some(item => [item.segment.before, item.segment.after].some(op => op === '(' || op === ')'));
  const moved = items.some(item => moves(item) || optionDir(item.name, values(item), cwd) !== undefined);
  // a directory move inside $(…) / backticks is one word to shell-words but split by shell-lex
  const substitutedMove = /\$\(|`/.test(line) && /(^|[\s;&|(`])(cd|pushd|popd)\s/.test(line);
  if (((background || paren) && moved) || substitutedMove) return null;
  let hit = items.findIndex(item => !moves(item) && classifySegment(text(item)));
  if (hit < 0) hit = items.findIndex(item => !moves(item));
  let base = cwd;
  for (let i = 0; i < items.length && i <= hit; i += 1) {
    const item = items[i];
    if (moves(item)) {
      if (item.name === 'popd' || !['&&', ';'].includes(item.segment.after) || item.segment.before === '||') return null;
      base = resolveDir(item.args.length ? item.args[0].value : '~', base);
      if (!base) return null;
    } else if (i === hit) {
      const dir = optionDir(item.name, values(item), base);
      return dir === undefined ? base : dir;
    }
  }
  return base;
}

/** Repository identity of ctx: the git common dir (one per repository, bare layouts too), else the main root. */
function repoKey(ctx) {
  const common = context.git(ctx.cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  return realpath(common || ctx.mainRoot);
}

/** Is targetCtx (loaded from the command's target) another project than callerCtx? (G-025) */
function crossRepo(callerCtx, targetCtx) {
  return Boolean(callerCtx && targetCtx && repoKey(callerCtx) !== repoKey(targetCtx));
}

/**
 * Owner of an `athena run` check aimed at `target` from `cwd`: owner() plus bind (record the target's
 * git state). `sprint` (--sprint) = that hot sprint of the caller's project; an unknown slug throws.
 */
function runOwner(cwd, target, sprint) {
  const caller = context.load(cwd);
  const hot = caller ? hotSprints(caller) : [];
  if (sprint !== null && sprint !== undefined && !hot.includes(sprint)) {
    throw new Error(`run: --sprint ${sprint}: no hot sprint .ai_state/sprints/${sprint}/design.md here (hot: ${hot.join(', ') || 'none'}). sample: athena run --sprint <slug> -- <cmd…>`);
  }
  if (!target) return { ctx: null, worktree: '-', why: 'target_unresolved (a directory move with & / a subshell, or to a $VAR / missing dir)' };
  const targetCtx = context.load(target);
  const external = !targetCtx || crossRepo(caller, targetCtx);
  if (sprint) {
    const ctx = sprintCtx(caller, sprint, caller.root);
    // Another worktree (sibling or nested in caller.root) is not in ctx.root's tree: bind it (review P2).
    const top = toplevel(target);
    return { ctx, worktree: null, why: `--sprint ${sprint}`, bind: external || (top ? top !== realpath(ctx.root) : !context.inside(target, ctx.root)) };
  }
  return { ...owner(external ? caller : targetCtx, external ? cwd : target), bind: external };
}

/** Git state of an external (no-ledger or other-repository) target; null values also cover non-Git directories. */
function gitState(dir) {
  return { repo: toplevel(dir), head: context.git(dir, ['rev-parse', 'HEAD']), status: context.git(dir, ['status', '--porcelain']), tree: targetTree(dir) };
}

module.exports = { runOwner, gitState, targetDir };
