// Pure helpers for the web app, kept free of the DOM so they can be tested in Node.
import { wrap } from '../../../pkg/templates/viewer-state.js';

export const MAX_TRACKED = 8;
export const PALETTE = ['#66ccff', '#ff8066', '#9be564', '#d69cff', '#ffd166', '#72e0c1', '#f28cb1', '#b8c0ff'];
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function compassPoint(azimuth) {
  return COMPASS[Math.floor(wrap(azimuth, 360) / 22.5 + 0.5) % COMPASS.length];
}

// Turns failures into something a user can act on. CelesTrak answers 403 when a
// data set was downloaded too recently.
export function providerMessage(message) {
  if (/\b403\b/.test(message)) return 'CelesTrak is limiting downloads of this data for now. Try again later.';
  if (/Failed to fetch|NetworkError|Load failed/.test(message)) return 'The Khonsu server could not be reached.';
  // An outage or slow answer. Anything loaded before still comes from its saved copy.
  const unavailable = /deadline exceeded|Timeout exceeded|i\/o timeout|connection refused|connection reset|no such host|\b50[234]\b/i.test(message);
  if (unavailable && /celestrak/i.test(message)) return "CelesTrak isn't answering right now. Try again in a few minutes. Anything you've loaded before still works from its saved copy.";
  if (unavailable) return "The data provider isn't answering right now. Try again in a few minutes.";
  return message;
}

// Storage can be missing or throw, for example when site data is blocked.
export function safeStorage(getStorage) {
  const attempt = (action, fallback) => {
    try {
      return action(getStorage());
    } catch {
      return fallback;
    }
  };
  return {
    getItem: (key) => attempt((storage) => storage.getItem(key), null),
    setItem: (key, value) => attempt((storage) => storage.setItem(key, value)),
    removeItem: (key) => attempt((storage) => storage.removeItem(key)),
  };
}

export function validId(value) {
  return /^\d{1,9}$/.test(value) && Number(value) >= 1;
}

export function canonicalId(value) {
  return String(value).replace(/^0+(?=\d)/, '');
}

// Reads the shareable part of the state. Location is left out, so a shared link
// never reveals where the sender is.
export function parseUrlState(search) {
  const params = new URLSearchParams(search);
  const seen = new Set();
  const ids = [];
  for (const raw of (params.get('sats') || '').split(',')) {
    const id = canonicalId(raw.trim());
    if (validId(id) && !seen.has(id) && ids.length < MAX_TRACKED) {
      seen.add(id);
      ids.push(id);
    }
  }
  const selected = canonicalId(params.get('selected') || '');
  return { ids, selected: seen.has(selected) ? selected : ids[0] ?? null };
}

export function buildUrlState(ids, selected) {
  if (!ids.length) return '';
  const params = new URLSearchParams();
  params.set('sats', ids.join(','));
  if (selected && selected !== ids[0]) params.set('selected', selected);
  return `?${params.toString().replaceAll('%2C', ',')}`;
}

export function nextColor(used) {
  return PALETTE.find((color) => !used.includes(color)) ?? PALETTE[used.length % PALETTE.length];
}

// Returns an observer with numeric fields, or a message describing the first problem.
export function parseObserver({ lat, lon, alt }) {
  const latitude = Number(lat);
  const longitude = Number(lon);
  const altitude = alt === '' || alt === undefined || alt === null ? 0 : Number(alt);
  if (String(lat).trim() === '' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) return { error: 'Latitude must be between -90 and 90 degrees.' };
  if (String(lon).trim() === '' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) return { error: 'Longitude must be between -180 and 180 degrees.' };
  if (!Number.isFinite(altitude) || altitude < -1 || altitude > 100) return { error: 'Altitude must be between -1 and 100 km.' };
  return { observer: { lat: latitude, lon: longitude, alt: altitude } };
}

// Moves preferences saved before the rename, without overwriting newer ones.
export function migrateStorage(storage) {
  for (const key of ['observer', 'utc']) {
    const legacy = storage.getItem(`tlego.${key}`);
    if (legacy === null) continue;
    if (storage.getItem(`khonsu.${key}`) === null) storage.setItem(`khonsu.${key}`, legacy);
    storage.removeItem(`tlego.${key}`);
  }
}

export function readStoredObserver(storage) {
  try {
    const stored = JSON.parse(storage.getItem('khonsu.observer'));
    if (typeof stored?.lat !== 'number' || typeof stored?.lon !== 'number') return null;
    return parseObserver(stored).observer ?? null;
  } catch {
    return null;
  }
}

// The location saved by `khonsu setup` or the TUI, offered by /api/v1/settings, as a default
// for a browser that has none. A location saved in this browser always wins, so nothing is
// requested when there is one. Any failure (an older server, a server that is not on
// loopback and so shares nothing, a network error, a malformed answer) means no default.
// Resolves to { observer, name } or null.
export async function sharedObserver({ storage, fetchSettings }) {
  if (readStoredObserver(storage)) return null;
  try {
    const settings = await fetchSettings();
    const saved = settings?.observer;
    if (typeof saved?.lat !== 'number' || typeof saved?.lon !== 'number') return null;
    const { observer } = parseObserver({ lat: saved.lat, lon: saved.lon, alt: typeof saved.alt === 'number' ? saved.alt : 0 });
    if (!observer) return null;
    const name = typeof saved.name === 'string' ? saved.name.trim().slice(0, 80) : '';
    return { observer, name };
  } catch {
    return null;
  }
}

export function filterSatellites(items, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((item) => item.name.toLowerCase().includes(needle) || item.norad_id.includes(needle));
}

// Interpolates the optional observer direction, which viewer-state's sampleAt omits.
export function lookAt(samples, time) {
  if (!samples.length || samples[0].elevation_deg === undefined) return null;
  let low = 0;
  let high = samples.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (Date.parse(samples[middle].time) <= time) low = middle;
    else high = middle;
  }
  const a = samples[low];
  const b = samples[high];
  const span = Date.parse(b.time) - Date.parse(a.time);
  const fraction = span > 0 ? Math.max(0, Math.min(1, (time - Date.parse(a.time)) / span)) : 0;
  const azimuth = wrap(a.azimuth_deg + (wrap(b.azimuth_deg - a.azimuth_deg + 180, 360) - 180) * fraction, 360);
  return { azimuth, elevation: a.elevation_deg + (b.elevation_deg - a.elevation_deg) * fraction };
}

export function sunlitAt(samples, time) {
  let result = samples[0]?.sunlit ?? true;
  for (const sample of samples) {
    if (Date.parse(sample.time) > time) break;
    result = sample.sunlit;
  }
  return result;
}

// Why a track from the server cannot be drawn, or null when it can. The globe interpolates
// sample positions every frame, the readouts interpolate the geodetic fields, and setTrack
// reads the sun vector, so anything missing or non-finite would throw or paint NaN instead
// of failing the load cleanly.
export function trackProblem(track) {
  const samples = track?.samples;
  if (!Array.isArray(samples) || samples.length === 0) return 'The server returned no track samples for this time window.';
  for (const sample of samples) {
    const fields = sample && [sample.x, sample.y, sample.z, sample.latitude_deg, sample.longitude_deg, sample.altitude_km, sample.speed_km_s];
    if (!fields || fields.some((value) => !Number.isFinite(value)) || !Number.isFinite(Date.parse(sample.time))) {
      return 'The server returned a malformed track sample.';
    }
  }
  const sun = track.sun_km;
  if (!sun || !Number.isFinite(sun.x) || !Number.isFinite(sun.y) || !Number.isFinite(sun.z)) return 'The server returned a track without a sun position.';
  return null;
}

// Indexes of the samples covering one whole orbit around a time, for drawing it.
// The orbit is centred on the time, but slides to stay within the samples, so a
// satellite near the start or end of the window still shows a complete orbit.
export function trailRange(samples, time, periodMinutes) {
  if (!samples.length) return { first: 0, count: 0 };
  const period = periodMinutes * 60000;
  const start = Date.parse(samples[0].time);
  const end = Date.parse(samples[samples.length - 1].time);
  if (!(period > 0) || end - start <= period) return { first: 0, count: samples.length };
  const from = clamp(time - period / 2, start, end - period);
  const to = from + period;
  let first = samples.length;
  let last = -1;
  samples.forEach((sample, index) => {
    const at = Date.parse(sample.time);
    if (at >= from && at <= to) {
      first = Math.min(first, index);
      last = index;
    }
  });
  if (last < first) return { first: 0, count: samples.length };
  // Samples are a step apart, so the period's ends fall between samples. One more on
  // each side makes the ends overlap, closing the loop instead of leaving a gap.
  first = Math.max(0, first - 1);
  last = Math.min(samples.length - 1, last + 1);
  return { first, count: last - first + 1 };
}

export function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

// Codes every pass answer carries. Their limits are already stated next to the list.
const ROUTINE_PLAN_WARNINGS = new Set(['sampled_passes', 'estimated_visibility']);

// The warnings of a pass plan's answers, such as old or saved elements, once each.
export function planWarnings(results) {
  const seen = new Map();
  for (const result of results) {
    for (const warning of result?.warnings ?? []) {
      if (!ROUTINE_PLAN_WARNINGS.has(warning.code) && !seen.has(warning.code)) seen.set(warning.code, warning);
    }
  }
  return [...seen.values()];
}

// Marks each pass that overlaps a visible stretch, and carries that stretch along.
export function annotatePasses(passes, visible) {
  return passes.map((pass) => ({
    ...pass,
    visible: visible.find((item) => Date.parse(item.start.at) <= Date.parse(pass.end) && Date.parse(item.end.at) >= Date.parse(pass.start)) ?? null,
  }));
}

export function formatDuration(milliseconds) {
  const total = Math.max(0, Math.round(milliseconds / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours >= 48) return `${Math.round(hours / 24)} days`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  if (minutes > 0) return `${minutes} min ${total % 60} s`;
  return `${total} s`;
}

// Countdowns update every few seconds, so seconds would only look wrong.
export function formatCountdown(target, now) {
  const difference = target - now;
  if (difference <= 0) return 'now';
  if (difference < 60000) return 'in under a minute';
  const minutes = Math.round(difference / 60000);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `in ${hours} h ${minutes % 60} min`;
}

export function passesOverlap(a, b) {
  return Date.parse(a.start) <= Date.parse(b.end) && Date.parse(a.end) >= Date.parse(b.start);
}

export function shortCoordinate(value, positive, negative) {
  const rounded = Math.abs(value).toFixed(1);
  return `${rounded}° ${value >= 0 || Number(rounded) === 0 ? positive : negative}`;
}

export function formatClock(time, utc) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: utc ? 'UTC' : undefined }).format(time);
}

export function formatDay(time, utc) {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: utc ? 'UTC' : undefined }).format(time);
}

// NOAA's G1 storm scale starts at Kp 5, and Kp 4 is its "active" level.
export function describeKp(kp) {
  if (kp >= 5) return 'Geomagnetic storm';
  if (kp >= 4) return 'Active';
  return 'Quiet';
}

export function formatFrequency(hz) {
  if (!Number.isFinite(hz) || hz <= 0) return null;
  if (hz >= 1e9) return `${(hz / 1e9).toFixed(3)} GHz`;
  return `${(hz / 1e6).toFixed(3)} MHz`;
}

export function summarizeHistory(days) {
  if (!days.length) return null;
  const strongest = days.reduce((best, day) => (day.kp_max > best.kp_max ? day : best));
  const meanFlux = days.reduce((sum, day) => sum + day.f107, 0) / days.length;
  return { strongest, meanFlux };
}

export function dataAge(fetchedAt, now) {
  const minutes = Math.max(0, Math.round((now - new Date(fetchedAt).getTime()) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

export function zoneLabel(utc) {
  return utc ? 'UTC' : 'local';
}

export function elementAgeDays(epoch, now) {
  return (now - Date.parse(epoch)) / 86400000;
}

export function formatCoordinate(value, positive, negative) {
  return `${Math.abs(value).toFixed(3)}° ${value >= 0 ? positive : negative}`;
}

// The timeline starts shortly before the requested time and covers the next day.
export const WINDOW_LEAD_MS = 3600000;
export const WINDOW_SPAN_MS = 25 * 3600000;

export function windowFrom(time) {
  const start = Math.floor((time - WINDOW_LEAD_MS) / 1000) * 1000;
  return { start, end: start + WINDOW_SPAN_MS };
}

// Tracks are refetched two hours before the live clock would run off their end.
export function needsNewWindow(window, time) {
  return time < window.start || time > window.end - 2 * 3600000;
}

// The latest Kp sample is the last one in the series, since samples arrive oldest first.
export function latestKp(conditions) {
  const samples = conditions?.kp;
  if (!samples?.length) return null;
  return samples[samples.length - 1].kp ?? null;
}

export function activeTransmitters(list) {
  return (list ?? []).filter((item) => item.alive === true && item.status === 'active');
}

// Catalogue names differ in case, spacing and punctuation, so only letters and digits are compared.
function normalizeName(name) {
  return String(name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function sameObjectName(a, b) {
  const first = normalizeName(a);
  const second = normalizeName(b);
  if (!first || !second) return false;
  return first.includes(second) || second.includes(first);
}

// Scenes from one overpass are seconds apart, so a gap of several minutes starts a new group.
export function groupScenes(scenes, gapMs = 300000) {
  if (!scenes?.length) return [];
  const sorted = [...scenes].sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
  const groups = [];
  let previousTime = null;
  for (const scene of sorted) {
    const at = Date.parse(scene.time);
    if (!groups.length || previousTime - at > gapMs) groups.push([]);
    groups[groups.length - 1].push(scene);
    previousTime = at;
  }
  return groups.map((members) => {
    const newest = members[0];
    const clouds = members.map((scene) => scene.cloud_cover).filter((cover) => typeof cover === 'number');
    return {
      time: Date.parse(newest.time),
      scenes: members,
      lat: newest.center_lat,
      lon: newest.center_lon,
      minCloud: clouds.length ? Math.min(...clouds) : null,
      maxCloud: clouds.length ? Math.max(...clouds) : null,
    };
  });
}

// Forecast hours are hourly, so an hour either side is the most a reading can be off.
export function cloudAtTime(hours, timeMs) {
  if (!hours?.length) return null;
  let nearest = null;
  let nearestDistance = Infinity;
  for (const hour of hours) {
    const distance = Math.abs(Date.parse(hour.time) - timeMs);
    if (distance < nearestDistance) {
      nearest = hour;
      nearestDistance = distance;
    }
  }
  return nearestDistance <= 3600000 ? nearest.percent : null;
}

export function nextLaunch(launches, nowMs) {
  let best = null;
  let bestTime = Infinity;
  for (const launch of launches ?? []) {
    const at = Date.parse(launch.net);
    if (Number.isNaN(at) || at < nowMs) continue;
    if (at < bestTime) {
      best = launch;
      bestTime = at;
    }
  }
  return best;
}

// Only second, minute and hour precision are exact. Anything else means the launch time is approximate.
export function launchLabel(launch, nowMs) {
  const difference = Date.parse(launch.net) - nowMs;
  const precision = String(launch.precision ?? '').toLowerCase();
  const approximate = precision !== '' && !['second', 'minute', 'hour'].includes(precision);
  const prefix = approximate ? 'in about' : 'in';
  const hours = Math.round(difference / 3600000);
  if (difference < 3600000) {
    if (approximate) return `${prefix} ${Math.max(1, hours)} h`;
    return `${prefix} ${Math.max(1, Math.round(difference / 60000))} min`;
  }
  if (difference < 36 * 3600000) return `${prefix} ${hours} h`;
  const days = Math.round(difference / 86400000);
  return `${prefix} ${days} ${days === 1 ? 'day' : 'days'}`;
}

const PATTERN_LABELS = {
  sun_synchronous: 'Sun-synchronous',
  dawn_dusk: 'Dawn-dusk',
  molniya: 'Molniya',
  tundra: 'Tundra',
  polar: 'Polar',
  near_equatorial: 'Near-equatorial',
  retrograde: 'Retrograde',
};

// Turns the report's orbit explanation into what the Orbit tab shows. Unknown
// pattern IDs are skipped, so a newer server can add patterns safely.
// Only https links are shown, so a bad server value can't become a script URL.
function safeSources(list) {
  return (Array.isArray(list) ? list : [])
    .filter((src) => typeof src?.url === 'string' && /^https:\/\//.test(src.url))
    .map((src) => ({ label: String(src.label || 'Source'), title: String(src.title || src.label || 'Source'), url: src.url }));
}

function sourcedItems(statements) {
  return (Array.isArray(statements) ? statements : [])
    .filter((s) => typeof s?.text === 'string' && s.text.trim())
    .map((s) => ({ text: s.text, sources: safeSources(s.sources) }));
}

// Shapes an /api/v1/satellite-data answer for the Data tab. Returns null for a satellite
// Khonsu does not describe. `views` are the globe views on offer, so each kind lists only
// the ones that can be shown.
export function measuresView(response, views = []) {
  const profile = response?.described ? response.profile : null;
  if (!profile || !Array.isArray(profile.instruments) || profile.instruments.length === 0) return null;
  const viewById = new Map(views.map((view) => [view.id, view]));
  const kinds = (Array.isArray(profile.kinds) ? profile.kinds : []).filter((kind) => kind?.id && kind?.name);
  const kindName = new Map(kinds.map((kind) => [kind.id, kind.name]));
  return {
    name: String(profile.name || ''),
    chips: kinds.map((kind) => kind.name),
    items: sourcedItems(profile.statements),
    instruments: profile.instruments.map((instrument) => ({
      name: String(instrument.name || ''),
      kinds: (instrument.kinds ?? []).map((id) => kindName.get(id)).filter(Boolean),
      items: sourcedItems(instrument.statements),
    })),
    kinds: kinds.map((kind) => ({
      id: kind.id,
      name: kind.name,
      items: sourcedItems(kind.statements),
      views: (kind.layers ?? []).filter((id) => viewById.has(id)).map((id) => ({ id, name: viewById.get(id).name })),
      lessons: (Array.isArray(kind.lessons) ? kind.lessons : []).filter((lesson) => lesson?.id && lesson?.title).map((lesson) => ({ id: String(lesson.id), title: String(lesson.title) })),
    })),
  };
}

export function explanationView(explanation) {
  if (!explanation || !Array.isArray(explanation.statements) || explanation.statements.length === 0) return null;
  const chips = [explanation.regime_name || explanation.regime, ...(explanation.patterns ?? []).map((id) => PATTERN_LABELS[id])].filter(Boolean);
  const items = explanation.statements
    .filter((s) => typeof s?.text === 'string' && s.text.trim())
    .map((s) => ({
      text: s.text,
      estimate: s.basis !== 'derived',
      // Only https links are shown, so a bad server value can't become a script URL.
      sources: (Array.isArray(s.sources) ? s.sources : [])
        .filter((src) => typeof src?.url === 'string' && /^https:\/\//.test(src.url))
        .map((src) => ({ label: String(src.label || 'Source'), title: String(src.title || src.label || 'Source'), url: src.url })),
    }));
  return items.length ? { chips, items } : null;
}

// Answer-first wording for passes ------------------------------------------------------

const COMPASS_WORDS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

// "southwest" rather than "SW": what a newcomer says when pointing.
export function compassWord(azimuth) {
  const normalized = ((azimuth % 360) + 360) % 360;
  return COMPASS_WORDS[Math.round(normalized / 45) % 8];
}

function zoneParts(time, utc) {
  const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', timeZone: utc ? 'UTC' : undefined }).formatToParts(time);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return { day: Date.parse(`${get('year')}-${get('month')}-${get('day')}T00:00:00Z`) / 86400000, hour: Number(get('hour')) % 24 };
}

function weekday(time, utc) {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: utc ? 'UTC' : undefined }).format(time);
}

// "tonight", "tomorrow", "Thursday" or a date, in the displayed time zone. A small-hours pass
// seen from the evening before belongs to tonight, which is how people plan a night out.
export function relativeDay(time, now, utc) {
  const at = zoneParts(time, utc);
  const today = zoneParts(now, utc);
  const days = at.day - today.day;
  if (days === 0) return at.hour >= 17 || (at.hour < 5 && today.hour < 5) ? 'tonight' : 'today';
  if (days === 1 && today.hour >= 12) return at.hour < 5 ? 'tonight' : at.hour < 12 ? 'tomorrow morning' : 'tomorrow';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  if (days > 1 && days < 7) return weekday(time, utc);
  return formatDay(time, utc);
}

// Why a pass is not a viewing window, from what the plan already knows: too low, in daylight
// (outside every dark window), or otherwise in Earth's shadow. Visible passes return null.
export function passReason(pass, darkWindows, minimumElevation = 10) {
  if (pass.visible) return null;
  if (pass.maximum_elevation_deg < minimumElevation) return 'Too low';
  if (Array.isArray(darkWindows)) {
    const peak = Date.parse(pass.maximum_at);
    const dark = darkWindows.some((window) => window.start !== null && peak >= window.start && peak <= window.end);
    if (!dark) return 'Daylight';
  }
  return 'In Earth’s shadow';
}

// The night a time belongs to, from noon to noon, as a day number in the displayed zone.
function nightOf(time, utc) {
  return zoneParts(time - 12 * 3600000, utc).day;
}

// Groups passes into nights (noon to noon), in order, each labelled for people:
// "Tonight", "Tomorrow night", then the weekday.
export function groupByNight(passes, now, utc) {
  const current = nightOf(now, utc);
  const groups = [];
  for (const pass of passes) {
    const start = Date.parse(pass.start);
    const night = nightOf(start, utc);
    let group = groups.at(-1);
    if (!group || group.night !== night) {
      const offset = night - current;
      const label = offset <= 0 ? 'Tonight' : offset === 1 ? 'Tomorrow night' : `${weekday(start - 12 * 3600000, utc)} night`;
      const evening = start - 12 * 3600000;
      const day = (time) => formatDay(time, utc).replace(',', '');
      group = { night, label, dates: `${day(evening)} – ${day(evening + 86400000)}`, passes: [] };
      groups.push(group);
    }
    group.passes.push(pass);
  }
  return groups;
}

// Dark periods from the plan's tonight answers, as millisecond ranges. A missing window
// (the Sun never gets low enough) is kept as { start: null }, so nothing counts as dark.
export function darkWindowsOf(answers) {
  return answers.map((answer) => {
    const data = answer?.data ?? answer ?? {};
    return data.dark_start && data.dark_end ? { start: Date.parse(data.dark_start), end: Date.parse(data.dark_end) } : { start: null, end: null };
  });
}
