import { createApi, isAbort } from './api.js';
import { createGlobe } from './globe.js';
import { createLayers } from './layers.js';
import {
  annotatePasses, compassWord, darkWindowsOf, groupByNight, passReason, relativeDay, planWarnings, buildUrlState, canonicalId, clamp, cloudAtTime, compassPoint, elementAgeDays, filterSatellites, formatClock, formatCoordinate, formatCountdown, formatDay, formatDuration,
  dataAge, explanationView, lookAt, MAX_TRACKED, migrateStorage, needsNewWindow, nextColor, parseObserver, parseUrlState, passesOverlap, providerMessage, readStoredObserver, safeStorage, sharedObserver, shortCoordinate, sunlitAt, trackProblem, validId, windowFrom, zoneLabel,
} from './logic.js';
import { sampleAt } from '../../../pkg/templates/viewer-state.js';
import { renderSky, skySummary } from './sky.js';
import { createDossier } from './dossier.js';
import { appendSources, createDataTab } from './datatab.js';
import { createResizers } from './resize.js';
import { createGroupPicker } from './grouppicker.js';
import { createLessonPlayer, lessonFromUrl, presentStepDelta, withLesson } from './lesson.js';
import { createLearnHub } from './learn.js';
import { createSkyBar } from './skybar.js';
import { icon, setIcon } from './ui.js';
import { auroraChance } from './aurora.js';
import { downloadIcs, eventFromWindow } from './ics.js';
import { brightnessDetail, brightnessExplanation, brightnessWord } from './brightness.js';
import { createReminders, LEAD_MS, reminderId, reminderText } from './reminders.js';
import { createPlaceIndex, placeLabel, placeOptionText, searchPlaces } from './places.js';

const LIST_LIMIT = 200;
const PASS_REFRESH_MS = 10 * 60000;
const DEFAULT_ID = '25544';
const TRACK_RETRY_MS = 60000;
const COUNTDOWN_REFRESH_MS = 15000;
// Width of the band around the scene midpoint inside which the satellite label keeps its side.
// +/-10px keeps the 10px offset transform plus the label's max-width inside the scene.
const LABEL_SIDE_BAND_PX = 20;
const PLAN_HOURS = 48;
const GROUP_HEAD_START_MS = 1500;
const byId = (id) => document.getElementById(id);
const api = createApi();
const storage = safeStorage(() => window.localStorage);
const reminders = createReminders({ storage, notify: (item) => remind(item), onChange: () => renderReminders() });
const placeIndex = createPlaceIndex();
migrateStorage(storage);

const state = {
  tracked: new Map(),
  selected: null,
  observer: readStoredObserver(storage),
  // { name } while the observer is the default from khonsu setup, not saved in this browser.
  sharedObserver: null,
  utc: storage.getItem('khonsu.utc') === '1',
  window: windowFrom(Date.now()),
  time: Date.now(),
  live: true,
  playing: false,
  groups: [],
  items: [],
  isSearchResult: false,
  catalogLoading: false,
  tab: 'passes',
  // The Sky column shows your satellites ('home') or one satellite ('detail').
  skyView: 'home',
  report: null,
  plan: null,
  planError: null,
  planLoading: false,
  planFor: null,
  planAt: 0,
  activePass: null,
  // The cloud check for the current observer: { observer, loading } while it runs, then { observer, feed } or { observer, error }.
  clouds: null,
  // NOAA's latest Kp, for the aurora line; null until it arrives.
  kp: null,
};

let globe = null;
let lastDomUpdate = 0;
let lastCountdown = 0;
let frameFailed = false;
// Set from the sources list at startup. Features that need live data are hidden while it is off.
let liveDataOn = true;
// The one api.sources() request, shared by the Data dialog, the dossier and the sky bar.
let sourcesRequest = null;
let catalog = null;
let layersCatalog = null;
let dossier = null;
let dataTab = null;
let lessonPlayer = null;
let groupPicker = null;
let learnHub = null;
let readingColumn = 'catalog';
let lessonReturnColumn = 'catalog';
// Each group's satellites, kept for the session so switching back is instant.
const groupCache = new Map();
// What the catalog list last showed, so an unchanged list is not rebuilt.
let catalogKey = '';
let catalogItems = null;
// Read before the first syncUrl, which rewrites the address.
const initialLesson = lessonFromUrl(location.search);
let layersPanel = null;
let skyBar = null;
// Bumped on every selection change, so only the newest decides whether scenes are offered.
let selectionToken = 0;

// Tab order matches the markup.
const TABS = ['passes', 'orbit', 'data'];
// The collapsible dossier sections and where each one sits: a tab, or the "More" disclosure.
// A provider hears about a satellite only when its section is opened. Scene locations are
// offered only for imaging satellites.
const SECTIONS = { identity: 'more', radio: 'more', sees: 'data' };

function sectionShown(place) {
  return place === 'more' ? byId('section-more').open : place === state.tab;
}

function openSections() {
  return Object.entries(SECTIONS)
    .filter(([section, place]) => sectionShown(place) && byId(`section-${section}`).open && !byId(`section-${section}`).hidden)
    .map(([section]) => section);
}

// Rerendering a list replaces its rows, so keyboard focus moves to the row with the
// same data-focus key, or to the fallback if that row is gone.
function keepFocus(container, render, fallback) {
  const active = document.activeElement;
  const key = active && container.contains(active) ? active.dataset.focus : null;
  render();
  if (!key) return;
  const next = [...container.querySelectorAll('[data-focus]')].find((node) => node.dataset.focus === key);
  (next ?? fallback)?.focus({ preventScroll: true });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function trackedIds() {
  return [...state.tracked.keys()];
}

function selectedEntry() {
  return state.tracked.get(state.selected) ?? null;
}

function syncUrl() {
  history.replaceState(null, '', withLesson(buildUrlState(trackedIds(), state.selected) || location.pathname, lessonPlayer?.current(), lessonPlayer?.presenting()));
}

function dayAndClock(time) {
  return `${formatDay(time, state.utc)} ${formatClock(time, state.utc)}`;
}

// Tracking

async function loadTrack(entry) {
  entry.error = null;
  entry.permanent = false; // each attempt decides fresh whether its failure is deterministic
  entry.loading = true;
  clearTimeout(entry.retryTimer);
  entry.request = (entry.request ?? 0) + 1;
  const request = entry.request;
  renderTracked();
  try {
    const result = await api.track(entry.id, state.window.start, state.observer);
    if (state.tracked.get(entry.id) !== entry) return;
    // A decayed satellite or stale elements can come back with no usable samples; installing
    // that would throw or draw NaN in the globe on every frame, so fail the load and keep
    // the previous track.
    const problem = trackProblem(result.data);
    if (problem) {
      entry.permanent = true; // deterministic: an automatic retry would never fix it
      throw new Error(problem);
    }
    entry.track = result.data;
    entry.permanent = false;
    entry.name = result.data.name || entry.name;
    entry.provenance = result.provenance;
    entry.warnings = result.warnings;
    entry.lookStale = false;
    noteFreshness(entry);
    globe?.setTrack(entry.id, result.data, entry.color);
    globe?.select(state.selected);
    if (entry.framePending) {
      entry.framePending = false;
      if (entry.id === state.selected && !lessonPlayer?.holdsCamera()) globe?.home(entry.id);
    }
  } catch (error) {
    if (isAbort(error)) return;
    // Keep any track already shown: a passing failure should not lose the satellite.
    entry.error = providerMessage(error.message);
    // Deterministic failures (empty or malformed tracks) will never succeed on retry and
    // would keep hitting the provider every minute; only transient errors retry automatically.
    if (!entry.permanent) {
      entry.retryTimer = setTimeout(() => {
        if (state.tracked.get(entry.id) === entry && entry.error) loadTrack(entry);
      }, TRACK_RETRY_MS);
    }
  } finally {
    if (entry.request === request) entry.loading = false;
    if (state.tracked.get(entry.id) === entry && entry.request === request) {
      renderTracked();
      renderCatalog();
      renderInspector();
      renderStatus();
      if (entry.track) refreshHomePlans();
    }
  }
}

// Saved elements are served at once while the server fetches newer ones in the background.
// The track was computed from the saved copy, so ask again until the fresh copy is in,
// then recompute everything else that used the old one. Before this, a stale track (and its
// top-bar warning) stayed until the time window moved, while the Orbit tab, fetched later,
// already said "fresh".
const STALE_RETRY_MS = [4000, 8000, 15000, 30000, 60000];

function isRefreshing(entry) {
  return entry?.provenance?.cache_status === 'stale' && (entry.staleTries ?? 0) <= STALE_RETRY_MS.length && !entry.refreshFailed;
}

function noteFreshness(entry) {
  clearTimeout(entry.staleTimer);
  if (entry.provenance?.cache_status === 'stale') {
    entry.wasStale = true;
    // The server says so when its refresh failed; asking again would not help yet.
    entry.refreshFailed = (entry.warnings ?? []).some((warning) => /refresh failed/i.test(warning.message ?? ''));
    entry.staleTries = (entry.staleTries ?? 0) + 1;
    const delay = STALE_RETRY_MS[entry.staleTries - 1];
    if (delay && !entry.refreshFailed) {
      entry.staleTimer = setTimeout(() => {
        if (state.tracked.get(entry.id) === entry && !entry.loading) loadTrack(entry);
      }, delay);
    }
    return;
  }
  entry.staleTries = 0;
  entry.refreshFailed = false;
  if (!entry.wasStale) return;
  entry.wasStale = false;
  // Passes, the report and the home line were worked out from the old elements.
  homePlans.delete(entry.id);
  if (entry.id === state.selected) {
    refreshPlan(true);
    refreshReport();
  }
}

function addSatellite(id, name, { selectIt = true, frame = true } = {}) {
  const key = canonicalId(id);
  if (state.tracked.has(key)) {
    if (selectIt) select(key);
    return true;
  }
  if (state.tracked.size >= MAX_TRACKED) {
    setCatalogStatus(`You can follow up to ${MAX_TRACKED} satellites. Remove one to add another.`, 'is-warning');
    return false;
  }
  const entry = { id: key, name: name || `NORAD ${key}`, color: nextColor([...state.tracked.values()].map((item) => item.color)), track: null, error: null, loading: true, framePending: frame };
  state.tracked.set(key, entry);
  if (selectIt) select(key);
  loadTrack(entry);
  return true;
}

function removeSatellite(id) {
  clearTimeout(state.tracked.get(id)?.retryTimer);
  clearTimeout(state.tracked.get(id)?.staleTimer);
  state.tracked.delete(id);
  globe?.removeTrack(id);
  if (state.selected === id) select(trackedIds()[0] ?? null);
  else {
    syncUrl();
    renderTracked();
    renderCatalog();
    renderStatus();
  }
}

function select(id) {
  const changed = state.selected !== id;
  state.selected = id;
  globe?.select(id);
  if (changed) {
    state.report = null;
    state.plan = null;
    state.planFor = null;
    state.planError = null;
    state.activePass = null;
    if (id && state.tracked.get(id)?.track && !lessonPlayer?.holdsCamera()) globe?.home(id);
  }
  syncUrl();
  renderTracked();
  renderCatalog();
  renderInspector();
  renderStatus();
  renderObserverLabel();
  refreshPlan();
  refreshReport();
  if (changed) applySelection();
}

// Decides whether scene locations are offered before the dossier reloads its open sections.
// For a satellite with no scenes the section is closed and hidden first, so no scene request is made.
function applySelection() {
  const token = ++selectionToken;
  if (state.tab === 'data') dataTab.render();
  dossier.hasSees().then((hasScenes) => {
    if (token !== selectionToken) return;
    const scenes = byId('section-sees');
    scenes.hidden = !hasScenes;
    if (!hasScenes) scenes.open = false;
    dossier.selectionChanged(openSections());
  });
}

function reloadAllTracks() {
  for (const entry of state.tracked.values()) loadTrack(entry);
}

function setWindowAround(time) {
  state.window = windowFrom(time);
  renderSliderLabels();
  reloadAllTracks();
}

// Catalog

function setCatalogStatus(message, className = '') {
  const node = byId('catalog-status');
  node.textContent = message;
  node.className = `note ${className}`;
}

async function loadGroups() {
  try {
    state.groups = await api.groups();
    if (!Array.isArray(state.groups)) throw new Error('The server returned an unexpected response.');
  } catch (error) {
    state.groups = [];
    if (!isAbort(error)) setCatalogStatus(`Could not load satellite groups: ${providerMessage(error.message)}`, 'is-error');
    return;
  }
  groupPicker.setGroups(state.groups);
  const preferred = state.groups.find((name) => name === 'Space Stations') ?? state.groups[0];
  if (preferred) {
    groupPicker.setCurrent(preferred);
    await loadGroup(preferred);
  }
}

let catalogRequest = 0;

async function loadGroup(name) {
  const request = ++catalogRequest;
  state.isSearchResult = false;
  if (groupCache.has(name)) {
    state.items = groupCache.get(name);
    state.catalogLoading = false;
    setCatalogStatus('');
    renderCatalog();
    return;
  }
  state.items = [];
  state.catalogLoading = true;
  renderCatalog();
  setCatalogStatus(`Loading ${name}… The first time can take a few seconds.`);
  try {
    const items = await api.satellites(name);
    if (request !== catalogRequest) return;
    state.items = Array.isArray(items) ? items : [];
    groupCache.set(name, state.items);
    setCatalogStatus('');
  } catch (error) {
    if (request !== catalogRequest) return;
    if (!isAbort(error)) setCatalogStatus(`Could not load ${name}: ${providerMessage(error.message)}`, 'is-error');
  }
  state.catalogLoading = false;
  renderCatalog();
}

async function searchAllGroups(query) {
  const request = ++catalogRequest;
  state.items = [];
  state.isSearchResult = true;
  state.catalogLoading = true;
  renderCatalog();
  setCatalogStatus('Searching every category. The first search can take up to a minute.');
  try {
    const result = await api.search(query);
    if (request !== catalogRequest) return;
    state.items = result.satellites ?? [];
    const partial = result.groups_covered < result.groups_total;
    setCatalogStatus(
      partial ? `Searched ${result.groups_covered} of ${result.groups_total} categories, so more matches may exist.` : `${result.satellites.length} matches across all categories.`,
      partial ? 'is-warning' : '',
    );
  } catch (error) {
    if (request !== catalogRequest) return;
    if (!isAbort(error)) setCatalogStatus(`Search failed: ${providerMessage(error.message)}`, 'is-error');
  }
  state.catalogLoading = false;
  renderCatalog();
}

function renderCatalog() {
  const query = byId('filter-input').value;
  const full = state.tracked.size >= MAX_TRACKED;
  // Tracks load in the background and call this often. The rows only change with these,
  // so an unchanged list is left alone instead of being rebuilt under the pointer.
  const key = [state.items.length, state.items[0]?.norad_id, state.isSearchResult, state.catalogLoading, query, trackedIds().join(',')].join('|');
  if (key === catalogKey && catalogItems === state.items) return;
  catalogKey = key;
  catalogItems = state.items;
  const matches = state.isSearchResult ? state.items : filterSatellites(state.items, query);
  const list = byId('catalog-list');
  if (state.catalogLoading && !state.items.length) {
    // Placeholder rows hold the list's place, so it does not jump when the answer arrives.
    list.replaceChildren(...Array.from({ length: 12 }, () => element('li', 'catalog-skeleton')));
    list.setAttribute('aria-busy', 'true');
    renderCatalogActions(query);
    return;
  }
  list.removeAttribute('aria-busy');
  keepFocus(list, () => {
  list.replaceChildren(...matches.slice(0, LIST_LIMIT).map((item) => {
    const id = canonicalId(item.norad_id);
    const isTracked = state.tracked.has(id);
    const row = element('li');
    const button = element('button', 'catalog-row');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(isTracked));
    button.disabled = !isTracked && full;
    button.dataset.focus = `catalog:${id}`;
    // The catalog number stays searchable and shows on hover, but it is not part of the row.
    button.title = `${isTracked ? `Remove ${item.name}` : full ? `You can follow up to ${MAX_TRACKED} satellites` : `Add ${item.name}`} (catalog number ${item.norad_id})`;
    const mark = element('span', 'catalog-mark');
    mark.append(icon(isTracked ? 'check' : 'plus'));
    button.append(mark, element('span', 'catalog-name', item.name));
    button.addEventListener('click', () => (isTracked ? removeSatellite(id) : addSatellite(id, item.name)));
    row.append(button);
    return row;
  }));
  if (matches.length > LIST_LIMIT) {
    list.append(element('li', 'note', `Showing ${LIST_LIMIT} of ${matches.length}. Type more of the name to narrow the list.`));
  }
  if (!matches.length && query.trim() && !state.isSearchResult) list.append(element('li', 'note catalog-empty', `Nothing called “${query.trim()}” in ${groupPicker?.current() || 'this category'}.`));
  if (full) list.prepend(element('li', 'note', `You can follow up to ${MAX_TRACKED} satellites. Remove one to add another.`));
  }, byId('filter-input'));
  renderCatalogActions(query);
}

function renderCatalogActions(query) {
  const actions = byId('catalog-actions');
  actions.replaceChildren();
  const trimmed = query.trim();
  if (validId(trimmed) && !state.tracked.has(canonicalId(trimmed))) {
    const direct = element('button', 'btn btn-block', `Add catalog number ${canonicalId(trimmed)}`);
    direct.prepend(icon('plus'));
    direct.type = 'button';
    direct.disabled = state.tracked.size >= MAX_TRACKED;
    direct.addEventListener('click', () => addSatellite(trimmed));
    actions.append(direct);
  }
  if (trimmed && !state.isSearchResult) {
    // Searching every category can mean many provider requests, so it runs only when asked.
    const all = element('button', 'btn btn-block', `Search all categories for “${trimmed}”`);
    all.prepend(icon('search'));
    all.type = 'button';
    all.addEventListener('click', () => searchAllGroups(trimmed));
    actions.append(all);
  }
}

function renderTracked() {
  const list = byId('tracked-list');
  byId('tracked-count').textContent = state.tracked.size ? `${state.tracked.size} of ${MAX_TRACKED}` : '';
  if (!state.tracked.size) {
    list.replaceChildren(element('li', 'note tracked-empty', 'Nothing here yet. Add a satellite to see when it passes over you.'));
    return;
  }
  keepFocus(list, () => list.replaceChildren(...[...state.tracked.values()].map((entry) => {
    const row = element('li', `tracked-row${entry.id === state.selected ? ' is-selected' : ''}`);
    const choose = element('button', 'tracked-select');
    choose.type = 'button';
    choose.setAttribute('aria-current', String(entry.id === state.selected));
    choose.dataset.focus = `tracked:${entry.id}`;
    const dot = element('span', 'dot');
    dot.style.setProperty('--color', entry.color);
    const meta = trackedMeta(entry);
    const line = element('span', `tracked-meta${meta.tone ? ` ${meta.tone}` : ''}`, meta.text);
    if (meta.lead) line.prepend(element('strong', 'tracked-lead', meta.lead));
    choose.append(dot, element('span', 'tracked-name', entry.name), line);
    const chevron = icon('chevron-right', 'icon tracked-chevron');
    choose.append(chevron);
    choose.addEventListener('click', () => {
      select(entry.id);
      showDetail(true);
    });
    const remove = element('button', 'row-action');
    remove.append(icon('close'));
    remove.type = 'button';
    remove.setAttribute('aria-label', `Remove ${entry.name}`);
    remove.dataset.focus = `remove:${entry.id}`;
    remove.title = `Remove ${entry.name}`;
    remove.addEventListener('click', () => removeSatellite(entry.id));
    row.append(choose, remove);
    if (entry.error) {
      const retry = element('button', 'btn btn-sm tracked-retry', 'Try again');
      retry.type = 'button';
      retry.dataset.focus = `retry:${entry.id}`;
      retry.setAttribute('aria-label', `Try loading ${entry.name} again`);
      retry.addEventListener('click', () => loadTrack(entry));
      row.append(retry);
    }
    return row;
  })), byId('add-satellite'));
}

// The line under each satellite on the Sky home: its next visible pass in words.
function trackedMeta(entry) {
  if (entry.error) return { text: entry.error, tone: 'is-error' };
  if (entry.loading && !entry.track) return { text: 'Fetching its orbit…' };
  if (!state.observer) return { text: '' };
  const plan = homePlans.get(entry.id);
  if (!plan || (plan.loading && !plan.visible)) return { text: 'Working out its passes…' };
  if (plan.error && !plan.visible) return { text: `Could not work out its passes: ${plan.error}`, tone: 'is-error' };
  const next = plan.visible.find((pass) => Date.parse(pass.end.at) > Date.now());
  if (next) {
    const words = visibleWords(next);
    return { lead: words.main, text: ` · ${words.when} · ${words.look}`, tone: 'is-visible' };
  }
  return { text: plan.dark ? `Not visible in the next ${PLAN_HOURS} hours` : 'No dark sky soon' };
}

// Inspector

function setReadouts(container, rows) {
  // Reuse nodes, because this runs several times a second and screen readers
  // should not treat each update as new content.
  while (container.children.length > rows.length) container.lastElementChild.remove();
  rows.forEach(([label, value, tone], index) => {
    let row = container.children[index];
    if (!row) {
      row = element('div');
      row.append(element('dt'), element('dd'));
      container.append(row);
    }
    row.children[0].textContent = label;
    row.children[1].textContent = value;
    row.children[1].className = tone || '';
  });
}

function renderNow() {
  const entry = selectedEntry();
  const note = byId('now-note');
  const samples = entry?.track?.samples;
  if (!samples?.length) {
    setReadouts(byId('now-readouts'), []);
    note.textContent = entry?.error ?? (entry ? 'Loading…' : 'Add a satellite to see its position.');
    note.className = `note${entry?.error ? ' is-error' : ''}`;
    return;
  }
  const lastSample = Date.parse(samples.at(-1).time);
  if (state.time > lastSample + 60000 && entry.warnings?.some((warning) => warning.code === 'propagation_stopped')) {
    setReadouts(byId('now-readouts'), []);
    note.textContent = `This orbit cannot be predicted past ${dayAndClock(lastSample)}. The satellite may have decayed.`;
    note.className = 'note is-warning';
    return;
  }
  const time = clamp(state.time, Date.parse(samples[0].time), lastSample);
  const point = sampleAt(samples, time);
  const rows = [
    ['Latitude', formatCoordinate(point.latitude_deg, 'N', 'S')],
    ['Longitude', formatCoordinate(point.longitude_deg, 'E', 'W')],
    ['Altitude', `${point.altitude_km.toFixed(1)} km`],
    ['Speed', `${point.speed_km_s.toFixed(3)} km/s`],
    ['Sunlight', sunlitAt(samples, time) ? 'Sunlit' : 'In Earth’s shadow'],
  ];
  const look = entry.lookStale ? null : lookAt(samples, time);
  if (look) {
    rows.push(['Direction', `${compassPoint(look.azimuth)} (${look.azimuth.toFixed(1)}°)`]);
    rows.push(['Elevation', `${look.elevation.toFixed(1)}°`, look.elevation > 0 ? 'is-good' : '']);
  }
  setReadouts(byId('now-readouts'), rows);
  const age = entry.provenance ? elementAgeDays(entry.provenance.element_epoch, time) : 0;
  const messages = [];
  if (!state.observer) messages.push('Set your location to see where to look.');
  const refreshing = isRefreshing(entry);
  if (Math.abs(age) > 3 && !refreshing) messages.push(`This orbit data is ${Math.abs(age).toFixed(0)} days from the displayed time, so positions may be well off.`);
  const warnings = (entry.warnings ?? []).filter((warning) => !(refreshing && warning.code === 'stale_elements'));
  for (const warning of warnings) messages.push(warning.message);
  if (refreshing) messages.push('Updating orbit data…');
  note.textContent = messages.join(' ');
  note.className = `note${(Math.abs(age) > 3 && !refreshing) || warnings.length ? ' is-warning' : ''}`;
}

// The satellite header's status in words. It runs with the readouts, and only rewrites
// text that changed, so it neither flickers nor floods assistive technology.
function renderLiveStatus() {
  const node = byId('selected-status');
  const entry = selectedEntry();
  const samples = entry?.track?.samples;
  let text = '';
  if (!samples?.length) {
    text = entry?.loading ? 'Fetching its orbit…' : '';
  } else if (state.time <= Date.parse(samples.at(-1).time) + 60000) {
    const time = clamp(state.time, Date.parse(samples[0].time), Date.parse(samples.at(-1).time));
    const point = sampleAt(samples, time);
    const parts = [`${Math.round(point.altitude_km).toLocaleString('en-GB')} km up`, sunlitAt(samples, time) ? 'in sunlight' : 'in Earth’s shadow'];
    const look = entry.lookStale ? null : lookAt(samples, time);
    if (look) parts.push(look.elevation > 0 ? `above your horizon, ${compassWord(look.azimuth)}` : 'below your horizon');
    text = parts.join(' · ');
  }
  if (node.textContent !== text) node.textContent = text;
}

// The line follows the marker, so it updates with the scene rather than the readouts.
function updateSightLine() {
  const entry = selectedEntry();
  const samples = entry?.track?.samples;
  const look = samples?.length && !entry.lookStale && state.time <= Date.parse(samples.at(-1).time) ? lookAt(samples, state.time) : null;
  globe?.setSightLine(Boolean(look && look.elevation > 0));
}

function locationPrompt(container) {
  const box = element('div', 'pass-summary');
  box.append(element('strong', '', 'When can you see it?'), element('span', '', 'Set your location to see when it passes over you and where to look.'));
  const button = element('button', 'btn btn-primary location-prompt', 'Set your location');
  button.type = 'button';
  button.prepend(icon('pin'));
  button.addEventListener('click', openObserverDialog);
  box.append(button);
  container.append(box);
}

// Shown beside every viewing window: the estimate is geometric only.
const SIGHTING_CAVEAT = 'Brightness, weather and obstructions may prevent a sighting.';

function nextVisible() {
  const passes = state.plan?.visible ?? [];
  return passes.find((pass) => Date.parse(pass.end.at) > Date.now()) ?? null;
}

function hhmm(time) {
  return formatClock(time, state.utc).slice(0, 5);
}

// A viewing window in words: "Visible tomorrow at 06:41", then "in 11 h 34 min · look
// southwest, up to 19°". Shared by the hero, the home list and the Passes tab.
function visibleWords(visible, now = Date.now()) {
  const start = Date.parse(visible.start.at);
  const end = Date.parse(visible.end.at);
  const started = now >= start;
  const look = `look ${compassWord(visible.start.azimuth_deg)}, up to ${Math.round(visible.peak.elevation_deg)}°`;
  return {
    main: started ? 'Visible now' : `Visible ${relativeDay(start, now, state.utc)} at ${hhmm(start)}`,
    when: started ? `until ${hhmm(end)}` : formatCountdown(start, now),
    look,
  };
}

function passSummary() {
  const { tonight } = state.plan;
  const visible = nextVisible();
  const summary = element('div', `pass-summary${visible ? ' is-visible' : ''}`);
  summary.id = 'pass-summary';
  if (visible) {
    const words = visibleWords(visible);
    const look = words.look.charAt(0).toUpperCase() + words.look.slice(1);
    summary.append(
      element('strong', 'pass-summary-main', words.main),
      element('span', '', `${words.when} · ${look}.`),
      element('span', 'pass-caveat', SIGHTING_CAVEAT),
    );
  } else if (!tonight.dark_start) {
    summary.append(element('strong', '', 'No dark sky soon'), element('span', '', 'The Sun stays too high for the next 24 hours.'));
  } else {
    const dark = Date.parse(tonight.dark_start);
    summary.append(element('strong', '', `Not visible in the next ${PLAN_HOURS} hours`), element('span', '', `None of its passes are in a dark sky while it is sunlit. The next dark sky starts ${relativeDay(dark, Date.now(), state.utc)} at ${hhmm(dark)}.`));
  }
  return summary;
}

function renderPasses() {
  const container = byId('passes-content');
  keepFocus(container, () => renderPassesContent(container));
}

// Nights whose hidden passes the user expanded stay expanded when the list repaints.
const openNights = new Set();

function passRow(pass, forecast) {
  const isActive = Boolean(state.activePass && passesOverlap(state.activePass.pass, pass));
  const button = element('button', `pass-row${pass.visible ? ' is-visible' : ''}`);
  button.type = 'button';
  button.dataset.focus = `pass:${pass.maximum_at}`;
  button.setAttribute('aria-pressed', String(isActive));
  const start = Date.parse(pass.start);
  const end = Date.parse(pass.end);
  const cloud = forecast ? cloudAtTime(forecast, Date.parse(pass.maximum_at)) : null;
  const cloudText = cloud === null ? '' : ` · ${Math.round(cloud)}% cloud`;
  const time = element('span', 'pass-time', hhmm(start));
  const day = relativeDay(start, Date.now(), state.utc);
  if (!['tonight', 'today'].includes(day)) time.title = `${day} ${hhmm(start)}`;
  button.append(
    time,
    element('span', 'pass-detail', `${compassPoint(pass.start_azimuth_deg)} to ${compassPoint(pass.end_azimuth_deg)} · ${formatDuration(end - start).replace(/ \d+ s$/, '')}${cloudText}`),
    passElevation(pass),
  );
  if (pass.visible) {
    const flag = element('span', 'pass-flag', 'Visible');
    if (reminders.has(reminderId(state.selected, Date.parse(pass.visible.start.at)))) {
      flag.prepend(icon('bell-on'));
      flag.append(element('span', 'sr-only', ', reminder set'));
    }
    button.append(flag);
  }
  button.addEventListener('click', () => choosePass(pass));
  return [button, ...(isActive ? [renderActivePass()] : [])];
}

// "up to 47° · very bright" for a viewing window with a brightness estimate, or the reason
// a pass can't be seen. The word is marked as an estimate for screen readers.
function passElevation(pass) {
  const line = element('span', 'pass-elevation', `up to ${Math.round(pass.maximum_elevation_deg)}°${pass.visible ? '' : ` · ${pass.reason.charAt(0).toLowerCase()}${pass.reason.slice(1)}`}`);
  const word = pass.visible ? brightnessWord(pass.visible.brightness) : '';
  if (word) {
    line.append(' · ');
    line.append(element('span', 'sr-only', 'estimated brightness: '));
    line.append(element('span', 'pass-bright', word.toLowerCase()));
  }
  return line;
}

// The pass detail: the word, the magnitude and "estimate", with what that means behind a
// disclosure. Shown for every viewing window, including "Brightness unknown".
function brightnessBlock(brightness) {
  const box = element('div', 'sky-brightness');
  const line = element('p', 'sky-bright');
  const word = brightnessWord(brightness);
  if (word) {
    line.append(element('strong', 'sky-bright-word', word));
    line.append(element('span', '', brightnessDetail(brightness).slice(word.length)));
  } else {
    line.append(element('strong', 'sky-bright-word is-unknown', brightnessDetail(brightness)));
  }
  const more = element('details', 'disclosure sky-bright-more');
  more.append(element('summary', '', word ? 'About this estimate' : 'Why unknown?'), element('p', 'note', brightnessExplanation(brightness)));
  box.append(line, more);
  return box;
}

function renderPassesContent(container) {
  container.replaceChildren();
  const entry = selectedEntry();
  if (!entry) {
    container.append(element('p', 'note', 'Add a satellite to see its passes.'));
    return;
  }
  if (!state.observer) {
    locationPrompt(container);
    return;
  }
  if (state.planError && !state.plan) {
    container.append(element('p', 'note is-error', state.planError));
    const retry = element('button', 'btn', 'Try again');
    retry.type = 'button';
    retry.addEventListener('click', () => refreshPlan(true));
    container.append(retry);
    return;
  }
  if (!state.plan) {
    container.append(element('p', 'note', 'Working out its passes…'));
    return;
  }
  const { visible, passes } = state.plan;
  if (state.planError) container.append(element('p', 'note is-warning', `Could not update this list: ${state.planError}`));
  for (const warning of state.plan.warnings ?? []) container.append(element('p', 'note is-warning plan-warning', warning.message));
  container.append(passSummary());
  if (!passes.length) {
    container.append(element('p', 'note', 'It does not rise above your horizon in this period.'));
    return;
  }
  const rows = annotatePasses(passes, visible).slice(0, 40).map((pass) => ({ ...pass, reason: passReason(pass, state.plan.darkWindows) }));
  const forecast = state.clouds?.feed?.data ?? null;
  for (const night of groupByNight(rows, Date.now(), state.utc)) {
    const section = element('section', 'pass-night');
    const heading = element('h3', 'section-label pass-night-title', night.label);
    heading.append(element('span', 'pass-night-dates', night.dates));
    section.append(heading);
    const shown = night.passes.filter((pass) => pass.visible);
    const hidden = night.passes.filter((pass) => !pass.visible);
    for (const pass of shown) section.append(...passRow(pass, forecast));
    if (!shown.length) section.append(element('p', 'note pass-none', 'No viewing windows.'));
    if (hidden.length) {
      const more = element('details', 'disclosure pass-hidden');
      // Keep a selected hidden pass and its sky plot in view.
      more.open = openNights.has(night.night) || hidden.some((pass) => state.activePass && passesOverlap(state.activePass.pass, pass));
      more.addEventListener('toggle', () => {
        if (more.open) openNights.add(night.night);
        else openNights.delete(night.night);
      });
      const reasons = [...new Set(hidden.map((pass) => pass.reason.charAt(0).toLowerCase() + pass.reason.slice(1)))].join(', ');
      more.append(element('summary', '', `${hidden.length} ${hidden.length === 1 ? 'pass' : 'passes'} you can't see (${reasons})`));
      for (const pass of hidden) more.append(...passRow(pass, forecast));
      section.append(more);
    }
    container.append(section);
  }
  container.append(element('p', 'note pass-footnote', forecast
    ? 'Visible means the satellite is sunlit, your sky is dark and it is at least 10° high. Brightness is a rough estimate, given only for a few well-known satellites, so a faint satellite may not be seen.'
    : 'Visible means the satellite is sunlit, your sky is dark and it is at least 10° high. Weather is not considered, and brightness is a rough estimate given only for a few well-known satellites, so a faint satellite may not be seen.'));
  if (liveDataOn) container.append(cloudCheck());
}

// Cloud cover is requested only on click, and the result is kept for this observer.
function cloudCheck() {
  const { clouds } = state;
  const box = element('div', 'cloud-check');
  const button = element('button', 'text-button', clouds?.loading ? 'Loading…' : clouds?.feed ? 'Check again' : 'Check clouds near me');
  button.type = 'button';
  button.dataset.focus = 'check-clouds';
  button.addEventListener('click', checkClouds);
  box.append(button, element('p', 'note', 'Sends your location, rounded to about 10 km, to Open-Meteo.'));
  if (clouds?.error) box.append(dataFailure(clouds.error));
  if (clouds?.feed) box.append(...feedCredit(clouds.feed));
  return box;
}

async function checkClouds() {
  const observer = state.observer;
  if (!observer || state.clouds?.loading) return;
  const request = { observer, loading: true };
  state.clouds = request;
  renderPasses();
  try {
    const feed = await api.cloudCover(observer);
    // Saving or clearing the location replaces state.clouds, so an answer for an old location is dropped.
    if (state.clouds !== request) return;
    state.clouds = { observer, feed };
  } catch (error) {
    if (state.clouds !== request) return;
    state.clouds = { observer, error };
  }
  renderPasses();
}

function renderActivePass() {
  const box = element('div', 'sky');
  const { pass, points, error } = state.activePass;

  if (error) {
    box.append(element('p', 'note is-error', error));
    return box;
  }
  if (!points) {
    box.append(element('p', 'note', 'Loading sky path…'));
    return box;
  }
  const plot = element('div');
  const clock = (iso) => hhmm(Date.parse(iso));
  renderSky(plot, points, selectedEntry()?.color ?? '#ebd193', pass.visible, clock);
  const legend = element('p', 'note sky-legend', pass.visible ? 'The white stretch is when you can see it. The open circle is where it sets.' : 'The open circle is where it sets.');
  const words = element('p', 'sky-words', skySummary(points, clock));
  const actions = element('div', 'sky-actions');
  const jump = element('button', 'btn btn-sm', 'Show on the globe');
  jump.type = 'button';
  jump.dataset.focus = 'show-on-globe';
  jump.addEventListener('click', () => {
    jumpTo(Date.parse(pass.maximum_at));
    document.querySelector('.viewport').scrollIntoView({ block: 'nearest' });
  });
  actions.append(jump);
  box.append(plot, words, legend);
  if (pass.visible) box.append(brightnessBlock(pass.visible.brightness));
  box.append(actions);
  const entry = selectedEntry();
  if (pass.visible && entry) box.append(...windowActions(entry, pass.visible, 'pass'));
  return box;
}

async function choosePass(pass) {
  if (state.activePass && passesOverlap(state.activePass.pass, pass)) {
    state.activePass = null;
    renderPasses();
    return;
  }
  state.activePass = { pass, points: null };
  renderPasses();
  const id = state.selected;
  try {
    const result = await api.look(id, state.observer, pass.start, pass.end);
    if (state.activePass?.pass === pass && state.selected === id) {
      state.activePass.points = result.data.points;
      renderPasses();
    }
  } catch (error) {
    if (isAbort(error) || state.activePass?.pass !== pass) return;
    state.activePass.error = providerMessage(error.message);
    renderPasses();
  }
}

async function refreshPlan(force = false) {
  const id = state.selected;
  if (!id || !state.observer) {
    renderHeadline();
    return;
  }
  const key = `${id}|${state.observer.lat}|${state.observer.lon}|${state.observer.alt}`;
  if (!force && state.planFor === key && Date.now() - state.planAt < PASS_REFRESH_MS) return;
  state.planFor = key;
  state.planAt = Date.now();
  state.planError = null;
  try {
    const passesRequest = api.passes(id, state.observer, Date.now());
    // Awaited below. This stops an early failure above counting as unhandled.
    passesRequest.catch(() => {});
    const tonight = await api.tonight(id, state.observer, Date.now());
    // Each answer covers one dark period, so keep asking until the list's end.
    const visible = [...tonight.data.passes];
    const answers = [tonight];
    let night = tonight.data;
    const horizon = Date.now() + PLAN_HOURS * 3600000;
    while (night.dark_end && !night.dark_end_clipped && Date.parse(night.dark_end) < horizon) {
      const next = await api.tonight(id, state.observer, night.dark_end);
      if (state.planFor !== key) return;
      visible.push(...next.data.passes);
      answers.push(next);
      night = next.data;
    }
    const passes = await passesRequest;
    if (state.planFor !== key) return;
    // Old or saved elements make every pass less certain, so their warnings stay with the plan.
    state.plan = { tonight: tonight.data, visible, passes: passes.data.passes, warnings: planWarnings([passes, ...answers]), darkWindows: darkWindowsOf(answers) };
    if (state.activePass && !state.plan.passes.some((pass) => passesOverlap(state.activePass.pass, pass))) state.activePass = null;
  } catch (error) {
    if (isAbort(error) || state.planFor !== key) return;
    // A previous list stays useful, so it remains with a warning.
    state.planError = providerMessage(error.message);
  }
  renderPasses();
  renderHeadline();
}

async function refreshReport() {
  const id = state.selected;
  if (!id) {
    renderOrbit();
    return;
  }
  try {
    const result = await api.report(id);
    if (state.selected !== id) return;
    state.report = result;
  } catch (error) {
    if (isAbort(error) || state.selected !== id) return;
    state.report = { error: providerMessage(error.message) };
  }
  renderOrbit();
  renderWhat();
}

// Lessons about this orbit, offered under the explanation. A newer render wins.
let whyLessonsToken = 0;
function renderWhyLessons(explanation) {
  const row = byId('orbit-why-lessons');
  const token = ++whyLessonsToken;
  row.replaceChildren();
  row.hidden = true;
  if (!explanation || !lessonPlayer) return;
  lessonPlayer.forOrbit(explanation).then((found) => {
    if (token !== whyLessonsToken || !found.length) return;
    row.replaceChildren(...found.map((lesson) => {
      const button = element('button', 'text-button data-view', `Lesson: ${lesson.title}`);
      button.type = 'button';
      button.addEventListener('click', () => startLesson(lesson.id));
      return button;
    }));
    row.hidden = false;
  });
}

function renderWhy(explanation) {
  const card = byId('orbit-why');
  const view = explanationView(explanation);
  card.hidden = !view;
  renderWhyLessons(view ? explanation : null);
  if (!view) return;
  byId('orbit-why-chips').replaceChildren(...view.chips.map((label) => element('li', 'why-chip', label)));
  byId('orbit-why-list').replaceChildren(...view.items.map((item) => {
    const row = element('li', '', item.text);
    if (item.estimate) {
      const mark = element('span', 'why-estimate', 'estimate');
      mark.setAttribute('aria-describedby', 'orbit-why-legend');
      row.append(' ', mark);
    }
    appendSources(element, row, item.sources);
    return row;
  }));
}

function renderOrbit() {
  const readouts = byId('orbit-readouts');
  const note = byId('orbit-note');
  const links = byId('orbit-links');
  links.replaceChildren();
  note.textContent = '';
  note.className = 'note';
  renderWhy(state.report?.data?.orbit?.explanation);
  if (!state.selected) {
    setReadouts(readouts, []);
    note.textContent = 'Add a satellite to see its orbit.';
    return;
  }
  if (state.report?.error) {
    setReadouts(readouts, []);
    note.textContent = state.report.error;
    note.className = 'note is-error';
    return;
  }
  if (!state.report) {
    setReadouts(readouts, []);
    note.textContent = 'Loading…';
    return;
  }
  const { data, provenance } = state.report;
  const orbit = data.orbit;
  const sourceName = provenance.source === 'file' ? 'Local file' : provenance.source === 'celestrak' ? 'CelesTrak' : provenance.source;
  const sourceState = { fresh: 'up to date', fetched: 'just fetched', stale: 'saved copy, updating', none: 'no provider requests' }[provenance.cache_status] ?? provenance.cache_status;
  setReadouts(readouts, [
    ['Orbit type (estimate)', orbit.orbit_class_estimate],
    ['Time per orbit', `${orbit.period_minutes.toFixed(1)} min`],
    ['Tilt (inclination)', `${orbit.inclination_deg.toFixed(2)}°`],
    ['Highest point (apogee)', `${orbit.apogee_km.toFixed(0)} km`],
    ['Lowest point (perigee)', `${orbit.perigee_km.toFixed(0)} km`],
    ['Roundness (eccentricity)', orbit.eccentricity.toFixed(5)],
    ['Orbit data from', `${dayAndClock(Date.parse(provenance.element_epoch))} (${dataAge(provenance.element_epoch, Date.now())})`],
    ['Orbit data source', `${sourceName} · ${sourceState}`],
  ]);
  note.textContent = 'The highest and lowest points are two-body estimates. An eccentricity of 0 is a perfect circle.';
  const download = element('a', '', 'Download JSON report');
  download.href = `/api/v1/report?norad_id=${encodeURIComponent(state.selected)}`;
  download.download = `khonsu-${state.selected}.json`;
  links.append(download);
  if (data.map_url) {
    const map = element('a', '', 'Current position on a map');
    map.href = data.map_url;
    map.target = '_blank';
    map.rel = 'noopener noreferrer';
    links.append(map);
  }
}

function renderInspector() {
  const entry = selectedEntry();
  byId('selected-name').textContent = entry?.name ?? 'No satellite';
  byId('selected-id').textContent = entry ? `Catalog number (NORAD ID) ${entry.id}` : '';
  byId('selected-swatch').style.setProperty('--color', entry?.color ?? 'transparent');
  document.title = entry ? `${entry.name} · Khonsu` : 'Khonsu';
  if (!entry && state.skyView === 'detail') showHome();
  renderWhat();
  renderLiveStatus();
  renderNow();
  renderPasses();
  renderOrbit();
  renderHeadline();
}

// The header's "what it is": the first sourced sentence about the satellite when Khonsu
// describes it, otherwise its orbit type. Rewritten only when the text changes.
let whatToken = 0;
function renderWhat() {
  const node = byId('selected-what');
  const entry = selectedEntry();
  const token = ++whatToken;
  const paint = (key, fill) => {
    if (node.dataset.key === key) return;
    node.dataset.key = key;
    node.replaceChildren();
    fill();
  };
  if (!entry) {
    paint('', () => {});
    return;
  }
  const chips = explanationView(state.report?.data?.orbit?.explanation)?.chips ?? [];
  if (node.dataset.key?.startsWith(`${entry.id}:described`)) return;
  paint(`${entry.id}:${chips.join(',')}`, () => { node.textContent = chips.join(' · '); });
  dataTab?.describe(entry.id).then((item) => {
    if (token !== whatToken || !item) return;
    paint(`${entry.id}:described`, () => {
      node.append(item.text);
      appendSources(element, node, item.sources);
    });
  });
}

// The Sky home's hero: the selected satellite's next viewing window in words. It opens the
// Passes tab. Only a change of answer is announced, not each minute of the countdown.
function renderHeadline() {
  const headline = byId('headline');
  headline.replaceChildren();
  headline.className = 'headline';
  const entry = selectedEntry();
  let answer = '';
  const finish = () => {
    const status = byId('headline-status');
    if (status.textContent !== answer) status.textContent = answer;
  };
  if (!entry) {
    finish();
    return;
  }
  // The satellite's name sits under the answer, never as a label above it.
  const named = (text) => {
    const line = element('p', 'headline-sub', text);
    return line;
  };
  if (entry.loading && !entry.track) {
    headline.className = 'headline is-quiet';
    headline.append(element('p', 'headline-main', `Fetching ${entry.name}’s orbit…`), named('The first request can take a few seconds. After that it is saved.'));
    finish();
    return;
  }
  if (!state.observer) {
    headline.append(element('p', 'headline-main', `When can you see ${entry.name}?`), named('Set your location to see when it passes over you and where to look.'));
    const button = element('button', 'btn btn-primary', 'Set your location');
    button.type = 'button';
    button.dataset.focus = 'headline-location';
    button.addEventListener('click', openObserverDialog);
    headline.append(button);
    finish();
    return;
  }
  if (!state.plan) {
    headline.className = 'headline is-quiet';
    headline.append(element('p', 'headline-main', `Working out ${entry.name}’s passes…`));
    finish();
    return;
  }
  const open = element('button', 'headline-open');
  open.type = 'button';
  open.dataset.focus = 'headline-open';
  open.setAttribute('aria-label', `See all passes for ${entry.name}`);
  open.addEventListener('click', () => {
    showDetail();
    showTab('passes', true);
  });
  const more = element('span', 'headline-more', 'See all passes');
  more.setAttribute?.('aria-hidden', 'true');
  const safety = element('p', 'headline-sub plan-warning', [SIGHTING_CAVEAT, ...(state.plan.warnings ?? []).map((warning) => warning.message)].join(' '));
  const visible = nextVisible();
  if (visible) {
    const words = visibleWords(visible);
    answer = `${entry.name}: ${words.main}, ${words.look}.`;
    const bright = brightnessWord(visible.brightness);
    const word = bright ? element('p', 'headline-bright') : null;
    // One word, marked as an estimate; the magnitude is in the pass detail.
    word?.append(element('span', 'sr-only', 'Estimated brightness: '), element('span', 'headline-bright-word', bright), element('span', 'headline-bright-note', ' · estimate'));
    headline.append(open, element('p', 'headline-main', words.main), named(`${entry.name} · ${words.when} · ${words.look}`), ...(word ? [word] : []), compass(visible.start.azimuth_deg), ...windowActions(entry, visible, 'hero'), safety, more);
    finish();
    return;
  }
  headline.className = 'headline is-quiet';
  answer = `${entry.name}: ${state.plan.tonight.dark_start ? `not visible in the next ${PLAN_HOURS} hours` : 'no dark sky soon'}.`;
  headline.append(open, element('p', 'headline-main', state.plan.tonight.dark_start ? `Not visible in the next ${PLAN_HOURS} hours` : 'No dark sky soon'), named(`${entry.name} is never sunlit in a dark sky above 10° in that time.`), safety, more);
  finish();
}

// Where to look, drawn as a small compass: north up, the needle along the pass's first direction.
function compass(azimuth) {
  const ns = 'http://www.w3.org/2000/svg';
  const make = (name, attributes, parent) => {
    const node = document.createElementNS(ns, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    parent?.append(node);
    return node;
  };
  const svg = make('svg', { viewBox: '0 0 56 56', class: 'compass', 'aria-hidden': 'true', focusable: 'false' });
  make('circle', { cx: 28, cy: 30, r: 20, class: 'compass-ring' }, svg);
  for (const angle of [0, 90, 180, 270]) {
    const rad = angle * Math.PI / 180;
    make('line', { x1: 28 + 17 * Math.sin(rad), y1: 30 - 17 * Math.cos(rad), x2: 28 + 20 * Math.sin(rad), y2: 30 - 20 * Math.cos(rad), class: 'compass-tick' }, svg);
  }
  make('text', { x: 28, y: 7, class: 'compass-n' }, svg).textContent = 'N';
  make('path', { d: 'M28 13 L32 30 L28 27 L24 30 Z', class: 'compass-needle', transform: `rotate(${Math.round(azimuth)} 28 30)` }, svg);
  return svg;
}

// Planning a sighting: "Add to calendar" and "Remind me" (10 minutes before) for one viewing window.
// Both stay in the browser. The calendar file and the reminder hold no location.
function windowEvent(entry, visible) {
  return eventFromWindow(visible, { norad: entry.id, name: entry.name });
}

function calendarTime(time) {
  return state.utc ? `${hhmm(time)} UTC` : hhmm(time);
}

function windowActions(entry, visible, place) {
  const start = Date.parse(visible.start.at);
  const actions = element('div', place === 'hero' ? 'headline-actions' : 'pass-actions');
  const calendar = element('button', 'btn btn-sm', 'Add to calendar');
  calendar.type = 'button';
  calendar.dataset.focus = `${place}-calendar`;
  calendar.prepend(icon('calendar'));
  calendar.addEventListener('click', () => {
    downloadIcs(windowEvent(entry, visible), { formatTime: calendarTime });
    announce(`A calendar file for ${entry.name} at ${hhmm(start)} was downloaded. Open it to add the event.`);
  });
  actions.append(calendar);
  const note = element('p', 'reminder-note');
  // A window that has opened, or opens within the lead time, is past reminding.
  if (start - Date.now() > 60000) {
    const id = reminderId(entry.id, start);
    const set = reminders.has(id);
    const remind = element('button', `btn btn-sm${set ? ' is-set' : ''}`, set ? 'Cancel reminder' : 'Remind me');
    remind.type = 'button';
    remind.dataset.focus = `${place}-remind`;
    remind.prepend(icon(set ? 'bell-on' : 'bell'));
    remind.addEventListener('click', () => toggleReminder(entry, visible));
    actions.append(remind);
    note.textContent = set ? reminderNote(start) : 'Reminds you 10 minutes before, while this tab is open.';
  }
  return note.textContent ? [actions, note] : [actions];
}

function notificationsAllowed() {
  return typeof Notification !== 'undefined' && Notification.permission === 'granted';
}

function reminderNote(start) {
  const at = hhmm(Math.max(Date.now(), start - LEAD_MS));
  return notificationsAllowed()
    ? `Keep this tab open: Khonsu alerts you at ${at}.`
    : `Keep this tab open: Khonsu alerts you in this page at ${at}, because notifications are off for this site.`;
}

// Permission is asked only here, when someone asks for a reminder.
async function toggleReminder(entry, visible) {
  const start = Date.parse(visible.start.at);
  const id = reminderId(entry.id, start);
  if (reminders.has(id)) {
    reminders.cancel(id);
    announce(`Reminder for ${entry.name} cancelled.`);
    return;
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch {
      // Older browsers take a callback instead; the page notice still works.
    }
  }
  if (reminders.add({ norad: entry.id, name: entry.name, start, look: compassWord(visible.start.azimuth_deg) })) {
    announce(`Reminder set. ${reminderNote(start)}`);
  }
}

// A reminder came due: a system notification when allowed, and always a notice in the page.
function remind(item) {
  const text = reminderText(item, Math.max(0, Math.round((item.start - Date.now()) / 60000)));
  if (notificationsAllowed()) {
    try {
      new Notification(text.title, { body: text.body, tag: item.id });
    } catch {
      // Some mobile browsers only notify from a service worker; the page notice covers them.
    }
  }
  const notice = byId('reminder-notice');
  const dismiss = element('button', 'btn btn-sm', 'Dismiss');
  dismiss.type = 'button';
  dismiss.addEventListener('click', () => {
    notice.hidden = true;
    byId('catalog-title').focus({ preventScroll: true });
  });
  notice.replaceChildren(element('strong', '', text.title), element('p', '', text.body), dismiss);
  notice.hidden = false;
}

function renderReminders() {
  const headline = byId('headline');
  if (state.plan) keepFocus(headline, renderHeadline);
  renderPasses();
}

function announce(message) {
  const node = byId('action-status');
  // Cleared first, so the same message twice is still read out.
  node.textContent = '';
  setTimeout(() => { node.textContent = message; }, 50);
}

// Your satellites' next viewing windows, for the home list. The selected satellite's full
// plan has its own request; these ask only for the viewing windows, and only this server.
const homePlans = new Map();
// Bumped only when the plans map is invalidated (a new or cleared observer), so a refresh
// still running for a previous observer stops instead of installing stale plans into the
// cleared map. Ordinary overlapping refreshes never bump it, so they cannot abort each
// other mid-plan and strand a plan in loading.
let homePlansGeneration = 0;

async function refreshHomePlans(force = false) {
  if (!state.observer) {
    homePlans.clear();
    homePlansGeneration += 1;
    return;
  }
  const generation = homePlansGeneration;
  const observer = state.observer;
  for (const id of homePlans.keys()) if (!state.tracked.has(id)) homePlans.delete(id);
  for (const entry of [...state.tracked.values()]) {
    if (generation !== homePlansGeneration) return; // the observer changed mid-refresh
    if (!entry.track) continue;
    const key = `${entry.id}|${observer.lat}|${observer.lon}|${observer.alt}`;
    const held = homePlans.get(entry.id);
    if (!force && held?.key === key && (held.loading || Date.now() - held.at < PASS_REFRESH_MS)) continue;
    const plan = { key, at: Date.now(), loading: true, visible: held?.key === key ? held.visible : null, dark: held?.key === key ? held.dark : null };
    homePlans.set(entry.id, plan);
    renderTracked();
    try {
      const visible = [];
      const horizon = Date.now() + PLAN_HOURS * 3600000;
      let night = (await api.nextVisible(entry.id, observer, Date.now())).data;
      plan.dark = night.dark_start;
      visible.push(...night.passes);
      while (night.dark_end && !night.dark_end_clipped && Date.parse(night.dark_end) < horizon) {
        night = (await api.nextVisible(entry.id, observer, night.dark_end)).data;
        visible.push(...night.passes);
      }
      plan.visible = visible;
      plan.error = null;
    } catch (error) {
      if (isAbort(error)) continue;
      plan.error = providerMessage(error.message);
    }
    plan.loading = false;
    if (generation !== homePlansGeneration) return; // the observer changed; the map was cleared
    if (homePlans.get(entry.id) === plan) renderTracked();
  }
}

// The top bar stays quiet. A background refresh is a calm "Updating orbit data…"; orange
// appears only when the data is old and is not being refreshed, which is worth acting on.
function renderStatus() {
  const node = byId('data-status');
  const entries = [...state.tracked.values()];
  const entry = selectedEntry();
  let text = '';
  let warning = false;
  if (entries.some(isRefreshing)) {
    text = 'Updating orbit data…';
  } else if (entry?.provenance?.cache_status === 'stale') {
    const days = Math.abs(elementAgeDays(entry.provenance.element_epoch, Date.now()));
    if (days > 3) {
      text = `${entry.name}'s orbit data is ${Math.round(days)} days old and could not be updated, so positions may be off.`;
      warning = true;
    }
  }
  node.classList.toggle('is-warning', warning);
  if (node.textContent !== text) node.textContent = text;
}

// The aurora as an answer for your location, from the same rough Kp oval as Earth mode.
function renderAuroraLine() {
  const node = byId('aurora-line');
  const chance = state.observer ? auroraChance(state.observer.lat, state.observer.lon, state.kp) : null;
  node.hidden = !chance;
  node.textContent = chance ? `Aurora: ${chance} from here (a rough estimate, not a forecast)` : '';
}

// The place chosen in the search, if it is still the saved location. Kept only in this browser.
function savedPlaceName(observer) {
  if (!observer) return '';
  try {
    const place = JSON.parse(storage.getItem('khonsu.place'));
    return place?.lat === observer.lat && place?.lon === observer.lon && typeof place.name === 'string' ? place.name : '';
  } catch {
    return '';
  }
}

function renderObserverLabel() {
  const button = byId('observer-open');
  // A default from khonsu setup carries its own name, and says where it came from.
  const shared = state.observer ? state.sharedObserver : null;
  const name = shared ? shared.name : savedPlaceName(state.observer);
  const place = state.observer ? name || `${shortCoordinate(state.observer.lat, 'N', 'S')}, ${shortCoordinate(state.observer.lon, 'E', 'W')}` : '';
  const origin = shared ? ' (from khonsu setup)' : '';
  button.classList.toggle('is-set', Boolean(state.observer));
  button.setAttribute('aria-label', state.observer ? `Your location: ${place}${origin}. Change it` : 'Set your location');
  byId('observer-label').textContent = place || 'Set your location';
  byId('home-location-label').textContent = state.observer ? `From ${place}${origin}` : 'Set your location to see passes';
  byId('home-location').classList.toggle('is-unset', !state.observer);
  // With a satellite selected, the hero already asks for the location.
  byId('home-location').hidden = !state.observer && Boolean(state.selected);
}

// Timeline

function renderSliderLabels() {
  const slider = byId('time-slider');
  slider.max = String(Math.round((state.window.end - state.window.start) / 1000));
  byId('time-start').textContent = `${formatDay(state.window.start, state.utc)} ${formatClock(state.window.start, state.utc).slice(0, 5)}`;
  byId('time-end').textContent = `${formatDay(state.window.end, state.utc)} ${formatClock(state.window.end, state.utc).slice(0, 5)}`;
}

function setLive(value) {
  state.live = value;
  const button = byId('live-button');
  button.classList.toggle('is-live', value);
  button.setAttribute('aria-pressed', String(value));
  if (value) {
    setPlaying(false);
    if (needsNewWindow(state.window, Date.now())) setWindowAround(Date.now());
  }
}

function setPlaying(value) {
  state.playing = value;
  if (value) setTimelineOpen(true);
  const button = byId('play-button');
  setIcon(button, value ? 'pause' : 'play');
  const label = value ? 'Pause timeline' : 'Play timeline';
  button.setAttribute('aria-label', label);
  button.title = label;
}

// A playing lesson temporarily owns the timeline controls, not the user's settings.
let lessonTimeline = null;
function playTimeline(speed) {
  const select = byId('speed-select');
  if (speed == null) {
    if (lessonTimeline) {
      const previous = lessonTimeline;
      lessonTimeline = null;
      select.value = previous.speed;
      setLive(previous.live);
      setPlaying(previous.playing);
    }
    return;
  }
  lessonTimeline ??= { live: state.live, playing: state.playing, speed: select.value };
  if ([...select.options].some((option) => Number(option.value) === speed)) select.value = String(speed);
  setLive(false);
  if (state.time >= state.window.end) state.time = state.window.start;
  setPlaying(true);
}

function jumpTo(time) {
  setLive(false);
  setPlaying(false);
  state.time = time;
  if (time < state.window.start || time > state.window.end) {
    // The camera can only frame the satellite once its new track has arrived.
    const entry = selectedEntry();
    if (entry) entry.framePending = true;
    setWindowAround(time);
  } else {
    globe?.update(state.time);
    globe?.home();
  }
  renderTimeline();
}

function renderTimeline() {
  const slider = byId('time-slider');
  const offset = Math.round((state.time - state.window.start) / 1000);
  if (document.activeElement !== slider || state.live || state.playing) slider.value = String(offset);
  const text = `${dayAndClock(state.time)} ${state.utc ? 'UTC' : ''}`.trim();
  slider.setAttribute('aria-valuetext', text);
  byId('time-current').textContent = text;
}

// The side the satellite label is drawn on; null until the first visible render chooses one.
let labelSide = null;

function renderLabel() {
  const label = byId('sat-label');
  const position = globe?.selectedScreenPosition();
  const entry = selectedEntry();
  if (!position || !entry?.track) {
    label.hidden = true;
    labelSide = null; // the next show chooses the side fresh from the marker's position
    return;
  }
  label.hidden = false;
  label.textContent = entry.name;
  // Follow mode pins the marker to the exact horizontal midpoint, where floating-point noise
  // would flip the side every frame. Inside the band the label keeps its current side;
  // outside it the plain midpoint rule applies, as before.
  const offset = position.x - byId('scene').clientWidth / 2;
  if (labelSide === null || Math.abs(offset) > LABEL_SIDE_BAND_PX / 2) labelSide = offset > 0;
  if (label.classList.contains('is-left') !== labelSide) label.classList.toggle('is-left', labelSide);
  label.style.left = `${position.x}px`;
  label.style.top = `${position.y}px`;
}

// Only text changes here, so focus and scroll position are left alone.
function renderCountdowns() {
  skyBar.tick();
  renderTracked();
  if (!state.plan) return;
  const headline = byId('headline');
  if (!headline.contains(document.activeElement)) renderHeadline();
  byId('pass-summary')?.replaceWith(passSummary());
}

function frame(timestamp, previous) {
  // One bad update must not stop the clock and globe for good: the whole body is guarded and
  // the next frame is always scheduled, so even a throwing time update cannot kill the loop.
  try {
    const delta = previous ? Math.min(timestamp - previous, 1000) : 0;
    if (state.live) {
      state.time = Date.now();
      if (needsNewWindow(state.window, state.time)) setWindowAround(state.time);
    } else if (state.playing) {
      state.time += delta * Number(byId('speed-select').value);
      if (state.time >= state.window.end) {
        state.time = state.window.end;
        setPlaying(false);
      }
    }
    if (globe) {
      globe.update(state.time);
      updateSightLine();
      globe.render(delta / 1000);
      renderLabel();
    }
    if (timestamp - lastDomUpdate > 250) {
      lastDomUpdate = timestamp;
      renderTimeline();
      if (state.skyView === 'detail') renderLiveStatus();
      if (byId('section-more').open) renderNow();
    }
    if (timestamp - lastCountdown > COUNTDOWN_REFRESH_MS) {
      lastCountdown = timestamp;
      renderCountdowns();
    }
    // A clean frame rearms logging, so a recurring fault is reported again.
    frameFailed = false;
  } catch (error) {
    if (!frameFailed) console.error(error);
    frameFailed = true;
  } finally {
    requestAnimationFrame((next) => frame(next, timestamp));
  }
}

// Observer

// With shared, the observer is the default from khonsu setup: it is used but not written to
// this browser, so the next location saved here replaces it for good.
function saveObserver(observer, { shared = null } = {}) {
  state.observer = observer;
  state.sharedObserver = observer && shared ? shared : null;
  if (!shared) {
    if (observer) storage.setItem('khonsu.observer', JSON.stringify(observer));
    else storage.removeItem('khonsu.observer');
    if (!savedPlaceName(observer)) storage.removeItem('khonsu.place');
  }
  globe?.setObserver(observer);
  // Directions in the current tracks belong to the old location.
  for (const entry of state.tracked.values()) entry.lookStale = true;
  state.plan = null;
  state.planFor = null;
  state.planError = null;
  state.activePass = null;
  // Cloud cover belongs to the old location, and any request still running for it is dropped.
  state.clouds = null;
  homePlans.clear();
  homePlansGeneration += 1; // stop any refresh still running for the previous observer
  renderObserverLabel();
  renderAuroraLine();
  reloadAllTracks();
  renderInspector();
  refreshPlan(true);
  // Turn the globe to the new location, unless a lesson has placed the camera.
  if (observer && globe && !lessonPlayer?.holdsCamera()) {
    globe.turnTo(observer.lat, observer.lon);
    setFollow(false);
  }
}

// On first load with no location saved in this browser, use the one saved by khonsu setup.
// Nothing is requested when this browser has a location, and a failure changes nothing.
async function adoptSharedObserver() {
  const shared = await sharedObserver({ storage, fetchSettings: api.settings });
  // The user may have set a location while the answer was on its way; theirs wins.
  if (!shared || state.observer) return;
  saveObserver(shared.observer, { shared: { name: shared.name } });
}

function openObserverDialog() {
  setPicking(false);
  byId('observer-lat').value = state.observer?.lat ?? '';
  byId('observer-lon').value = state.observer?.lon ?? '';
  byId('observer-alt').value = state.observer?.alt || '';
  byId('observer-error').textContent = '';
  byId('observer-found').textContent = '';
  byId('observer-locate').disabled = false;
  byId('place-input').value = '';
  showPlaces([]);
  byId('place-status').textContent = '';
  byId('observer-dialog').showModal();
}

// "City or town": a combobox over the place list built into Khonsu. The list is fetched from
// this server the first time the field is focused, and every search runs in the browser.
let placeOptions = [];
let placeActive = -1;

let placeQuery = '';

function showPlaces(results, active = -1, query = placeQuery) {
  placeOptions = results;
  placeQuery = query;
  placeActive = active;
  const input = byId('place-input');
  const list = byId('place-options');
  list.replaceChildren(...results.map((place, index) => {
    const option = element('li', 'place-option');
    option.id = `place-option-${index}`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(index === active));
    const { title, detail } = placeOptionText(place, query);
    option.append(element('strong', '', title), element('span', '', detail));
    // Keeps focus in the field, so the click below still sees the combobox.
    option.addEventListener('pointerdown', (event) => event.preventDefault());
    option.addEventListener('click', () => choosePlace(place));
    return option;
  }));
  input.setAttribute('aria-expanded', String(results.length > 0));
  if (active >= 0) {
    input.setAttribute('aria-activedescendant', `place-option-${active}`);
    byId(`place-option-${active}`).scrollIntoView({ block: 'nearest' });
  } else {
    input.removeAttribute('aria-activedescendant');
  }
}

async function searchPlaceInput() {
  const input = byId('place-input');
  const status = byId('place-status');
  const query = input.value;
  status.classList.remove('sr-only');
  if (!query.trim()) {
    showPlaces([]);
    status.textContent = '';
    return;
  }
  let list;
  try {
    if (!placeIndex.loaded()) status.textContent = 'Loading places…';
    list = await placeIndex.load();
  } catch {
    showPlaces([]);
    status.textContent = 'The place list could not be loaded. Use your current location or enter coordinates instead.';
    return;
  }
  // A newer keystroke has already searched.
  if (input.value !== query) return;
  const results = searchPlaces(list, query);
  showPlaces(results, -1, query);
  // The count is for screen readers; the list itself shows it to everyone else.
  status.classList.toggle('sr-only', results.length > 0);
  status.textContent = results.length ? `${results.length} ${results.length === 1 ? 'place' : 'places'}. Use the arrow keys to choose.` : `No town or city matches “${query.trim()}”. The list has places with at least 35,000 people, so try the nearest larger town.`;
}

function choosePlace(place) {
  const parsed = parseObserver({ lat: place.lat, lon: place.lon, alt: 0 });
  if (parsed.error) return;
  storage.setItem('khonsu.place', JSON.stringify({ name: place.name, lat: parsed.observer.lat, lon: parsed.observer.lon }));
  saveObserver(parsed.observer);
  byId('observer-dialog').close();
  announce(`Location set to ${place.name}, ${placeLabel(place)}.`);
}

function wirePlaceSearch() {
  const input = byId('place-input');
  // Loading starts on first focus, never at startup.
  input.addEventListener('focus', () => {
    if (!placeIndex.loaded()) placeIndex.load().catch(() => {});
    if (input.value.trim()) searchPlaceInput();
  });
  input.addEventListener('input', searchPlaceInput);
  input.addEventListener('keydown', (event) => {
    const count = placeOptions.length;
    if (event.key === 'ArrowDown' && count) {
      event.preventDefault();
      showPlaces(placeOptions, (placeActive + 1) % count);
    } else if (event.key === 'ArrowUp' && count) {
      event.preventDefault();
      showPlaces(placeOptions, placeActive <= 0 ? count - 1 : placeActive - 1);
    } else if (event.key === 'Enter') {
      // Enter picks the highlighted place, or the best match, instead of submitting the form.
      event.preventDefault();
      const place = placeOptions[Math.max(0, placeActive)];
      if (place) choosePlace(place);
    } else if (event.key === 'Escape' && count) {
      // The first Escape closes the list; the next one closes the sheet.
      event.preventDefault();
      event.stopPropagation();
      showPlaces([]);
    }
  });
  input.addEventListener('blur', () => showPlaces([]));
}

function setPicking(value) {
  byId('pick-hint').hidden = !value;
  globe?.setPicking(value);
}

// Data sources

let dataRequest = 0;

function feedCredit(feed) {
  const parts = [feed.source.credit, feed.source.nature, `updated ${dataAge(feed.fetched_at, Date.now())}`];
  if (feed.stale) parts.push('saved copy');
  const credit = element('p', 'data-credit', parts.join(' · '));
  return feed.warning ? [credit, element('p', 'note is-warning', feed.warning)] : [credit];
}

function dataFailure(error) {
  return element('p', 'note is-warning', providerMessage(error.message || '') || 'This source could not be reached.');
}

function dataTime(isoTime) {
  const time = Date.parse(isoTime);
  return `${formatDay(time, state.utc)} ${formatClock(time, state.utc).slice(0, 5)} ${zoneLabel(state.utc)}`;
}

function renderDataCategories(categories) {
  byId('data-categories').replaceChildren(...categories.map((category) => {
    const section = element('section', 'data-category');
    section.append(element('h3', null, category.title), element('p', 'note', category.description));
    if (category.id === 'earth-imagery') section.append(element('p', 'note', 'Choose pictures in Earth mode.'));
    for (const source of category.sources) {
      const row = element('div', 'data-source');
      const link = element('a', null, source.name);
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noreferrer';
      const live = source.status === 'live';
      row.append(link, element('span', `data-status${live ? ' is-live' : ''}`, live ? 'Live' : 'Needs account'), element('p', 'note', `${source.summary} ${source.refresh}.`));
      section.append(row);
    }
    return section;
  }));
}

// Reuses the startup request while it is pending or after it succeeds. A failed startup is retried once per open.
async function loadSources() {
  try {
    return await sourcesRequest;
  } catch {
    sourcesRequest = api.sources();
    return sourcesRequest;
  }
}

async function openDataDialog() {
  const token = ++dataRequest;
  const statusNote = byId('data-status-note');
  statusNote.textContent = '';
  statusNote.classList.remove('is-warning');
  byId('data-dialog').showModal();
  let sources;
  try {
    sources = await loadSources();
  } catch (error) {
    if (token === dataRequest && error.name !== 'AbortError') {
      statusNote.textContent = error.message;
      statusNote.classList.add('is-warning');
    }
    return;
  }
  if (token !== dataRequest) return;
  renderDataCategories(sources.categories);
  if (!sources.live_data) statusNote.textContent = 'Live data is off while serving a local file, so no provider requests are made.';
}

// Lessons that turn the camera themselves ask for the new satellite not to be framed.
function showSatellite(id, { frame = false } = {}) {
  const key = canonicalId(id);
  const added = addSatellite(key, undefined, { frame });
  // Selection may still see the previous lesson's camera, or already select this ID.
  // Pending tracks frame after loading; an existing track must honor the request now.
  if (added && frame) {
    const entry = state.tracked.get(key);
    if (entry.track) globe?.home(key);
    else entry.framePending = true;
  }
  return added;
}

function faceGlobe(lat, lon, distance = null) {
  if (!globe) return;
  globe.face(lat, lon, distance);
  setFollow(false);
}

// Sky, Earth, Learn and the lesson share one column, never the globe's surface.
// readingColumn is 'catalog' (Sky), 'earth', 'learn' or 'lesson'.
function renderReadingColumn() {
  const hasLesson = !byId('lesson-card').hidden;
  if (readingColumn === 'lesson' && !hasLesson) readingColumn = 'catalog';
  byId('catalog-panel').hidden = readingColumn !== 'catalog';
  byId('layers-panel').hidden = readingColumn !== 'earth';
  byId('learn-panel').hidden = readingColumn !== 'learn';
  byId('lesson-panel').hidden = readingColumn !== 'lesson';
  byId('lesson-resume').hidden = !hasLesson || readingColumn === 'lesson';
  byId('mode-sky').setAttribute('aria-current', String(readingColumn === 'catalog'));
  byId('layers-open').setAttribute('aria-current', String(readingColumn === 'earth'));
  byId('learn-open').setAttribute('aria-current', String(readingColumn === 'learn'));
  // Learn reads better wider, so the column widens while it is open.
  const app = document.querySelector('.app');
  if (app?.dataset) app.dataset.column = readingColumn;
}

function setLearnOpen(open) {
  readingColumn = open ? 'learn' : byId('lesson-card').hidden ? 'catalog' : 'lesson';
  renderReadingColumn();
  if (open) {
    learnHub.render();
    if (window.matchMedia('(max-width: 699px)').matches) {
      byId('learn-title')?.focus({ preventScroll: true });
      byId('learn-panel').scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }
}

// Earth mode holds the globe's pictures. Leaving it returns to the lesson or to Sky.
function setEarthOpen(open) {
  readingColumn = open ? 'earth' : byId('lesson-card').hidden ? 'catalog' : 'lesson';
  renderReadingColumn();
}

function showSky() {
  readingColumn = 'catalog';
  renderReadingColumn();
}

function revealLesson() {
  readingColumn = 'lesson';
  renderReadingColumn();
  byId('lesson-title')?.focus({ preventScroll: true });
  if (window.matchMedia('(max-width: 699px)').matches) {
    document.querySelector('.viewport').scrollIntoView({ block: 'start', behavior: 'instant' });
  }
}

async function startLesson(id, step = 0, present = false) {
  if (readingColumn !== 'lesson') lessonReturnColumn = readingColumn;
  await lessonPlayer.start(id, step, present);
  if (!byId('lesson-card').hidden) revealLesson();
}

function lessonChanged() {
  const active = !byId('lesson-card').hidden;
  readingColumn = active ? 'lesson' : lessonReturnColumn;
  renderReadingColumn();
  if (!active && readingColumn === 'learn') learnHub.render();
  syncUrl();
}

// Transient controls that dismiss themselves on Escape before any column does.
const TRANSIENTS = ['pick-hint', 'sky-popover', 'group-popover', 'search-popover', 'menu-popover'];

function transientOpen() {
  return Boolean(document.querySelector('dialog[open]')) || TRANSIENTS.some((id) => !byId(id).hidden && !byId(id).closest('[hidden]'));
}

function wireLearn() {
  byId('learn-open').addEventListener('click', () => setLearnOpen(byId('learn-panel').hidden));
  byId('lesson-resume').addEventListener('click', revealLesson);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    // Let native dialogs, location picking, popovers and Earth dismiss themselves first.
    if (transientOpen() || !byId('layers-panel').hidden) return;
    if (readingColumn === 'learn') {
      event.preventDefault();
      setLearnOpen(false);
      byId('learn-open').focus();
    } else if (!byId('lesson-card').hidden) {
      event.preventDefault();
      lessonPlayer.stop();
    } else if (readingColumn === 'catalog' && state.skyView === 'detail') {
      event.preventDefault();
      showHome(true);
    }
  });
}

// Earth closes on Escape before Learn or a lesson, including when focus is on the globe.
function wireLayersPanel() {
  const button = byId('layers-open');
  const panel = byId('layers-panel');
  button.addEventListener('click', () => setEarthOpen(panel.hidden));
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || panel.hidden || transientOpen()) return;
    event.preventDefault();
    setEarthOpen(false);
    button.focus();
  });
}

// Sky shows your satellites, or one satellite in detail.
function showDetail(focus = false) {
  state.skyView = 'detail';
  byId('home-view').hidden = true;
  byId('detail-view').hidden = false;
  if (readingColumn !== 'catalog') showSky();
  renderLiveStatus();
  if (state.tab === 'passes') refreshPlan();
  if (focus) byId('selected-name').focus({ preventScroll: true });
}

function showHome(focus = false) {
  const from = state.selected;
  state.skyView = 'home';
  byId('detail-view').hidden = true;
  byId('home-view').hidden = false;
  if (!focus) return;
  const row = [...byId('tracked-list').querySelectorAll('[data-focus]')].find((node) => node.dataset.focus === `tracked:${from}`);
  (row ?? byId('catalog-title')).focus({ preventScroll: true });
}

function wireDataDialog() {
  const dialog = byId('data-dialog');
  byId('data-open').addEventListener('click', () => {
    setMenuOpen(false, false);
    openDataDialog();
  });
  byId('data-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    dataRequest += 1;
    // The menu that held the button is closed, so focus returns to its toggle.
    byId('menu-open').focus();
  });
}

function wireObserver() {
  const dialog = byId('observer-dialog');
  byId('observer-open').addEventListener('click', openObserverDialog);
  byId('observer-cancel').addEventListener('click', () => dialog.close());
  // The button that opened the dialog may be replaced while it is open.
  dialog.addEventListener('close', () => {
    if (!document.activeElement || document.activeElement === document.body) byId('observer-open').focus();
  });
  byId('observer-clear').addEventListener('click', () => {
    saveObserver(null);
    dialog.close();
  });
  byId('observer-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const parsed = parseObserver({ lat: byId('observer-lat').value, lon: byId('observer-lon').value, alt: byId('observer-alt').value });
    if (parsed.error) {
      byId('observer-error').textContent = parsed.error;
      return;
    }
    saveObserver(parsed.observer);
    dialog.close();
  });
  // The primary action: one press asks the browser, and a shared location is saved at once.
  const locate = byId('observer-locate');
  locate.addEventListener('click', () => {
    const errorNode = byId('observer-error');
    const found = byId('observer-found');
    if (!navigator.geolocation) {
      errorNode.textContent = 'This browser cannot share a location. Pick it on the globe or enter coordinates instead.';
      byId('observer-coordinates').open = true;
      return;
    }
    errorNode.textContent = '';
    found.textContent = 'Asking your browser…';
    locate.disabled = true;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        locate.disabled = false;
        found.textContent = '';
        const parsed = parseObserver({ lat: coords.latitude.toFixed(4), lon: coords.longitude.toFixed(4), alt: byId('observer-alt').value });
        if (parsed.error) {
          errorNode.textContent = parsed.error;
          return;
        }
        saveObserver(parsed.observer);
        if (dialog.open) dialog.close();
      },
      () => {
        locate.disabled = false;
        found.textContent = '';
        errorNode.textContent = 'The browser did not share a location. Pick it on the globe or enter coordinates instead.';
        byId('observer-coordinates').open = true;
      },
      { timeout: 10000 },
    );
  });
  const pick = byId('observer-pick');
  pick.addEventListener('click', () => {
    dialog.close();
    setPicking(true);
  });
  if (!globe) pick.disabled = true;
  wirePlaceSearch();
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !byId('pick-hint').hidden) {
      event.preventDefault();
      setPicking(false);
      // Opened after this key press, so the same Escape does not close it again.
      setTimeout(openObserverDialog);
    }
  });
}

function showTab(name, focus = false) {
  state.tab = name;
  for (const tab of TABS) {
    const button = byId(`tab-${tab}`);
    const active = tab === name;
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
    byId(`panel-${tab}`).hidden = !active;
    if (active && focus) button.focus();
  }
  if (name === 'passes') refreshPlan();
  if (name === 'orbit') refreshReport();
  if (name === 'data') dataTab.render();
  for (const section of openSections()) dossier.open(section);
}

function wireTabs() {
  for (const name of TABS) {
    const button = byId(`tab-${name}`);
    button.addEventListener('click', () => showTab(name));
    button.addEventListener('keydown', (event) => {
      const shown = TABS.filter((tab) => !byId(`tab-${tab}`).hidden);
      const position = shown.indexOf(name);
      if (event.key === 'ArrowRight') showTab(shown[(position + 1) % shown.length], true);
      if (event.key === 'ArrowLeft') showTab(shown[(position + shown.length - 1) % shown.length], true);
    });
  }
}

function wireControls() {
  byId('live-button').addEventListener('click', () => setLive(true));
  byId('play-button').addEventListener('click', () => {
    if (state.playing) {
      setPlaying(false);
      return;
    }
    if (state.live) setLive(false);
    if (state.time >= state.window.end) state.time = state.window.start;
    setPlaying(true);
  });
  byId('time-slider').addEventListener('input', (event) => {
    setLive(false);
    setPlaying(false);
    state.time = state.window.start + Number(event.target.value) * 1000;
    renderTimeline();
    renderNow();
  });
  const renderZone = () => {
    byId('zone-local').setAttribute('aria-pressed', String(!state.utc));
    byId('zone-utc').setAttribute('aria-pressed', String(state.utc));
  };
  renderZone();
  const setZone = (utc) => {
    if (state.utc === utc) return;
    state.utc = utc;
    storage.setItem('khonsu.utc', state.utc ? '1' : '0');
    renderZone();
    renderSliderLabels();
    renderTimeline();
    renderInspector();
    renderTracked();
    renderStatus();
    // Scene times are the only dossier text that depends on the zone. This reuses the saved response.
    if (openSections().includes('sees')) dossier.open('sees');
  };
  byId('zone-local').addEventListener('click', () => setZone(false));
  byId('zone-utc').addEventListener('click', () => setZone(true));
  wireMenu();
  wireSearch();
  byId('mode-sky').addEventListener('click', () => {
    if (readingColumn === 'catalog' && state.skyView === 'detail') showHome();
    showSky();
  });
  byId('home-location').addEventListener('click', openObserverDialog);
  byId('add-satellite').addEventListener('click', () => {
    setSearchOpen(true);
    byId('filter-input').focus();
  });
  byId('detail-back').addEventListener('click', () => showHome(true));
  byId('detail-frame').addEventListener('click', () => globe?.home());
  byId('detail-follow').addEventListener('click', () => setFollow(byId('detail-follow').getAttribute('aria-pressed') !== 'true'));
  byId('detail-remove').addEventListener('click', () => {
    const id = state.selected;
    if (!id) return;
    showHome();
    removeSatellite(id);
    byId('catalog-title').focus({ preventScroll: true });
  });
  // Live position readouts only run while their section is open.
  byId('section-more').addEventListener('toggle', (event) => {
    if (!event.target.open) return;
    renderNow();
    for (const section of openSections()) dossier.open(section);
  });
  const sheet = byId('sheet-toggle');
  sheet.addEventListener('click', () => {
    const full = document.querySelector('.app').classList.toggle('is-sheet-full');
    sheet.setAttribute('aria-expanded', String(full));
    sheet.setAttribute('aria-label', full ? 'Shrink the panel' : 'Expand the panel');
    sheet.title = sheet.getAttribute('aria-label');
  });
  const timeline = byId('timeline');
  byId('time-toggle').addEventListener('click', () => setTimelineOpen(timeline.classList.contains('is-collapsed')));
  groupPicker = createGroupPicker({
    element,
    button: byId('group-button'),
    popover: byId('group-popover'),
    input: byId('group-search'),
    list: byId('group-options'),
    onChoose(name) {
      byId('filter-input').value = '';
      loadGroup(name);
    },
  });
  byId('filter-input').addEventListener('input', () => {
    setSearchOpen(true);
    if (state.isSearchResult) {
      loadGroup(groupPicker.current());
      return;
    }
    renderCatalog();
  });
  byId('camera-home').addEventListener('click', () => globe?.home());
  byId('zoom-in').addEventListener('click', () => globe?.zoom(0.8));
  byId('zoom-out').addEventListener('click', () => globe?.zoom(1.25));
  const follow = byId('camera-follow');
  follow.addEventListener('click', () => setFollow(follow.getAttribute('aria-pressed') !== 'true'));
}

function setFollow(value) {
  byId('camera-follow').setAttribute('aria-pressed', String(value));
  byId('detail-follow').setAttribute('aria-pressed', String(value));
  globe?.setFollowing(value);
}

// The timeline folds into a small pill. Playback opens it, so the controls are in view.
function setTimelineOpen(open) {
  const toggle = byId('time-toggle');
  byId('timeline').classList.toggle('is-collapsed', !open);
  toggle.setAttribute('aria-expanded', String(open));
  const label = open ? 'Hide the timeline' : 'Show the timeline';
  toggle.setAttribute('aria-label', label);
  toggle.title = label;
  setIcon(toggle, open ? 'chevron-down' : 'chevron-up');
}

// The search field's results: the chosen category filtered as you type, with every
// category searched only on request.
function setSearchOpen(open) {
  const popover = byId('search-popover');
  if (popover.hidden === !open) return;
  popover.hidden = !open;
  byId('filter-input').setAttribute('aria-expanded', String(open));
  if (open) renderCatalog();
  else groupPicker?.close(false);
}

function wireSearch() {
  const input = byId('filter-input');
  const search = byId('search');
  // Returning focus to the field after closing must not reopen it.
  let returning = false;
  input.addEventListener('focus', () => {
    if (!returning) setSearchOpen(true);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && input.value.trim() && !state.isSearchResult) {
      // Enter adds the only match, or searches every category when the chosen one has none.
      const matches = filterSatellites(state.items, input.value);
      if (matches.length === 1) addSatellite(canonicalId(matches[0].norad_id), matches[0].name);
      else if (!matches.length && !validId(input.value.trim())) searchAllGroups(input.value.trim());
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (!byId('search-popover').hidden && !search.contains(event.target) && !byId('add-satellite').contains(event.target)) setSearchOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || byId('search-popover').hidden || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    setSearchOpen(false);
    returning = true;
    input.focus();
    returning = false;
  });
}

function setMenuOpen(open, returnFocus = true) {
  const popover = byId('menu-popover');
  popover.hidden = !open;
  byId('menu-open').setAttribute('aria-expanded', String(open));
  if (open) byId(state.utc ? 'zone-utc' : 'zone-local').focus();
  else if (returnFocus) byId('menu-open').focus();
}

// Keyboard shortcuts: / search, [ and ] modes, space play or pause, L live. None of them
// fire while typing, inside a dialog, with a modifier held, or on a focused control.
const MODES = ['mode-sky', 'layers-open', 'learn-open'];

function shortcutTarget(event) {
  const target = event.target;
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return false;
  if (document.querySelector('dialog[open]')) return false;
  if (target?.isContentEditable || target?.closest?.('input, textarea, select, [contenteditable="true"]')) return false;
  return true;
}

function handleShortcut(event) {
  if (!shortcutTarget(event)) return;
  const key = event.key;
  // Presenter mode owns the stage: the clicker keys step the lesson, and the other
  // global shortcuts and timeline keys are suspended until the teacher exits.
  if (lessonPlayer?.presenting()) {
    // Native activation wins on focused controls: Space must still press a
    // focused button (Exit presentation, Close, an answer choice) instead of
    // stepping the lesson. Arrow and page keys have no native button
    // behavior, so they keep stepping.
    if (key === ' ' && event.target?.closest?.('button, a, summary, [role="tab"], [role="option"]')) return;
    const delta = presentStepDelta(key);
    if (delta) {
      event.preventDefault();
      lessonPlayer.step(delta);
    }
    return;
  }
  if (key === '/') {
    event.preventDefault();
    const input = byId('filter-input');
    input.focus();
    setSearchOpen(true);
  } else if (key === '[' || key === ']') {
    event.preventDefault();
    const current = Math.max(0, MODES.findIndex((id) => byId(id).getAttribute('aria-current') === 'true'));
    const next = MODES[(current + (key === ']' ? 1 : MODES.length - 1)) % MODES.length];
    byId(next).click();
    byId(next).focus({ preventScroll: true });
  } else if (key === ' ' && !event.target?.closest?.('button, a, summary, [role="tab"], [role="option"]')) {
    event.preventDefault();
    byId('play-button').click();
  } else if (key === 'l' || key === 'L') {
    event.preventDefault();
    setLive(true);
  }
}

function wireShortcuts() {
  const dialog = byId('shortcuts-dialog');
  byId('shortcuts-open').addEventListener('click', () => {
    setMenuOpen(false, false);
    dialog.showModal();
  });
  byId('shortcuts-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => byId('menu-open').focus());
  document.addEventListener('keydown', handleShortcut);
}

function wireMenu() {
  const button = byId('menu-open');
  button.addEventListener('click', () => setMenuOpen(byId('menu-popover').hidden));
  document.addEventListener('pointerdown', (event) => {
    if (!byId('menu-popover').hidden && !event.target.closest?.('.menu')) setMenuOpen(false, false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || byId('menu-popover').hidden) return;
    event.preventDefault();
    setMenuOpen(false);
  });
}

// Scene rows call these. Both are safe without WebGL, when there is no globe.
function focusScene(point) {
  if (!globe) return;
  globe.showPoint(point.lat, point.lon);
  setFollow(false);
}

function clearScene() {
  globe?.clearPoint();
}

function sceneFailure(message) {
  const box = byId('scene-error');
  box.hidden = false;
  box.textContent = message;
}

function sourceInfo(sources) {
  const sourceList = sources.categories.flatMap((category) => category.sources);
  return {
    liveData: sources.live_data,
    spaceTrackReady: sourceList.some((source) => source.id === 'space-track' && source.status === 'live'),
    imagingIds: new Set(sources.imaging_satellites ?? []),
  };
}

async function start() {
  // One request serves every consumer. A failure leaves catalog null, and the dossier and sky bar use their defaults.
  sourcesRequest = api.sources();
  catalog = sourcesRequest.then(sourceInfo).catch(() => null);
  layersCatalog = sourcesRequest.then((sources) => ({ liveData: sources.live_data, layers: sources.imagery_layers })).catch(() => null);
  catalog.then((info) => {
    liveDataOn = info?.liveData !== false;
    renderPasses();
  });
  dossier = createDossier({
    api,
    element,
    feedCredit,
    dataFailure,
    dataTime,
    selectedEntry,
    catalog,
    panels: { identity: byId('panel-identity'), radio: byId('panel-radio'), sees: byId('panel-sees') },
    focusScene,
    clearScene,
  });
  // Each section asks its provider only when the user opens it.
  for (const section of Object.keys(SECTIONS)) {
    byId(`section-${section}`).addEventListener('toggle', (event) => {
      if (event.target.open) dossier.open(section);
    });
  }
  const resizers = createResizers({ root: document.querySelector('.app'), handles: { catalog: byId('resize-catalog') }, storage });
  window.addEventListener('resize', () => resizers.fit());
  lessonPlayer = createLessonPlayer({
    api,
    element,
    card: byId('lesson-card'),
    list: element('div'),
    layers: () => layersPanel,
    showSatellite,
    face: faceGlobe,
    openTab: (name) => { if (state.tab !== name) showTab(name); },
    play: playTimeline,
    status: byId('lesson-status'),
    fallbackFocus: () => byId('learn-open'),
    browseSatellites() {
      readingColumn = 'catalog';
      renderReadingColumn();
      showHome();
      byId('catalog-title').focus();
    },
    onChange: lessonChanged,
    onPresentChange(presenting) {
      document.querySelector('.app')?.classList?.toggle('is-presenting', presenting);
      syncUrl();
    },
  });
  learnHub = createLearnHub({
    api,
    element,
    panel: byId('learn-panel'),
    layers: () => layersPanel,
    imageryCatalog: layersCatalog,
    showSatellite: (id) => addSatellite(id),
    startLesson,
    startStory: startLesson,
    onClose: () => {
      setLearnOpen(false);
      byId('learn-open').focus();
    },
  });
  dataTab = createDataTab({ api, element, panel: byId('data-measures'), selectedEntry, dataFailure, layers: () => layersPanel, startLesson });
  try {
    globe = createGlobe(byId('scene'), {
      onPick(point) {
        setPicking(false);
        openObserverDialog();
        byId('observer-lat').value = point.lat.toFixed(4);
        byId('observer-lon').value = point.lon.toFixed(4);
        byId('observer-coordinates').open = true;
        byId('observer-found').textContent = `Picked ${shortCoordinate(point.lat, 'N', 'S')}, ${shortCoordinate(point.lon, 'E', 'W')}. Save to use it.`;
        byId('observer-save').focus();
      },
      onSelect(id) {
        select(id);
        // Picking a satellite on the globe opens it, unless a lesson holds the column.
        if (readingColumn === 'catalog') showDetail();
      },
    });
    globe.setObserver(state.observer);
    globe.onContextChange(
      () => sceneFailure('The graphics context was lost. The globe will return if the browser restores it. Reload if it does not. The readouts still work.'),
      () => {
        byId('scene-error').hidden = true;
      },
    );
  } catch (error) {
    globe = null;
    console.error(error);
    sceneFailure('3D rendering is unavailable, so the globe is hidden. Enable WebGL in your browser and reload. Satellite details and passes still work.');
    for (const id of ['camera-follow', 'camera-home', 'zoom-in', 'zoom-out', 'detail-follow', 'detail-frame']) byId(id).disabled = true;
  }
  // Created after the globe, which may be null. With no globe the panel says the layers are off.
  const layers = createLayers({
    element,
    panel: byId('layers-panel'),
    credit: byId('imagery-credit'),
    catalog: layersCatalog,
    storage,
    globe,
    dataAge,
  });
  layersPanel = layers;
  // The Data tab's "show on the globe" buttons appear once the views are known.
  layers.start().then(() => {
    if (state.tab === 'data') dataTab.render();
    // A shared lesson link starts once the views are known, so its pictures can show.
    if (initialLesson) startLesson(initialLesson.id, initialLesson.step, initialLesson.present);
  });
  skyBar = createSkyBar({
    api,
    element,
    feedCredit,
    dataFailure,
    dataTime,
    catalog,
    chips: byId('sky-chips'),
    popover: byId('sky-popover'),
    onKp: (kp) => {
      layers.setKp(kp);
      state.kp = kp;
      renderAuroraLine();
    },
  });
  skyBar.start();
  wireTabs();
  wireControls();
  wireObserver();
  wireDataDialog();
  wireShortcuts();
  wireLearn();
  wireLayersPanel();
  renderObserverLabel();
  adoptSharedObserver();
  renderSliderLabels();
  renderTracked();
  renderInspector();
  renderTimeline();
  requestAnimationFrame((timestamp) => frame(timestamp, 0));
  setInterval(() => {
    refreshPlan();
    refreshHomePlans();
  }, 60000);
  // Saved reminders come back with the page; past ones are dropped. A hidden tab's timers are
  // slowed down, so anything that came due meanwhile fires when the tab is shown again.
  reminders.restore();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reminders.check();
  });

  const initial = parseUrlState(location.search);
  // A group's response provides all of its satellites, so give it a moment to
  // arrive before asking the server for each one separately.
  const groupsLoaded = loadGroups();
  if (initial.ids.length) {
    await Promise.race([groupsLoaded, new Promise((resolve) => setTimeout(resolve, GROUP_HEAD_START_MS))]);
    for (const id of initial.ids) addSatellite(id, undefined, { selectIt: false });
    select(initial.selected);
  }
  await groupsLoaded;
  // A shared lesson link chooses its own satellites.
  if (!initial.ids.length && !state.tracked.size && !initialLesson) {
    const first = state.items.find((item) => canonicalId(item.norad_id) === DEFAULT_ID) ?? state.items[0];
    if (first) addSatellite(first.norad_id, first.name);
  }
}

start();
