import { readFileSync } from 'node:fs';

const brief = readFileSync(process.argv[2] ?? 0, 'utf8');
const heading = /^[ \t]*#{1,6}[ \t]+(?:\d+[.、 ]+)?验证(?:命令)?[ \t：:]*$/m;
const blocks = brief.split(/(?=^[ \t]*#{1,6}[ \t]+)/m);
const checks = blocks.filter(s => heading.test(s)).map(s => s.replace(heading, ''));
for (const m of brief.matchAll(/^[ \t]*验证(?:命令)?[：:](.*)$/gm)) checks.push(m[1]);

const scoped = checks.join('\n').replace(/(?:不要跑|不跑|禁跑|禁止运行)\s*(?:[\w-]+\s*的\s*)?`?check:full\b`?/g, '');
if (!/[\p{L}\d]/u.test(scoped) || /^(?:待定|待验证|TODO|TBD|无)$/i.test(scoped.trim()) || /\bcheck:full\b/.test(scoped)) {
  console.error('brief-lint：请在「## 验证」下列本刀检查，check:full 留给主 agent。');
  process.exitCode = 1;
}
