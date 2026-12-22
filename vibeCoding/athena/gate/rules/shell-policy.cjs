'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { git, inside, realExisting } = require('../lib/context.cjs');
const { writerError, writerLimit } = require('./h4-isolation.cjs');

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
  const temp = ['/tmp', os.tmpdir()].map(realExisting);
  const roots = [root && realExisting(root), ...temp].filter(Boolean);
  const below = (dest, bases) => !roots.includes(dest) && bases.some(base => inside(dest, base));
  for (const value of targets) {
    const deny = fix => `rm -rf 只允许当前 worktree 或临时目录内的明确子路径：${value}。改法：${fix}`;
    if (/[$`]/.test(value)) return deny('变量在命令最前面用字面值赋一次（S=/abs; rm -rf $S/x），不接在 && 后面；或直接写绝对路径');
    // A glob after a literal prefix in the last segment only matches entries of its parent: fine below a temporary directory.
    const glob = value.match(/^([^*?[\]{}]+)\/[^/*?[\]{}.][^/{}]*$/);
    const vague = /^~|(?:^|\/)\.\.(?:\/|$)/.test(value);
    if (!vague && glob && /[*?[]/.test(value) && below(realExisting(path.resolve(dir, glob[1])), temp)) continue;
    if (vague || /[{}*?[]/.test(value)) return deny('不用 ~、.. 和通配符，逐个写出路径（临时目录的子目录内可以用 前缀-*）');
    const dest = realExisting(path.resolve(dir, value));
    if (inside(realExisting(os.homedir()), dest)) return deny('主目录不能删，写出要删的具体子目录');
    if (!below(dest, roots) && !ignoredCache(dest)) return deny('别的 worktree 用 git worktree remove；其余目录请用户执行');
  }
  return null;
}

/** The starting points of `find` (tokens before its expression); none written = '.'. */
function findStarts(args) {
  const out = [];
  let i = 0;
  for (; i < args.length; i += 1) { // -H -L -P … ; BSD also names a start with -f
    const { value } = args[i];
    if (value === '-f' && args[i + 1]) out.push(args[i += 1]);
    else if (value === '-D') i += 1;
    else if (value !== '--' && !/^-(?:[HLPEXdsx]+|O\d)$/.test(value)) break;
  }
  for (; i < args.length && !/^[-(!,]/.test(args[i].value); i += 1) out.push(args[i]);
  return out.length ? out.flatMap(token => token.options || [token.value]) : ['.'];
}

/** `find <start> -delete` removes what is below its start: the workspace or a temporary directory, itself included. */
function sweepError(dir, starts, root) {
  const roots = [root || dir, '/tmp', os.tmpdir()].map(realExisting);
  for (const value of starts) {
    const deny = fix => `find … -delete 只允许从当前 worktree 或临时目录内开始：${value}。改法：${fix}`;
    if (/[$`]/.test(value)) return deny('变量在命令最前面用字面值赋一次（S=/abs; find $S …），不接在 && 后面；或直接写绝对路径');
    const parts = value.replace(/^~(?=\/|$)/, os.homedir()).split('/');
    const glob = parts.findIndex(part => /[*?[{]/.test(part));
    const rest = glob < 0 ? '' : parts.slice(glob).join('/');
    if (value.startsWith('~') && !/^~(?:\/|$)/.test(value) || /(?:^|[/{,])\.\.(?:[/},]|$)|[{,][/~]/.test(rest)) return deny('逐个写出起点路径');
    const base = glob < 0 ? parts.join('/') : parts.slice(0, glob).join('/') || (value.startsWith('/') ? '/' : '.');
    const full = path.isAbsolute(base) ? base : `${dir}/${base}`;
    let dest;
    try { dest = fs.realpathSync.native(full); } catch (_) { dest = realExisting(full); } // the OS resolves ".." after links
    if (inside(realExisting(os.homedir()), dest)) return deny('主目录、根目录不能整个扫，写出具体子目录');
    if (!roots.some(base => inside(dest, base)) && !ignoredCache(dest)) return deny('其余目录先用 -print 列出，请用户执行');
  }
  return null;
}

function resetError(dir) {
  const status = git(dir, ['status', '--porcelain', '--untracked-files=normal', '--ignore-submodules=none']);
  return status === '' ? null : 'git reset --hard：' + (status === null ? '无法核实工作树状态' : '工作树有未提交改动') + '。改法：先单独跑 git stash -u（或提交），下一条命令再 reset';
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
    return '派写者时请用 --model 指定字面型号';
  }
  const ctx = current?.();
  return writerError(undefined, ctx?.parallelWriters, writerLimit(ctx));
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
  if (args.some(v => /^(?:related|-v|--version|-h|--help|--changed(?:=.*)?)$/.test(v))) return null;
  let files = 0;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (VITEST_VALUE.test(arg) || /^\d*(?:>>?|<)$/.test(arg)) { i++; continue; } // an option or redirection and its value
    if (arg.startsWith('-') || arg === 'run' || /^\d*[<>]/.test(arg)) continue;
    if (!/\.[cm]?[jt]sx?(?::\d+)?$/.test(arg)) {
      if (/[$`]/.test(arg)) return null; // cannot tell which files: say nothing
      if (arg.includes('/') || !/[.-]/.test(arg)) return 'vitest'; // a directory; `name.browser` is a filter
    } else if (/\*\*|(?:^|\/)[*?\[][^/]*$/.test(arg)) return 'vitest';
    files++;
  }
  return files ? null : 'vitest';
}

module.exports = { removalError, findStarts, sweepError, resetError, launchError, broadCheck };
