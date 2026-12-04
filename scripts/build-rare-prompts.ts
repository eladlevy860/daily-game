// Builds worker/games/rare/data/prompts.json from the hand-written lists in scripts/rare-prompts/*.txt.
// Usage: node scripts/build-rare-prompts.ts   (Node 22+ runs TypeScript directly)
//
// Source format (one prompt per block):
//   == fruit | 🍓 | Name a fruit
//   1: apple, banana, orange            (tier 1 = what most people say first)
//   2: strawberry, grape, ...
//   ...
//   6: salak, jabuticaba, ...           (tier 6 = the rarest valid answers)
// Aliases use "|":  kiwi|kiwifruit.   Lines starting with # are comments.
//
// Checks: every prompt has an id/text, tier 1 and some tier 5-6 answers, no answer appears twice
// (including aliases, plurals and across tiers), and warns when two different answers are so close
// that a typo of one could match the other.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerKeys, editDistance, tolerance } from '../shared/fuzzy.ts';

const SRC = join(import.meta.dirname, 'rare-prompts');
const OUT = join(import.meta.dirname, '..', 'worker', 'games', 'rare', 'data', 'prompts.json');

interface Prompt {
  id: string;
  prompt: string;
  emoji: string;
  answers: Record<string, string[]>;
}

const prompts: Prompt[] = [];
const errors: string[] = [];
const warnings: string[] = [];

for (const file of readdirSync(SRC).filter((f) => f.endsWith('.txt')).sort()) {
  let cur: Prompt | null = null;
  readFileSync(join(SRC, file), 'utf8')
    .split('\n')
    .forEach((line, n) => {
      const where = `${file}:${n + 1}`;
      line = line.trim();
      if (!line || line.startsWith('#')) return;
      if (line.startsWith('==')) {
        const [id, emoji, text] = line.slice(2).split('|').map((s) => s.trim());
        if (!id || !emoji || !text || !/^[a-z0-9-]+$/.test(id)) errors.push(`${where}: bad header`);
        cur = { id, emoji, prompt: text, answers: {} };
        prompts.push(cur);
        return;
      }
      const m = /^([1-6]):\s*(.*)$/.exec(line);
      if (!m || !cur) return void errors.push(`${where}: cannot parse "${line.slice(0, 40)}"`);
      const items = m[2].split(',').map((s) => s.trim().replace(/\s*\|\s*/g, '|')).filter(Boolean);
      (cur as Prompt).answers[m[1]] = [...((cur as Prompt).answers[m[1]] ?? []), ...items];
    });
}

const ids = new Set<string>();
let total = 0;
for (const p of prompts) {
  if (ids.has(p.id)) errors.push(`duplicate prompt id ${p.id}`);
  ids.add(p.id);
  if (!p.answers['1']?.length) errors.push(`${p.id}: no tier 1 answers`);
  if (!(p.answers['5']?.length || p.answers['6']?.length)) warnings.push(`${p.id}: no tier 5/6 answers`);
  const seen = new Map<string, string>();
  const entries: { name: string; keys: string[] }[] = [];
  for (const [tier, list] of Object.entries(p.answers))
    for (const raw of list) {
      const names = raw.split('|');
      const keys = [...new Set(names.flatMap((x) => answerKeys(x)))];
      if (keys.length === 0) errors.push(`${p.id}: empty answer in tier ${tier}`);
      for (const k of keys) {
        const prev = seen.get(k);
        if (prev && prev !== raw) errors.push(`${p.id}: "${raw}" (tier ${tier}) duplicates "${prev}"`);
        seen.set(k, raw);
      }
      entries.push({ name: raw, keys });
      total++;
    }
  // near-collisions: a typo of one answer could be read as another
  for (let i = 0; i < entries.length; i++)
    for (let j = i + 1; j < entries.length; j++)
      for (const a of entries[i].keys)
        for (const b of entries[j].keys) {
          const tol = Math.min(tolerance(a.length), tolerance(b.length));
          if (tol > 0 && Math.min(a.length, b.length) > 4 && editDistance(a, b, tol) <= tol)
            warnings.push(`${p.id}: "${entries[i].name}" ~ "${entries[j].name}"`);
        }
}

for (const w of warnings) console.warn(`warn: ${w}`);
if (errors.length) {
  for (const e of errors) console.error(`ERROR: ${e}`);
  process.exit(1);
}
writeFileSync(OUT, JSON.stringify(prompts, null, 0).replace(/\},\{/g, '},\n{') + '\n');
const sizes = prompts.map((p) => Object.values(p.answers).flat().length).sort((a, b) => a - b);
console.log(
  `${prompts.length} prompts, ${total} answers (min ${sizes[0]}, median ${sizes[Math.floor(sizes.length / 2)]}, max ${sizes.at(-1)}), ` +
    `${sizes.filter((n) => n >= 30).length} big enough for Pass the Puffer → ${OUT}`,
);
