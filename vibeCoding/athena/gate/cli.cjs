#!/usr/bin/env node
'use strict';
// athena CLI (design §7.4). Each subcommand lives in cli/<name>.cjs and exports
// main(argv, io) → exit code. io = {cwd, stdout, stderr, env}.
const fs = require('fs');
const path = require('path');

const USAGE = `usage: athena <command> [args]
  init [--dry-run]                     create .ai_state v2 in a new project
  status [--json|--brief [--limit N]]                      route, hot sprints, queue, waiting items, issues, exemptions
  status --sections                    sections of SPRINTS.md: rows to do, line range, size
  status --section <name> [--brief]    print one section (or one line per row)
  status --where <row>                 what is being done, and where this row sits in the order
  status --check [--report <file>]     rows lost, half-done work, rows done elsewhere; or a report's leftovers without a row
  status --said latest|<session file>  every message the user sent in a session, those sent mid-run included
  status --metrics                     per sprint: review rounds, reviewer tokens, wall clock
  sprint start|stage|pause|resume|drop open and move sprints (athena sprint for details)
  sprint start --issue <n> [--path P] [--slug S]  claim a tracker issue and start a sprint
  run [--sprint S] [--covers AC1,AC2] [--env K=V] -- <cmd…>  run a check; record explicit env and exit code
  run --rebind [--sprint S]            re-run the latest PASS test/typecheck evidence on the current tree
  review prepare|accept|show           bind an independent review to the source tree
  ship [--dry-run]                     H2/H3, archive, items done, _index idle (stages, never commits)
  writer limit <1-8> [--until <date>]  writers allowed at once for these days (default 4)
  writer dispatch|collect|status       external writer window: worktree, record, conflict probe, ff
  issue add|claim|close|list           the issues.md ledger (--type gate also appends to the upstream feedback ledger)
  issue pull                          open tracker issues assigned to me or unassigned agent-ok
  issue add --type T --text "<text>" --push  create a tracker issue and link the local row
  exemption add|list|remove            audited, time-limited gate exemptions
  tidy [--dry-run]                     month-close, packing, hot-layer limit, .runtime retention
  migrate --to 10.1 [--dry-run]        v1 → v2 state migration
  install|rollback|doctor              install into ~/.athena and the platform homes; undo; check
  doctor --context [--platform cc|cx]  bytes / tokens each context layer loads every session
  --version                            installed release`;

function commands() {
  const dir = path.join(__dirname, 'cli');
  try { return fs.readdirSync(dir).filter(f => f.endsWith('.cjs')).map(f => f.slice(0, -4)).sort(); } catch (_) { return []; }
}

function main(argv, io = { cwd: process.cwd(), stdout: process.stdout, stderr: process.stderr, env: process.env }) {
  const [name, ...rest] = argv;
  if (!name || name === '-h' || name === '--help' || name === 'help') {
    io.stdout.write(`${USAGE}\navailable: ${commands().join(', ')}\n`);
    return name ? 0 : 1;
  }
  if (name === '--version') {
    // build manifest (dist), install record (~/.athena), or VERSION (source): first one present
    for (const f of ['manifest.json', '../installed.json', '../VERSION']) {
      try { const t = fs.readFileSync(path.join(__dirname, f), 'utf8'); io.stdout.write(`${f.endsWith('json') ? JSON.parse(t).version : t.trim()}\n`); return 0; } catch (_) { /* next */ }
    }
  }
  if (!/^[a-z][a-z-]*$/.test(name) || !commands().includes(name)) {
    io.stderr.write(`athena: unknown command "${name}"\n${USAGE}\n`);
    return 2;
  }
  return require(path.join(__dirname, 'cli', `${name}.cjs`)).main(rest, io);
}

if (require.main === module) {
  Promise.resolve().then(() => main(process.argv.slice(2))).then(code => { process.exitCode = code; })
    .catch(error => { process.stderr.write(`athena: ${error.message}\n`); process.exitCode = 2; });
}
module.exports = { main };
