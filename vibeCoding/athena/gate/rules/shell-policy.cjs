'use strict';
const os = require('os');
const path = require('path');
const { git, inside, realExisting } = require('../lib/context.cjs');
const { writerError } = require('./h4-isolation.cjs');

const CACHE_DIRS = new Set(['__pycache__', '.cache', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.turbo', '.vite']);

/** G-059: a git-ignored cache directory of any worktree, holding no tracked file, is safe to delete from any session. */
function ignoredCache(dest) {
  if (!CACHE_DIRS.has(path.basename(dest))) return false;
  const parent = path.dirname(dest);
  const top = git(parent, ['rev-parse', '--show-toplevel']);
  if (!top || realExisting(top) === realExisting(os.homedir()) || !inside(dest, top)) return false;
  return git(parent, ['check-ignore', '--', dest]) !== null && git(parent, ['ls-files', '--', dest]) === '';
}

function removalError(dir, targets, root) {
  const roots = [root, '/tmp', os.tmpdir()].filter(Boolean).map(realExisting);
  for (const value of targets) {
    const dest = realExisting(path.resolve(dir, value));
    if (/^~|[$`{}*?\[]|(?:^|\/)\.\.(?:\/|$)/.test(value) ||
        roots.includes(dest) || !(roots.some(base => inside(dest, base)) || ignoredCache(dest))) {
      return 'rm -rf 只允许当前 worktree 或临时目录内的明确子路径：' + value;
    }
  }
  return null;
}

function resetError(dir) {
  const status = git(dir, ['status', '--porcelain', '--untracked-files=normal', '--ignore-submodules=none']);
  return status === '' ? null : 'git reset --hard：' + (status === null ? '无法核实工作树状态' : '工作树有未提交改动');
}

function launchError(name, args, current) {
  if (name !== 'grok' && name !== 'codex') return null;
  if (name === 'codex' && (!args.includes('exec') || args.some((arg, i) => arg === '--sandbox=read-only' ||
    (['-s', '--sandbox'].includes(arg) && args[i + 1] === 'read-only')))) return null;
  if (name === 'grok' && !args.some(v => /^(?:--prompt(?:-file)?(?:=|$)|-p$)/.test(v))) return null;
  let model;
  for (const [i, arg] of args.entries()) {
    if (arg === '--') break;
    const m = arg.match(/^(?:-m|--model)(?:=(.*))?$/) || arg.match(/^-m(.+)$/) || arg.match(/^model=["']?([^"']+)["']?$/);
    if (m) {
      model = m[1] ?? args[i + 1] ?? '';
      const reason = writerError(model);
      if (reason) return reason;
    }
  }
  if (model === undefined && args.some(arg => /^(?:(?:--sandbox=)?workspace-write|--prompt-file(?:=|$))/.test(arg))) {
    return '派写者时请用 --model 指定模型';
  }
  return writerError(undefined, current?.()?.parallelWriters);
}

const PACKAGES = new Set(['npm', 'npx', 'pnpm', 'yarn', 'bun', 'bunx']);
const VITEST_VALUE = /^(-t|-c|--(?:config|project|root|testNamePattern|maxWorkers|minWorkers|reporter|pool|environment|dir|testTimeout|shard))$/;

function broadCheck(name, args) {
  if (name === 'node' || PACKAGES.has(name)) {
    const pkg = PACKAGES.has(name);
    const rest = args.slice();
    while (['run', 'exec', 'x', '--', '--yes', '-y'].includes(rest[0])) rest.shift();
    name = path.basename(rest.shift() || '');
    if (pkg && name === 'test') name = 'vitest';
    args = rest;
  }
  if (name === 'check:slice' || name === 'typecheck') return name;
  if (name === 'affected-tests.mjs' && args.includes('--run')) return name;
  if (name === 'tsc' && !args.some(v => /^(?:-p|--project)(?:=|$)|\.[cm]?tsx?$|[^./]\/tsconfig[^/]*\.json$/.test(v))) return 'typecheck';
  if (name !== 'vitest' && name !== 'vitest.mjs') return null;
  let files = 0;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (VITEST_VALUE.test(arg)) { i++; continue; }
    if (arg.startsWith('-') || arg === 'run' || /^\d*>/.test(arg)) continue;
    if (/[*?{}\[]/.test(arg) || !/\.[cm]?[jt]sx?(?::\d+)?$/.test(arg)) return 'vitest';
    files++;
  }
  return files ? null : 'vitest';
}

module.exports = { removalError, resetError, launchError, broadCheck };
