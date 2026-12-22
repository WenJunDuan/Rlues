'use strict';
// Install plan for `athena install` (design §11.1): which dist file lands where, how config files
// merge, which 9.9.9 files retire. Pure: reads the dist and the target home, writes nothing.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const LEGACY = require('./legacy-999.cjs');

const REQUIRED_CORE = ['hook.cjs', 'core.cjs', 'cli.cjs', 'lib/context.cjs', 'lib/shell-lex.cjs', 'lib/shell-words.cjs',
  'lib/tree-sha.cjs', 'lib/evidence.cjs', 'lib/refs.cjs', 'platform/cc.cjs', 'platform/cx.cjs', 'platform/pi.cjs', 'templates/_index.md'];
const DIST_DIR = { core: 'athena', cc: 'claude', cx: 'codex', pi: 'pi' };
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const MANAGED_HOOK = /(?:~|\$HOME|\/)\.athena\/current\/hook\.cjs/;
const LEGACY_HOOK_NAMES = new Set(LEGACY.filter(p => /^\.(claude|codex)\/hooks\//.test(p)).map(p => path.basename(p)));

class InstallError extends Error {}

/** The dist root holding athena/<ver>/manifest.json (running from source or from an installed dist). */
function distRoot(explicit) {
  const candidates = explicit ? [path.resolve(explicit)]
    : [path.resolve(__dirname, '../../../..'), path.resolve(__dirname, '../../../../dist')];
  for (const root of candidates) {
    let versions = [];
    try { versions = fs.readdirSync(path.join(root, 'athena')).filter(v => fs.existsSync(path.join(root, 'athena', v, 'manifest.json'))); } catch (_) { continue; }
    if (versions.length === 1) return { root, release: versions[0] };
    if (versions.length > 1) throw new InstallError(`several releases under ${root}/athena; pass --dist <root> with one`);
  }
  throw new InstallError('no built dist found (node vibeCoding/athena/build.mjs, or pass --dist <dist root>)');
}

/** Files of one dist tree, verified against its manifest (AC4: a missing or altered asset fails the install). */
function readTree(dist, kind) {
  const dir = path.join(dist.root, DIST_DIR[kind], dist.release);
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); }
  catch (error) { throw new InstallError(`${DIST_DIR[kind]}/${dist.release}/manifest.json unreadable: ${error.message}`); }
  const files = [];
  for (const entry of manifest.files) {
    if (typeof entry.path !== 'string' || path.isAbsolute(entry.path) || entry.path.split('/').includes('..')) {
      throw new InstallError(`manifest path rejected: ${entry.path}`);
    }
    const abs = path.join(dir, entry.path);
    if (!fs.existsSync(abs)) throw new InstallError(`dist asset missing: ${DIST_DIR[kind]}/${dist.release}/${entry.path}`);
    const content = fs.readFileSync(abs);
    if (sha(content) !== entry.sha256) throw new InstallError(`dist asset altered: ${DIST_DIR[kind]}/${dist.release}/${entry.path}`);
    files.push({ rel: entry.path, content, mode: parseInt(entry.mode, 8) });
  }
  return { version: manifest.version, files };
}

/** Hook groups with Athena entries (10.1 core or 9.9.9 hook files) removed, empty groups dropped. */
function userHooks(hooks) {
  const out = {};
  for (const [event, groups] of Object.entries(hooks || {})) {
    const kept = [];
    for (const group of Array.isArray(groups) ? groups : []) {
      const entries = (group.hooks || []).filter(h => {
        const cmd = String(h.command || '');
        // 9.9.9 entries are recognised only inside ~/.claude/hooks or ~/.codex/hooks (review S6 P2)
        return !MANAGED_HOOK.test(cmd) && ![...LEGACY_HOOK_NAMES].some(name => new RegExp(`(?:~|\\$HOME|/)\\.(?:claude|codex)/hooks/${name.replace(/\./g, '\\.')}\\b`).test(cmd));
      });
      if (entries.length) kept.push({ ...group, hooks: entries });
    }
    if (kept.length) out[event] = kept;
  }
  return out;
}

/** User hooks first, then Athena's groups (replacing every earlier Athena entry). */
function mergeHooks(current, proposed) {
  const merged = userHooks(current);
  for (const [event, groups] of Object.entries(proposed || {})) merged[event] = [...(merged[event] || []), ...groups];
  return merged;
}

function parseJson(text, label) {
  try { return JSON.parse(text); } catch (error) { throw new InstallError(`${label} is not valid JSON (${error.message}); fix or move it, then install again`); }
}

function mergeSettings(currentText, proposedText, version) {
  const current = currentText ? parseJson(currentText, '~/.claude/settings.json') : {};
  if (!current || typeof current !== 'object' || Array.isArray(current)) throw new InstallError('~/.claude/settings.json is not a JSON object');
  const proposed = JSON.parse(proposedText);
  const out = { ...current };
  for (const [key, value] of Object.entries(proposed)) if (!(key in out) && key !== 'hooks') out[key] = value;
  // Package env fills gaps only; every key the user already set wins (the version is always Athena's).
  out.env = { ...(proposed.env || {}), ...(current.env || {}), VIBECODING_ATHENA_VERSION: version };
  out.hooks = mergeHooks(current.hooks, proposed.hooks);
  // Safety lists are unions: install never removes a user rule and always adds Athena's.
  for (const list of ['deny', 'ask']) {
    const merged = new Set([...((current.permissions && current.permissions[list]) || []), ...((proposed.permissions && proposed.permissions[list]) || [])]);
    if (merged.size) out.permissions = { ...(out.permissions || {}), [list]: [...merged] };
  }
  if (proposed.enabledPlugins) out.enabledPlugins = { ...proposed.enabledPlugins, ...(current.enabledPlugins || {}) };
  return `${JSON.stringify(out, null, 2)}\n`;
}

/** Only recorded package content proves ownership; old user backups do not. */
function installedRulesIndex(home) {
  try {
    const installed = JSON.parse(fs.readFileSync(path.join(home, '.athena/installed.json'), 'utf8'));
    const file = installed.files.find(f => f.path === '.claude/rules/_index.md');
    return file && file.package_content || '';
  } catch (_) { return ''; }
}

/** Merge the package table and append the remaining user content. */
function mergeRulesIndex(currentText, proposedText, previousText) {
  const lines = proposedText.split('\n');
  const normalize = line => line.trim().split('|').map(cell => cell.trim()).join('|');
  const header = normalize(lines.find(line => /^\s*\|/.test(line)));
  const rows = text => {
    const table = text.split(/\r?\n/);
    const start = table.findIndex(line => normalize(line) === header);
    const body = [];
    for (let i = start + 2; start >= 0 && i < table.length && /^\s*\|/.test(table[i]); i += 1) body.push(table[i]);
    return body;
  };
  const key = line => line.split('|')[1].trim();
  const managed = new Set([...rows(proposedText), ...rows(previousText)].map(key));
  const custom = rows(currentText).filter(line => !managed.has(key(line)));
  const current = currentText.split('\n');
  const start = current.findIndex(line => normalize(line) === header);
  if (start >= 0) current.splice(start, rows(currentText).length + 2);
  const packageProse = new Set([...proposedText.split('\n'), ...previousText.split('\n')].filter(line => line.trim() && !/^\s*\|/.test(line)));
  const remainder = current.filter(line => !packageProse.has(line)).join('\n').replace(/^\n+|\n+$/g, '');
  const lastRow = lines.findIndex(line => normalize(line) === header) + 1 + rows(proposedText).length;
  lines.splice(lastRow + 1, 0, ...custom);
  return lines.join('\n') + (remainder ? `\n${remainder}\n` : '');
}

/** The user's part of a merged rules index once Athena's rows and prose are taken out; '' when nothing is left. */
function userRulesIndex(currentText, previousText) {
  const prev = previousText.split('\n');
  const tableAt = prev.findIndex(line => /^\s*\|/.test(line));
  const owned = new Set(prev.filter((line, i) => line.trim() && i !== tableAt && i !== tableAt + 1));
  let kept = mergeRulesIndex(currentText, previousText, previousText).split('\n').filter(line => !owned.has(line));
  // Header and separator with no user row under them are Athena's too.
  if (kept.filter(line => /^\s*\|/.test(line)).length <= 2) kept = kept.filter(line => !/^\s*\|/.test(line));
  // Removed package lines leave blank-line runs behind; collapse them.
  const text = kept.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
  return text ? `${text}\n` : '';
}

/** Files the previous install recorded for these platforms (outside ~/.athena). */
function installedFiles(home, platforms) {
  try {
    const installed = JSON.parse(fs.readFileSync(path.join(home, '.athena/installed.json'), 'utf8'));
    return (installed.files || []).filter(f => platforms.includes(f.kind) && typeof f.path === 'string' && /^\.(claude|codex|agents)\//.test(f.path));
  } catch (_) { return []; }
}

/**
 * What the previous install recorded for the platforms this run leaves alone: kept in installed.json, so
 * upgrading one platform at a time still retires the other's old files later.
 */
function carriedOver(home, platforms) {
  const others = ['cc', 'cx'].filter(kind => !platforms.includes(kind));
  const files = installedFiles(home, others).filter(f => fs.existsSync(path.join(home, f.path)));
  let hooks = {};
  try { hooks = JSON.parse(fs.readFileSync(path.join(home, '.athena/installed.json'), 'utf8')).hooks || {}; } catch (_) { /* first install */ }
  return { files, platforms: others.filter(kind => files.some(f => f.kind === kind)),
    hooks: Object.fromEntries(Object.entries(hooks).filter(([rel]) => files.some(f => f.path === rel))) };
}

function mergeHooksFile(currentText, proposedText) {
  const current = currentText ? parseJson(currentText, '~/.codex/hooks.json') : {};
  const proposed = JSON.parse(proposedText);
  return `${JSON.stringify({ ...current, hooks: mergeHooks(current.hooks, proposed.hooks) }, null, 2)}\n`;
}

/**
 * config.toml: keep the user's file; only (re)write VIBECODING_VERSION in [shell_environment_policy.set].
 * Only the plain header form is edited; any other spelling of that table (dotted keys, inline table,
 * quoted header) leaves the file untouched and reports it — a second table would break Codex (review S6 P1).
 * Returns {text, note}.
 */
function mergeToml(currentText, proposedText, home, version) {
  const line = `VIBECODING_VERSION = "${version}"`;
  let text = currentText;
  if (!text) text = proposedText.replace(/<USER_HOME>/g, home).split(`${home}/.codex/skills/`).join(`${home}/.agents/skills/`);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const header = (l) => /^\s*\[\s*shell_environment_policy\s*\.\s*set\s*\]\s*(#.*)?$/.test(l);
  // another table header is harmless unless (unquoted) it names shell_environment_policy.set itself or below it
  const otherHeader = (l) => {
    const m = l.match(/^\s*\[\[?([^\]]*)\]/);
    if (!m || header(l)) return false;
    const key = m[1].replace(/["'\s]/g, '');
    return !(key === 'shell_environment_policy.set' || key.startsWith('shell_environment_policy.set.'));
  };
  const heads = lines.map((l, i) => (header(l) ? i : -1)).filter(i => i >= 0);
  // non-standard spellings: quoted/inline forms, or `set…` keys inside a plain [shell_environment_policy] table
  const parent = (l) => /^\s*\[\s*shell_environment_policy\s*\]\s*(#.*)?$/.test(l);
  const mentions = lines.filter(l => /shell_environment_policy/.test(l) && !header(l) && !parent(l) && !otherHeader(l) && !/^\s*#/.test(l));
  lines.forEach((l, i) => {
    if (!parent(l)) return;
    for (let k = i + 1; k < lines.length && !/^\s*\[/.test(lines[k]); k += 1) if (/^\s*["']?set["']?\s*[.=]/.test(lines[k])) mentions.push(lines[k]);
  });
  if (heads.length > 1 || mentions.length) {
    return { text: currentText || text, note: 'config.toml: shell_environment_policy.set is written in a form the installer does not edit; VIBECODING_VERSION not updated (add it by hand)' };
  }
  if (!heads.length) return { text: `${text.replace(/\s*$/, '')}${eol}${eol}[shell_environment_policy.set]${eol}${line}${eol}`, note: null };
  let end = heads[0] + 1;
  while (end < lines.length && !/^\s*\[/.test(lines[end])) end += 1;
  const at = lines.slice(heads[0] + 1, end).findIndex(l => /^\s*["']?VIBECODING_VERSION["']?\s*=/.test(l));
  if (at >= 0) lines[heads[0] + 1 + at] = line; else lines.splice(heads[0] + 1, 0, line);
  return { text: lines.join(eol), note: null };
}

/** Where a dist file of a platform lands (home-relative), or null when it is not installed. */
function target(kind, rel, release) {
  if (kind === 'core') return `.athena/${release}/${rel}`;
  if (kind === 'pi') return /^(plugin|config|project-packs)\//.test(rel) ? `.athena/${release}/pi/${rel}` : null;
  const top = kind === 'cc' ? '.claude/' : '.codex/';
  if (['manifest.json', 'GENERATED.md', 'contracts.json'].includes(rel)) return null;
  if (!rel.startsWith(top)) return `.athena/${release}/docs/${DIST_DIR[kind]}/${rel}`;
  if (rel === '.claude/settings.proxy.json') return null;
  if (kind === 'cx' && rel.startsWith('.codex/skills/')) return `.agents/skills/${rel.slice('.codex/skills/'.length)}`;
  return rel;
}

/** Full plan: [{kind, action: write|merge|retire, dest (home-relative), content?, mode?}]. */
function plan(home, platforms, dist) {
  const core = readTree(dist, 'core');
  for (const need of REQUIRED_CORE) {
    if (!core.files.some(f => f.rel === need)) throw new InstallError(`dist core is missing a required asset: ${need}`);
  }
  const version = core.version;
  const notes = [];
  const actions = core.files.filter(f => target('core', f.rel, dist.release)).map(f => ({ kind: 'core', action: 'write', dest: target('core', f.rel, dist.release), content: f.content, mode: f.mode }));
  for (const kind of platforms) {
    for (const f of readTree(dist, kind).files) {
      const dest = target(kind, f.rel, dist.release);
      if (!dest) continue;
      const read = () => { try { return fs.readFileSync(path.join(home, dest), 'utf8'); } catch (_) { return ''; } };
      if (dest === '.claude/settings.json') actions.push({ kind, action: 'merge', dest, content: Buffer.from(mergeSettings(read(), f.content.toString('utf8'), version)), mode: 0o600 });
      else if (dest === '.codex/hooks.json') actions.push({ kind, action: 'merge', dest, content: Buffer.from(mergeHooksFile(read(), f.content.toString('utf8'))), mode: 0o644 });
      else if (dest === '.codex/config.toml') {
        const merged = mergeToml(read(), f.content.toString('utf8'), home, version);
        if (merged.note) notes.push(merged.note);
        actions.push({ kind, action: 'merge', dest, content: Buffer.from(merged.text), mode: 0o600 });
      }
      else actions.push({ kind, action: 'write', dest, content: f.content, mode: f.mode });
    }
  }
  // Pre-flight: every destination must stay inside HOME and be writable as a file (no file where a
  // directory is needed, no directory where a file goes) — refuse before anything is written.
  for (const a of actions) {
    const abs = path.resolve(home, a.dest);
    if (!abs.startsWith(home + path.sep)) throw new InstallError(`refusing destination outside HOME: ${a.dest}`);
    for (let d = path.dirname(abs); d.length > home.length; d = path.dirname(d)) {
      let st = null;
      try { st = fs.statSync(d); } catch (_) { continue; }
      if (!st.isDirectory()) throw new InstallError(`${path.relative(home, d)} exists and is not a directory (needed for ${a.dest}); move it aside first`);
    }
    try { if (fs.statSync(abs).isDirectory()) throw new InstallError(`${a.dest} exists as a directory; move it aside first`); } catch (error) { if (error instanceof InstallError) throw error; }
  }
  const hooks = {};
  for (const a of actions.filter(x => x.action === 'merge' && /\.json$/.test(x.dest))) {
    const data = JSON.parse(a.content.toString('utf8'));
    hooks[a.dest] = Object.values(data.hooks || {}).flat().flatMap(g => g.hooks || []).map(h => h.command).filter(c => MANAGED_HOOK.test(String(c)));
  }
  const installing = new Set(actions.map(a => a.dest));
  // A merged rules index the package no longer ships (CC dropped it): keep only the user's part, else retire it.
  const index = '.claude/rules/_index.md';
  const previousIndex = installedRulesIndex(home);
  if (platforms.includes('cc') && !installing.has(index) && previousIndex && fs.existsSync(path.join(home, index))) {
    const user = userRulesIndex(fs.readFileSync(path.join(home, index), 'utf8'), previousIndex);
    actions.push(user ? { kind: 'cc', action: 'merge', dest: index, content: Buffer.from(user), mode: 0o644 } : { kind: 'cc', action: 'retire', dest: index });
    installing.add(index);
    if (user) notes.push(`${index}: Athena no longer ships it on CC; kept your rows and notes only`);
  }
  // Files the previous install wrote that this release no longer ships move into the backup.
  for (const f of installedFiles(home, platforms)) {
    if (!f.merged && !installing.has(f.path) && fs.existsSync(path.join(home, f.path))) { actions.push({ kind: f.kind, action: 'retire', dest: f.path }); installing.add(f.path); }
  }
  // After a 10.x install a rules index there is the user's (kept above), not a 9.9.9 leftover.
  if (fs.existsSync(path.join(home, '.athena/installed.json'))) installing.add(index);
  for (const rel of LEGACY) {
    const owner = rel.startsWith('.claude/') ? 'cc' : 'cx';
    if (platforms.includes(owner) && !installing.has(rel) && fs.existsSync(path.join(home, rel))) actions.push({ kind: owner, action: 'retire', dest: rel });
  }
  // Product skills now ship as inactive project packs. Retire only files recorded
  // by a previous install; apply stashes them for rollback, including local edits.
  let previous = [];
  try { previous = JSON.parse(fs.readFileSync(path.join(home, '.athena/installed.json'), 'utf8')).files || []; } catch (_) {}
  const retiring = new Set(actions.filter(a => a.action === 'retire').map(a => a.dest));
  for (const file of previous) {
    const rel = file.path;
    if (typeof rel !== 'string' || rel.split('/').includes('..')) continue;
    const match = /^(\.claude|\.agents|\.codex)\/skills\/(ui-consistency|quantum-codegen|quantum-data|biz-delivery-loop)\//.exec(rel);
    if (!match) continue;
    const owner = match[1] === '.claude' ? 'cc' : 'cx';
    if (platforms.includes(owner) && !installing.has(rel) && !retiring.has(rel) && fs.existsSync(path.join(home, rel))) {
      actions.push({ kind: owner, action: 'retire', dest: rel });
      retiring.add(rel);
    }
  }
  return { version, release: dist.release, actions, notes, hooks, carried: carriedOver(home, platforms) };
}

module.exports = { plan, distRoot, readTree, mergeSettings, userRulesIndex, mergeHooksFile, mergeToml, userHooks, target, InstallError, REQUIRED_CORE, sha };
