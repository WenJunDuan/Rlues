'use strict';
// Evidence (design §8, D5): `athena run` records real exit codes; the post_tool collector is
// the fallback with the 9.9.9 provability rules. Records live in the MAIN checkout's
// .ai_state/.runtime/evidence/<sprint>.jsonl (a reclaimed worktree loses nothing) and are
// valid only while their tree_sha equals the current source tree.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const lex = require('./shell-lex.cjs');
const words = require('./shell-words.cjs');
const { targetTree } = require('./attribution.cjs');

// Anchored at the start of a quote-aware segment (shell-lex.scan): a validation word inside
// quotes ("echo '; pytest'") is data, not a command (review S2 P1).
// Runner prefixes (npx, uv/poetry/pipenv run) and path-prefixed tools (.venv/bin/pytest,
// node_modules/.bin/jest) classify like the bare tool (review r4 P2).
// Only relative, in-repo prefixes: no leading / or ~, no .. (a tool outside the tree is not evidence).
// G-034/G-035 (quantum-agent): a test run inside a container (`docker exec [-e/-u/-w …] <c> [setpriv … --] node --test`)
// classifies like the bare tool; `-e` names in the execution-env family stay shadowable (executionAssignments).
const CONTAINER_LEAD = String.raw`(?:(?:docker|podman)\s+exec\s+(?:(?:-[ewu]|--env|--user|--workdir)\s+\S+\s+|-[it]+\s+)*[\w][\w.-]*\s+(?:\/usr\/bin\/setpriv\s+(?:--[\w-]+(?:=\S+)?\s+)*--\s+)?)?`;
const PREFIX = String.raw`^\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S+\s+)*${CONTAINER_LEAD}(?:npx\s+|(?:uv|poetry|pipenv|hatch)\s+run\s+)?(?:\.\/)?(?:(?!\.\.\/)\.?[\w-][\w.-]*\/)*`;
// Maven/Gradle (quantum-backend G-005): options (`-q`, `-pl x`, `-Dk=v`) and a leading `clean`
// may precede the phase, so `mvn -q clean test` proves a from-scratch run. Phases that run the
// test phase (test/verify/package/install) are tests; compile phases are builds.
const MVN_OPTS = String.raw`(?:(?:-(?:pl|P|f|s|gs|T|rf|b|l)\s+\S+|-\S+)\s+)*`;
const MVN_LEAD = String.raw`mvnw?\s+${MVN_OPTS}(?:clean\s+${MVN_OPTS})?`;
const GRADLE_LEAD = String.raw`\./gradlew\s+(?:-\S+\s+)*(?:clean\s+(?:-\S+\s+)*)?`;
const PATTERNS = [
  ['test', String.raw`(?:python[0-9.]*\s+-m\s+(?:pytest|unittest)|pytest|jest|vitest|unittest|(?:npm|pnpm|yarn|bun)\s+(?:test|run\s+test)|cargo\s+test|go\s+test|${MVN_LEAD}(?:test|verify|package|install)(?![\w-])|${GRADLE_LEAD}test(?![\w-])|node\s+--test)`],
  ['lint', String.raw`(?:eslint|stylelint|prettier\s+--check|biome\s+(?:check|lint|ci)|ruff|(?:npm|pnpm|yarn|bun)\s+run\s+(?:lint|format:check|fmt:check)|cargo\s+clippy|go\s+vet|node\s+--check|git\s+diff\s+--check)`],
  ['typecheck', String.raw`(?:tsc|(?:npm|pnpm|yarn|bun)\s+run\s+(?:typecheck|check)|cargo\s+check)`],
  ['build', String.raw`(?:(?:npm|pnpm|yarn|bun)\s+run\s+build|cargo\s+build|go\s+build|${MVN_LEAD}(?:compile|test-compile)|${GRADLE_LEAD}build|cmake\s+--build)`],
].map(([kind, pattern]) => [kind, new RegExp(`${PREFIX}${pattern}\\b`, 'im')]);
// A Maven/Gradle test run that skips its tests proves only that the build compiled.
const BUILD_TOOL = new RegExp(`${PREFIX}(?:mvnw?|\\./gradlew)\\s`, 'i');
const SKIPPED_TESTS = /(?:^|\s)(?:-DskipTests(?:=(?!false\b)\S*)?|-Dmaven\.test\.skip(?:=(?!false\b)\S*)?|-x\s+test)(?=\s|$)/i;
const PROVABLE_KINDS = new Set(['test', 'typecheck', 'build', 'docs', 'lint']);
// G-001 (gsms): lint proves an AC, but outside Hotfix the H2 minimum still needs one of these.
const MINIMUM_KINDS = new Set(['test', 'typecheck', 'build', 'docs']);
// Preserve every baseline rejection (including NODE_ENV and *RC) while extending
// the runner-selection families. G-011 requires monotonically stricter provability.
const EXECUTION_ENV = /^(?:(?:npm_config|XDG|NODE|PYTEST|LD|DYLD|UV|POETRY|PIPENV|CARGO)_.*|PYTHON.*|HOME|USERPROFILE|BASH_ENV|ENV|SHELL|PATH|COMSPEC|.*_(?:OPTIONS|OPTS|ADDOPTS)|.*_CONFIG.*|.*RC|HATCH_ENV|VIRTUAL_ENV|GOFLAGS|RUSTC_WRAPPER|GRADLE_USER_HOME|MAVEN_ARGS)$/i;

function executionAssignments(text) {
  return words.commandSegments(text).some(segment => {
    const item = words.executable(segment);
    const names = Object.keys(item.env);
    if (item.name === 'export') names.push(...item.args.map(t => t.value.split('=')[0]));
    if (item.name === 'docker' || item.name === 'podman') item.args.forEach((t, i, a) => {
      const v = /^(?:-e|--env)$/.test(a[i - 1]?.value) ? t.value : (/^--env=/.test(t.value) ? t.value.slice(6) : null);
      if (v) names.push(v.split('=')[0]);
    });
    return names.some(name => EXECUTION_ENV.test(name));
  });
}


function classifySegment(text) {
  const s = String(text || '');
  const hit = PATTERNS.find(([, pattern]) => pattern.test(s));
  if (hit && hit[0] === 'test' && BUILD_TOOL.test(s) && SKIPPED_TESTS.test(s)) return 'build';
  return hit ? hit[0] : null;
}

/**
 * Indexes of the checks that decide the exit code: G-002 (quantum-links) — a check inside a
 * backgrounded list (`load > log & npm test`) never reports its status, so only foreground checks
 * count while there is one; all backgrounded → every check (judged unprovable later).
 */
function decidingHits(segments) {
  const all = segments.map((s, i) => (classifySegment(s.text) ? i : -1)).filter(i => i >= 0);
  const background = (i) => {
    let j = i;
    while (j < segments.length && ['&&', '||', '|', '|&'].includes(segments[j].op)) j += 1;
    return j < segments.length && segments[j].op === '&';
  };
  const foreground = all.filter(i => !background(i));
  return foreground.length ? foreground : all;
}

/** test | lint | typecheck | build | null — the first deciding classified segment (review r1: never a backgrounded one). */
function classify(command) {
  let segments;
  try { segments = lex.scan(String(command || '')); } catch (_) { return null; }
  const hits = decidingHits(segments);
  return hits.length ? classifySegment(segments[hits[0]].text) : null;
}

/** true / false when a segment is `set -o pipefail` / `set +o pipefail`, else null. */
function pipefailDelta(text) {
  const toks = words.tokenize(text).filter(t => t.type === 'word').map(t => t.value);
  let i = 0;
  while (i < toks.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(toks[i])) i += 1;
  if (i >= toks.length || toks[i].split('/').pop() !== 'set') return null;
  let mentioned = null;
  for (i += 1; i < toks.length; i += 1) {
    const arg = toks[i];
    if ((arg === '-o' || arg === '+o') && toks[i + 1] === 'pipefail') { mentioned = arg === '-o'; i += 1; continue; }
    if (/^[-+][A-Za-z]+$/.test(arg) && arg.includes('o')) {
      const attached = arg.slice(arg.indexOf('o') + 1);
      if (attached === 'pipefail') mentioned = arg[0] === '-';
      else if (!attached && toks[i + 1] === 'pipefail') { mentioned = arg[0] === '-'; i += 1; }
    }
  }
  return mentioned;
}

/**
 * An exit 0 proves a validation succeeded only when every path to exit 0 runs it: its status
 * reaches its pipeline (last element, or pipefail), only '&&' follows, not backgrounded.
 */
function policy(command) {
  let segments;
  try { segments = lex.scan(command); } catch (_) { return { provable: false, reason: 'validation_status_not_reported' }; }
  const hits = decidingHits(segments);
  if (!hits.length) return { provable: true, reason: null };
  if (segments[segments.length - 1].op === '&') return { provable: false, reason: 'validation_backgrounded' };
  // 10.1 addition: exit 0 must imply the validation ran — no `||` before it, no earlier exit/exec/return.
  const first = hits[0];
  const skipped = segments.slice(0, first).some(s => s.op === '||' || /^\s*(?:exit|return|exec)\b/.test(s.text));
  if (skipped) return { provable: false, reason: 'validation_may_not_run' };
  // The tool itself can be replaced: traps, aliases, functions, shopt/enable, PATH rewrites.
  const last = hits[hits.length - 1];
  // venv activation is the normal workflow — relative, in-repo paths only.
  const activate = /^\s*(?:source|\.)\s+['"]?(?:\.\/)?(?:(?!\.\.\/)\.?[\w-][\w.-]*\/)*bin\/activate['"]?\s*$/;
  const shadow = segments.slice(0, last + 1).some(s => executionAssignments(s.text) || (!activate.test(s.text)
    && /^\s*(?:trap|alias|shopt|enable|hash|source|\.|function)\s|^\s*[A-Za-z_][\w.-]*\s*\(\s*\)|(?:^|\s)(?:export\s+)?PATH=/.test(s.text)));
  if (shadow) return { provable: false, reason: 'validation_shadowable' };
  for (const vi of hits) {
    let end = vi;
    while (end < segments.length && (segments[end].op === '|' || segments[end].op === '|&')) end += 1;
    const after = segments.slice(end).map(s => (s.op === '\n' ? ';' : s.op)).filter(op => op && op !== '|' && op !== '|&');
    if (after.some(op => op !== '&&')) return { provable: false, reason: 'validation_status_not_reported' };
    let pipefail = false;
    for (let i = 0; i < vi; i += 1) { const d = pipefailDelta(segments[i].text); if (d !== null) pipefail = d; }
    if (vi !== end && !pipefail) return { provable: false, reason: 'pipeline_without_pipefail' };
  }
  return { provable: true, reason: null };
}

// Substring matching preserves baseline rejection; exceptions are exact, reviewed names.
const NONCREDENTIAL_NAMES = new Set(['TOKENIZERS_PARALLELISM', 'MAX_TOKENS', 'KEYBOARD_LAYOUT', 'MONKEY']);
const credentialName = (name) => !NONCREDENTIAL_NAMES.has(name)
  && /KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|PASS$|PASS_|CREDENTIAL|AUTH|DATABASE_?URL|(?:^|_)(?:PAT|DSN)(?:$|_)/i.test(name);

/** Credential redaction + head 300 / tail 1200 truncation (optional for explicit-env replay and exit-0 tails). */
function redact(value, { bounded = true } = {}) {
  const out = String(value || '')
    .replace(/\b(sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9_]{8,}|xox[abpr]-[A-Za-z0-9-]{8,}|AKIA[0-9A-Z]{16})\b/g, '[REDACTED]')
    .replace(/(authorization\s*:\s*(?:bearer|basic|token)\s+)[^\s,;'"]+/gi, '$1[REDACTED]')
    .replace(/((?:api[_-]?key|token|password|passwd|secret|private[_-]?key|client[_-]?secret|aws[_-](?:secret[_-]?access[_-]?key|access[_-]?key[_-]?id)|database[_-]?url|[a-z0-9_]*(?:_pat|_dsn)|pat|dsn)\s*[=:]\s*)[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/(--(?:password|token|api[-_]?key|secret)(?:=|\s+))[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]*:[^\s/@]+@/gi, '$1[REDACTED]@');
  const chars = [...out];
  if (!bounded || chars.length <= 1500) return out;
  return `${chars.slice(0, 300).join('')}\n…[truncated ${chars.length - 1500} chars]…\n${chars.slice(-1200).join('')}`;
}

const SCRIPT_RUN = /^\s*(?:npm|pnpm|yarn|bun)\s+run\s+([\w:.-]+)\s*$/;

/**
 * G-001 (gsms): the package.json body of a bare `npm run <name>` whose name is not recognised
 * (`verify` → `npm run lint && … && npm test`), followed through up to 3 such hops; null otherwise.
 * The body is in the source tree, so the record's tree_sha binds it.
 */
function scriptBody(command, cwd) {
  let scripts;
  try { scripts = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8')).scripts || {}; } catch (_) { return null; }
  let current = String(command || '');
  for (let hop = 0; hop < 3 && !classify(current); hop += 1) {
    const name = (current.match(SCRIPT_RUN) || [])[1];
    if (!name || typeof scripts[name] !== 'string') return null;
    current = scripts[name];
  }
  return current === command || !classify(current) ? null : current;
}

/** A PASS that proves: provable, or a pre-G-001 lint record that passed the same policy. */
const passes = (row) => row.exit === 0 && (row.provable === true || (row.kind === 'lint' && row.reason === null));

function file(ctx, sprint = ctx.sprint) {
  return path.join(ctx.runtime, 'evidence', `${sprint}.jsonl`);
}

/** Append one record (O_APPEND single write). Returns the record. */
function append(ctx, fields) {
  if (!ctx.sprint) return null;
  const kind = fields.kind || classify(fields.command) || 'other';
  const verdict = fields.policy || policy(fields.command || '');
  const targetUnknown = fields.target_state && !fields.target_state.tree;
  const explicitEnv = fields.env && Object.keys(fields.env).length > 0;
  const record = {
    schema: 1,
    id: crypto.randomBytes(6).toString('hex'),
    ts: new Date().toISOString(),
    sprint: ctx.sprint,
    source: fields.source,
    platform: fields.platform || null,
    command: explicitEnv ? redact(fields.command, { bounded: false }) : redact(fields.command).slice(0, 500),
    kind,
    exit: Number.isInteger(fields.exit) ? fields.exit : null,
    provable: !targetUnknown && PROVABLE_KINDS.has(kind) && verdict.provable && Number.isInteger(fields.exit),
    reason: targetUnknown ? 'target_tree_unknown' : verdict.reason || (Number.isInteger(fields.exit) ? null : 'exit_code_unknown'),
    tree_sha: fields.tree_sha || null,
    ignore: Array.isArray(fields.ignore) ? fields.ignore : [],
    cwd: path.relative(ctx.root, ctx.cwd) || '.',
    covers: Array.isArray(fields.covers) ? fields.covers : [],
  };
  if (fields.target) record.target = fields.target;
  if (fields.target_state) Object.assign(record, { target_repo: fields.target_state.repo, target_tree: fields.target_state.tree, target_head: fields.target_state.head, target_dirty: fields.target_state.status === null ? null : fields.target_state.status !== '' });
  if (explicitEnv) record.env = Object.fromEntries(Object.entries(fields.env).map(([k, v]) => [k, redact(v, { bounded: false })]));
  // Exact replay input for `athena run --rebind`; left out when redaction would alter it.
  if (Array.isArray(fields.argv) && JSON.stringify(fields.argv).length <= 4000
    && redact(fields.argv.join(' '), { bounded: false }) === fields.argv.join(' ')) record.argv = fields.argv;
  if (fields.vm) Object.assign(record, { vm: fields.vm, remote: redact(fields.remote).slice(0, 500) });
  // Ledger diet: a pass keeps only its last 200 chars; a failure keeps head 300 + tail 1200.
  if (fields.output !== undefined) record.output = record.exit === 0 ? [...redact(fields.output, { bounded: false })].slice(-200).join('') : redact(fields.output);
  const target = file(ctx);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.appendFileSync(target, `${JSON.stringify(record)}\n`, { encoding: 'utf8', mode: 0o600 });
  return record;
}

function read(ctx, sprint = ctx.sprint) {
  let text;
  try { text = fs.readFileSync(file(ctx, sprint), 'utf8'); } catch (_) { return []; }
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try { rows.push(JSON.parse(line)); } catch (_) { /* torn line */ }
  }
  return rows.filter(row => row && row.sprint === sprint);
}

/** PASS records valid for tree: provable, exit 0, same tree_sha computed with the same ignore list. */
function valid(ctx, tree, { ignore = [] } = {}) {
  const key = JSON.stringify(ignore);
  return read(ctx).filter(row => passes(row) && row.tree_sha === tree && JSON.stringify(row.ignore || []) === key
    && (row.target_tree === undefined || (row.target_tree && row.target_tree === targetTree(row.target))));
}

module.exports = { classify, classifySegment, policy, scriptBody, passes, credentialName, redact, append, read, valid, file, PROVABLE_KINDS, MINIMUM_KINDS, EXECUTION_ENV };
