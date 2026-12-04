// Builds the Wordle answer + guess lists from free/open word lists.
//   ENABLE (public domain): https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt
//   SCOWL 2020.12.07 (permissive licence, see worker/games/wordle/data/LICENSE-wordlists.txt):
//     https://downloads.sourceforge.net/project/wordlist/SCOWL/2020.12.07/scowl-2020.12.07.tar.gz
// Usage: node scripts/build-wordlists.mjs <path/to/enable1.txt> <path/to/scowl/final>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const [enablePath, scowlFinal] = process.argv.slice(2);
if (!enablePath || !scowlFinal) {
  console.error('usage: node scripts/build-wordlists.mjs <enable1.txt> <scowl/final>');
  process.exit(1);
}

const five = (w) => /^[a-z]{5}$/.test(w);
const readList = (p) =>
  existsSync(p) ? readFileSync(p, 'latin1').split(/\r?\n/).map((w) => w.trim()) : [];

const scowl = (prefixes, levels) => {
  const out = new Set();
  for (const pre of prefixes)
    for (const lvl of levels) for (const w of readList(join(scowlFinal, `${pre}.${lvl}`))) out.add(w);
  return out;
};

const enable = new Set(readList(enablePath).filter(five));
const common = [...scowl(['english-words', 'american-words'], [10, 20, 35])].filter(five);
const broad = [...scowl(['english-words', 'american-words'], [10, 20, 35, 40, 50, 55, 60, 70])].filter(five);
const allWords = new Set([...scowl(['english-words', 'american-words'], [10, 20, 35, 40, 50, 55, 60, 70, 80])]);

// Words we never want as a daily answer (offensive or too obscure); still valid guesses.
const BLOCK = new Set(
  'bitch,whore,slutty,dicks,pussy,penis,vagina,rapist,nigga,negro,fucks,shits,boobs,dildo,porno,horny,semen,sperm,anus,crap,arses,balls,butts,cunts,dyke,fagot,homos,kinky,lesbo,raped,rapes,slags,sluts,spunk,titty,twats,wanks,wanker,nazis,hitler,heroin,bongs,cocks,dicky'.split(','),
);

const isInflection = (w) => {
  // plurals / 3rd person: cats, boxes ; keep words like "glass", "bonus", "basis"
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) {
    if (allWords.has(w.slice(0, -1)) || (w.endsWith('es') && allWords.has(w.slice(0, -2)))) return true;
    if (w.endsWith('ies') && allWords.has(w.slice(0, -3) + 'y')) return true;
  }
  // past tense: baked, tried, stopped-like
  if (w.endsWith('ed')) {
    const stem = w.slice(0, -2);
    if (allWords.has(stem) || allWords.has(stem + 'e') || allWords.has(w.slice(0, -1))) return true;
    if (w.endsWith('ied') && allWords.has(w.slice(0, -3) + 'y')) return true;
    if (stem.length >= 2 && stem.at(-1) === stem.at(-2) && allWords.has(stem.slice(0, -1))) return true;
  }
  // comparatives: nicer, wider (keep "water", "paper" - stems "wat", "pap" aren't words)
  if (w.endsWith('er') && (allWords.has(w.slice(0, -2)) || allWords.has(w.slice(0, -1)))) {
    const s = w.slice(0, -2);
    if (s.length >= 3 && !['ord', 'tim', 'lat', 'aft'].includes(s)) return true;
  }
  // gerunds: using, eking
  if (w.endsWith('ing')) {
    const s = w.slice(0, -3);
    if (allWords.has(s) || allWords.has(s + 'e')) return true;
  }
  return false;
};

const answers = [...new Set(common)]
  .filter((w) => !BLOCK.has(w) && !isInflection(w))
  .sort();
const guesses = [...new Set([...enable, ...broad, ...answers])].sort();

const out = 'worker/games/wordle/data';
writeFileSync(join(out, 'answers.json'), JSON.stringify(answers));
// Guess list is public on purpose (client checks validity instantly); it contains every answer
// among ~14k other words, so it reveals nothing about today's word.
writeFileSync('shared/games/wordle/guesses.json', JSON.stringify(guesses));
console.log(`answers: ${answers.length}, guesses: ${guesses.length}`);
