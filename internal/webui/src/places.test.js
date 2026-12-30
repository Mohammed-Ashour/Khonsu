import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { test } from 'node:test';
import { createPlaceIndex, foldText, matchedAlias, parsePlaces, placeLabel, placeOptionText, searchPlaces } from './places.js';

const SAMPLE = [
  '# Places from GeoNames, CC BY 4.0.',
  '@BR\tBrazil',
  '@FR\tFrance',
  '@LU\tLuxembourg',
  '@US\tUnited States',
  '@DE\tGermany',
  '@AT\tAustria',
  'São Paulo\tSao Paulo\t\tBR\t-23.55\t-46.64\t12000000',
  'Paris\t\tÎle-de-France\tFR\t48.85\t2.35\t2100000',
  'Parma\t\tEmilia-Romagna\tFR\t44.80\t10.33\t180000',
  'Pasadena\t\tCalifornia\tUS\t34.15\t-118.14\t140000',
  'Paris\t\tTexas\tUS\t33.66\t-95.56\t25000',
  'Luxembourg\t\t\tLU\t49.61\t6.13\t77000',
  'Düsseldorf\tDuesseldorf\tNorth Rhine-Westphalia\tDE\t51.22\t6.78\t620000',
  'Frankfurt am Main\t\tHesse\tDE\t50.12\t8.68\t650000',
  'Munich\t\tBavaria\tDE\t48.14\t11.58\t1300000\tMünchen|Muenchen|Monaco di Baviera',
  'Vienna\t\tVienna\tAT\t48.21\t16.37\t1700000\tWien|Bécs',
  'Köln\tKoeln\tNorth Rhine-Westphalia\tDE\t50.93\t6.95\t960000\tCologne|Kölle',
  'Wiener Neustadt\t\tLower Austria\tAT\t47.81\t16.25\t46000\t',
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
  assert.equal(places.length, 12);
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

test('other names find a place, accents ignored, and the row says which name matched', () => {
  assert.deepEqual(names(searchPlaces(places, 'München')), ['Munich, Germany']);
  assert.deepEqual(names(searchPlaces(places, 'munchen')), ['Munich, Germany']);
  assert.deepEqual(names(searchPlaces(places, 'muen')), ['Munich, Germany']);
  assert.deepEqual(names(searchPlaces(places, 'baviera')), ['Munich, Germany']);
  assert.deepEqual(names(searchPlaces(places, 'Köln')), ['Köln, Germany']);
  assert.deepEqual(names(searchPlaces(places, 'cologne')), ['Köln, Germany']);
  assert.deepEqual(names(searchPlaces(places, 'becs')), ['Vienna, Austria']);
  // Prefix first, then population: Vienna (via Wien) before the smaller Wiener Neustadt.
  assert.deepEqual(names(searchPlaces(places, 'wien')), ['Vienna, Austria', 'Wiener Neustadt, Austria']);
  const munich = places.find((place) => place.name === 'Munich');
  assert.equal(matchedAlias(munich, 'münch'), 'München');
  assert.equal(matchedAlias(munich, 'muench'), 'Muenchen');
  assert.equal(matchedAlias(munich, 'mun'), '');
  assert.deepEqual(placeOptionText(munich, 'münchen'), { title: 'München', detail: 'Munich, Bavaria, Germany' });
  assert.deepEqual(placeOptionText(munich, 'munich'), { title: 'Munich', detail: 'Bavaria, Germany' });
  const vienna = places.find((place) => place.name === 'Vienna');
  assert.deepEqual(placeOptionText(vienna, 'wien'), { title: 'Wien', detail: 'Vienna, Austria' });
  const koln = places.find((place) => place.name === 'Köln');
  assert.deepEqual(placeOptionText(koln, 'cologne'), { title: 'Cologne', detail: 'Köln, North Rhine-Westphalia, Germany' });
  assert.deepEqual(placeOptionText(koln, 'koeln'), { title: 'Köln', detail: 'North Rhine-Westphalia, Germany' });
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
  assert.equal(first.length, 12);
});

test('the bundled list parses, stays small and credits GeoNames', () => {
  const url = new URL('./places.tsv', import.meta.url);
  const text = readFileSync(url, 'utf8');
  assert.match(text.split('\n')[0], /GeoNames.*CC BY 4\.0/);
  assert.ok(statSync(url).size < 1000 * 1024);
  assert.ok(gzipSync(text, { level: 9 }).length <= 400 * 1024);
  const all = parsePlaces(text);
  assert.ok(all.length > 10000);
  assert.ok(all.every((place) => Math.abs(place.lat) <= 90 && Math.abs(place.lon) <= 180 && place.name.length <= 80));
  assert.equal(searchPlaces(all, 'Luxembourg')[0].country, 'Luxembourg');
  assert.equal(searchPlaces(all, 'zurich')[0].name, 'Zürich');
  assert.equal(searchPlaces(all, 'new york')[0].region, 'New York');
  const top = (query) => searchPlaces(all, query)[0];
  assert.deepEqual([top('München').name, top('München').country], ['Munich', 'Germany']);
  assert.equal(matchedAlias(top('München'), 'München'), 'München');
  assert.deepEqual([top('Wien').name, top('Wien').country], ['Vienna', 'Austria']);
  assert.deepEqual([top('Köln').name, top('Köln').country], ['Köln', 'Germany']);
  assert.deepEqual([top('cologne').name, top('cologne').country], ['Köln', 'Germany']);
  assert.equal(matchedAlias(top('cologne'), 'cologne'), 'Cologne');
  assert.deepEqual([top('Moskva').name, top('Moskva').country], ['Moscow', 'Russia']);
  assert.deepEqual([top('Al Qahirah').name, top('Al Qahirah').country], ['Cairo', 'Egypt']);
  assert.deepEqual([top('Lëtzebuerg').name, top('Lëtzebuerg').country], ['Luxembourg', 'Luxembourg']);
});

test('the bundled other names are Latin-script names, not codes, numbers or repeats', () => {
  const all = parsePlaces(readFileSync(new URL('./places.tsv', import.meta.url), 'utf8'));
  const aliases = all.flatMap((place) => place.aliases.filter(Boolean));
  assert.ok(aliases.length > 10000);
  for (const alias of aliases) {
    assert.match(alias, /^[\p{Script=Latin}\p{M}\p{N} '’.\-()]+$/u, alias);
    assert.doesNotMatch(alias, /^[A-Z]{2,4}$|^\d+$|https?|www\./, alias);
  }
  for (const place of all) assert.ok(place.aliases.filter(Boolean).length <= 6, place.name);
  // A repeat of the name after folding ("Munchen" beside "München") is not kept.
  for (const place of all) assert.equal(new Set(place.keys).size, place.keys.length, place.name);
  assert.deepEqual(searchPlaces(all, 'Мюнхен'), []);
  assert.deepEqual(searchPlaces(all, 'ミュンヘン'), []);
  assert.ok(!searchPlaces(all, 'MUC', 50).some((place) => place.name === 'Munich'));
});
