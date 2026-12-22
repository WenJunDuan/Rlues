'use strict';
// athena status --check: does the ledger still hold everything it was given, and what is half done?
//   lost     a row of the last days that is gone without an exit (own row, archived row, or a line saying where it went)
//   stuck    in progress > 1 day, paused > 3 days, merged but not released, released but not looked at, unmerged branches
//   stale    unfinished rows whose issues, roadmap item or sprint are already closed
//   unclear  a status outside the fixed words, or an exit without its reason
//   report   leftovers of a writer / review report that no row or issue mentions
const fs = require('fs');
const path = require('path');
const { git } = require('../../lib/context.cjs');
const issues = require('../../lib/issues.cjs');
const archive = require('./archive.cjs');
const state = require('./state.cjs');
const view = require('./ledger-view.cjs');
const { DAY, lineTimes } = require('./retention.cjs');
const { DONE, head, cells, headings } = require('./hot-ledgers.cjs');

const WORDS = ['待做', '进行中', '暂停', '已合入', '已发布', '完成', '作废', '并入'];
const KNOWN = new Set([...WORDS, ...DONE, '待验证', '未做', '部分', 'pending', 'active', 'paused', 'deferred', 'merged', 'released']);
const LOOKBACK_DAYS = 7;
const word = (text) => head(text || '', true);
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; } };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Names a first cell gives its row: 「enterprise-sso / J-14（说明）」→ [enterprise-sso, J-14]. */
const names = (cell) => view.plain(cell).split(/[（(]/)[0].split(/\s*[/、,，]\s*/).map(s => s.trim()).filter(s => s.length > 1);
/** The cell that names the row: the first one, or the second when the first is only an order number. */
const nameCell = (c) => (/^\d+[a-z]?\d*$/i.test(view.plain(c[0])) && names(c[1] || '').length ? c[1] : c[0]);
const mentions = (text, name) => (/^[\x21-\x7e]+$/.test(name) ? new RegExp(`(^|[^\\w-])${esc(name)}(?![\\w-]|\\.\\w)`).test(text) : text.includes(name));

/**
 * What may account for a row: its own first cell in a hot or archived ledger, a line saying where it went,
 * or a line of a handoff / log / issue saying it was finished.
 */
function accounts(ctx) {
  const files = ['SPRINTS.md', 'queue.md', 'archive/ledgers/SPRINTS.md', 'archive/ledgers/queue.md'].map(f => path.join(ctx.aiState, f));
  try { files.push(...fs.readdirSync(path.join(ctx.aiState, 'archive')).filter(f => /^sprints-.*\.md$/.test(f)).map(f => path.join(ctx.aiState, 'archive', f))); } catch (_) { /* none */ }
  const lines = files.flatMap(f => read(f).split('\n'));
  const logs = ['HANDOFF.md', 'issues.md'].map(f => path.join(ctx.aiState, f));
  try { logs.push(...fs.readdirSync(path.join(ctx.aiState, 'archive')).filter(f => /^(handoff|issues|digest)-/.test(f)).map(f => path.join(ctx.aiState, 'archive', f))); } catch (_) { /* none */ }
  const said = logs.flatMap(f => read(f).split('\n')).filter(l => /完成|已合入|合入|已做|作废|关闭|✅|→|并入|closed|done|shipped|dropped/.test(l));
  return { firsts: lines.filter(l => /^\|/.test(l)).map(l => view.plain(nameCell(cells(l)))).join('\n'),
    exits: lines.filter(l => /→|并入|作废|去向|去处|接替/.test(l)).concat(said).join('\n') };
}

/** Rows removed from the ledger (uncommitted, and in commits of the last days) that nothing accounts for. */
function lost(ctx, { uncommittedOnly = false } = {}) {
  const specs = ['SPRINTS.md', 'queue.md'].map(f => archive.stateRel(ctx, f));
  const big = { maxBuffer: 256 << 20 };
  const patch = [git(ctx.mainRoot, ['diff', 'HEAD', '--unified=0', '--', ...specs], big),
    ...(uncommittedOnly ? [] : [git(ctx.mainRoot, ['log', `--since=${LOOKBACK_DAYS}.days`, '-p', '--unified=0', '--format=commit %h', '--', ...specs], big)])].join('\n');
  const seen = new Map();
  let at = '未提交';
  for (const line of patch.split('\n')) {
    const commit = line.match(/^commit ([0-9a-f]+)$/);
    if (commit) { at = commit[1]; continue; }
    if (!/^-\|/.test(line)) continue;
    const c = cells(line.slice(1));
    const status = c.slice(1).map(word).find(w => KNOWN.has(w));
    const own = nameCell(c);
    const key = names(own)[0];
    if (status === undefined || !key || seen.has(key)) continue; // newest removal wins
    seen.set(key, { name: view.short(own), names: names(own), status, text: view.plain(c[c.indexOf(own) + 1] || ''), at });
  }
  const { firsts, exits } = accounts(ctx);
  return [...seen.values()].filter(r => !DONE.has(r.status) && !r.names.some(n => mentions(firsts, n) || mentions(exits, n)));
}

function branches(ctx, text) {
  const out = git(ctx.mainRoot, ['for-each-ref', '--no-merged', 'HEAD', '--format=%(refname:short)%09%(committerdate:unix)', 'refs/heads']) || '';
  return out.split('\n').filter(Boolean).map(l => { const [name, at] = l.split('\t'); return { name, days: Math.floor((Date.now() - at * 1000) / DAY), listed: text.includes(name) }; });
}

/** Half-done work, by kind. Row ages come from the last commit that touched the row. */
function stuck(ctx) {
  const text = view.load(ctx.aiState);
  const rows = view.rows(text).filter(r => !r.done);
  const kind = (re) => rows.filter(r => re.test(r.status));
  const [active, paused] = [kind(view.ACTIVE), kind(/^(暂停|paused|deferred)/i)];
  const times = lineTimes(ctx, path.basename(view.file(ctx.aiState)), [...active, ...paused].map(r => r.line));
  const older = (list, days) => list.map(r => ({ ...r, days: Math.floor((Date.now() - (times.get(r.line) || Date.now())) / DAY) })).filter(r => r.days >= days);
  return { active: older(active, 1), paused: older(paused, 3), merged: kind(/^(已合入|merged)/i), released: kind(/^(已发布|待验证|released)/i), branches: branches(ctx, text) };
}

/** Unfinished rows that look done elsewhere. */
function stale(ctx) {
  const closed = new Set(issues.list(ctx.aiState).filter(r => ['closed', 'dropped'].includes(r.status)).map(r => r.id));
  const open = new Set(issues.list(ctx.aiState).filter(r => !['closed', 'dropped'].includes(r.status)).map(r => r.id));
  try { for (const f of fs.readdirSync(path.join(ctx.aiState, 'archive')).filter(f => /^issues-/.test(f))) for (const m of read(path.join(ctx.aiState, 'archive', f)).matchAll(/^\|\s*([BGUEDQ]-\d+)\s*\|/gm)) if (!open.has(m[1])) closed.add(m[1]); } catch (_) { /* none */ }
  const items = new Map(state.allItems(ctx.aiState).filter(it => ['done', 'completed', 'dropped'].includes(String(it.data.status))).map(it => [it.slug.toLowerCase(), it]));
  const shipped = new Map(archive.archived(ctx, { packed: false }).map(e => [e.slug.replace(/^\d{4}-\d{2}-\d{2}-/, '').toLowerCase(), e]));
  const out = [];
  for (const r of view.rows(view.load(ctx.aiState)).filter(x => !x.done)) {
    const last = r.cells[r.cells.length - 1];
    const ids = [...new Set(last.match(/\b[BGUEDQ]-\d{2,}\b/g) || [])];
    const why = (/^(已合入|已发布|待验证)/.test(r.status) ? [] : names(r.cells[0])).map(n => n.toLowerCase()).flatMap(n => [
      items.has(n) ? `roadmap ${items.get(n).roadmap}/${n} 是 ${items.get(n).data.status}` : '', shipped.has(n) ? `sprint ${shipped.get(n).slug} 已归档` : '']).find(Boolean)
      || (ids.length && ids.every(id => closed.has(id)) ? `指针里的问题都关了：${ids.join('、')}` : '');
    if (why) out.push({ ...r, why });
  }
  return out;
}

/** Status words nobody defined, and paused / exited rows that do not say why. */
function unclear(ctx) {
  const empty = (s) => !s || /^[—–-]*$/.test(view.plain(s));
  return view.rows(view.load(ctx.aiState)).flatMap(r => {
    if (!KNOWN.has(word(r.status))) return [{ ...r, why: `状态「${r.status || '空'}」不在固定词里（${WORDS.join(' / ')}）` }];
    if (/^(完成|作废|并入|暂停)$/.test(word(r.status)) && empty(r.cells[r.cells.length - 1])) return [{ ...r, why: `写了「${word(r.status)}」，最后一格没写${{ 完成: '证据', 作废: '谁定的或依据', 并入: '并到哪', 暂停: '恢复条件' }[word(r.status)]}` }];
    return [];
  });
}

const LEFT = /剩余风险|待验证|未验证|未做|没做|没跑|余项|遗留|下一步|后续|未覆盖|不确定|TODO|remaining|follow[- ]?up|next steps/i;
const NONE = /^(?:无|没有|none|n\/a|—|-)[。.]?$/i;

/** Leftovers in a report: items under a heading (or after a label) that says so, and single lines that say so. */
function leftovers(text) {
  const heads = headings(text);
  const lines = text.split('\n');
  const out = [];
  let label = false;
  lines.forEach((raw, i) => {
    const h = heads.find(x => x.line === i);
    if (h) { label = LEFT.test(h.title); return; }
    const line = raw.trim();
    if (!line) return;
    const own = line.match(/^(?:[-*]\s*)?\*{0,2}([^：:|]{1,20})\*{0,2}\s*[：:]\s*(.*)$/);
    if (own && LEFT.test(own[1])) { label = true; if (own[2] && !NONE.test(own[2])) out.push(own[2]); return; }
    if (own && !/^[-*|\d]/.test(line)) label = false; // another labelled paragraph starts
    if (/^\|?\s*:?-+/.test(line) && /^[|\s:-]+$/.test(line)) return;
    const item = line.replace(/^(?:[-*]|\d+[.)])\s+/, '').replace(/^\||\|$/g, '').trim();
    if ((label || /待验证|未做|没跑/.test(line)) && !NONE.test(item)) out.push(item);
  });
  return [...new Set(out)].filter(s => s.length > 3);
}

/** The longest run of Chinese / word characters two texts share. */
function shared(a, b) {
  const s = view.plain(a).replace(/[^\u4e00-\u9fff\w]+/g, '');
  const t = view.plain(b).replace(/[^\u4e00-\u9fff\w]+/g, '');
  let best = 0;
  for (let i = 0; i + best < s.length; i += 1) while (i + best < s.length && t.includes(s.slice(i, i + best + 1))) best += 1;
  return best;
}

/** Each leftover with the row or issue that already carries it, or null. */
function report(ctx, text) {
  const rows = [...view.rows(view.load(ctx.aiState)).map(r => ({ id: view.short(r.name), text: r.cells.join(' ') })),
    ...issues.list(ctx.aiState).map(r => ({ id: r.id, text: `${r.id} ${r.text}` }))];
  return leftovers(text).map(item => ({ item, row: (rows.find(r => item.includes(r.id) && r.id.length > 2) || rows.find(r => shared(item, r.text) >= 8) || { id: null }).id }));
}

const list = (title, rows, f, max = 12) => (rows.length ? [`${title}（${rows.length}）：`, ...rows.slice(0, max).map(r => `  ${f(r)}`), ...(rows.length > max ? [`  … 另有 ${rows.length - max} 行`] : [])] : []);

/** One line for the session start; '' when nothing needs attention. */
function summary(ctx) {
  const s = stuck(ctx);
  const parts = [['刀单丢了', lost(ctx).length], ['进行中超过 1 天', s.active.length], ['暂停超过 3 天', s.paused.length], ['合入未发布', s.merged.length],
    ['发布未验证', s.released.length], ['分支未合', s.branches.length], ['可能早做完', stale(ctx).length]].filter(([, n]) => n);
  return parts.length ? `half done: ${parts.map(([k, n]) => `${k} ${n}`).join('，')} → athena status --check` : '';
}

/** The full check. Returns {text, code}: 1 when a row was lost or a report item has no row. */
function check(ctx, file) {
  if (file) {
    const found = report(ctx, fs.readFileSync(file, 'utf8'));
    const missing = found.filter(f => !f.row);
    return { code: missing.length ? 1 : 0, text: [`余项 ${found.length} 条，没进刀单 ${missing.length} 条`, ...found.map(f => `  ${f.row ? `[${f.row}]` : '[没登记]'} ${[...f.item].slice(0, 120).join('')}`)].join('\n') };
  }
  const gone = lost(ctx);
  const s = stuck(ctx);
  const named = (r) => `${view.short(r.name)}  ${[...r.text].slice(0, 50).join('')}`;
  const out = [
    ...list(`近 ${LOOKBACK_DAYS} 天从刀单消失、没写去向的行，补回来或写明去向`, gone, r => `${r.name} [${r.status}] ${[...r.text].slice(0, 80).join('')}  （${r.at}）`, 200),
    ...list('进行中超过 1 天没动', s.active, r => `${r.days} 天  ${named(r)}`),
    ...list('暂停超过 3 天', s.paused, r => `${r.days} 天  ${named(r)}`),
    ...list('合入了还没发布', s.merged, named),
    ...list('发布了还没在真环境看过', s.released, named),
    ...list('分支还没合入', s.branches, b => `${b.name}  ${b.days} 天前${b.listed ? '' : '  刀单里没提到'}`),
    ...list('可能早就做完，核对后销账', stale(ctx), r => `${view.short(r.name)} [${r.status}]  ${r.why}`),
    ...list('写法不清', unclear(ctx), r => `${view.short(r.name)}  ${r.why}`),
  ];
  return { code: gone.length ? 1 : 0, text: out.length ? out.join('\n') : '刀单完整，没有做了一半的' };
}

module.exports = { lost, stuck, stale, unclear, leftovers, report, summary, check };
