// Builds src/places.tsv, the offline place list behind "City or town" in the location sheet.
//
// Source: GeoNames, https://www.geonames.org/, licensed CC BY 4.0.
//   https://download.geonames.org/export/dump/cities15000.zip  (unzip to cities15000.txt)
//   https://download.geonames.org/export/dump/admin1CodesASCII.txt
//   https://download.geonames.org/export/dump/countryInfo.txt
//   https://download.geonames.org/export/dump/alternateNamesV2.zip  (unzip to alternateNamesV2.txt)
// Last built from the dump downloaded on 2026-12-29.
//
// Usage (run from internal/webui, with the downloads kept in their own directory):
//   node scripts/build-places.mjs <cities15000.txt> <admin1CodesASCII.txt> <countryInfo.txt> <alternateNamesV2.txt> src/places.tsv
//
// The downloads are treated as untrusted: every field is checked, control characters are
// removed, and rows that do not parse are skipped. The output is plain text, sorted by
// population so the likeliest match comes first. Lines starting with # are comments, lines
// starting with @ map a country code to its name, and every other line is one place:
//   name <TAB> ASCII name, empty when the same <TAB> region <TAB> country code <TAB> lat <TAB> lon <TAB> population <TAB> other names
// Other names are separated by |, so "München" and "Monaco di Baviera" also find Munich.
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { foldText } from '../src/places.js';

// A population floor and no city districts (PPLX) or historical places keep the file near
// 300 KB gzipped; the nearest larger town is close enough for pass predictions.
const MIN_POPULATION = Number(process.env.MIN_POPULATION ?? 35000);
const SKIP_FEATURES = new Set(['PPLX', 'PPLH', 'PPLQ', 'PPLW']);
const DOWNLOADED = '2026-12-29';
// At most this many other names per place keeps the file under 400 KB gzipped. Big cities
// have the most names in other languages, so smaller places get fewer slots.
const MAX_ALTERNATES = Number(process.env.MAX_ALTERNATES ?? 6);
const alternateSlots = (population) => (population >= 500000 ? MAX_ALTERNATES : population >= 100000 ? MAX_ALTERNATES - 2 : MAX_ALTERNATES - 4);
const MAX_ALTERNATE_LENGTH = 40;
// A name used by one other language only ("Tochiu" for Tokyo) needs a second language,
// a native or preferred use, or no language tag to be kept.
const MIN_ALTERNATE_SCORE = Number(process.env.MIN_ALTERNATE_SCORE ?? 10);
// Codes, links and postcodes are not names a person types.
const SKIP_LANGUAGES = new Set(['link', 'wkdt', 'iata', 'icao', 'faac', 'post', 'unlc', 'tcid', 'abbr', 'phon', 'fr_1793']);
const [citiesPath, admin1Path, countriesPath, alternatesPath, outPath] = process.argv.slice(2);
if (!outPath) {
  console.error('usage: node scripts/build-places.mjs <cities15000.txt> <admin1CodesASCII.txt> <countryInfo.txt> <alternateNamesV2.txt> <out>');
  process.exit(2);
}

// Text from the dump is shown in the page, so keep it short and free of separators and controls.
function clean(text, max = 80) {
  return String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

const rows = (text) => text.split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split('\t'));

const countries = new Map();
const languages = new Map();
for (const fields of rows(await readFile(countriesPath, 'utf8'))) {
  const code = fields[0];
  const label = clean(fields[4]);
  if (/^[A-Z]{2}$/.test(code) && label) {
    countries.set(code, label);
    languages.set(code, new Set(String(fields[15] ?? '').split(',').map((tag) => tag.trim().split('-')[0].toLowerCase()).filter(Boolean)));
  }
}
const regions = new Map();
for (const fields of rows(await readFile(admin1Path, 'utf8'))) {
  if (/^[A-Z]{2}\.[A-Za-z0-9]{1,20}$/.test(fields[0])) regions.set(fields[0], clean(fields[1]));
}

const places = [];
let skipped = 0;
for (const fields of rows(await readFile(citiesPath, 'utf8'))) {
  const name = clean(fields[1]);
  const ascii = clean(fields[2]);
  const lat = Number(fields[4]);
  const lon = Number(fields[5]);
  const country = fields[8];
  const population = Number(fields[14]);
  if (SKIP_FEATURES.has(fields[7])) {
    skipped += 1;
    continue;
  }
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180
    || !countries.has(country) || !Number.isInteger(population) || population < MIN_POPULATION) {
    skipped += 1;
    continue;
  }
  const region = regions.get(`${country}.${fields[10]}`) ?? '';
  places.push({ id: fields[0], name, ascii: ascii === name ? '' : ascii, region: region === name ? '' : region, country, lat, lon, population });
}

// Other names: Latin script only, so the list stays small and every name is one a Latin
// keyboard can type. Each folded spelling is scored once: the country's own languages first
// ("Wien", "Köln"), then preferred names and romanizations without a language ("Moskva",
// "Al Qāhirah"), then names used by many languages ("Kairo"). Ties keep the GeoNames order.
const LATIN = /^[\p{Script=Latin}\p{M}\p{N} '’.\-()]+$/u;
function usableAlternate(text) {
  return text.length <= MAX_ALTERNATE_LENGTH && LATIN.test(text) && /\p{Lu}/u.test(text) && /\p{L}/u.test(text)
    && !/^[A-Z]{2,4}$/.test(text) && !/https?|www\./i.test(text) && !text.includes('|');
}
const byId = new Map(places.map((place) => [place.id, place]));
const candidates = new Map();
let order = 0;
const lines = createInterface({ input: createReadStream(alternatesPath, 'utf8'), crlfDelay: Infinity });
for await (const line of lines) {
  const fields = line.split('\t');
  const place = byId.get(fields[1]);
  if (!place) continue;
  const language = String(fields[2] ?? '').toLowerCase();
  const text = clean(fields[3]);
  // Colloquial and historic names, and names with an end date, are left out.
  if (SKIP_LANGUAGES.has(language) || fields[6] === '1' || fields[7] === '1' || fields[9] || !usableAlternate(text)) continue;
  const key = foldText(text);
  if (!key) continue;
  const native = language !== '' && languages.get(place.country)?.has(language.split('-')[0]);
  const weight = (native ? 100 : 0) + (fields[4] === '1' ? 30 : 0) + (language === '' ? 40 : 0);
  let byKey = candidates.get(place.id);
  if (!byKey) candidates.set(place.id, (byKey = new Map()));
  let candidate = byKey.get(key);
  if (!candidate) byKey.set(key, (candidate = { key, order: order++, weight: 0, languages: new Set(), spellings: new Map() }));
  candidate.weight = Math.max(candidate.weight, weight);
  candidate.languages.add(language);
  const spelling = candidate.spellings.get(text) ?? { text, score: 0 };
  spelling.score += 1 + weight;
  candidate.spellings.set(text, spelling);
}

let alternateCount = 0;
for (const place of places) {
  const own = [foldText(place.name), foldText(place.ascii || place.name)];
  const ranked = [...(candidates.get(place.id)?.values() ?? [])]
    .map((candidate) => ({ ...candidate, score: candidate.weight + 5 * candidate.languages.size }))
    .filter((candidate) => candidate.score >= MIN_ALTERNATE_SCORE)
    .sort((a, b) => b.score - a.score || a.order - b.order);
  const chosen = [];
  for (const candidate of ranked) {
    if (chosen.length >= alternateSlots(place.population)) break;
    const { key } = candidate;
    // The name already finds "Lungsod ng Cairo" and "Il Cairo", and a prefix search for
    // "El Kahirah" also finds "El Kahira", so neither earns a slot.
    if (own.some((name) => key.startsWith(name) || name.startsWith(key) || key.includes(` ${name}`))) continue;
    if (chosen.some((other) => other.key.startsWith(key))) continue;
    const longer = chosen.findIndex((other) => key.startsWith(other.key));
    const spelling = [...candidate.spellings.values()].sort((a, b) => b.score - a.score)[0].text;
    if (longer >= 0) chosen[longer] = { key, spelling };
    else chosen.push({ key, spelling });
  }
  place.alternates = chosen.map((choice) => choice.spelling);
  alternateCount += chosen.length;
}

places.sort((a, b) => b.population - a.population || a.name.localeCompare(b.name));

const used = new Set(places.map((place) => place.country));
const header = [
  '# Places from GeoNames (https://www.geonames.org/), CC BY 4.0. Built by scripts/build-places.mjs.',
  `# cities15000 with population >= ${MIN_POPULATION}, no city districts, up to ${MAX_ALTERNATES} other Latin-script names (fewer below 500,000 people) from alternateNamesV2, downloaded ${DOWNLOADED}.`,
  '# Columns: name, ASCII name, region, country, lat, lon, population, other names separated by |.',
  ...[...countries].filter(([code]) => used.has(code)).sort().map(([code, label]) => `@${code}\t${label}`),
];
// Two decimals is about 1 km, finer than a pass prediction needs. Population only ranks
// matches, so two significant figures are enough and compress far better.
const rounded = (value) => Number(value.toPrecision(2));
const output = places.map((p) => [p.name, p.ascii, p.region, p.country, p.lat.toFixed(2), p.lon.toFixed(2), rounded(p.population), p.alternates.join('|')].join('\t'));
await writeFile(outPath, `${[...header, ...output].join('\n')}\n`);
console.log(`${places.length} places with ${alternateCount} other names written to ${outPath}, ${skipped} rows skipped.`);
