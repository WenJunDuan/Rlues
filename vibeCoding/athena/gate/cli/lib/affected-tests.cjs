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

const RUNNER = /\b(?:test|vitest|jest|pytest|unittest|mocha|playwright)\b/;
// Options that run part of the named files, whatever else the command names.
const PARTIAL = /^(?:PYTEST_ADDOPTS=|--(?:test-name-pattern|test-skip-pattern|test-only|test-shard|testNamePattern|testPathPatterns?|shard|changed|changedSince|onlyChanged|onlyFailures|last-failed|lf|stepwise|sw|deselect|f?grep(?:-invert)?)(?:=|$))/;
const PARTIAL_SHORT = { pytest: /^-[qvsxl]*[km]/, unittest: /^-[vqfcb]*k/, jest: /^-[tof]/, vitest: /^-t/, mocha: /^-[gf]/, playwright: /^-g/, test: /^-[tkg]/ };
// Options that leave files out: only a file named outright is covered then.
const LEAVES_OUT = /^--(?:ignore(?:-glob)?|exclude|testPathIgnorePatterns|project|selectProjects)(?:=|$)/;
const SWITCH = /^(?:-[qvxslfb]+|--(?:verbose|quiet|silent|bail|coverage)?)$/;

/** One simple command: does it provably run all of `test`? Unsure means no: the hint stays. */
function runs(segment, test) {
  const words = segment.replace(/\d*(?:&>|>>?|<)&?\s*[^\s]*/g, ' ').split(/[\s'"]+/).filter(Boolean);
  let at = words.findIndex((w, i) => words[i - 1] === '-m' && /^(?:pytest|unittest)$/.test(w));
  if (at < 0) {
    at = words.findIndex(w => {
      const name = path.posix.basename(w);
      return w === '--test' || name === 'vitest.mjs' || !w.startsWith('-') && !w.includes('=') && !CODE.test(name) && RUNNER.test(name);
    });
  }
  const runner = at < 0 ? '' : path.posix.basename(words[at]).match(RUNNER)[0];
  const args = words.slice(at + 1);
  if (words.some(w => PARTIAL.test(w)) || (words[at] !== '--test' && args.some(w => PARTIAL_SHORT[runner]?.test(w)))) return false;
  let whole = Boolean(runner);
  let partOnly = false;
  const named = [];
  for (const [i, word] of args.entries()) {
    const prev = args[i - 1] || '';
    const value = prev.startsWith('-') && !prev.includes('=') && !SWITCH.test(prev); // may be that option's value
    if (word.startsWith('-')) { if (LEAVES_OUT.test(word)) partOnly = true; continue; }
    if (value && LEAVES_OUT.test(prev)) continue; // left out, not named
    if (runner === 'unittest' && prev === '-p') { if (word === 'test*.py') continue; partOnly = true; }
    named.push(word.replace(/^(?:\.{1,2}\/)+/, '').replace(/\/$/, ''));
    if (word.includes('/') || runner === 'unittest' && /^(?:-s|--start-directory)$/.test(prev)) whole = false;
    else if (!value && !/^(?:run|watch|discover|\.|\d+)$/.test(word) && word !== words[at] && !(runner === 'playwright' && word === 'test')) whole = false;
  }
  const stem = path.posix.basename(test).replace(CODE, '');
  if (named.some(w => w === test || test.endsWith(`/${w}`) || w.endsWith(`/${test}`) || runner === 'unittest' && w.split('.').pop() === stem)) return true;
  return !partOnly && (whole || named.some(w => w && `/${test}`.includes(`/${w}/`)));
}

/** A command covers a test when one of its parts names the file or a directory above it, or runs a whole suite, unfiltered. */
function covers(command, test) {
  return command.split(/&&|\|\|?|;|\n/).some(segment => runs(segment, test));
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

module.exports = { uncovered, covers };
