import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { createPlaceIndex, foldText, parsePlaces, placeLabel, searchPlaces } from './places.js';

const SAMPLE = [
  '# Places from GeoNames, CC BY 4.0.',
  '@BR\tBrazil',
  '@FR\tFrance',
  '@LU\tLuxembourg',
  '@US\tUnited States',
  '@DE\tGermany',
  'São Paulo\tSao Paulo\t\tBR\t-23.55\t-46.64\t12000000',
  'Paris\t\tÎle-de-France\tFR\t48.85\t2.35\t2100000',
  'Parma\t\tEmilia-Romagna\tFR\t44.80\t10.33\t180000',
  'Pasadena\t\tCalifornia\tUS\t34.15\t-118.14\t140000',
  'Paris\t\tTexas\tUS\t33.66\t-95.56\t25000',
  'Luxembourg\t\t\tLU\t49.61\t6.13\t77000',
  'Düsseldorf\tDuesseldorf\tNorth Rhine-Westphalia\tDE\t51.22\t6.78\t620000',
  'Frankfurt am Main\t\tHesse\tDE\t50.12\t8.68\t650000',
  'broken line',
  'Nowhere\t\t\tFR\tnot-a-number\t2\t10',
].join('\n');
const places = parsePlaces(SAMPLE);
const names = (list) => list.map((place) => `${place.name}, ${place.country}`);

test('folding removes accents, case and punctuation', () => {
  assert.equal(foldText('São Paulo'), 'sao paulo');
  assert.equal(foldText('  DÜSSELDORF '), 'dusseldorf');
  assert.equal(foldText("Saint-Étienne"), 'saint etienne');
  assert.equal(foldText('Straße'), 'strasse');
  assert.equal(foldText('Łódź'), 'lodz');
  assert.equal(foldText('København'), 'kobenhavn');
  assert.equal(foldText('北京'), '北京');
});

test('the list parses countries and places and skips broken lines', () => {
  assert.equal(places.length, 8);
  const paris = places[1];
  assert.deepEqual({ name: paris.name, region: paris.region, country: paris.country, lat: paris.lat, lon: paris.lon }, { name: 'Paris', region: 'Île-de-France', country: 'France', lat: 48.85, lon: 2.35 });
  assert.equal(placeLabel(paris), 'Île-de-France, France');
  assert.equal(placeLabel(places.find((place) => place.name === 'Luxembourg')), 'Luxembourg');
  assert.equal(placeLabel({ name: 'Zürich', region: 'Zurich', country: 'Switzerland' }), 'Switzerland');
});

test('prefix matches rank by population, and an exact name comes first', () => {
  assert.deepEqual(names(searchPlaces(places, 'par')), ['Paris, France', 'Parma, France', 'Paris, United States']);
  assert.deepEqual(names(searchPlaces(places, 'paris')), ['Paris, France', 'Paris, United States']);
  assert.deepEqual(names(searchPlaces(places, 'pa')), ['Paris, France', 'Parma, France', 'Pasadena, United States', 'Paris, United States', 'São Paulo, Brazil']);
});

test('matching ignores accents and works on the ASCII spelling', () => {
  assert.deepEqual(names(searchPlaces(places, 'sao p')), ['São Paulo, Brazil']);
  assert.deepEqual(names(searchPlaces(places, 'Düss')), ['Düsseldorf, Germany']);
  assert.deepEqual(names(searchPlaces(places, 'dues')), ['Düsseldorf, Germany']);
  assert.deepEqual(names(searchPlaces(places, 'dus')), ['Düsseldorf, Germany']);
});

test('a later word matches after prefixes, and short queries need a prefix', () => {
  assert.deepEqual(names(searchPlaces(places, 'main')), ['Frankfurt am Main, Germany']);
  assert.deepEqual(names(searchPlaces(places, 'aul')), ['São Paulo, Brazil']);
  assert.deepEqual(searchPlaces(places, 'au'), []);
  assert.deepEqual(searchPlaces(places, '   '), []);
  assert.equal(searchPlaces(places, 'pa', 2).length, 2);
});

test('the list is fetched once, on demand, and a failure can be retried', async () => {
  const calls = [];
  let fail = true;
  const index = createPlaceIndex(async (url) => {
    calls.push(url);
    if (fail) return { ok: false, status: 503 };
    return { ok: true, text: async () => SAMPLE };
  });
  assert.equal(index.loaded(), false);
  await assert.rejects(index.load(), /could not be loaded \(503\)/);
  fail = false;
  const [first, second] = await Promise.all([index.load(), index.load()]);
  assert.equal(first, second);
  assert.deepEqual(calls, ['places.tsv', 'places.tsv']);
  assert.equal(first.length, 8);
});

test('the bundled list parses, stays small and credits GeoNames', () => {
  const url = new URL('./places.tsv', import.meta.url);
  const text = readFileSync(url, 'utf8');
  assert.match(text.split('\n')[0], /GeoNames.*CC BY 4\.0/);
  assert.ok(statSync(url).size < 900 * 1024);
  const all = parsePlaces(text);
  assert.ok(all.length > 10000);
  assert.ok(all.every((place) => Math.abs(place.lat) <= 90 && Math.abs(place.lon) <= 180 && place.name.length <= 80));
  assert.equal(searchPlaces(all, 'Luxembourg')[0].country, 'Luxembourg');
  assert.equal(searchPlaces(all, 'zurich')[0].name, 'Zürich');
  assert.equal(searchPlaces(all, 'new york')[0].region, 'New York');
});
