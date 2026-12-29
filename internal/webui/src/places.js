// The offline place search behind "City or town". places.tsv is built from GeoNames
// (CC BY 4.0) by scripts/build-places.mjs, served by this Khonsu server, and fetched only
// when the field is first focused. Typing never leaves the browser.
export const PLACES_URL = 'places.tsv';

// Lowercase, without accents or punctuation: "São Paulo" and "sao-paulo" both become "sao paulo".
export function foldText(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[ßẞ]/g, 'ss')
    .replace(/[æ]/g, 'ae')
    .replace(/[ø]/g, 'o')
    .replace(/[œ]/g, 'oe')
    .replace(/[ł]/g, 'l')
    .replace(/[đð]/g, 'd')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// One place per line, most populous first. Lines with # are comments; @CC<TAB>Name names a country.
// An optional eighth column holds other names, separated by |, such as "München" for Munich.
export function parsePlaces(text) {
  const countries = new Map();
  const places = [];
  for (const line of String(text).split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const fields = line.split('\t');
    if (line.startsWith('@')) {
      countries.set(fields[0].slice(1), fields[1] ?? '');
      continue;
    }
    if (fields.length < 7) continue;
    const [name, ascii, region, country, lat, lon, population, others = ''] = fields;
    const place = { name, region, country: countries.get(country) ?? country, lat: Number(lat), lon: Number(lon), population: Number(population) || 0 };
    if (!name || !Number.isFinite(place.lat) || !Number.isFinite(place.lon)) continue;
    // keys[i] is a folded spelling and aliases[i] the other name it came from ('' for the name itself).
    place.keys = [];
    place.aliases = [];
    for (const [text, alias] of [[name, ''], [ascii || name, ''], ...others.split('|').map((other) => [other, other.trim()])]) {
      const key = foldText(text);
      if (!key || place.keys.includes(key)) continue;
      place.keys.push(key);
      place.aliases.push(alias);
    }
    places.push(place);
  }
  return places;
}

// The line under the name: "Grand Est, France", or just the country.
// A region spelled like the place itself ("Zürich", canton Zurich) adds nothing.
export function placeLabel(place) {
  const region = foldText(place.region) === foldText(place.name) ? '' : place.region;
  return [region, place.country].filter(Boolean).join(', ');
}

// How well one place matches a folded query: -1 for an exact name, 0 for a name that starts
// with it, 1 for a later word that starts with it, 2 for a name that contains it, 3 for no
// match. alias is the other name that matched ("München"), or '' when the name itself did.
function matchPlace(place, folded) {
  let rank = 3;
  let alias = '';
  place.keys.forEach((key, index) => {
    let keyRank = 3;
    if (key.startsWith(folded)) keyRank = key === folded ? -1 : 0;
    else if (key.includes(` ${folded}`)) keyRank = 1;
    else if (folded.length >= 3 && key.includes(folded)) keyRank = 2;
    if (keyRank < rank) {
      rank = keyRank;
      alias = place.aliases?.[index] ?? '';
    }
  });
  return { rank, alias };
}

// Names that start with the query come first, then names with a word that starts with it,
// then names that contain it. Other names ("Wien", "Köln") count like the name. Within each,
// the larger place wins.
export function searchPlaces(places, query, limit = 8) {
  const folded = foldText(query);
  if (!folded) return [];
  const ranked = [];
  for (const place of places) {
    const { rank } = matchPlace(place, folded);
    if (rank < 3) ranked.push([rank, place]);
  }
  ranked.sort((a, b) => a[0] - b[0] || b[1].population - a[1].population);
  return ranked.slice(0, limit).map(([, place]) => place);
}

// The other name a result was found by, to show beside it: "München" when the query was
// "münch". Empty when the place's own name matches at least as well.
export function matchedAlias(place, query) {
  const folded = foldText(query);
  return folded ? matchPlace(place, folded).alias : '';
}

// The two parts of a result row. Found by another name, the row leads with that name and
// gives the place's own name after it: "München" then "Munich, Bavaria, Germany".
export function placeOptionText(place, query) {
  const alias = matchedAlias(place, query);
  if (!alias) return { title: place.name, detail: placeLabel(place) };
  return { title: alias, detail: [place.name, placeLabel(place)].filter(Boolean).join(', ') };
}

// Loads the list once; later calls share the same request. A failure can be retried.
export function createPlaceIndex(fetcher = (url) => fetch(url)) {
  let loading = null;
  return {
    load() {
      loading ??= fetcher(PLACES_URL)
        .then((response) => {
          if (!response.ok) throw new Error(`The place list could not be loaded (${response.status}).`);
          return response.text();
        })
        .then(parsePlaces)
        .catch((error) => {
          loading = null;
          throw error;
        });
      return loading;
    },
    loaded: () => loading !== null,
  };
}
