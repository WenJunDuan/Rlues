'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const POLL_MS = 100;

function alive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) {
    if (error.code === 'ESRCH') return false;
    if (error.code === 'EPERM') return true;
    throw error;
  }
}

function remove(file, removeFn, missing = ['ENOENT']) {
  try { removeFn(file); }
  catch (error) { if (!missing.includes(error.code)) throw error; }
}

/** Remove `dir` when every entry is a dead owner's marker; `empty` allows an ownerless dir. */
function clearStale(dir, empty = true) {
  let entries;
  try { entries = fs.readdirSync(dir); }
  catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return;
    throw error;
  }
  if (!entries.length && !empty) return;
  for (const entry of entries) {
    const owner = entry.match(/^([1-9]\d*)\.owner$/);
    if (!owner || alive(Number(owner[1]))) return;
    remove(path.join(dir, entry), fs.unlinkSync);
  }
  // An acquired lock is always nonempty. A racing waiter may have already installed its lock.
  remove(dir, fs.rmdirSync, ['ENOENT', 'ENOTEMPTY', 'EEXIST']);
}

/** Prepare an owner marker, then publish it atomically with a rename into the lock slot. */
function prepare(lock) {
  // D-2193: a holder killed before rename leaves `<lock>.XXXXXX`; an empty one may be mid-prepare.
  const base = `${path.basename(lock)}.`;
  for (const name of fs.readdirSync(path.dirname(lock))) {
    if (name.startsWith(base) && name.length === base.length + 6) clearStale(path.join(path.dirname(lock), name), false);
  }
  const candidate = fs.mkdtempSync(`${lock}.`);
  const owner = `${process.pid}.owner`;
  fs.writeFileSync(path.join(candidate, owner), '', { mode: 0o600 });
  let acquired = false;
  return {
    tryAcquire() {
      try { fs.renameSync(candidate, lock); }
      catch (error) {
        if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code)) throw error;
        clearStale(lock);
        return false;
      }
      acquired = true;
      return true;
    },
    release() {
      const dir = acquired ? lock : candidate;
      remove(path.join(dir, owner), fs.unlinkSync);
      remove(dir, fs.rmdirSync, ['ENOENT', 'ENOTEMPTY', 'EEXIST']);
    },
  };
}

/** Serialize synchronous ledger edits on the same checkout and recover abandoned locks. */
function withLock(lock, edit) {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const token = prepare(lock);
  const sleep = new Int32Array(new SharedArrayBuffer(4));
  try {
    while (!token.tryAcquire()) Atomics.wait(sleep, 0, 0, POLL_MS);
    return edit();
  } finally { token.release(); }
}

/** Resolve a runtime directory shared by this user's Athena processes across worktrees. */
function runtimeDir(env) {
  const uid = process.getuid?.();
  const configured = env.XDG_RUNTIME_DIR || '';
  const base = path.isAbsolute(configured) ? configured : (uid === undefined ? os.tmpdir() : '/tmp');
  const dir = path.join(base, uid === undefined ? 'athena' : `athena-${uid}`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || (uid !== undefined && (stat.uid !== uid || (stat.mode & 0o077)))) {
    throw Object.assign(new Error(`unsafe Athena runtime directory: ${dir}`), { code: 'ERR_ATHENA_UNSAFE_RUNTIME' });
  }
  return fs.realpathSync(dir);
}

module.exports = { prepare, withLock, runtimeDir, POLL_MS };
