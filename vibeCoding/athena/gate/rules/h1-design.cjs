'use strict';
// H1 design-first (design §5.3): an implementation write (inside the repository, outside
// .ai_state/) while a routed sprint is in plan/design/impl needs a design.md carrying at
// least one non-placeholder acceptance line.
const fs = require('fs');
const path = require('path');
const { inside, worktrees, git, PATHS } = require('../lib/context.cjs');
const attribution = require('../lib/attribution.cjs');

const DESIGN_PATHS = new Set(['Bugfix', 'Quick', 'Feature', 'Refactor', 'System']);
const STAGES = new Set(['plan', 'design', 'impl']);
const PLACEHOLDER_PREFIXES = ['todo', 'tbd', 'fixme', 'wip', 'placeholder', '待定', '待补', '占位', '暂定', '...', '…'];
const PLACEHOLDER_PHRASES = ['works correctly', 'works as expected', '功能正常', '正常工作', 'n/a'];
const AC_ID = /^AC[1-9]\d*$/;
const LINE = /^\s*[-*]\s+(?:\[[ xX]\]\s+)?\**(AC\d+)\**\s*[:：]\s*(.*)$/;
const CANDIDATE = /^\s*(?:[-*|]\s*)?(?:\[[ xX]\]\s+)?\**AC(?:[-_\s]*\d|n?\s*[:：])/i;
const LEGAL = '合法形态：行首 `- AC1: <可观测结果>`（或 `* AC1:`、`- [ ] AC1:`、表格行 `| AC1 | <结果> |`）；围栏内示例、TODO/待定/「功能正常」类占位不算';

function placeholder(text) {
  const t = String(text).trim().toLowerCase().replace(/[.。!！;；,，]+$/, '').trim();
  if (!t) return true;
  return PLACEHOLDER_PREFIXES.some(p => t.startsWith(p)) || PLACEHOLDER_PHRASES.some(p => t === p || t.includes(p));
}

/** Acceptance criteria of a design: [{id, text}] outside code fences. */
function criteria(text, strict = false) {
  const out = [];
  const seen = new Set();
  let fence = false;
  for (const [i, raw] of String(text || '').split(/\r?\n/).entries()) {
    if (/^\s{0,3}(```|~~~)/.test(raw)) { fence = !fence; continue; }
    if (fence) continue;
    const m = raw.match(LINE);
    const cells = raw.trim().startsWith('|') ? raw.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim().replace(/^[*`]+|[*`]+$/g, '')) : [];
    const id = m ? m[1] : cells[0];
    const body = m ? m[2].trim() : cells[1];
    if (!AC_ID.test(id) || placeholder(body || '')) {
      if (strict && (m || CANDIDATE.test(raw) || CANDIDATE.test(id))) throw new Error('design.md:' + (i + 1) + ' AC 格式错误。' + LEGAL);
      continue;
    }
    if (strict && seen.has(id)) throw new Error('design.md:' + (i + 1) + ' 重复 ' + id);
    if (strict && (!behaviour(body) || /^测试通过[。.]?$/.test(body))) throw new Error(id + ' 请写可观测行为，命令放在「验证:」后');
    seen.add(id);
    out.push({ id, text: m ? body : cells.slice(1).join(' | ') });
  }
  return out;
}

function validateCriteria(text, covers = []) {
  const acs = criteria(text, true);
  if (!acs.length) throw new Error('design.md 缺少 AC。' + LEGAL);
  const ids = new Set(acs.map(ac => ac.id));
  for (const id of covers) if (!ids.has(id)) throw new Error('--covers ' + id + ' 未在 design.md 声明');
  return acs;
}

/**
 * Write targets that count as implementation: inside a project root, not under the .ai_state of
 * any root. Roots = this worktree, the main checkout and — only when a target is still a
 * candidate — every worktree git has registered: `<main>/.claude/worktrees/w/.ai_state` is state,
 * not source (G-018). A directory merely named .ai_state elsewhere stays implementation.
 */
function implementationTargets(ev, ctx) {
  const roots = [...new Set([ctx.root, ctx.mainRoot].filter(Boolean))];
  if (!ev.paths || !ev.paths.length) return null; // unknown target → treat as implementation
  const state = (list) => (file) => list.some(root => inside(file, path.join(root, '.ai_state')));
  const targets = ev.paths.filter(file => roots.some(root => inside(file, root)) && !state(roots)(file));
  if (!targets.length) return targets;
  const registered = state(worktrees(ctx.mainRoot));
  return targets.filter(file => !registered(file));
}

/**
 * G-010: a write inside a linked worktree that maps to a sprint (lib/attribution.cjs) is judged by
 * that sprint's design, active or paused; other writes by the main checkout's active sprint.
 */
function check(ev, ctx, { mappedOnly = false } = {}) {
  if (mappedOnly && (!ctx || ctx.invalid || !ev.paths || !ev.paths.length)) return null;
  if (!ctx || ctx.invalid || !ev.paths || !ev.paths.length) return checkOne(ev, ctx);
  const groups = new Map();
  for (const file of ev.paths) {
    const wt = attribution.linkedWorktree(ctx, file);
    let key = '';
    if (wt) {
      const branch = git(wt, ['symbolic-ref', '--short', '-q', 'HEAD']) || '';
      const slug = attribution.sprintForWorktree(ctx, wt, branch);
      if (slug) key = JSON.stringify([slug, wt]);
    }
    groups.set(key, [...(groups.get(key) || []), file]);
  }
  for (const [key, paths] of groups) {
    if (!key && mappedOnly) continue; // idle: unmapped paths stay free
    const sub = { ...ev, paths };
    const verdict = key ? checkOne(sub, attribution.sprintCtx(ctx, ...JSON.parse(key))) : checkOne(sub, ctx);
    if (verdict) return verdict;
  }
  return null;
}

function checkOne(ev, ctx) {
  if (!ctx || (!ctx.invalid && !STAGES.has(ctx.stage))) return null;
  const targets = implementationTargets(ev, ctx);
  if (targets && !targets.length) return null;
  if (ctx.invalid) return { rule: 'H1', reason: `H1 design-first: project state unknown (${ctx.invalid}); fix .ai_state/_index.md (writes there are allowed)` };
  if (!PATHS.has(ctx.path)) return { rule: 'H1', reason: `H1 design-first: _index path "${ctx.path}" is not a known path while stage=${ctx.stage}` };
  if (!DESIGN_PATHS.has(ctx.path)) return null; // Hotfix
  if (!ctx.sprintDir) return { rule: 'H1', reason: `H1 design-first: stage=${ctx.stage} but no valid sprint slug in _index ("${ctx.rawSprint}")` };
  const design = path.join(ctx.sprintDir, 'design.md');
  let text;
  try { text = fs.readFileSync(design, 'utf8'); } catch (_) {
    return { rule: 'H1', reason: `H1 design-first: ${path.relative(ctx.mainRoot, design)} missing; write the design (with - ACn: lines) before implementation` };
  }
  if (!criteria(text).length) {
    return { rule: 'H1', reason: `H1 design-first: ${path.relative(ctx.mainRoot, design)} has no acceptance line. ${LEGAL}` };
  }
  return null;
}

const VERIFY = /(?:验证|verify)\s*[:：]\s*(.*)$/i;
const COMMAND = /^(?:athena|npm|npx|bun|bunx|pnpm|yarn|node|deno|python3?|pytest|uvx?|go|cargo|make|bash|sh)\s/;
const behaviour = (text) => { const t = text.replace(VERIFY, '').replace(/`[^`]*`/g, '').trim(); return /\p{L}/u.test(t) && !COMMAND.test(t); };
const verifyCommand = (text) => String((text.match(VERIFY) || [])[1] ?? (behaviour(text) ? '' : text))
  .replace(/`/g, '').replace(/^athena run\s+(?:--covers\s+\S+\s+)?--\s+/, '').replace(/\s+/g, ' ').trim();

/** Advisory AC shape (K2): an AC that is only a command, or two ACs sharing one verification command. */
function shapeWarnings(ctx) {
  if (!ctx || ctx.invalid || !STAGES.has(ctx.stage) || !DESIGN_PATHS.has(ctx.path) || !ctx.sprintDir) return [];
  let acs;
  try { acs = criteria(fs.readFileSync(path.join(ctx.sprintDir, 'design.md'), 'utf8')); } catch (_) { return []; }
  const out = acs.filter(ac => !behaviour(ac.text)).map(ac => `${ac.id} is only a command; write the behaviour it proves: \`- ${ac.id}: <input/action> → <observable result>. 验证: <command>\``);
  const byCommand = new Map();
  for (const ac of acs) { const c = verifyCommand(ac.text); if (c) byCommand.set(c, [...(byCommand.get(c) || []), ac.id]); }
  for (const [c, ids] of byCommand) if (ids.length > 1) out.push(`${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]} share the same verification command (${c}); give each AC a check of its own behaviour`);
  return out.map(message => ({ rule: 'H1', message }));
}

module.exports = { check, criteria, validateCriteria, AC_ID, placeholder, implementationTargets, shapeWarnings, LEGAL };
