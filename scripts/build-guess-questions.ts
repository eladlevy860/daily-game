// Build worker/games/guess/data/questions.json from scripts/guess-questions.txt.
// Usage: node scripts/build-guess-questions.ts
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync(new URL('./guess-questions.txt', import.meta.url), 'utf8');
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/^(how|what|about|at|if|roughly)\b/g, '')
    .replace(/\b(how|many|much|is|are|the|a|an|of|does|do|did|was|in|on|to|can|by|you|your|be|it|its|what|which)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .slice(0, 5)
    .join('-');

const out: { id: string; emoji: string; q: string; a: number; unit: string }[] = [];
const ids = new Set<string>();
for (const [n, raw] of src.split('\n').entries()) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const parts = line.split('|').map((s) => s.trim());
  if (parts.length !== 4) throw new Error(`line ${n + 1}: expected "emoji | question | answer | unit"`);
  const [emoji, q, a, unit] = parts;
  const value = Number(a);
  if (!(value > 0) || !Number.isFinite(value)) throw new Error(`line ${n + 1}: answer must be a positive number`);
  let id = `q-${slug(q)}`;
  for (let k = 2; ids.has(id); k++) id = `q-${slug(q)}-${k}`;
  ids.add(id);
  out.push({ id, emoji, q, a: value, unit });
}
const json = `[\n${out.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`;
writeFileSync(new URL('../worker/games/guess/data/questions.json', import.meta.url), json);
console.log(`${out.length} questions`);
