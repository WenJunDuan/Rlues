'use strict';
// athena install --platform cc,cx[,pi] [--dry-run] [--no-backup] [--home <dir>] [--dist <dist root>]
// Core → ~/.athena/<release>/ + ~/.athena/current; adapter files per platform; config files merged
// (user keys kept); 9.9.9 files 10.1 no longer ships are moved into the backup. See also rollback, doctor.
const os = require('os');
const fs = require('fs');
const path = require('path');
const { flags, UsageError } = require('./lib/common.cjs');
const { plan, distRoot, InstallError } = require('./lib/install-plan.cjs');
const { apply } = require('./lib/install-apply.cjs');

const PLATFORMS = new Set(['cc', 'cx', 'pi']);

function shellPathHint(home, env) {
  const rc = path.join(home, path.basename(env.SHELL || '') === 'zsh' ? '.zshrc' : '.bashrc');
  let text = '';
  try { text = fs.readFileSync(rc, 'utf8'); } catch (_) { /* missing rc */ }
  const configured = text.split('\n').some(line => !/^\s*#/.test(line) && /\bPATH=/.test(line)
    && ['$HOME/.athena/bin', '${HOME}/.athena/bin', '~/.athena/bin', path.join(home, '.athena/bin')].some(p => line.includes(p)));
  return configured ? '' : `PATH missing in ${rc}: add export PATH="$HOME/.athena/bin:$PATH"; restart the shell (rc was not modified).\n`;
}

function main(argv, io) {
  let f;
  try { f = flags(argv, { platform: 'str', 'dry-run': 'bool', 'no-backup': 'bool', home: 'str', dist: 'str' }).flags; }
  catch (error) { io.stderr.write(`athena install: ${error.message}\n`); return 2; }
  const platforms = String(f.platform || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!platforms.length || platforms.some(p => !PLATFORMS.has(p))) {
    io.stderr.write('usage: athena install --platform cc,cx[,pi] [--dry-run] [--no-backup] [--home <dir>] [--dist <dist root>]\n');
    return 2;
  }
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) { io.stderr.write(`athena install: node ≥22 required (found ${process.versions.node})\n`); return 1; }
  const home = path.resolve(f.home || os.homedir());
  let p;
  try { p = plan(home, platforms, distRoot(f.dist)); }
  catch (error) {
    if (error instanceof InstallError || error instanceof UsageError) { io.stderr.write(`athena install: ${error.message}\n`); return 1; }
    throw error;
  }
  const count = (k) => p.actions.filter(a => a.action === k).length;
  const summary = `athena ${p.version} → ${home}: write ${count('write')}, merge ${count('merge')} (${p.actions.filter(a => a.action === 'merge').map(a => a.dest).join(', ') || '—'}), retire ${count('retire')}`;
  if (f['dry-run']) {
    io.stdout.write(`${summary}\n`);
    for (const a of p.actions.filter(x => x.action !== 'write')) io.stdout.write(`  ${a.action} ${a.dest}\n`);
    io.stdout.write(shellPathHint(home, io.env || process.env));
    io.stdout.write(f['no-backup'] ? '(dry-run: nothing changed; no backup on install)\n' : '(dry-run: nothing changed)\n');
    return 0;
  }
  for (const n of p.notes) io.stderr.write(`note: ${n}\n`);
  let record;
  try { record = apply(home, p, platforms, Boolean(f['no-backup'])); }
  catch (error) { io.stderr.write(`athena install: failed: ${error.message}\n`); return 1; }
  io.stdout.write(`${summary}\n${f['no-backup'] ? 'no backup (--no-backup)' : `backup: ${path.join(home, '.athena/backups', record.ts)}`}\n` +
    `CLI: add ${path.join(home, '.athena/bin')} to PATH for \`athena\`; \`athena doctor\` checks the install${f['no-backup'] ? '.' : '; \`athena rollback\` undoes it.'}\n` +
    (platforms.includes('pi') ? `Pi: install the package with \`pi install ${path.join(home, '.athena/current/pi/plugin')}\` (待验证 on Pi 0.87).\n` : ''));
  io.stdout.write(shellPathHint(home, io.env || process.env));
  return 0;
}

module.exports = { main, shellPathHint };
