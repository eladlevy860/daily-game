// Build worker/games/odd/data/words.json from scripts/odd-words.txt.
// Usage: node scripts/build-odd-words.ts
import { readFileSync, writeFileSync } from 'node:fs';

const GRID = 16;
const src = readFileSync(new URL('./odd-words.txt', import.meta.url), 'utf8');
const out: { id: string; name: string; emoji: string; words: string[] }[] = [];
for (const [n, raw] of src.split('\n').entries()) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const [emoji, name, list, extra] = line.split('|').map((s) => s.trim());
  if (!list || extra !== undefined) throw new Error(`line ${n + 1}: expected "emoji | Category | words"`);
  const words = list.split(',').map((w) => w.trim()).filter(Boolean);
  if (words.length !== GRID) throw new Error(`line ${n + 1} (${name}): ${words.length} words, need ${GRID}`);
  const lower = words.map((w) => w.toLowerCase());
  if (new Set(lower).size !== GRID) throw new Error(`line ${n + 1} (${name}): duplicate word`);
  const id = name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  if (out.some((c) => c.id === id)) throw new Error(`line ${n + 1}: duplicate category ${name}`);
  out.push({ id, name, emoji, words });
}
writeFileSync(new URL('../worker/games/odd/data/words.json', import.meta.url), `[\n${out.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`);
console.log(`${out.length} categories`);
