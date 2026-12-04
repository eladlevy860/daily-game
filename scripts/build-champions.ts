// Builds worker/games/champ/data/champions.json for Champion-dle, and docs/champion-data-report.md.
// Usage: node scripts/build-champions.ts [cacheDir]
//
// Sources (cross-checked, disagreements go to the report; nothing is guessed):
//  - Riot Data Dragon (ddragon.leagueoflegends.com): latest version, champion names/ids/icons,
//    partype (resource) and attack range (melee <= 300, else ranged).
//  - League of Legends Wiki, Module:ChampionData/data: release date, resource, range type, positions.
//  - League of Legends Wiki, Universe:<Champion> infoboxes: species, pronoun (gender), region(s).
//  - Riot Universe (universe-meeps.leagueoflegends.com) search index: each champion's primary faction.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const CACHE = process.argv[2] ?? join(ROOT, '.cache', 'champions');
mkdirSync(CACHE, { recursive: true });

async function get(url: string, file: string): Promise<string> {
  const p = join(CACHE, file);
  if (existsSync(p)) return readFileSync(p, 'utf8');
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': 'daily-game-data-builder (private hobby project)' } });
    if (r.ok) {
      const t = await r.text();
      writeFileSync(p, t);
      await new Promise((res) => setTimeout(res, 250)); // be polite
      return t;
    }
    if (r.status === 404) return '';
    await new Promise((res) => setTimeout(res, 1000 * (attempt + 1)));
  }
  throw new Error(`fetch failed: ${url}`);
}

// ------------------------------------------------------------------ tiny Lua table parser
function parseLua(src: string): unknown {
  let i = src.indexOf('return');
  i += 6;
  const ws = () => {
    for (;;) {
      while (i < src.length && /\s|,|;/.test(src[i])) i++;
      if (src.startsWith('--', i)) while (i < src.length && src[i] !== '\n') i++;
      else break;
    }
  };
  const value = (): unknown => {
    ws();
    const c = src[i];
    if (c === '{') {
      i++;
      const obj: Record<string, unknown> = {};
      const arr: unknown[] = [];
      let isArr = true;
      for (;;) {
        ws();
        if (src[i] === '}') {
          i++;
          break;
        }
        if (src[i] === '[') {
          i++;
          const k = value();
          ws();
          i++; // ]
          ws();
          i++; // =
          const v = value();
          if (typeof k === 'number') arr[k - 1] = v;
          else {
            isArr = false;
            obj[String(k)] = v;
          }
        } else if (/[A-Za-z_]/.test(src[i]) && /^[A-Za-z_]\w*\s*=/.test(src.slice(i, i + 60))) {
          const m = /^([A-Za-z_]\w*)\s*=/.exec(src.slice(i))!;
          i += m[0].length;
          isArr = false;
          obj[m[1]] = value();
        } else arr.push(value());
      }
      return isArr && arr.length ? arr : Object.keys(obj).length ? Object.assign(obj, arr.length ? { _list: arr } : {}) : arr;
    }
    if (c === '"' || c === "'") {
      let s = '';
      i++;
      while (src[i] !== c) {
        if (src[i] === '\\') i++;
        s += src[i++];
      }
      i++;
      return s;
    }
    const kw = /^(true|false|nil)\b/.exec(src.slice(i));
    if (kw) {
      i += kw[0].length;
      return kw[0] === 'true' ? true : kw[0] === 'false' ? false : null;
    }
    // numbers, sometimes written as arithmetic ("84+1000/17")
    const m = /^[-+*/\d.()e ]+/.exec(src.slice(i));
    if (!m) throw new Error(`lua parse error near: ${src.slice(i - 80, i + 40)}`);
    i += m[0].length;
    return Number(Function(`"use strict";return (${m[0]})`)());
  };
  return value();
}

// ------------------------------------------------------------------ wiki infobox helpers
/** An infobox field; values can span several lines (bullet lists) until the next "|key =" line. */
const field = (raw: string, name: string): string => {
  const lines = raw.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^\\|\\s*${name}\\s*=`, 'i').test(l));
  if (start < 0) return '';
  const parts = [lines[start].replace(/^\|[^=]*=/, '')];
  for (let k = start + 1; k < lines.length && !/^\s*(\||\}\})/.test(lines[k]); k++) parts.push(lines[k]);
  return parts
    .join('\n')
    .replace(/<s>[\s\S]*?<\/s>/g, '') // struck through = former
    .replace(/<small>[\s\S]*?<\/small>/g, '')
    .trim();
};
/** "[[Universe:Vesani|Vesani]]" / "{{fi|Ionia}}" / plain → list of display names */
function names(v: string): string[] {
  const out: string[] = [];
  const clean = v.replace(/<ref[^>]*\/>|<ref[^>]*>.*?<\/ref>/g, '').replace(/<br\s*\/?>/g, ',');
  for (const m of clean.matchAll(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]|\{\{fi\|([^}|]+)[^}]*\}\}|\{\{[a-z]+\|([^}|]+)[^}]*\}\}/gi))
    out.push((m[1] ?? m[2] ?? m[3]).trim());
  if (out.length === 0)
    clean
      .replace(/\{\{[^}]*\}\}/g, '')
      .replace(/<[^>]+>/g, '\n')
      .split(/,|;|\n/)
      .map((s) => s.replace(/^[*#\s]+/, ''))
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => out.push(s));
  return out;
}

// The wiki names specific peoples (e.g. Ahri is "Vesani", a vastayan tribe). Group them into the broad
// species players know. Every regrouping is written to the report.
const SPECIES: Record<string, string> = {
  // vastayan tribes
  Vesani: 'Vastaya', Lhotlan: 'Vastaya', 'Oovi-Kat': 'Vastaya', Shimon: 'Vastaya', Marai: 'Vastaya', Kiilash: 'Vastaya', Bryni: 'Vastaya',
  // golems and constructs
  Techmaturgical: 'Golem', 'Blood Golem': 'Golem', 'Elemental Golem': 'Golem', 'Ooze Golem': 'Golem', Petricite: 'Golem',
  // undead
  Wraith: 'Undead', Revenant: 'Undead',
  // the Void
  "Xer'Sai": 'Voidborn',
  // dragons
  'Celestial Dragon': 'Dragon', 'Terrestrial Dragon': 'Dragon',
  // Shuriman Ascended (God-Warriors are Ascended)
  'God-Warrior': 'Ascended',
  // nature / dream spirits
  'Fae Fawn': 'Spirit', 'Spirit Tree': 'Spirit', Treant: 'Spirit', 'Reincarnated Spirit': 'Spirit',
  // others
  'Chemical beast': 'Chemically Altered', 'Plague Rat': 'Rat',
};

// ------------------------------------------------------------------ main
const versions = JSON.parse(await get('https://ddragon.leagueoflegends.com/api/versions.json', 'versions.json')) as string[];
const V = versions[0];
const dd = JSON.parse(await get(`https://ddragon.leagueoflegends.com/cdn/${V}/data/en_US/champion.json`, `champion-${V}.json`)).data as Record<
  string,
  { id: string; key: string; name: string; partype: string; stats: { attackrange: number } }
>;
const wiki = parseLua(await get('https://wiki.leagueoflegends.com/en-us/Module:ChampionData/data?action=raw', 'championdata.lua')) as Record<string, any>;
const uni = JSON.parse(await get('https://universe-meeps.leagueoflegends.com/v1/en_us/search/index.json', 'universe-search.json')) as {
  champions: { name: string; slug: string; 'associated-faction-slug': string }[];
  factions: { name: string; slug: string }[];
};
const factionName = Object.fromEntries(uni.factions.map((f) => [f.slug, f.name]));

const report: string[] = [];
const note = (champ: string, msg: string) => report.push(`- **${champ}**: ${msg}`);

const wikiByApi = new Map(Object.entries(wiki).map(([name, w]) => [String(w.apiname), { name, w }]));

const out = [];
for (const c of Object.values(dd).sort((a, b) => a.name.localeCompare(b.name))) {
  const wk = wikiByApi.get(c.id);
  if (!wk) {
    note(c.name, 'missing from the wiki ChampionData module: SKIPPED');
    continue;
  }
  const w = wk.w;
  let page = '';
  for (const title of [wk.name, c.name, wk.name.split(' & ')[0], c.id])
    if (!page) page = await get(`https://wiki.leagueoflegends.com/en-us/Universe:${encodeURIComponent(title.replace(/ /g, '_'))}?action=raw`, `universe-${title.replace(/[^\w]/g, '_')}.txt`);
  if (!page) note(c.name, `no Universe:${wk.name} page on the wiki`);

  // gender from the pronoun field
  const pronoun = field(page, 'pronoun');
  const first = /\b(she|he|they|it)\b/i.exec(pronoun.replace(/\{\{tt\|/i, ''))?.[1]?.toLowerCase();
  const gender = first === 'she' ? 'Female' : first === 'he' ? 'Male' : first ? 'Other' : '';
  if (/\b(she|he|they|it)\b[\s\S]*\b(she|he|they|it)\b/i.test(pronoun.replace(/\/\w+/g, '')))
    note(c.name, `several pronouns on the wiki ("${pronoun.replace(/\s+/g, ' ').slice(0, 80)}"): used the first → ${gender}`);
  let gender2 = gender;
  if (!gender) {
    // no pronoun field: count the pronouns the wiki's own biography uses for them
    const bio = page.replace(/\{\{[^}]*\}\}|\[\[[^\]]*\]\]|<[^>]+>/g, ' ').toLowerCase();
    const she = (bio.match(/\b(she|her|herself)\b/g) ?? []).length;
    const he = (bio.match(/\b(he|him|his|himself)\b/g) ?? []).length;
    gender2 = she > he * 2 ? 'Female' : he > she * 2 ? 'Male' : '';
    note(c.name, `no pronoun field on the wiki; its biography uses she/her ${she}× and he/him ${he}× → ${gender2 || 'UNDECIDED (fix by hand)'}`);
  }
  if (gender === 'Other') note(c.name, `pronoun "${pronoun}" → gender "Other"`);

  // species
  const rawSpecies = [...new Set(names(field(page, 'species')))];
  const species = [...new Set(rawSpecies.map((x) => SPECIES[x] ?? x))];
  for (const x of rawSpecies) if (SPECIES[x] && SPECIES[x] !== x) note(c.name, `species "${x}" grouped as "${SPECIES[x]}"`);
  if (!species.length) note(c.name, 'no species on the wiki');

  // regions: wiki region field, cross-checked with Riot Universe's primary faction
  const region = (r: string) => (/^unaffiliated$/i.test(r) ? 'Runeterra' : r.replace(/^the /i, '').replace(/^Void$/, 'The Void'));
  const regions = [...new Set(names(field(page, 'region')).map(region))].filter((r) => !/^(unknown|none)$/i.test(r));
  const u = uni.champions.find((x) => x.name.toLowerCase() === c.name.toLowerCase() || x.slug === c.id.toLowerCase());
  const uFaction = u ? region(factionName[u['associated-faction-slug']] ?? u['associated-faction-slug']) : '';
  if (!u) note(c.name, 'not found in the Riot Universe index');
  else if (uFaction && !regions.some((r) => r.toLowerCase() === uFaction.toLowerCase()))
    note(c.name, `Riot Universe faction "${uFaction}" not in wiki regions [${regions.join(', ')}] — ${uFaction === 'Runeterra' && regions.length ? 'kept the wiki regions' : 'added'}`);
  // Riot's own faction wins, except "unaffiliated" (= Runeterra) when the wiki names real regions
  if (uFaction && !regions.some((r) => r.toLowerCase() === uFaction.toLowerCase()) && !(uFaction === 'Runeterra' && regions.length))
    regions.unshift(uFaction);
  if (!regions.length) note(c.name, 'no region anywhere: "Runeterra"');

  // range: DDragon attack range vs the wiki range type
  const ddRange = c.stats.attackrange <= 300 ? 'Melee' : 'Ranged';
  const wRange = String(w.rangetype ?? '');
  if (wRange && wRange !== ddRange) note(c.name, `range: Data Dragon says ${ddRange} (${c.stats.attackrange}), wiki says ${wRange} — using the wiki`);
  const range = wRange || ddRange;

  // resource: Data Dragon partype vs wiki resource
  const ddRes = c.partype || 'None';
  const wRes = String(w.resource ?? '');
  const norm = (r: string) => (/^(none|)$/i.test(r) ? 'Manaless' : r);
  if (norm(wRes || ddRes).toLowerCase() !== norm(ddRes).toLowerCase())
    note(c.name, `resource: Data Dragon "${ddRes}", wiki "${wRes}" — using the wiki`);
  const resource = norm(wRes || ddRes);

  const positions: string[] = (Array.isArray(w.external_positions) && w.external_positions.length ? w.external_positions : w.client_positions) ?? [];
  if (!positions.length) note(c.name, 'no positions on the wiki');
  const year = Number(String(w.date ?? '').slice(0, 4));
  if (!year) note(c.name, 'no release date on the wiki');

  out.push({
    id: c.id,
    name: c.name,
    gender: gender2,
    positions: positions.map((p) => (p === 'Bottom' ? 'Bottom' : p)),
    species,
    resource,
    range,
    regions: regions.length ? regions : ['Runeterra'],
    year,
  });
}
for (const name of Object.keys(wiki)) if (![...Object.values(dd)].some((c) => c.id === wiki[name].apiname)) note(name, 'on the wiki but not in Data Dragon (unreleased?): skipped');

writeFileSync(join(ROOT, 'worker/games/champ/data/champions.json'), JSON.stringify({ version: V, champions: out }, null, 0).replace(/\},\{/g, '},\n{') + '\n');
// public roster for the guess box (names + icon ids only, no attributes)
writeFileSync(
  join(ROOT, 'shared/games/champ/roster.json'),
  JSON.stringify({ version: V, champions: out.map((c) => ({ id: c.id, name: c.name })) }) + '\n',
);
writeFileSync(
  join(ROOT, 'docs/champion-data-report.md'),
  `# Champion-dle data report\n\nBuilt from Data Dragon ${V}, the LoL Wiki (Module:ChampionData + Universe pages) and the Riot Universe index.\n` +
    `${out.length} champions. Notes and disagreements between sources (please skim these):\n\n${report.join('\n')}\n`,
);
console.log(`${out.length} champions, ${report.length} notes, Data Dragon ${V}`);
