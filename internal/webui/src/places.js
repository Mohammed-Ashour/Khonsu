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
    const [name, ascii, region, country, lat, lon, population] = fields;
    const place = { name, region, country: countries.get(country) ?? country, lat: Number(lat), lon: Number(lon), population: Number(population) || 0 };
    if (!name || !Number.isFinite(place.lat) || !Number.isFinite(place.lon)) continue;
    const keys = new Set([foldText(name), foldText(ascii || name)]);
    place.keys = [...keys].filter(Boolean);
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

// Names that start with the query come first, then names with a word that starts with it,
// then names that contain it. Within each, the larger place wins.
export function searchPlaces(places, query, limit = 8) {
  const folded = foldText(query);
  if (!folded) return [];
  const ranked = [];
  for (const place of places) {
    let rank = 3;
    for (const key of place.keys) {
      if (key.startsWith(folded)) rank = Math.min(rank, key === folded ? -1 : 0);
      else if (key.includes(` ${folded}`)) rank = Math.min(rank, 1);
      else if (folded.length >= 3 && key.includes(folded)) rank = Math.min(rank, 2);
    }
    if (rank < 3) ranked.push([rank, place]);
  }
  ranked.sort((a, b) => a[0] - b[0] || b[1].population - a[1].population);
  return ranked.slice(0, limit).map(([, place]) => place);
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
