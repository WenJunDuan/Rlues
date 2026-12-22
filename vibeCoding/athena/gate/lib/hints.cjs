'use strict';
// Hints a hook gives the model: each reason once per session, and a byte budget for all of them together.
// Kept in .runtime/hints.json (the newest sessions); best-effort — a lost write only repeats a hint.
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 1500; // per session, everything the hooks add after the session start
const DAY = 24 * 3600 * 1000;
const SESSIONS = 60; // sessions and their sub-agents

const file = (ctx) => path.join(ctx.runtime, 'hints.json');
function load(ctx) { try { return JSON.parse(fs.readFileSync(file(ctx), 'utf8')) || {}; } catch (_) { return {}; } }

/** Has this session been given (or counted) `key`? Records it; `text` is charged to the budget. */
function first(ctx, session, key, text = '') {
  const all = load(ctx);
  const id = session || '-';
  const known = all[id];
  const s = known && (session || Date.now() - known.at < DAY) ? known : { keys: [], bytes: 0 }; // Pi sends no session id: one day stands for it
  if (s.keys.includes(key)) return false;
  const bytes = s.bytes + Buffer.byteLength(text);
  if (text && bytes > MAX_BYTES) return false;
  const next = { ...all, [id]: { keys: [...s.keys, key], bytes, at: Date.now() } };
  const keep = Object.entries(next).sort((a, b) => b[1].at - a[1].at).slice(0, SESSIONS);
  try {
    fs.mkdirSync(ctx.runtime, { recursive: true });
    const tmp = `${file(ctx)}.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(keep)), { mode: 0o600 });
    fs.renameSync(tmp, file(ctx));
  } catch (_) { /* best-effort */ }
  return true;
}

module.exports = { first, MAX_BYTES };
