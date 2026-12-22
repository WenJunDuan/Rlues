'use strict';
// Existing tests that import a changed file but were run by no evidence command (D-2241 / D-2263:
// evidence that covers only the slice's new tests finds the regression at the end of the session).
// Shown in the review packet and by `review prepare`; it never refuses anything.
const fs = require('fs');
const path = require('path');
const { git } = require('../../lib/context.cjs');

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|py)$/;
const TEST = /\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)test_[^/]+\.py$|_test\.py$/;
const SPEC = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bmock\s*\(\s*)['"]([^'"\n]+)['"]/g;
const PY = /^[ \t]*(?:from\s+([\w.]+)\s+import\s+([\w, ]+)|import\s+([\w.]+))/gm;
const bare = file => file.replace(CODE, '').replace(/\/(?:index|__init__)$/, '');

/** Module paths a test names, as path tails without extension ("#/a/b.ts" → "a/b"). */
function imports(test, text) {
  if (test.endsWith('.py')) {
    return [...text.matchAll(PY)].flatMap(m => (m[3] ? [m[3]] : [m[1], ...m[2].split(',').map(n => `${m[1]}.${n.trim()}`)])).map(n => n.replace(/^\.+/, '').replaceAll('.', '/'));
  }
  return [...text.matchAll(SPEC)].map(([, spec]) => bare(spec.startsWith('.') ? path.posix.join(path.posix.dirname(test), spec) : spec.replace(/^[@#~][^/]*\//, '')));
}

/** A command that names the file or a directory above it, or runs a whole suite, covers the test. */
function covers(command, test) {
  const words = command.split(/[\s'"]+/).filter(w => w && !w.startsWith('-'));
  return words.some(w => w.includes(path.posix.basename(test)) || test.startsWith(`${w.replace(/^\.\//, '').replace(/\/$/, '')}/`))
    || !words.some(w => TEST.test(w) || w.includes('/')) && /\b(?:test|vitest|jest|pytest|unittest)\b/.test(command);
}

/** changes: `git diff --name-status` rows; commands: evidence commands on this tree. */
function uncovered(root, changes, commands) {
  const changed = changes.map(row => row.split('\t').pop()).filter(f => CODE.test(f) && !TEST.test(f)).map(bare);
  if (!changed.length) return [];
  const stems = [...new Set(changed.map(f => path.posix.basename(f)))].flatMap(s => ['-e', s]);
  const tests = (git(root, ['grep', '-lIF', ...stems, '--', '*.test.*', '*.spec.*', '*test_*.py', '*_test.py']) || '').split('\n').filter(f => TEST.test(f));
  return tests.filter(test => {
    if (commands.some(c => covers(c, test))) return false;
    let text;
    try { text = fs.readFileSync(path.join(root, test), 'utf8'); } catch (_) { return false; }
    return imports(test, text).some(name => name && changed.some(file => file === name || file.endsWith(`/${name}`)));
  });
}

module.exports = { uncovered };
