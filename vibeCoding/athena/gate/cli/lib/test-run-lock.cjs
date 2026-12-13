'use strict';
const path = require('path');
const { fork, spawnSync } = require('child_process');
const { setTimeout: delay } = require('timers/promises');
const { prepare, runtimeDir, POLL_MS } = require('../../lib/pid-lock.cjs');
const { classifySegment } = require('../../lib/evidence.cjs');
const lex = require('../../lib/shell-lex.cjs');
const words = require('../../lib/shell-words.cjs');

const TEST_SCRIPT = /^(?:test(?::[\w-]+)*|check:(?:full|slice))$/;
const PACKAGE_TOOLS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const LOCK_HELD = 'ATHENA_TEST_LOCK_HELD';
const quote = value => /^[\w./:@=+-]+$/.test(value) ? value : JSON.stringify(value);

function runnerMode({ name, args }) {
  const values = args.map(arg => arg.value);
  let script = name;
  if (PACKAGE_TOOLS.has(name)) {
    script = values[0] === 'run' ? values[1] : values[0];
    if (!TEST_SCRIPT.test(script)) return null;
  } else if (name === 'test') {
    if (values.length) return null;
  } else if (!TEST_SCRIPT.test(name) && classifySegment([name, ...values].map(quote).join(' ')) !== 'test') {
    return null;
  }
  return script === 'test:watch' || values.includes('--watch') ? 'watch' : 'test';
}

/** A shell line has one lock lifetime, so any watch runner makes the whole line lock-free. */
function isTest(argv, shellLine) {
  if (!shellLine) {
    const [file, ...args] = argv;
    return runnerMode(words.unwrap({ name: file, args: args.map(value => ({ value })) })) === 'test';
  }
  let segments;
  try { segments = lex.scan(shellLine); } catch (_) { return false; }
  const modes = segments.flatMap(({ text }) => words.parse(text).map(runnerMode));
  return modes.includes('test') && !modes.includes('watch');
}

/** A separate owner holds the lock until its runner exits, even if the Athena CLI is killed. */
function run(file, args, options, env, stderr) {
  return new Promise((resolve, reject) => {
    const worker = fork(__filename, [], { cwd: options.cwd, env, execArgv: [], silent: true });
    const output = { stdout: '', stderr: '' };
    let result;
    worker.stdin.end();
    for (const stream of ['stdout', 'stderr']) {
      worker[stream].setEncoding('utf8').on('data', chunk => { output[stream] += chunk; });
    }
    worker.on('message', message => {
      if (message.waiting) stderr.write(`[athena run] 等待测试锁 ${message.waiting}\n`);
      else if (message.unavailable) stderr.write('[athena run] 测试锁不可用，未加锁\n');
      else result = message;
    });
    worker.on('error', reject);
    worker.on('close', (status, signal) => {
      if (!result && !signal) reject(new Error(output.stderr.trim() || `test lock worker exited ${status}`));
      else resolve({ status, signal, ...result, ...output });
    });
    worker.send({ file, args, options }, error => { if (error) reject(error); });
  });
}

async function acquire(env) {
  const lock = path.join(runtimeDir(env), 'test.lock');
  if (env[LOCK_HELD] === lock) return null;
  const token = prepare(lock);
  let acquired = false;
  let waiting = false;
  try {
    while (process.connected) {
      acquired = token.tryAcquire();
      if (acquired) return { lock, token };
      if (!waiting) { process.send({ waiting: lock }); waiting = true; }
      await delay(POLL_MS);
    }
    return null;
  } finally {
    if (!acquired) token.release();
  }
}

async function work({ file, args, options }) {
  let held;
  try { held = await acquire(options.env); }
  catch (error) {
    if (!error.syscall && error.code !== 'ERR_ATHENA_UNSAFE_RUNTIME') throw error;
    if (process.connected) process.send({ unavailable: true });
  }
  let result;
  try {
    if (!process.connected) return;
    if (held) options.env[LOCK_HELD] = held.lock;
    result = spawnSync(file, args, options);
  } finally { held?.token.release(); }
  if (!process.connected) return;
  process.send({ status: result.status, signal: result.signal,
    ...(result.error && { error: { message: result.error.message } }) }, () => {
    if (process.connected) process.disconnect();
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
}

if (require.main === module) {
  // A caller killed between this check and send can close the IPC pipe. A running test
  // still owns its lock until spawnSync returns.
  process.on('error', error => {
    if (!['EPIPE', 'ERR_IPC_CHANNEL_CLOSED'].includes(error.code)) throw error;
  });
  process.once('message', message => {
    work(message).catch(error => {
      process.stderr.write(`test lock: ${error.message}\n`);
      process.exitCode = 2;
      if (process.connected) process.disconnect();
    });
  });
}

module.exports = { isTest, run };
