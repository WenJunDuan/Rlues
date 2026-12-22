'use strict';
// athena status --said: what the user typed in one session, messages sent while the agent was working included.
// Those are stored apart from normal messages (Claude Code: a queued_command attachment), so a search for
// user messages alone misses them. Reads the local session record only.
const fs = require('fs');
const os = require('os');
const path = require('path');

const lines = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch (_) { return []; } });
const textOf = (content) => (typeof content === 'string' ? content : (Array.isArray(content) ? content : []).map(x => x.text || (x.type === 'image' || x.type === 'input_image' ? '[图片]' : '')).join(' ')).replace(/\s+/g, ' ').trim();
const newest = (files) => files.map(f => ({ f, at: fs.statSync(f).mtimeMs })).sort((a, b) => b.at - a.at).map(x => x.f);
const list = (dir) => { try { return fs.readdirSync(dir).map(n => path.join(dir, n)); } catch (_) { return []; } };

/** The newest session record of this project: Claude Code by project directory, Codex by the recorded cwd. */
function latest(root, home = os.homedir()) {
  const claude = list(path.join(home, '.claude/projects', root.replace(/[^A-Za-z0-9]/g, '-'))).filter(f => f.endsWith('.jsonl'));
  const days = list(path.join(home, '.codex/sessions')).flatMap(list).flatMap(list).sort().slice(-3);
  const codex = days.flatMap(list).filter(f => f.endsWith('.jsonl') && fs.readFileSync(f, 'utf8').split('\n', 1)[0].includes(`"cwd":${JSON.stringify(root)}`));
  return newest([...claude, ...codex])[0] || null;
}

/** [{at, text, inserted}] in order. */
function said(file) {
  return lines(file).flatMap((d) => {
    if (d.type === 'user' && !d.isMeta && !d.isSidechain && d.origin?.kind === 'human') return [{ at: d.timestamp, text: textOf(d.message?.content), inserted: false }];
    const a = d.attachment;
    if (d.type === 'attachment' && a?.type === 'queued_command' && a.origin?.kind === 'human') return [{ at: d.timestamp, text: textOf(a.prompt), inserted: true }];
    const p = d.payload;
    if (d.type === 'response_item' && p?.type === 'message' && p.role === 'user') {
      const text = textOf(p.content);
      return /^(?:<|# AGENTS)/.test(text) ? [] : [{ at: d.timestamp, text, inserted: false }];
    }
    return [];
  }).filter(m => m.text);
}

function print(root, which, home) {
  const file = which === 'latest' ? latest(root, home) : which;
  if (!file) return { code: 1, text: '没找到这个项目的会话记录；Pi 或别的位置请给出文件：athena status --said <文件>' };
  const all = said(file);
  return { code: 0, text: [`${path.basename(file)}：用户说了 ${all.length} 句，其中运行中插入 ${all.filter(m => m.inserted).length} 句。逐句对照刀单`,
    ...all.map(m => `${String(m.at || '').slice(5, 16)} ${m.inserted ? '插入' : '    '} ${[...m.text].slice(0, 300).join('')}`)].join('\n') };
}

module.exports = { said, latest, print };
