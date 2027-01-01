// Locks in design clean-ups: lowers src/utils/designBaseline.json to today's
// counts. It never raises a count unless you pass --reset.
//   npx tsx scripts/designBaseline.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { countAll, total, type Counts } from '../src/utils/designLint';

const root = fileURLToPath(new URL('..', import.meta.url));
const path = `${root}src/utils/designBaseline.json`;
const reset = process.argv.includes('--reset') || !existsSync(path);
const base: Counts = reset ? {} : JSON.parse(readFileSync(path, 'utf8'));
const now = countAll(root);
const next: Counts = {};
for (const [file, rules] of Object.entries(now)) {
  for (const [rule, n] of Object.entries(rules)) {
    const keep = reset ? n : Math.min(n, base[file]?.[rule] ?? 0);
    if (keep > 0) (next[file] ??= {})[rule] = keep;
  }
}
writeFileSync(path, JSON.stringify(next, null, 1) + '\n');
console.log(`Design baseline: ${total(base)} → ${total(next)} known issues`);
