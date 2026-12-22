'use strict';
// H4 red-zone writer isolation (design §5.3): on Refactor/System, or with parallel_writers ≥ 2,
// a writer sub-agent must run isolated (CC isolation: worktree; any platform: a task that
// names a registered non-main worktree as `worktree: /abs/path`). A task with a line
// `readonly: true` declares it writes nothing in this repository (G-048).
const path = require('path');
const { git, inside } = require('../lib/context.cjs');
const exemptions = require('../lib/exemptions.cjs');
const hints = require('../lib/hints.cjs');

const RED = new Set(['Refactor', 'System']);
const DECLARATION = /\bworktree\s*[:=]\s*['"]?(\/[^\s'"]+)/i;
const READ_ONLY_MARKER = /^[ \t]*readonly[ \t]*[:=][ \t]*true[ \t]*$/im;
const READ_ONLY_TYPES = new Set(['explore', 'explorer', 'plan', 'architect', 'reviewer', 'claude-code-guide', 'statusline-setup', 'web-fetch']);
const REUSES_IMPL_WORKTREE = new Set(['polish-worker', 'polish_worker']);
const WRITER_LIMIT = 4; // default; `athena writer limit <n>` changes it for a while (_index writer_limit)

/** Writers allowed at once: the limit set for these days, or the default. */
function writerLimit(ctx) {
  const set = ctx?.index?.writer_limit;
  return set && Number.isInteger(Number(set.max)) && String(set.until) >= new Date().toISOString().slice(0, 10) ? Number(set.max) : WRITER_LIMIT;
}

function writerError(model, running, limit = WRITER_LIMIT) {
  if (model !== undefined && !/^(?:gpt-6\.2-sol|gpt-6\.3-astra|grok-[a-zA-Z0-9][\w.-]*)$/.test(model)) {
    return 'writer --model 只允许 gpt-6.2-sol、gpt-6.3-astra 或 grok-*';
  }
  if (running >= limit) return `写者并发上限 ${limit}，先收回在途写者；用户同意多开时 athena writer limit <n>`;
  return null;
}

/** Registered worktrees other than the main one. */
function linkedWorktrees(cwd) {
  const out = git(cwd, ['worktree', 'list', '--porcelain']) || '';
  return [...out.matchAll(/^worktree (.+)$/gm)].map(m => path.resolve(m[1])).slice(1);
}

/** A linked worktree of any repository: its git dir differs from the common dir (cross-repo writers, G-027). */
function isLinkedWorktree(dir) {
  const out = git(dir, ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']);
  if (!out) return false;
  const [gitDir, commonDir] = out.split('\n');
  return Boolean(gitDir && commonDir) && path.resolve(gitDir) !== path.resolve(commonDir);
}

function declaredIsolation(task, cwd) {
  const m = String(task || '').match(DECLARATION);
  if (!m) return false;
  const declared = path.resolve(m[1].replace(/^~(?=\/)/, process.env.HOME || '~'));
  return linkedWorktrees(cwd).some(root => inside(declared, root)) || isLinkedWorktree(declared);
}

/** writer: true | false. A definition (ev.agent.def) decides; without one only known read-only built-ins are exempt. */
function isWriter(agent) {
  const def = agent.def;
  if (!def) return !READ_ONLY_TYPES.has(String(agent.type || '').toLowerCase()); // built-ins: only known read-only names are exempt
  if (def.sandbox) return def.sandbox !== 'read-only';
  if (def.permissionMode === 'plan') return false;
  if (def.tools !== undefined && def.tools !== '') return /\b(write|edit|multiedit|notebookedit|apply_patch)\b/i.test(String(def.tools));
  return true; // no tools list = inherits every tool
}

function check(ev, ctx) {
  if (!ctx || !ev.agent) return { verdict: null };
  const red = RED.has(ctx.path) || Boolean(ctx.invalid);
  const parallel = ctx.parallelWriters >= 2;
  if (!red && !parallel) return { verdict: null };
  const agent = ev.agent;
  if (REUSES_IMPL_WORKTREE.has(agent.type)) return { verdict: null };
  if (!isWriter(agent)) return { verdict: null };
  const writeSet = Array.isArray(agent.write_set) ? agent.write_set : null;
  if (writeSet && writeSet.length) {
    const abs = writeSet.map(p => path.resolve(ev.cwd, p));
    const safe = abs.every(p => inside(p, path.join(ctx.mainRoot, '.ai_state')) || ![ctx.root, ctx.mainRoot].some(r => inside(p, r)));
    if (safe) return { verdict: null };
  } else if (READ_ONLY_MARKER.test(String(agent.task || ''))) return { verdict: null }; // a declared repo write_set overrides the marker
  if (agent.isolation === 'worktree' || (agent.def && agent.def.isolation === 'worktree')) return { verdict: null };
  if (declaredIsolation(agent.task, ev.cwd)) return { verdict: null };
  if (['h4_worktree', 'harness_target_outside_repo'].some(key => exemptions.active(ctx, key))) return { verdict: null };
  // One writer on a red path overwrites nobody; a second one, or declared parallel writers, can.
  if (!parallel && !ctx.invalid && hints.first(ctx, ev.hint_id ?? ev.session_id, 'H4-writer')) {
    return { verdict: null, warn: `H4：${ctx.path} 的写者没有隔离检出。这一个放行；再派第二个要传 isolation: "worktree"（其他平台写 worktree: /abs/path），否则会互相覆盖` };
  }
  const why = ctx.invalid ? `state unknown (${ctx.invalid})` : (RED.has(ctx.path) ? `path=${ctx.path}` : `parallel_writers=${ctx.parallelWriters}`);
  return {
    verdict: {
      rule: 'H4',
      reason: `H4 isolation: ${why}; writer sub-agent "${agent.type || 'unknown'}" is not isolated. CC: pass isolation: "worktree"; CX/Pi: create a worktree and put \`worktree: /abs/path\` in the task. Writes nothing in this repo (read-only survey, /tmp only): put a line \`readonly: true\` in the task. Outside-repo harness work: exemption h4_worktree {key, until, reason}.`,
    },
  };
}

module.exports = { check, writerError, writerLimit, READ_ONLY_TYPES, isWriter, declaredIsolation, isLinkedWorktree, linkedWorktrees };
