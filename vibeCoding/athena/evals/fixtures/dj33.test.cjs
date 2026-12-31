'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const hook = require('../../gate/hook.cjs');
const context = require('../../gate/lib/context.cjs');
const h1 = require('../../gate/rules/h1-design.cjs');
const run = require('../../gate/cli/run.cjs');

function repo(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'dj33-'));
  t.after(() => fs.rmSync(cwd, { force: true, recursive: true }));
  execFileSync('git', ['init', '-q', cwd]);
  return cwd;
}

function shell(cwd, command, workdir) {
  return hook.run('cx', { cwd, tool_name: 'exec_command', tool_input: { cmd: command, workdir } }, 'PreToolUse').output;
}

test('AC1 写者模型清单覆盖外部命令和显式指定的 Codex 写者', t => {
  const cwd = repo(t);
  for (const model of ['gpt-6.3-sol', 'grok-', 'gpt-6.2-sol-extra', 'gpt-6.2-sol', 'gpt-6.3-astra', 'grok-5']) {
    const code = ['gpt-6.2-sol', 'gpt-6.3-astra', 'grok-5'].includes(model) ? 0 : 2;
    const agent = { cwd, tool_name: 'spawn_agent', tool_input: { agent_type: 'worker', model } };
    assert.equal(hook.run('cx', agent, 'PreToolUse').output.code, code, model);
    assert.equal(shell(cwd, `nohup codex exec -s workspace-write -m ${model} -`).code, code, model);
  }
  assert.equal(shell(cwd, 'grok --prompt-file brief --model=gpt-6.3-sol').code, 2);
  assert.equal(shell(cwd, 'codex exec -s workspace-write -').code, 2);
  assert.equal(shell(cwd, 'codex exec -c model=gpt-6.3-sol -').code, 2);
  assert.equal(shell(cwd, 'codex exec -s read-only -m other -').code, 0);
  t.mock.method(context, 'load', () => ({ parallelWriters: 4 }));
  assert.match(shell(cwd, 'codex exec -m gpt-6.2-sol -').stderr, /并发上限 4/);
});

test('AC1 四个在途窗口拒第五个，重启重读，收回后恢复', t => {
  const aiState = repo(t);
  const dir = path.join(aiState, 'sprints');
  const mark = (i, status) => {
    const sprint = path.join(dir, 's' + i);
    fs.mkdirSync(sprint, { recursive: true });
    fs.writeFileSync(path.join(sprint, 'design.md'), '- AC1: 保存后可读');
    fs.writeFileSync(path.join(sprint, 'external-writer.json'), JSON.stringify({ status }));
  };
  for (let i = 0; i < 4; i++) mark(i, 'dispatched');
  const { checkDispatch } = require('../../gate/cli/writer.cjs');
  assert.throws(() => checkDispatch({ aiState }, 'gpt-6.2-sol'), /4/);
  mark(0, 'collected');
  checkDispatch({ aiState }, 'gpt-6.3-astra');
  assert.throws(() => checkDispatch({ aiState }, 'gpt-6.3-sol'), /model/);
  assert.throws(() => checkDispatch({ aiState, parallelWriters: 4 }, 'grok-5'), /4/);
  fs.writeFileSync(path.join(dir, 's0', 'external-writer.json'), '{');
  assert.throws(() => checkDispatch({ aiState, mainRoot: aiState }, 'grok-5'), /JSON/);
});

test('AC2 跨界删除、强推、数据库删除、脏树硬重置拒绝并给原因', t => {
  const cwd = repo(t);
  assert.equal(shell(cwd, 'git reset --hard').code, 0);
  fs.symlinkSync('/etc', path.join(cwd, 'escape'));
  for (const command of ['rm -rf /opt/data', 'rm -fR -- build /opt/data', 'rm -rf escape/passwd',
    'cd / && rm -rf etc', 'bash -c "rm -rf /var/lib/db"', 'rm -rf "$DEST"', 'rm -rf /tmp',
    'git push --force origin topic', 'ATHENA_ALLOW_PUSH=1 git push -f origin HEAD',
    'git push origin +HEAD:topic', 'psql -c "DROP DATABASE app"', 'echo "DROP DATABASE app" | mysql',
    'psql <<\'EOF\'\nDROP DATABASE app;\nEOF', 'dropdb app', 'rm -rf /tmp/*']) {
    const out = shell(cwd, command);
    assert.equal(out.code, 2, command);
    assert.match(out.stderr, /H5 .*?(rm|push|DROP|removal)/i);
  }
  for (const command of ['rm -rf build', 'rm -rf /tmp/dj33-cache', 'git push origin topic',
    'echo "git push --force"', 'psql -c "SELECT 1"']) assert.equal(shell(cwd, command).code, 0, command);
  const other = repo(t);
  fs.writeFileSync(path.join(other, 'dirty'), 'x');
  for (const command of [`git -C "${other}" reset --hard`, `cd "${other}" && git reset --hard`]) {
    assert.match(shell(cwd, command).stderr, /reset --hard/);
  }
  execFileSync('git', ['add', 'dirty'], { cwd: other });
  assert.equal(shell(cwd, 'git reset --hard HEAD', other).code, 2);
  assert.equal(shell(other, 'git reset --soft HEAD').code, 0);
  assert.equal(shell(cwd, 'git reset --hard', '/').code, 2);
});

test('G-059 其他工作树里已忽略的缓存目录可删，源码与含跟踪文件的目录仍拒', t => {
  const { removalError } = require('../../gate/rules/shell-policy.cjs');
  const other = repo(t);
  const root = repo(t);
  // /tmp 与 os.tmpdir() 本身就放行，指到别处才测得到跨工作树判定
  t.mock.method(os, 'tmpdir', () => root);
  fs.writeFileSync(path.join(other, '.gitignore'), '__pycache__/\n.cache/\ndist/\n');
  for (const dir of ['__pycache__', '.cache', 'dist', 'src']) {
    fs.mkdirSync(path.join(other, dir));
    fs.writeFileSync(path.join(other, dir, 'f'), 'x');
  }
  execFileSync('git', ['add', '-f', '.cache/f'], { cwd: other });
  assert.equal(removalError(root, [path.join(other, '__pycache__')], root), null);
  for (const dir of ['.cache', 'dist', 'src']) assert.match(removalError(root, [path.join(other, dir)], root), /rm -rf/, dir);
});

test('AC3 会话中途告警但允许，收尾、单文件、文本不误报', t => {
  const cwd = repo(t);
  for (const command of ['bun run check:slice', 'node tools/affected-tests.mjs --run', 'npx vitest run tests/guards --maxWorkers=2',
    'bun run typecheck', 'node ./node_modules/typescript/bin/tsc -b', 'vitest run a.test.ts apps/web/tests/guards',
    'sh -c "npx vitest run"', 'athena run --covers AC1 -- bun run typecheck', 'bun run test', 'npx tsc -b tsconfig.json']) {
    const out = shell(cwd, command);
    assert.equal(out.code, 0);
    assert.match(out.stderr, /单点/, command);
    assert.match(out.stdout, /单点/, command);
  }
  for (const cmd of ['npx vitest run a.test.ts b.test.ts --maxWorkers=2', 'echo "bun run check:slice"',
    'node tools/affected-tests.mjs', 'tsc -p apps/web', 'ATHENA_SESSION_END=1 bun run typecheck',
    'ATHENA_SESSION_END=1 athena run -- bun run typecheck', 'npx tsc -b apps/web/tsconfig.json']) {
    assert.equal(shell(cwd, cmd).stderr, '', cmd);
  }
  t.mock.method(context, 'load', () => ({ stage: 'ship' }));
  assert.equal(shell(cwd, 'bun run typecheck').stderr, '');
});

test('AC4 --covers 拒空值、空段、重复、非法编号与重复选项', () => {
  const parse = (...flags) => run.parse([...flags, '--', 'true']).covers;
  for (const ids of ['', 'AC1,,AC2', 'AC1,', 'AC1,AC1', 'AC0', 'AC01', 'ac1']) {
    assert.throws(() => parse('--covers', ids), /--covers/, ids);
  }
  assert.throws(() => parse('--covers', 'AC1', '--covers', 'AC2'), /--covers/);
  assert.deepEqual(parse('--covers', 'AC2,AC1'), ['AC2', 'AC1']);
  assert.deepEqual(parse(), []);
});

test('AC4 prepare 和 run 共用设计校验，不吞混入的错行或未知编号', () => {
  const ok = '- AC1: 空输入返回 400。\n| AC2 | 重复输入只建一条 |';
  for (const line of ['- AC3: npm test', '- AC3: `node --test a.test.cjs`', '- AC1: 重号', '- AC3 缺冒号',
    'AC3: 缺列表符', '- AC-3: 错号', '- AC: 漏号', '| AC3 | TODO |', '- AC0: 错号', '- AC3: 测试通过']) {
    assert.throws(() => h1.validateCriteria(ok + '\n' + line), /AC/, line);
  }
  assert.throws(() => h1.validateCriteria(''), /AC/);
  assert.throws(() => h1.validateCriteria(ok, ['AC3']), /AC3/);
  assert.equal(h1.validateCriteria(ok + '\n```\n- AC1: npm test\n```', ['AC2']).length, 2);
});

test('AC5 三端会话启动固定中文，单点工具输出无注入', t => {
  const cwd = repo(t);
  assert.match(hook.run('cx', { cwd }, 'UserPromptSubmit').output.stdout, /只用中文/);
  t.mock.method(context, 'load', () => ({ cwd, mainRoot: cwd, root: cwd, aiState: cwd, runtime: cwd, index: {}, exemptions: [] }));
  for (const platform of ['cc', 'cx', 'pi']) {
    const { output } = hook.run(platform, { cwd }, platform === 'pi' ? 'session_start' : 'SessionStart');
    assert.match(output.context || output.stdout, /只用中文/);
  }
  assert.equal(shell(cwd, 'git status').stdout, '');
  const quiet = process.env.ATHENA_QUIET;
  t.after(() => { if (quiet === undefined) delete process.env.ATHENA_QUIET; else process.env.ATHENA_QUIET = quiet; });
  process.env.ATHENA_QUIET = '1';
  assert.match(hook.run('cc', { cwd }, 'UserPromptSubmit').output.stdout, /只用中文/);
});

test('AC7 PreToolUse 冷启动含 Node、Git、解析与渲染 p95 < 50 ms', t => {
  const cwd = repo(t);
  const load = t.mock.method(context, 'load');
  assert.equal(shell(cwd, 'npx vitest run one.test.ts --maxWorkers=2').code, 0);
  assert.equal(load.mock.callCount(), 0);
  const samples = [];
  for (let i = 0; i < 40; i++) {
    const cmd = i % 2 ? 'git reset --hard' : 'npx vitest run one.test.ts --maxWorkers=2';
    const input = JSON.stringify({ cwd, tool_name: 'exec_command', tool_input: { cmd } });
    const start = performance.now();
    const out = spawnSync(process.execPath, [require.resolve('../../gate/hook.cjs'), 'PreToolUse', '--platform', 'cx'], { input });
    samples.push(performance.now() - start);
    assert.equal(out.status, 0, String(out.stderr));
  }
  samples.sort((a, b) => a - b);
  t.diagnostic('ms min/p50/p95/max ' + [0, 19, 37, 39].map(i => samples[i].toFixed(2)).join('/'));
  assert.ok(samples[37] < 50);
});

test('G-141 路径里的 n/a 三个字符不算占位词，单独写才算', () => {
  for (const text of ['admin/admin.quota 页面能改额度', '读 src/admin/admin.ts 后返回 200']) assert.equal(h1.placeholder(text), false, text);
  for (const text of ['n/a', 'N/A。', '结果：n/a', 'TBD', '功能正常']) assert.equal(h1.placeholder(text), true, text);
});
