'use strict';
// Archive mechanics (ai-state-v2 §3.5): runtime-read check, move a sprint into
// archive/sprints/YYYY-MM/, pack months outside the retention window, redirect table.
// Staging: only `athena migrate` stages (its moves must be in the index before packing). Every other
// command leaves the index alone so a plain `git merge` works; ignored files keep being ignored at
// their new paths (keepIgnored), so the agent's `git add -A .ai_state` never picks them up.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { atomicWrite } = require('./common.cjs');
const { execFileSync, spawnSync } = require('child_process');
const { git, realExisting, inside } = require('../../lib/context.cjs');

const month = (date = new Date()) => date.toISOString().slice(0, 7);
const env = () => ({ ...process.env, GIT_OPTIONAL_LOCKS: '0' });
const stateRel = (ctx, rel) => {
  const abs = path.resolve(ctx.aiState, rel);
  const local = path.relative(ctx.mainRoot, abs);
  return (local === '..' || local.startsWith('..' + path.sep) ? abs : local).split(path.sep).join('/');
};
const relative = (ctx, abs) => inside(abs, ctx.aiState) ? path.relative(ctx.aiState, abs) : abs;
const MONTH = /^\d{4}-\d{2}$/;
const lstat = file => fs.lstatSync(file, { throwIfNoEntry: false });
function dirs(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

function validateLocation(ctx, abs) {
  const home = realExisting(os.homedir());
  const allowed = [home, realExisting(os.tmpdir()), realExisting('/tmp'), realExisting('/var/tmp'), '/Volumes', '/mnt', '/media'];
  const local = inside(abs, ctx.mainRoot);
  if (abs === home || abs === ctx.mainRoot || inside(ctx.mainRoot, abs) ||
      (!local && !allowed.some(base => abs !== base && inside(abs, base))) ||
      abs.split(path.sep).includes('.git')) throw new Error(`unsafe sprint archive location: ${abs}`);
  if (!local && inside(abs, home) && path.relative(home, abs).startsWith('.')) throw new Error(`unsafe sprint archive location: ${abs}`);
  for (let dir = abs; dir !== path.dirname(dir); dir = path.dirname(dir)) {
    const st = lstat(dir);
    if (st && !st.isDirectory()) throw new Error(`unsafe sprint archive directory: ${dir}`);
    if (dir !== ctx.mainRoot && (lstat(path.join(dir, '.git')) ||
        (lstat(path.join(dir, 'HEAD')) && lstat(path.join(dir, 'objects')) && lstat(path.join(dir, 'refs'))))) {
      throw new Error(`sprint archive points inside another repository: ${dir}`);
    }
  }
}

function storage(ctx) {
  const base = path.join(ctx.aiState, 'archive');
  const config = ctx.index?.sprint_archive;
  if (config === undefined || config === '') return { root: path.join(base, 'sprints'), packs: base, monthly: false, configured: false };
  if (typeof config !== 'string' || !config.trim() || /[\r\n\0]/.test(config)) throw new Error('invalid sprint_archive configuration');
  if (config === 'monthly') {
    validateLocation(ctx, base);
    if (realExisting(base) !== base) throw new Error('unsafe sprint archive directory: ' + base);
    return { root: path.join(base, 'sprints'), packs: base, monthly: true, configured: true };
  }
  const root = realExisting(path.resolve(ctx.mainRoot, config));
  if (!path.isAbsolute(config) && !inside(root, ctx.mainRoot)) throw new Error('relative sprint archive must stay in the project');
  validateLocation(ctx, root);
  if (inside(ctx.aiState, root) || (inside(root, ctx.aiState) && (!inside(root, base) || root === base ||
      inside(root, path.join(base, 'sprints')) || inside(root, path.join(base, 'ledgers'))))) {
    throw new Error(`unsafe sprint archive location: ${root}`);
  }
  return { root, packs: root, monthly: false, configured: true };
}
function monthDir(ctx, store, name) {
  const dir = path.join(store.root, name);
  if (store.configured) validateLocation(ctx, dir);
  return dir;
}
function packFile(store, name) {
  const files = ['zst', 'gz'].map(ext => path.join(store.packs, `${name}.tar.${ext}`)).filter(file => lstat(file));
  if (files.length > 1 || files.some(file => !lstat(file).isFile())) throw new Error(`ambiguous or unsafe sprint archive bundle: ${name}`);
  return files[0] || null;
}
const members = file => execFileSync('tar', ['-tf', file], { encoding: 'utf8', maxBuffer: 16 << 20 }).split('\n');
function archived(ctx, { packed = true } = {}) {
  const store = storage(ctx);
  const legacy = { root: path.join(ctx.aiState, 'archive', 'sprints'), packs: path.join(ctx.aiState, 'archive'), configured: false };
  const roots = store.root === legacy.root ? [store] : [legacy, store];
  const out = [];
  for (const place of roots) {
    for (const d of dirs(place.root).filter(d => MONTH.test(d.name))) {
      const dir = monthDir(ctx, place, d.name);
      if (!d.isDirectory()) continue;
      for (const s of dirs(dir).filter(s => s.isDirectory())) out.push({ slug: s.name, month: d.name, path: path.join(dir, s.name) });
    }
  }
  if (packed) for (const place of [...new Map(roots.map(p => [p.packs, p])).values()]) {
    for (const name of new Set(dirs(place.packs).map(d => d.name.match(/^(\d{4}-\d{2})\.tar\.(gz|zst)$/)?.[1]).filter(Boolean))) {
      const file = packFile(place, name);
      const entries = new Map();
      for (const line of members(file)) {
        const match = line.replace(/^\.\//, '').match(/^(\d{4}-\d{2})\/([^/]+)(?:\/(.*))?$/);
        if (!match || match[1] !== name) continue;
        const [, , slug, member] = match;
        if (!entries.has(slug)) entries.set(slug, { slug, month: name, path: file + '#' + name + '/' + slug, bundle: file });
        if (member === 'log.md') entries.get(slug).logMember = line;
      }
      out.push(...entries.values());
    }
  }
  return out;
}
function readArchivedLog(entry) {
  if (entry.bundle) {
    return entry.logMember ? execFileSync('tar', ['-xOf', entry.bundle, entry.logMember], { encoding: 'utf8' }) : null;
  }
  const file = path.join(entry.path, 'log.md');
  return lstat(file)?.isFile() ? fs.readFileSync(file, 'utf8') : null;
}

/** Files under a .ai_state-relative path: {tracked:[], loose:[]} (loose = untracked + ignored). */
function inventory(ctx, rel) {
  const spec = stateRel(ctx, rel);
  const list = args => listed(ctx, spec, args);
  return { tracked: list([]), loose: [...list(['--others']), ...list(['--others', '--ignored', '--exclude-standard'])] };
}

/** Code/tests/config outside .ai_state that read `.ai_state/<rel>` (NV-D3). Throws when git grep itself fails. */
function runtimeReads(ctx, rel) {
  const needle = `.ai_state/${rel}`;
  const hits = [];
  for (const root of [...new Set([ctx.mainRoot, ctx.root])]) {
    const run = spawnSync('git', ['-C', root, 'grep', '--untracked', '-n', '-F', needle, '--', '.', ':(exclude).ai_state'], { encoding: 'utf8', env: env() });
    if (run.status === 1) continue;
    if (run.status !== 0) throw new Error(`runtime-read check failed in ${root}: ${run.stderr.trim()}`);
    hits.push(...run.stdout.split('\n').filter(Boolean).map(l => (root === ctx.mainRoot ? l : `${root}: ${l}`)));
  }
  return hits;
}

function redirect(ctx, from, to) {
  const file = path.join(ctx.aiState, 'archive', 'README.md');
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    text = '# Archive\n\n旧路径 → 新路径（历史档正文不改，NV-D10）。\n\n| 旧路径 | 新路径 |\n|---|---|\n';
  }
  if (text.includes(`| ${from} |`)) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicWrite(file, `${text.endsWith('\n') ? text : `${text}\n`}| ${from} | ${to} |\n`);
}

function archiveRel(ctx, slug, when = new Date()) {
  const store = storage(ctx), name = month(when);
  if (store.monthly) return relative(ctx, packFile(store, name) || path.join(store.packs, `${name}.tar.gz`)) + '#' + name + '/' + slug;
  return relative(ctx, path.join(monthDir(ctx, store, name), slug));
}

/** Everything that would stop archiveSprint, checked before any write. */
function archiveProblems(ctx, slug, when = new Date()) {
  const problems = [];
  const store = storage(ctx);
  const src = path.join(ctx.aiState, 'sprints', slug);
  if (!fs.existsSync(src)) problems.push(`sprints/${slug} does not exist`);
  const rel = archiveRel(ctx, slug, when);
  if (store.configured) {
    if (lstat(src)?.isSymbolicLink()) problems.push('sprint archive source is a symlink');
    const bundle = packFile(store, month(when));
    if (bundle && members(bundle).some(member => member.replace(/^\.\//, '').startsWith(`${month(when)}/${slug}/`))) {
      problems.push(`sprint archive already contains ${slug}`);
    }
    if (store.monthly && ignoredIn(ctx, `sprints/${slug}`).length) problems.push('monthly sprint archive refuses ignored files; move them out first');
  }
  if (!store.monthly && lstat(path.resolve(ctx.aiState, rel))) problems.push(`${rel} already exists`);
  return problems;
}
/**
 * After a move, files that were ignored only by a path pattern would sit un-ignored at their new
 * path (and get committed by the next `git add -A`). Keep them ignored with exact entries in
 * .ai_state/archive/.gitignore. Returns the repo-relative .gitignore path when it changed.
 */
function keepIgnored(ctx, ignoredBefore, fromRel, toRel, baseRel = 'archive') {
  const fromPrefix = stateRel(ctx, fromRel);
  const exposed = ignoredBefore.map(f => stateRel(ctx, toRel) + f.slice(fromPrefix.length))
    .filter(f => spawnSync('git', ['-C', ctx.mainRoot, 'check-ignore', '-q', '--', f], { env: env() }).status !== 0);
  if (!exposed.length) return null;
  const file = path.resolve(ctx.aiState, baseRel, '.gitignore');
  const base = stateRel(ctx, baseRel);
  const prior = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '# kept ignored after archiving (athena)\n';
  const escape = (s) => s.replace(/[\\*?[\]!#]/g, '\\$&').replace(/ $/, '\\ ');
  const add = exposed.map(f => `/${escape(f.slice(base.length + 1))}`).filter(l => !prior.split('\n').includes(l));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicWrite(file, `${prior}${prior.endsWith('\n') ? '' : '\n'}${add.join('\n')}${add.length ? '\n' : ''}`);
  return stateRel(ctx, path.join(baseRel, '.gitignore'));
}

function listed(ctx, spec, flags) {
  const result = git(ctx.mainRoot, ['ls-files', '-z', ...flags, '--', spec]);
  if (result === null) throw new Error(`sprint archive inventory failed: ${spec}`);
  return result.split('\0').filter(Boolean);
}
const ignoredIn = (ctx, rel) => listed(ctx, stateRel(ctx, rel), ['--others', '--ignored', '--exclude-standard']);

/** Move sprints/<slug> (with its loose files) and its raw evidence. Returns {rel, stage: [paths]}. */
function archiveSprint(ctx, slug, when = new Date()) {
  const problems = archiveProblems(ctx, slug, when);
  if (problems.length) throw new Error(problems.join('; '));
  const from = `sprints/${slug}`;
  const store = storage(ctx);
  const rel = archiveRel(ctx, slug, when);
  const { tracked } = inventory(ctx, from);
  const ignored = ignoredIn(ctx, from);
  const src = path.join(ctx.aiState, from);
  const dest = path.resolve(ctx.aiState, rel);
  let ignoreFile = null;
  if (store.monthly) {
    appendMonthly(ctx, store, slug, month(when));
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    try { fs.renameSync(src, dest); }
    catch (error) {
      if (error.code !== 'EXDEV') throw error;
      const temp = fs.mkdtempSync(path.join(path.dirname(dest), '.athena-copy-'));
      try {
        const copy = path.join(temp, slug);
        fs.cpSync(src, copy, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true });
        fs.renameSync(copy, dest);
        fs.rmSync(src, { recursive: true });
      } finally { fs.rmSync(temp, { recursive: true, force: true }); }
    }
    if (inside(dest, ctx.mainRoot)) ignoreFile = keepIgnored(ctx, ignored, from, rel, store.configured ? path.relative(ctx.aiState, store.root) : 'archive');
  }
  const raw = path.join(ctx.runtime, 'evidence', `${slug}.jsonl`);
  if (fs.existsSync(raw)) {
    const keep = path.join(ctx.runtime, 'archive', 'evidence', `${slug}.jsonl`);
    fs.mkdirSync(path.dirname(keep), { recursive: true });
    fs.renameSync(raw, keep);
    const now = new Date();
    fs.utimesSync(keep, now, now); // tidy's 30-day window for archived evidence starts here
  }
  redirect(ctx, `${from}/`, `${rel}/`);
  const prefix = stateRel(ctx, from);
  const moved = store.monthly || !inside(dest, ctx.mainRoot) ? [] : tracked.map(f => stateRel(ctx, rel) + f.slice(prefix.length));
  return { rel, stage: [...tracked, ...moved, ...(store.monthly ? [stateRel(ctx, rel.split('#')[0])] : []), stateRel(ctx, 'archive/README.md'), ignoreFile] };
}

/**
 * Run fn under a mkdir lock (shared by review accept and tidy for findings.jsonl). Waits up to ~2 s;
 * returns {busy: true} when the lock stays held.
 */
function withLock(lock, fn) {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  for (let i = 0; ; i += 1) {
    try { fs.mkdirSync(lock); break; } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (i >= 100) return { busy: true };
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try { return { value: fn() }; } finally { fs.rmdirSync(lock); }
}

const findingsLock = (ctx) => path.join(ctx.runtime, 'findings.lock');

/** Append one `athena-export/1` line to archive/digest-<month>.jsonl (tracked; the long-lived layer). */
function digest(ctx, row, when = new Date()) {
  const rel = `archive/digest-${month(when)}.jsonl`;
  const file = path.join(ctx.aiState, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  atomicWrite(file, (lstat(file) ? fs.readFileSync(file, 'utf8') : '') + `${JSON.stringify(row)}\n`);
  return rel;
}

function hasZstd() {
  return spawnSync('zstd', ['--version'], { stdio: 'ignore' }).status === 0;
}

const tarEnv = { ...process.env, COPYFILE_DISABLE: '1' };
function publishTar(tar, out) {
  const temp = fs.mkdtempSync(path.join(path.dirname(out), '.athena-pack-'));
  try {
    const packed = path.join(temp, 'bundle');
    if (out.endsWith('.zst')) execFileSync('zstd', ['-q', '-19', '-o', packed, tar]);
    else {
      const fd = fs.openSync(packed, 'wx', 0o600);
      try { execFileSync('gzip', ['-9', '-c', tar], { stdio: ['ignore', fd, 'pipe'] }); }
      finally { fs.closeSync(fd); }
    }
    fs.renameSync(packed, out);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

function appendMonthly(ctx, store, slug, name) {
  const src = path.join(ctx.aiState, 'sprints', slug);
  const lock = path.join(ctx.runtime, 'sprint-archive.lock');
  const result = withLock(lock, () => {
    const existing = packFile(store, name);
    const out = existing || path.join(store.packs, `${name}.tar.gz`);
    if (existing && members(existing).some(m => m.replace(/^\.\//, '').startsWith(`${name}/${slug}/`))) throw new Error(`sprint archive already contains ${slug}`);
    fs.mkdirSync(store.packs, { recursive: true });
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'athena-month-'));
    try {
      const tar = path.join(temp, 'month.tar');
      const copy = path.join(temp, name, slug);
      fs.mkdirSync(path.dirname(copy));
      fs.cpSync(src, copy, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true });
      if (existing) {
        const fd = fs.openSync(tar, 'wx', 0o600);
        try { execFileSync(existing.endsWith('.zst') ? 'zstd' : 'gzip', ['-dc', existing], { stdio: ['ignore', fd, 'pipe'] }); }
        finally { fs.closeSync(fd); }
      }
      execFileSync('tar', [existing ? '-rf' : '-cf', tar, '-C', temp, `${name}/${slug}`], { env: tarEnv });
      publishTar(tar, out);
      fs.rmSync(src, { recursive: true });
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  });
  if (result.busy) throw new Error('sprint archive is busy; retry');
}

/** Months strictly older than the previous month (retention window: this + last month). */
function packable(ctx, now = new Date()) {
  const store = storage(ctx);
  if (store.monthly) return [];
  const floor = month(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
  const candidates = dirs(store.root).filter(d => MONTH.test(d.name) && d.name < floor);
  if (store.configured) for (const d of candidates) monthDir(ctx, store, d.name);
  return candidates.filter(d => d.isDirectory()).map(d => d.name).sort();
}
function packSource(ctx, name) { return monthDir(ctx, storage(ctx), name); }
function packDestination(ctx, name) {
  const store = storage(ctx);
  return path.join(store.packs, `${name}.tar.${!store.configured && hasZstd() ? 'zst' : 'gz'}`);
}

function packProblems(ctx, name) {
  const store = storage(ctx);
  const dir = packSource(ctx, name);
  const problems = [];
  if (inside(dir, ctx.mainRoot)) {
    const { loose } = inventory(ctx, path.relative(ctx.aiState, dir));
    if (loose.length) problems.push(`${relative(ctx, dir)} holds untracked/ignored files (${loose.slice(0, 3).join(', ')}${loose.length > 3 ? ', …' : ''}); move them out first`);
  }
  if (store.configured) {
    const visit = folder => {
      if (lstat(path.join(folder, '.git')) ||
          (lstat(path.join(folder, 'HEAD')) && lstat(path.join(folder, 'objects')) && lstat(path.join(folder, 'refs')))) {
        throw new Error(`sprint archive contains another repository: ${folder}`);
      }
      for (const entry of dirs(folder)) if (entry.isDirectory()) visit(path.join(folder, entry.name));
    };
    visit(dir);
  }
  const existing = packFile(store, name);
  if (existing) problems.push(`${relative(ctx, existing)} already exists`);
  return problems;
}

function pack(ctx, name) {
  const problems = packProblems(ctx, name);
  if (problems.length) throw new Error(problems.join('; '));
  const store = storage(ctx), dir = packSource(ctx, name), out = packDestination(ctx, name);
  const local = inside(dir, ctx.mainRoot);
  const tracked = local ? inventory(ctx, path.relative(ctx.aiState, dir)).tracked : [];
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'athena-pack-'));
  try {
    const tar = path.join(temp, 'month.tar');
    const args = local ? ['--null', '-T', '-'] : [name];
    const input = local ? tracked.map(f => path.relative(store.root, path.join(ctx.mainRoot, f))).map(member => member + '\0').join('') : undefined;
    execFileSync('tar', ['-cf', tar, '-C', store.root, ...args], { env: tarEnv, input });
    publishTar(tar, out);
    fs.rmSync(dir, { recursive: true });
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  redirect(ctx, relative(ctx, dir) + '/', relative(ctx, out));
  return { rel: relative(ctx, out), stage: [...tracked, ...(local ? [stateRel(ctx, out)] : []), stateRel(ctx, 'archive/README.md')] };
}

/** Stage exactly these repo-relative paths (additions, modifications and deletions); never commits. */
function stagePaths(ctx, paths) {
  // a pathspec that is neither on disk nor in the index makes the whole `git add` fail
  const indexed = new Set((git(ctx.mainRoot, ['ls-files', '-z']) || '').split('\0'));
  const list = [...new Set(paths)].filter(p => p && (indexed.has(p) || fs.existsSync(path.join(ctx.mainRoot, p))));
  for (let i = 0; i < list.length; i += 200) git(ctx.mainRoot, ['add', '-A', '--', ...list.slice(i, i + 200)]);
}

/** Stage state files by .ai_state-relative path (files the CLI itself wrote). */
function stage(ctx, rels) { stagePaths(ctx, rels.map(r => stateRel(ctx, r))); }

module.exports = { storage, archived, readArchivedLog, packSource, packDestination, digest, withLock, findingsLock, keepIgnored, ignoredIn, runtimeReads, archiveSprint, archiveProblems, archiveRel, packable, pack, packProblems, redirect, stage, stagePaths, stateRel, inventory, month, hasZstd };
