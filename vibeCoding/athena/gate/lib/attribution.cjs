'use strict';
// Which sprint owns a command or a write (quantum-links G-008/G-009/G-010/G-012/G-013): work is
// attributed by the worktree it happens in, never by "whichever sprint the main checkout has active".
//
//   target dir (cli/lib/run-target.cjs) = the command's cwd, moved by a leading `cd X &&|;` and by the validation's own
//                  directory option (--prefix / -C / --dir / --cwd / --manifest-path); a write's file.
//   main checkout (or no git)  → the sprint active in _index (unchanged).
//   linked worktree W          → the hot sprint (.ai_state/sprints/<slug>/, active or paused) that names W:
//     1. design.md frontmatter `worktree:` (absolute, or relative to the main checkout) is W,
//        or `branch:` is W's branch;
//     2. sprints/<slug>/external-writer.json (athena writer dispatch) has worktree W or branch W's branch;
//     3. W's branch or W's directory name contains <slug> — or <slug> without its YYYY-MM-DD- prefix —
//        as a whole token (bounded by start/end or a non [A-Za-z0-9] character).
//     Rules are tried in order; within a rule several sprints → the longest key, a tie → none.
//   no match → a worktree nested inside the main checkout keeps the active sprint; any other
//   (sibling) worktree → null: evidence is not recorded (never charged to the active sprint).
//   another repository (G-015/G-016/G-025): a target without a ledger, or whose ledger belongs to
//   another main checkout, is the caller's check — owned by the caller's cwd under the rules above
//   and bound to the target repository's tree (target_repo/target_head/target_tree); never charged
//   to the target repository's sprint.
const fs = require('fs');
const path = require('path');
const context = require('./context.cjs');
const { treeSha } = require('./tree-sha.cjs');
const frontmatter = require('./frontmatter.cjs');

function realpath(p) { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } }

function readFm(file) {
  try { return frontmatter.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return {}; }
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
}

const str = (v) => (v === undefined || v === null ? '' : String(v).trim());
const token = (hay, key) => {
  if (!key) return false;
  const at = (i) => i < 0 || i >= hay.length || !/[A-Za-z0-9]/.test(hay[i]);
  for (let i = hay.indexOf(key); i >= 0; i = hay.indexOf(key, i + 1)) if (at(i - 1) && at(i + key.length)) return true;
  return false;
};

/** Hot sprint slugs of ctx (sprints/<slug>/design.md present). */
function hotSprints(ctx) {
  let names = [];
  try { names = fs.readdirSync(path.join(ctx.aiState, 'sprints')); } catch (_) { return []; }
  return names.filter(n => context.SAFE_SLUG.test(n) && fs.existsSync(path.join(ctx.aiState, 'sprints', n, 'design.md'))).sort();
}

/** External writer dispatches for the current sprint, oldest first. */
function writerDispatches(ctx) {
  const rec = readJson(path.join(ctx.sprintDir, 'external-writer.json'));
  return rec ? [...(rec.previous || []), rec] : [];
}

/** Pick one of [{slug, key}]: the longest key; a tie → null. */
function pick(hits) {
  if (!hits.length) return null;
  const best = Math.max(...hits.map(h => h.key.length));
  const top = [...new Set(hits.filter(h => h.key.length === best).map(h => h.slug))];
  return top.length === 1 ? top[0] : null;
}

/** Sprint slug that names worktree root `wt` (branch `branch`), or null. */
function sprintForWorktree(ctx, wt, branch) {
  const slugs = hotSprints(ctx);
  const same = (raw) => raw && realpath(path.resolve(ctx.mainRoot, raw)) === wt;
  const explicit = [];
  const writer = [];
  const named = [];
  const dirName = path.basename(wt);
  for (const slug of slugs) {
    const dir = path.join(ctx.aiState, 'sprints', slug);
    const fm = readFm(path.join(dir, 'design.md'));
    if (same(str(fm.worktree)) || (branch && str(fm.branch) === branch)) explicit.push({ slug, key: slug });
    const rec = readJson(path.join(dir, 'external-writer.json'));
    if (rec && (same(str(rec.worktree)) || (branch && str(rec.branch) === branch))) writer.push({ slug, key: slug });
    for (const key of new Set([slug, slug.replace(/^\d{4}-\d{2}-\d{2}-/, '')])) {
      if (token(branch, key) || token(dirName, key)) named.push({ slug, key });
    }
  }
  return pick(explicit) || pick(writer) || pick(named);
}

/** The context of sprint `slug` (active or paused) for work rooted at `root`. */
function sprintCtx(ctx, slug, root = ctx.root) {
  if (slug === ctx.sprint) return { ...ctx, root, tree: undefined };
  const fm = readFm(path.join(ctx.aiState, 'sprints', slug, 'design.md'));
  const stage = context.STAGES.has(str(fm.paused_stage)) ? str(fm.paused_stage) : 'impl';
  return {
    ...ctx, root, tree: undefined, sprint: slug, rawSprint: slug, sprintDir: path.join(ctx.aiState, 'sprints', slug),
    stage, path: str(fm.path), invalid: null,
  };
}

/** Linked worktree root containing `abs` (longest match; the main checkout excluded), or null. */
function linkedWorktree(ctx, abs) {
  const main = realpath(ctx.mainRoot);
  const roots = context.worktrees(ctx.mainRoot).filter(r => r !== main && context.inside(abs, r));
  return roots.sort((a, b) => b.length - a.length)[0] || null;
}

/**
 * Owner of work in `dir` for project ctx (loaded from dir): {ctx, worktree, branch, why}.
 * ctx null = not attributable (reason in why).
 */
function owner(ctx, dir) {
  if (!ctx) return { ctx: null, why: 'no .ai_state' };
  const wt = linkedWorktree(ctx, dir);
  if (!wt) return { ctx: ctx.sprint ? ctx : null, worktree: null, why: ctx.sprint ? 'main checkout' : 'no active sprint' };
  const branch = context.git(wt, ['symbolic-ref', '--short', '-q', 'HEAD']) || '';
  const slug = sprintForWorktree(ctx, wt, branch);
  // A worktree nested inside the main checkout (Claude Code `isolation: worktree` agents under
  // .claude/worktrees/) is still in the main tree: unmapped, it keeps the active sprint.
  if (!slug && ctx.sprint && context.inside(wt, ctx.mainRoot)) return { ctx: { ...ctx, root: wt, tree: undefined }, worktree: wt, branch, why: 'nested worktree' };
  if (!slug) {
    return { ctx: null, worktree: wt, branch, why: `worktree ${wt}${branch ? ` (branch ${branch})` : ''} maps to no sprint — set \`worktree:\` or \`branch:\` in that sprint's design.md frontmatter, or name the branch after the sprint slug` };
  }
  return { ctx: sprintCtx(ctx, slug, wt), worktree: wt, branch, why: `worktree ${wt} → ${slug}` };
}

/** Toplevel of dir (realpath), or null outside git. */
function toplevel(dir) {
  const top = context.git(dir, ['rev-parse', '--show-toplevel']);
  return top ? realpath(top) : null;
}

/** Hash the whole target repository, even when the command runs in a subdirectory. */
function targetTree(dir) {
  const root = toplevel(dir);
  return root ? treeSha(root) : null;
}

module.exports = { realpath, toplevel, targetTree, owner, sprintForWorktree, sprintCtx, linkedWorktree, hotSprints, token, writerDispatches };
