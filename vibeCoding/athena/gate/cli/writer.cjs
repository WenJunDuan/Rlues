'use strict';
// athena writer dispatch | collect | status: the external-writer window (grok / codex CLIs the
// main agent runs itself). This prepares and collects; it never launches the tool — those CLIs'
// flags and output formats are not stable. Merging is probe + fast-forward only: a conflict or
// a non-ff merge is handed back to the main agent, never resolved here.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { requireCtx, flags, UsageError } = require('./lib/common.cjs');
const state = require('./lib/state.cjs');
const { idle, SAFE_SLUG } = require('../lib/context.cjs');
const { withLock } = require('../lib/pid-lock.cjs');
const { writerError, writerLimit } = require('../rules/h4-isolation.cjs');

const USAGE = `usage:
  athena writer dispatch --tool <name> --family <anthropic|openai|xai|…> [--model <m>] [--brief <file>] [--branch <name>]
  athena writer collect [--keep-worktree] [--allow-untracked]
  athena writer status [--json]
  athena writer limit <1-8> [--until <YYYY-MM-DD>]   writers allowed at once; default 4, a change lasts until tomorrow`;
const DISPATCH = 'athena writer dispatch --tool <name> --family <family>';

/** A refusal: exit code + the command that moves things forward (every non-zero exit names one). */
class Refusal extends Error {
  constructor(message, next, code = 1) { super(message); this.next = next; this.code = code; }
}

/** git with its exit status and stderr (context.git folds every failure into null). */
function git(dir, args) {
  const run = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
  return { status: run.status, out: String(run.stdout || '').trim(), err: String(run.stderr || '').trim() };
}

const recordFile = (ctx) => path.join(ctx.sprintDir, 'external-writer.json');
const indexFile = (ctx) => path.join(ctx.aiState, '_index.md');
const save = (ctx, rec) => fs.writeFileSync(recordFile(ctx), `${JSON.stringify(rec, null, 2)}\n`, 'utf8');

function load(ctx) {
  let text;
  try { text = fs.readFileSync(recordFile(ctx), 'utf8'); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  try { return JSON.parse(text); } catch (error) {
    throw new Refusal(`${path.relative(ctx.mainRoot, recordFile(ctx))} is not valid JSON (${error.message})`, 'athena writer status');
  }
}

function sprintCtx(io) {
  const ctx = requireCtx(io);
  if (ctx.invalid) throw new Refusal(`project state unknown (${ctx.invalid}); fix .ai_state/_index.md`, 'athena status');
  if (idle(ctx) || !ctx.sprintDir || !fs.existsSync(ctx.sprintDir)) throw new Refusal('no sprint in flight', 'athena sprint start <roadmap>/<item>');
  return ctx;
}

function rules(rec) {
  return [
    '--- paste into the writer brief ---',
    `worktree：${rec.worktree}（分支 ${rec.branch}，基线 ${rec.base_commit.slice(0, 12)}）。`,
    '完成 = 每条 AC 绿 + 红态记录（行为改动先写失败用例）；每个 AC 一个 commit。主仓接回后用 `athena run` 复验。',
    '不做：不执行 athena、不改 .ai_state/、不 push、不切分支、不碰其他 worktree；AC 之外的改进只回报。',
    '回报（≤30 行）：AC → 结果表、新增用例名、红态证据、改动文件、实跑命令与退出码、commit id、剩余风险。',
    '--- end ---',
  ].join('\n');
}

function checkDispatch(ctx, model) {
  const dir = path.join(ctx.aiState, 'sprints');
  let running = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && load({ ...ctx, sprintDir: path.join(dir, entry.name) })?.status === 'dispatched') running++;
  }
  const error = writerError(model, Math.max(running, ctx.parallelWriters || 0), writerLimit(ctx));
  if (error) throw new UsageError(error);
}

function editWindow(io, flags, action) {
  const { runtime } = sprintCtx(io);
  return withLock(path.join(runtime, 'writer.lock'), () => action(sprintCtx(io), flags, io));
}

function dispatch(argv, io) {
  const { flags: f, rest } = flags(argv, { tool: 'str', family: 'str', model: 'str', brief: 'str', branch: 'str' });
  if (rest.length || !f.tool || !f.family) throw new UsageError(USAGE);
  if (!SAFE_SLUG.test(f.tool)) throw new UsageError(`--tool "${f.tool}" must be a plain name (letters, digits, . _ -)`);
  if (!/^[a-z][a-z0-9_-]*$/.test(f.family)) throw new UsageError(`--family "${f.family}" must be a lowercase family name (anthropic, openai, xai, …)`);
  return editWindow(io, f, openWindow);
}

function openWindow(ctx, f, io) {
  const prior = load(ctx);
  if (prior && prior.status === 'dispatched') {
    throw new Refusal(`a writer dispatch is already open for ${ctx.sprint} (${prior.tool}, branch ${prior.branch})`, 'athena writer collect');
  }
  checkDispatch(ctx, f.model);
  let brief;
  if (f.brief) {
    try { brief = crypto.createHash('sha256').update(fs.readFileSync(path.resolve(io.cwd, f.brief))).digest('hex'); }
    catch (error) { throw new UsageError(`--brief ${f.brief}: ${error.message}`); }
  }
  const head = git(ctx.root, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
  if (head.status !== 0) throw new Refusal('the repository has no commit to branch from', 'git commit');
  const branch = f.branch || `writer/${ctx.sprint}-${f.tool}`;
  if (git(ctx.root, ['check-ref-format', '--branch', branch]).status !== 0) throw new UsageError(`--branch "${branch}" is not a valid branch name`);
  if (git(ctx.root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).status === 0) {
    throw new Refusal(`branch ${branch} already exists`, `athena writer dispatch --tool ${f.tool} --family ${f.family} --branch <new-name>`);
  }
  // A sibling of the main checkout, never nested in it: a nested worktree's files would sit
  // inside the main repo's tree (untracked noise, tree-sha drift, H1 path confusion).
  const worktree = path.join(`${ctx.mainRoot}-wt`, `${ctx.sprint}-${f.tool}`);
  if (fs.existsSync(worktree)) throw new Refusal(`${worktree} already exists`, `git -C ${ctx.mainRoot} worktree list`);
  fs.mkdirSync(path.dirname(worktree), { recursive: true });
  const added = git(ctx.root, ['worktree', 'add', '-q', '-b', branch, worktree, head.out]);
  if (added.status !== 0) throw new Refusal(`git worktree add failed: ${added.err}`, `git -C ${ctx.mainRoot} worktree list`);
  const before = ctx.index.parallel_writers;
  const during = Math.max(2, Number(before) || 1);
  const rec = {
    schema: 1, external: true, status: 'dispatched', sprint: ctx.sprint,
    tool: f.tool, family: f.family, model: f.model || '',
    base_commit: head.out, branch, worktree, target: ctx.root,
    target_ref: git(ctx.root, ['symbolic-ref', '-q', 'HEAD']).out,
    ...(brief ? { brief_sha256: brief } : {}),
    parallel_writers_before: before === undefined ? null : before,
    dispatched_at: new Date().toISOString(),
    // earlier windows of this sprint stay on record (flattened, newest last)
    ...(prior ? { previous: [...(prior.previous || []), { ...prior, previous: undefined }] } : {}),
  };
  save(ctx, rec);
  // ≥2 switches H4 on for the window: the main agent's own writer sub-agents must be isolated
  // while a second writer is live.
  state.setFields(indexFile(ctx), { parallel_writers: during });
  io.stdout.write(`writer dispatched: ${f.tool} (${f.family}${f.model ? `, ${f.model}` : ''})\n  worktree: ${worktree}\n  branch:   ${branch}\n  base:     ${head.out}\n  record:   ${path.relative(ctx.mainRoot, recordFile(ctx))}\n  parallel_writers: ${before === undefined ? '(unset)' : before} → ${during}\n${rules(rec)}\nwhen the writer has committed: athena writer collect\n`);
  return 0;
}

/**
 * Conflicted paths of merging `theirs` into `ours`, without touching any working tree.
 * git ≥ 2.38: merge-tree --write-tree (exit 0 clean, 1 conflicts). Older git: the three-argument
 * form, whose output carries conflict markers. null = could not probe.
 */
function conflicts(dir, ours, theirs) {
  const modern = git(dir, ['merge-tree', '--write-tree', '--name-only', '--no-messages', ours, theirs]);
  if (modern.status === 0) return [];
  if (modern.status === 1) return modern.out.split('\n').slice(1).filter(Boolean);
  const base = git(dir, ['merge-base', ours, theirs]);
  if (base.status !== 0) return null;
  const legacy = git(dir, ['merge-tree', base.out, ours, theirs]);
  if (legacy.status !== 0) return null;
  // One block per path: it starts at a lowercase header ("changed in both", "added in remote", …); hunk
  // lines start with "@@", "+", "-", " " or "\\" and stay inside the block that names their path.
  const files = [];
  for (const block of legacy.out.split(/^(?=[a-z])/m)) {
    if (!/^\+<<<<<<< /m.test(block)) continue;
    const m = block.match(/^\s+(?:our|their|base)\s+\d+ [0-9a-f]+ (.+)$/m);
    files.push(m ? m[1] : '(unnamed path)');
  }
  return files;
}

function collect(argv, io) {
  const { flags: f, rest } = flags(argv, { 'keep-worktree': 'bool', 'allow-untracked': 'bool' });
  if (rest.length) throw new UsageError(USAGE);
  return editWindow(io, f, closeWindow);
}

function closeWindow(ctx, f, io) {
  const rec = load(ctx);
  if (!rec) throw new Refusal(`no external writer recorded for ${ctx.sprint}`, DISPATCH);
  if (rec.status !== 'dispatched') throw new Refusal(`the writer record is already ${rec.status} (head ${String(rec.head || '').slice(0, 12)})`, 'athena writer status');
  const target = rec.target; // merge only into the checkout and branch that dispatched
  if (!target || !fs.existsSync(target)) throw new Refusal('dispatch target checkout no longer exists', 'athena writer status');
  if (git(target, ['symbolic-ref', '-q', 'HEAD']).out !== rec.target_ref) {
    throw new Refusal('target branch changed since dispatch; nothing merged',
      `git -C ${target} switch ${rec.target_ref ? rec.target_ref.replace(/^refs\/heads\//, '') : `--detach ${rec.base_commit}`}`);
  }
  const again = 'athena writer collect';
  const tip = git(target, ['rev-parse', '--verify', '--quiet', `refs/heads/${rec.branch}^{commit}`]);
  if (tip.status !== 0) throw new Refusal(`writer branch ${rec.branch} does not exist`, `git -C ${target} branch --list`);
  const commits = git(target, ['rev-list', '--reverse', `${rec.base_commit}..${tip.out}`]).out.split('\n').filter(Boolean);
  if (!commits.length) throw new Refusal(`writer branch ${rec.branch} has no commit beyond base ${String(rec.base_commit).slice(0, 12)} (the writer must commit in ${rec.worktree})`, `git -C ${rec.worktree} status`);
  const live = fs.existsSync(rec.worktree);
  const status = live ? git(rec.worktree, ['status', '--porcelain', '--untracked-files=all']).out.split('\n').filter(Boolean) : [];
  const untracked = status.filter(l => l.startsWith('?? ')).map(l => l.slice(3));
  const dirty = status.filter(l => !l.startsWith('?? '));
  const list = (rows) => rows.slice(0, 20).map(l => `  ${l}`).join('\n') + (rows.length > 20 ? `\n  … ${rows.length - 20} more` : '');
  // A file the writer never committed would be lost with its worktree (E-工具链-17).
  if (untracked.length && !f['allow-untracked']) {
    throw new Refusal(`writer worktree has ${untracked.length} untracked file(s) not in any commit:\n${list(untracked)}`,
      `git -C ${rec.worktree} add <files> && git -C ${rec.worktree} commit   (or athena writer collect --allow-untracked to leave them in the kept worktree)`);
  }
  // `git worktree remove` would refuse later, after the merge — check before anything changes.
  if (dirty.length && !f['keep-worktree']) {
    throw new Refusal(`writer worktree has uncommitted changes:\n${list(dirty)}`,
      `git -C ${rec.worktree} status   (commit them there, or athena writer collect --keep-worktree)`);
  }
  const head = git(target, ['rev-parse', 'HEAD']).out;
  const ancestor = (a, b) => git(target, ['merge-base', '--is-ancestor', a, b]).status === 0;
  let how;
  if (ancestor(tip.out, head)) how = 'already-merged'; // the main agent ran the --no-ff merge itself
  else if (ancestor(head, tip.out)) {
    // Only the delta about to be merged matters: a rebase may inherit the main agent's state commits.
    const stateDelta = git(target, ['diff', '--name-only', head, tip.out, '--', '.ai_state']);
    if (stateDelta.status !== 0 || stateDelta.out) {
      throw new Refusal(`writer changes main-owned .ai_state; nothing merged:\n${stateDelta.out || stateDelta.err}`,
        `restore .ai_state in ${rec.worktree} to the target HEAD, commit the correction, then ${again}`);
    }
    const merged = git(target, ['merge', '--ff-only', '-q', rec.branch]);
    if (merged.status !== 0) {
      throw new Refusal(`git merge --ff-only ${rec.branch} failed (nothing merged): ${merged.err}`,
        `git -C ${target} status   (clear the local changes it names, then ${again})`);
    }
    how = 'ff';
  } else {
    const files = conflicts(target, head, tip.out);
    if (files === null) {
      throw new Refusal(`could not probe the merge of ${rec.branch} (git merge-tree unavailable); nothing changed`,
        `git -C ${target} merge --no-ff --no-commit ${rec.branch}   (inspect, then commit or git merge --abort; then ${again})`);
    }
    if (files.length) {
      throw new Refusal(`merging ${rec.branch} into ${head.slice(0, 12)} conflicts in ${files.length} file(s); nothing changed:\n${files.map(p => `  ${p}`).join('\n')}\nresolve by hand: rebase the writer branch in its worktree, or merge and resolve in the main repo`,
        `git -C ${rec.worktree} rebase ${head.slice(0, 12)}   (then ${again})`);
    }
    const merge = `git -C ${target} merge --no-ff ${rec.branch}`;
    // git refuses a real merge over a dirty index (athena itself no longer stages state).
    const staged = git(target, ['diff', '--cached', '--quiet']).status === 1;
    throw new Refusal(`${rec.branch} merges cleanly but not as a fast-forward (the main branch moved since dispatch); athena does not create merge commits`,
      staged ? `git -C ${target} status   (commit staged state together with implementation; then ${merge}; then ${again})` : `${merge}   (then ${again})`);
  }
  let removed = false;
  let note = '';
  if (untracked.length) note = `  worktree kept for ${untracked.length} untracked file(s) (--allow-untracked):\n${list(untracked).replace(/^/gm, '  ')}\n`;
  else if (live && !f['keep-worktree']) {
    const rm = git(target, ['worktree', 'remove', rec.worktree]);
    removed = rm.status === 0;
    if (!removed) note = `  worktree not removed (${rm.err}); remove it with: git -C ${target} worktree remove ${rec.worktree}\n`;
    else { try { fs.rmdirSync(path.dirname(rec.worktree)); } catch (_) { /* other writers' worktrees live there */ } }
  }
  // setFields cannot delete a key; an absent parallel_writers reads as 1, so 1 restores it.
  const restored = rec.parallel_writers_before === null || rec.parallel_writers_before === undefined ? 1 : rec.parallel_writers_before;
  state.setFields(indexFile(ctx), { parallel_writers: restored });
  save(ctx, { ...rec, status: 'collected', merge: how, commits, head: tip.out, collected_at: new Date().toISOString(), worktree_removed: removed });
  io.stdout.write(`writer collected: ${commits.length} commit(s) from ${rec.branch} (${how}), head ${tip.out.slice(0, 12)}\n  parallel_writers restored to ${restored}\n  worktree ${removed ? 'removed' : 'kept'}: ${rec.worktree} (branch ${rec.branch} kept)\n${note}next steps:\n  1. re-run every check in the main repo — the writer's own runs are not evidence:\n       athena run --covers <ACn> -- <test/typecheck/build command>\n  2. athena status            (AC matrix + ship pre-check)\n  3. athena review prepare    (writer family is ${rec.family}: use a reviewer from a different family and record it with \`athena review accept --family\`)\n`);
  return 0;
}

function status(argv, io) {
  const { flags: f, rest } = flags(argv, { json: 'bool' });
  if (rest.length) throw new UsageError(USAGE);
  const ctx = sprintCtx(io);
  const rec = load(ctx);
  if (f.json) { io.stdout.write(`${JSON.stringify(rec, null, 2)}\n`); return 0; }
  if (!rec) { io.stdout.write(`no external writer recorded for ${ctx.sprint}\n  start one: ${DISPATCH}\n`); return 0; }
  const out = [`writer ${rec.tool} (${rec.family}${rec.model ? `, ${rec.model}` : ''}) [${rec.status}]`,
    `  branch ${rec.branch}  base ${String(rec.base_commit).slice(0, 12)}${rec.head ? `  head ${String(rec.head).slice(0, 12)}` : ''}`,
    `  worktree ${rec.worktree}${fs.existsSync(String(rec.worktree)) ? '' : ' (gone)'}`,
    `  dispatched ${rec.dispatched_at}${rec.collected_at ? `  collected ${rec.collected_at} (${(rec.commits || []).length} commits, ${rec.merge})` : ''}`];
  if (rec.brief_sha256) out.push(`  brief sha256 ${rec.brief_sha256}`);
  if (rec.status === 'dispatched') {
    out.push(`  parallel_writers now ${ctx.parallelWriters} (was ${rec.parallel_writers_before === null ? 'unset' : rec.parallel_writers_before})`,
      '  when the writer has committed: athena writer collect');
  }
  io.stdout.write(`${out.join('\n')}\n`);
  return 0;
}

/** The number is the user's call for a session, so it expires by itself. */
function limit(argv, io) {
  const { flags: f, rest } = flags(argv, { until: 'str' });
  const max = Number(rest[0]);
  const until = f.until || new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
  if (rest.length !== 1 || !Number.isInteger(max) || max < 1 || max > 8 || !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new UsageError(USAGE);
  state.setFields(indexFile(requireCtx(io)), { writer_limit: { max, until } });
  io.stdout.write(`writers at once: ${max} until ${until}, then 4 again\n`);
  return 0;
}

function main(argv, io) {
  const [sub, ...rest] = argv;
  const table = { dispatch, collect, status, limit };
  if (!table[sub]) { io.stderr.write(`${USAGE}\nnext: ${DISPATCH}\n`); return 2; }
  try { return table[sub](rest, io); } catch (error) {
    if (error instanceof Refusal) { io.stderr.write(`athena writer ${sub}: ${error.message}\nnext: ${error.next}\n`); return error.code; }
    if (error instanceof UsageError) {
      const text = error.message === USAGE ? USAGE : `athena writer ${sub}: ${error.message}\n${USAGE}`;
      const next = /athena init/.test(error.message) ? 'athena init' : (sub === 'dispatch' ? DISPATCH : `athena writer ${sub}`);
      io.stderr.write(`${text}\nnext: ${next}\n`);
      return 2;
    }
    throw error;
  }
}

module.exports = { main, checkDispatch };
