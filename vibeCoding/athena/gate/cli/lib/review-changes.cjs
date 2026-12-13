'use strict';
// Review packet Changes (design §6): base → current tree, without commits another sprint made while
// this one was paused and that are not attributed to it (G-006/G-021/G-024/G-033/G-050).
const fs = require('fs');
const path = require('path');
const attribution = require('../../lib/attribution.cjs');
const { git } = require('../../lib/context.cjs');
const { pathspec } = require('../../lib/tree-sha.cjs');

// The current tree omits .ai_state and review_ignore; diff the base through the same pathspec
// or every tracked .ai_state file reads as deleted (G-003).
function changed(ctx, base, tree, ignore) {
  if (!base) return { stat: '(design.md has no base_commit)', names: [] };
  const baseTree = git(ctx.root, ['rev-parse', `${base}^{tree}`]);
  if (!baseTree) return { stat: `(base_commit ${base} not found)`, names: [] };
  const spec = ['--', ...pathspec(ignore)];
  return {
    stat: git(ctx.root, ['diff-tree', '-r', '--stat=120', baseTree, tree, ...spec]) || '(no changes)',
    names: (git(ctx.root, ['diff-tree', '-r', '--name-status', baseTree, tree, ...spec]) || '').split('\n').filter(Boolean),
  };
}

const undated = slug => slug.replace(/^\d{4}-\d{2}-\d{2}-/, '');

/** `text` names this sprint: its slug, or the slug without its date prefix, as a whole token. */
const names = (ctx, text) => [ctx.sprint, undated(ctx.sprint)].some(key => attribution.token(text, key));

function revList(root, ...args) {
  return (git(root, ['rev-list', ...args]) || '').split('\n').filter(Boolean);
}

/** A plain commit is this sprint's when its message names it or it touches only its state dir. */
function ownCommit(ctx, commit) {
  if (names(ctx, git(ctx.root, ['log', '-1', '--format=%B', commit]) || '')) return true;
  const files = (git(ctx.root, ['diff-tree', '--no-commit-id', '--name-only', '-r', commit]) || '').split('\n').filter(Boolean);
  const dirs = new Set(files.map(f => (f.match(/^\.ai_state\/sprints\/([^/]+)\//) || [])[1]));
  return dirs.size === 1 && dirs.has(ctx.sprint);
}

/** A merge is this sprint's by its or its side's messages, its branch (mapped or dispatched), or a ref at the merged tip. */
function ownMerge(ctx, commit, parents, dispatches) {
  const message = git(ctx.root, ['log', '-1', '--format=%B', commit]) || '';
  if (names(ctx, `${message}\n${git(ctx.root, ['log', '--format=%B', ...sideRange(parents)]) || ''}`)) return true;
  const branch = (message.match(/^Merge (?:remote-tracking )?branch '([^']+)'/) || [])[1];
  if (branch && attribution.sprintForWorktree(ctx, '', branch) === ctx.sprint) return true;
  const merged = parents.slice(1);
  if (dispatches.some(rec => branch ? rec.branch === branch : merged.includes(rec.head))) return true;
  // An edited merge subject may omit the branch name. A ref at the merged tip can keep its work.
  return !branch && merged.some(parent => {
    const refs = git(ctx.root, ['for-each-ref', `--points-at=${parent}`, '--format=%(refname:lstrip=2)', 'refs/heads', 'refs/remotes']) || '';
    return names(ctx, refs) || dispatches.some(rec => refs.split('\n').includes(rec.branch));
  });
}

function pausedCommits(ctx, base, log) {
  const candidates = new Set();
  let keep = null;
  let paused = null;
  for (const line of log.split('\n')) {
    const m = line.match(/ (paused|resumed) at .*?\(head ([0-9a-f]{40,64})\)/);
    if (!m) continue;
    if (m[1] === 'paused') {
      paused = m[2];
      // A later pause can be recorded on a different branch with an older head.
      keep ??= new Set(revList(ctx.root, `${base}..${paused}`));
    } else if (paused) {
      for (const commit of revList(ctx.root, `${paused}..${m[2]}`)) if (!keep.has(commit)) candidates.add(commit);
      paused = null;
    }
  }
  return { keep, candidates };
}

// The first parent already contains mainline changes brought into a writer branch by an earlier sync.
const sideRange = ([first, ...side]) => [...side, `^${first}`];

/** Own merges in range (and their side commits) join `keep`. */
function keepOwnMerges(ctx, range, keep) {
  const dispatches = attribution.writerDispatches(ctx);
  for (const row of revList(ctx.root, '--first-parent', '--merges', '--parents', range)) {
    const [commit, ...parents] = row.split(' ');
    if (ownMerge(ctx, commit, parents, dispatches)) for (const sha of [commit, ...revList(ctx.root, ...sideRange(parents))]) keep.add(sha);
  }
}

// G-050: while paused, a commit is this sprint's only when attributed to it (message, merged branch,
// writer dispatch, own state dir); the rest is listed under Excluded commits. Legacy logs without
// HEAD boundaries retain the inclusive diff.
function excludedCommits(ctx, base) {
  if (!base) return [];
  let log;
  try { log = fs.readFileSync(path.join(ctx.sprintDir, 'log.md'), 'utf8'); } catch (_) { return []; }
  const { keep, candidates } = pausedCommits(ctx, base, log);
  if (!candidates.size) return [];
  const headRange = `${base}..HEAD`;
  const reachable = new Set(revList(ctx.root, headRange));
  keepOwnMerges(ctx, headRange, keep);
  return [...candidates].filter(commit => !keep.has(commit) && reachable.has(commit) && !ownCommit(ctx, commit));
}

function commitDiffs(root, base, omit, spec) {
  const covered = new Set(omit);
  const pairs = [];
  for (const row of revList(root, '--topo-order', '--parents', `${base}..HEAD`)) {
    const [commit, ...parents] = row.split(' ');
    if (covered.has(commit)) continue;
    let paths = spec;
    if (parents.length > 1) {
      const side = revList(root, ...sideRange(parents));
      if (side.some(sha => omit.has(sha))) {
        // Review the kept side commits separately, plus paths changed relative to every parent.
        const names = (git(root, ['diff-tree', '-r', '-c', '--name-only', '-z', commit, ...spec]) || '').split('\0').slice(1, -1);
        if (!names.length) continue;
        paths = ['--', ...names.map(name => `:(top,literal)${name}`)];
      } else {
        for (const sha of side) covered.add(sha);
      }
    }
    pairs.push([`${commit}^`, commit, paths]);
  }
  return pairs.reverse();
}

function sprintChanges(ctx, base, tree, ignore, excluded) {
  if (!excluded.length) return changed(ctx, base, tree, ignore);
  const spec = ['--', ...pathspec(ignore)];
  const stats = [], names = new Set();
  // Per-commit patches retain this sprint's edits even when another slice touched the same file.
  const pairs = commitDiffs(ctx.root, base, new Set(excluded), spec);
  pairs.push(['HEAD', tree, spec]); // staged, unstaged and untracked source are still reviewed
  for (const [from, to, paths] of pairs) {
    const stat = git(ctx.root, ['diff-tree', '-r', '--stat=120', from, to, ...paths]);
    if (stat) stats.push(`${from} → ${to}\n${stat}`);
    for (const name of (git(ctx.root, ['diff-tree', '-r', '--name-status', from, to, ...paths]) || '').split('\n')) if (name) names.add(name);
  }
  return { stat: stats.join('\n') || '(no changes)', names: [...names] };
}

module.exports = { excludedCommits, sprintChanges };
