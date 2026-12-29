// Builds src/places.tsv, the offline place list behind "City or town" in the location sheet.
//
// Source: GeoNames, https://www.geonames.org/, licensed CC BY 4.0.
//   https://download.geonames.org/export/dump/cities15000.zip  (unzip to cities15000.txt)
//   https://download.geonames.org/export/dump/admin1CodesASCII.txt
//   https://download.geonames.org/export/dump/countryInfo.txt
// Last built from the dump downloaded on 2026-12-29.
//
// Usage (run from internal/webui, with the downloads kept in their own directory):
//   node scripts/build-places.mjs <cities15000.txt> <admin1CodesASCII.txt> <countryInfo.txt> src/places.tsv
//
// The downloads are treated as untrusted: every field is checked, control characters are
// removed, and rows that do not parse are skipped. The output is plain text, sorted by
// population so the likeliest match comes first. Lines starting with # are comments, lines
// starting with @ map a country code to its name, and every other line is one place:
//   name <TAB> ASCII name, empty when the same <TAB> region <TAB> country code <TAB> lat <TAB> lon <TAB> population
import { readFile, writeFile } from 'node:fs/promises';

// A population floor and no city districts (PPLX) or historical places keep the file near
// 300 KB gzipped; the nearest larger town is close enough for pass predictions.
const MIN_POPULATION = Number(process.env.MIN_POPULATION ?? 35000);
const SKIP_FEATURES = new Set(['PPLX', 'PPLH', 'PPLQ', 'PPLW']);
const DOWNLOADED = '2026-12-29';
const [citiesPath, admin1Path, countriesPath, outPath] = process.argv.slice(2);
if (!outPath) {
  console.error('usage: node scripts/build-places.mjs <cities15000.txt> <admin1CodesASCII.txt> <countryInfo.txt> <out>');
  process.exit(2);
}

// Text from the dump is shown in the page, so keep it short and free of separators and controls.
function clean(text, max = 80) {
  return String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

const rows = (text) => text.split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split('\t'));

const countries = new Map();
for (const fields of rows(await readFile(countriesPath, 'utf8'))) {
  const code = fields[0];
  const label = clean(fields[4]);
  if (/^[A-Z]{2}$/.test(code) && label) countries.set(code, label);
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
  places.push({ name, ascii: ascii === name ? '' : ascii, region: region === name ? '' : region, country, lat, lon, population });
}
places.sort((a, b) => b.population - a.population || a.name.localeCompare(b.name));

const used = new Set(places.map((place) => place.country));
const header = [
  '# Places from GeoNames (https://www.geonames.org/), CC BY 4.0. Built by scripts/build-places.mjs.',
  `# cities15000 with population >= ${MIN_POPULATION}, no city districts, downloaded ${DOWNLOADED}. Columns: name, ASCII name, region, country, lat, lon, population.`,
  ...[...countries].filter(([code]) => used.has(code)).sort().map(([code, label]) => `@${code}\t${label}`),
];
// Two decimals is about 1 km, finer than a pass prediction needs. Population only ranks
// matches, so two significant figures are enough and compress far better.
const rounded = (value) => Number(value.toPrecision(2));
const lines = places.map((p) => [p.name, p.ascii, p.region, p.country, p.lat.toFixed(2), p.lon.toFixed(2), rounded(p.population)].join('\t'));
await writeFile(outPath, `${[...header, ...lines].join('\n')}\n`);
console.log(`${places.length} places written to ${outPath}, ${skipped} rows skipped.`);
