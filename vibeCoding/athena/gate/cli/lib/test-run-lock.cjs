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
const quote = value => /^[\w./:@=+-]+$/.test(value) ? value : JSON.stringify(value);

function isRunner(name, args) {
  if (PACKAGE_TOOLS.has(name)) {
    const [verb, script] = args;
    return TEST_SCRIPT.test(verb === 'run' ? script : verb);
  }
  if (name === 'test') return args.length === 0;
  return TEST_SCRIPT.test(name) || classifySegment([name, ...args].map(quote).join(' ')) === 'test';
}

/** Lock for any actual test segment, even when a build precedes it in a shell line. */
function isTest(argv, shellLine) {
  if (!shellLine) {
    const [file, ...args] = argv;
    const runner = words.unwrap({ name: file, args: args.map(value => ({ value })) });
    return isRunner(runner.name, runner.args.map(arg => arg.value));
  }
  let segments;
  try { segments = lex.scan(shellLine); } catch (_) { return false; }
  return segments.some(({ text }) => words.parse(text).some(({ name, args }) =>
    isRunner(name, args.map(arg => arg.value))));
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
      if (message.waiting) stderr.write('[athena run] 等待测试锁\n');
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

async function work({ file, args, options }) {
  const token = prepare(path.join(runtimeDir(process.env), 'test.lock'));
  let waiting = false;
  let result;
  try {
    while (process.connected && !token.tryAcquire()) {
      if (!waiting) { process.send({ waiting: true }); waiting = true; }
      await delay(POLL_MS);
    }
    if (!process.connected) return;
    result = spawnSync(file, args, options);
  } finally { token.release(); }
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
