import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { createLessonPlayer, presentStepDelta } from './lesson.js';
import { brightnessDetail, brightnessExplanation, brightnessWord } from './brightness.js';
import { trackProblem } from './logic.js';

// main.js boots the browser on import. Evaluate its exact functions without booting it.
const source = readFileSync(new URL('./main.js', import.meta.url), 'utf8');
function actualFunctions(names, globals, declarations = '') {
  const context = vm.createContext(globals);
  const functions = names.map((name) => {
    const match = source.match(new RegExp(`^(?:async )?function ${name}\\([^]*?^}`, 'm'));
    assert.ok(match, `production function ${name} exists`);
    return match[0];
  });
  vm.runInContext(`${declarations}\n${functions.join('\n')}`, context);
  return context;
}
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

test('satellite labels face inward rather than clipping into the camera tools', () => {
  const flipped = [];
  const classes = new Set();
  const label = { style: {}, classList: {
    contains: (name) => classes.has(name),
    toggle: (name, value) => { flipped.push([name, value]); if (value) classes.add(name); else classes.delete(name); },
  } };
  let position = { x: 315, y: 280 };
  const app = actualFunctions(['renderLabel'], {
    byId: (id) => id === 'scene' ? { clientWidth: 390 } : label,
    globe: { selectedScreenPosition: () => position }, selectedEntry: () => ({ name: 'NAVSTAR 75', track: {} }),
  }, source.match(/^const LABEL_SIDE_BAND_PX = .*$/m)[0] + '\nlet labelSide = null;');
  app.renderLabel();
  position = { x: 75, y: 280 };
  app.renderLabel();
  assert.deepEqual(flipped, [['is-left', true], ['is-left', false]]);
  assert.equal(label.hidden, false);
  position = null;
  app.renderLabel();
  assert.equal(label.hidden, true);
});

test('the label side is sticky inside the band around the midpoint and switches outside it', () => {
  const classes = new Set();
  const label = { style: {}, hidden: true, classList: {
    contains: (name) => classes.has(name),
    toggle: (name, value) => { if (value) classes.add(name); else classes.delete(name); },
  } };
  let position = { x: 0, y: 280 };
  const app = actualFunctions(['renderLabel'], {
    byId: (id) => id === 'scene' ? { clientWidth: 390 } : label,
    globe: { selectedScreenPosition: () => position }, selectedEntry: () => ({ name: 'NAVSTAR 75', track: {} }),
  }, source.match(/^const LABEL_SIDE_BAND_PX = .*$/m)[0] + '\nlet labelSide = null;');
  const mid = 390 / 2; // 195; the 20px band spans offsets -10..+10
  const sideAt = (x) => {
    position = { x, y: 280 };
    app.renderLabel();
    return classes.has('is-left');
  };
  assert.equal(sideAt(mid + 40), true, 'clearly right of the midpoint puts the label on the left');
  // Follow mode pins the marker to the midpoint; noise inside the band must not flip the side.
  for (const offset of [0.0001, -0.0001, 5, -5, 9.9, -9.9, 10, -10, 0]) {
    assert.equal(sideAt(mid + offset), true, `no flip inside the band at offset ${offset}`);
  }
  assert.equal(sideAt(mid - 10.1), false, 'clearly past the band switches the side');
  for (const offset of [0, 9, -9, 6, -6]) {
    assert.equal(sideAt(mid + offset), false, `the new side is kept inside the band at offset ${offset}`);
  }
  assert.equal(sideAt(mid + 10.1), true, 'switching back works the same way');
  assert.equal(sideAt(mid + 100), true, 'outside the band the plain midpoint rule applies');
  assert.equal(sideAt(mid - 100), false, 'outside the band the plain midpoint rule applies');
});

test('the label side initializes from the marker position and resets when hidden', () => {
  const classes = new Set();
  const label = { style: {}, hidden: true, classList: {
    contains: (name) => classes.has(name),
    toggle: (name, value) => { if (value) classes.add(name); else classes.delete(name); },
  } };
  let position = { x: 200, y: 280 }; // midpoint 195, offset +5: inside the band
  const app = actualFunctions(['renderLabel'], {
    byId: (id) => id === 'scene' ? { clientWidth: 390 } : label,
    globe: { selectedScreenPosition: () => position }, selectedEntry: () => ({ name: 'NAVSTAR 75', track: {} }),
  }, source.match(/^const LABEL_SIDE_BAND_PX = .*$/m)[0] + '\nlet labelSide = null;');
  app.renderLabel();
  assert.equal(classes.has('is-left'), true, 'the first show inside the band takes the side from the offset sign');
  position = null;
  app.renderLabel();
  assert.equal(label.hidden, true);
  position = { x: 190, y: 280 }; // offset -5, still inside the band
  app.renderLabel();
  assert.equal(classes.has('is-left'), false, 'a re-show inside the band re-initializes from the offset sign');
});

const TRANSIENT_IDS = ['pick-hint', 'sky-popover', 'group-popover', 'search-popover', 'menu-popover'];

function readingApp({ mobile = false } = {}) {
  const visible = ['catalog-panel', 'learn-open', 'layers-open', 'mode-sky', 'home-view', 'catalog-title', 'tracked-list'];
  const nodes = Object.fromEntries(['catalog-panel', 'learn-panel', 'lesson-panel', 'lesson-card', 'lesson-resume', 'learn-open', 'lesson-title', 'layers-panel', 'layers-open', 'mode-sky', 'home-view', 'detail-view', 'catalog-title', 'tracked-list', ...TRANSIENT_IDS].map((id) => [id, {
    hidden: !visible.includes(id), attributes: {}, listeners: {},
    closest() { return null; },
    querySelectorAll() { return []; },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    focus() { focused = id; },
    scrollIntoView() { scrolls += 1; },
  }]));
  let focused = null, scrolls = 0, stops = 0, renders = 0, dialog = null;
  const keys = [];
  const state = { skyView: 'home', selected: null };
  const app = actualFunctions(['renderReadingColumn', 'setLearnOpen', 'setEarthOpen', 'revealLesson', 'startLesson', 'lessonChanged', 'transientOpen', 'wireLearn', 'wireLayersPanel', 'showHome'], {
    byId: (id) => nodes[id], syncUrl() {}, state,
    learnHub: { render() { renders += 1; } },
    lessonPlayer: {
      async start() { nodes['lesson-card'].hidden = false; app.lessonChanged(); },
      stop() { stops += 1; nodes['lesson-card'].hidden = true; app.lessonChanged(); },
    },
    window: { matchMedia: () => ({ matches: mobile }) },
    document: {
      querySelector: (selector) => selector === 'dialog[open]' ? dialog : { scrollIntoView() { scrolls += 1; } },
      addEventListener: (name, callback) => { if (name === 'keydown') keys.push(callback); },
    },
  }, [...['readingColumn', 'lessonReturnColumn'].map((name) => source.match(new RegExp(`^let ${name} = .*`, 'm'))[0]), source.match(/^const TRANSIENTS = .*$/m)[0]].join('\n'));
  app.wireLearn();
  app.wireLayersPanel();
  return { app, nodes, state, focused: () => focused, scrolls: () => scrolls, stops: () => stops, renders: () => renders,
    dialog: (value) => { dialog = value; },
    escape(prevented = false) {
      const event = { key: 'Escape', defaultPrevented: prevented, preventDefault() { this.defaultPrevented = true; } };
      keys.forEach((callback) => callback(event));
      return event.defaultPrevented;
    },
  };
}

test('Learn temporarily replaces the lesson and close restores the launch column', async () => {
  const { app, nodes, renders } = readingApp();
  app.setLearnOpen(true);
  await app.startLesson('lesson');
  assert.equal(nodes['lesson-panel'].hidden, false);
  assert.equal(nodes['learn-panel'].hidden, true);
  assert.equal(nodes['catalog-panel'].hidden, true);
  app.setLearnOpen(true);
  assert.equal(nodes['lesson-panel'].hidden, true);
  assert.equal(nodes['lesson-card'].hidden, false, 'the player survives while browsing Learn');
  assert.equal(nodes['lesson-resume'].hidden, false);
  app.setLearnOpen(false);
  assert.equal(nodes['lesson-panel'].hidden, false);
  nodes['lesson-card'].hidden = true;
  app.lessonChanged();
  assert.equal(nodes['learn-panel'].hidden, false, 'closing returns to the launch column');
  assert.equal(nodes['lesson-resume'].hidden, true);
  assert.equal(renders(), 3);
});

for (const mobile of [false, true]) {
  test(`opening Learn brings the panel into view only on mobile: ${mobile}`, () => {
    const { app, nodes, scrolls } = readingApp({ mobile });
    app.setLearnOpen(true);
    assert.equal(nodes['learn-panel'].hidden, false);
    assert.equal(scrolls(), mobile ? 1 : 0);
  });
}

test('an unapplied capacity-error lesson still gets a visible dock', () => {
  const { app, nodes } = readingApp();
  nodes['lesson-card'].hidden = false;
  app.lessonChanged();
  assert.equal(nodes['lesson-panel'].hidden, false);
  assert.equal(nodes['catalog-panel'].hidden, true, 'the lesson takes the column from Sky');
});

test('the mode buttons mark the column that is showing', () => {
  const { app, nodes } = readingApp();
  app.setEarthOpen(true);
  assert.equal(nodes['layers-panel'].hidden, false);
  assert.equal(nodes['catalog-panel'].hidden, true);
  assert.equal(nodes['layers-open'].attributes['aria-current'], 'true');
  assert.equal(nodes['mode-sky'].attributes['aria-current'], 'false');
  app.setLearnOpen(true);
  assert.equal(nodes['layers-panel'].hidden, true, 'one column at a time');
  assert.equal(nodes['learn-open'].attributes['aria-current'], 'true');
  app.setLearnOpen(false);
  assert.equal(nodes['catalog-panel'].hidden, false);
  assert.equal(nodes['mode-sky'].attributes['aria-current'], 'true');
});

test('Escape returns from a satellite to your sky, after every other layer', () => {
  const { app, nodes, state, escape, focused } = readingApp();
  state.skyView = 'detail';
  state.selected = '25544';
  nodes['home-view'].hidden = true;
  nodes['detail-view'].hidden = false;
  nodes['search-popover'].hidden = false;
  assert.equal(escape(), false, 'the open search closes first');
  nodes['search-popover'].hidden = true;
  assert.equal(escape(), true);
  assert.equal(state.skyView, 'home');
  assert.equal(nodes['home-view'].hidden, false);
  assert.equal(focused(), 'catalog-title', 'focus falls back to the heading when the row is gone');
});

for (const mobile of [false, true]) {
  test(`lesson start reveals its column and scrolls only on mobile: ${mobile}`, async () => {
    const { app, nodes, scrolls, focused } = readingApp({ mobile });
    await app.startLesson('lesson');
    assert.equal(nodes['lesson-panel'].hidden, false);
    assert.equal(scrolls(), mobile ? 1 : 0);
    assert.equal(focused(), 'lesson-title');
  });
}

test('Escape leaves Earth alone while the sky popover owns dismissal', async () => {
  const { app, nodes, escape, stops } = readingApp();
  await app.startLesson('lesson');
  app.setEarthOpen(true);
  nodes['sky-popover'].hidden = false;
  assert.equal(escape(), false, 'the sky handler must get this key without Layers claiming it');
  assert.equal(nodes['layers-panel'].hidden, false);
  assert.equal(stops(), 0);
  nodes['sky-popover'].hidden = true; // The sky handler dismisses its own popover.
  assert.equal(escape(), true);
  assert.equal(nodes['layers-panel'].hidden, true);
  assert.equal(stops(), 0);
});

test('Escape closes Earth, then Learn, then the lesson without dismissing native interactions', async () => {
  const fixture = readingApp();
  const { app, nodes, escape, stops, focused } = fixture;
  await app.startLesson('lesson');
  app.setEarthOpen(true);
  assert.equal(escape(), true);
  assert.equal(nodes['layers-panel'].hidden, true);
  assert.equal(nodes['lesson-panel'].hidden, false, 'closing Earth returns to the lesson');
  assert.equal(stops(), 0);
  assert.equal(focused(), 'layers-open');
  app.setLearnOpen(true);
  escape();
  assert.equal(nodes['lesson-panel'].hidden, false);
  assert.equal(stops(), 0);
  fixture.dialog({ open: true });
  assert.equal(escape(), false);
  fixture.dialog(null);
  for (const id of TRANSIENT_IDS) {
    nodes[id].hidden = false;
    assert.equal(escape(), false);
    nodes[id].hidden = true;
  }
  escape(true);
  assert.equal(stops(), 0, 'an already handled Escape is not reused');
  nodes['group-popover'].hidden = false;
  nodes['group-popover'].closest = () => ({ hidden: true });
  escape();
  assert.equal(stops(), 1, 'a popover inside the hidden catalog cannot trap Escape');
  assert.equal(nodes['catalog-panel'].hidden, false);
});

for (const action of ['group', 'search']) {
  for (const outcome of ['success', 'failure']) {
    test(`a cached group supersedes a late ${action} ${outcome}`, async () => {
      const pending = deferred();
      const cached = [{ norad_id: '1', name: 'A satellite' }];
      const state = { items: [], catalogLoading: false };
      const status = { textContent: '', className: '' };
      let renders = 0;
      const app = actualFunctions(['setCatalogStatus', 'loadGroup', 'searchAllGroups'], {
        state, groupCache: new Map([['A', cached]]),
        api: { satellites: () => pending.promise, search: () => pending.promise },
        byId: () => status, renderCatalog: () => { renders += 1; },
        providerMessage: (message) => message, isAbort: (error) => error.name === 'AbortError',
      }, source.match(/^let catalogRequest = .*$/m)[0]);
      const old = action === 'group' ? app.loadGroup('B') : app.searchAllGroups('B');
      await app.loadGroup('A');
      const renderCount = renders;
      if (outcome === 'success') pending.resolve(action === 'group' ? [{ norad_id: '2' }] : { satellites: [{ norad_id: '2' }], groups_covered: 1, groups_total: 2 });
      else pending.reject(new Error('late failure'));
      await old;
      assert.equal(state.items, cached);
      assert.equal(state.isSearchResult, false);
      assert.equal(state.catalogLoading, false);
      assert.equal(status.textContent, '');
      assert.equal(status.className, 'note ');
      assert.equal(renders, renderCount, 'obsolete completion must not repaint');
    });
  }
}

for (const older of ['group', 'search']) {
  for (const newer of ['group', 'search']) {
    for (const outcome of ['success', 'failure', 'abort']) {
      test(`an obsolete ${older} ${outcome} cannot change a newer ${newer}'s list, loading or status`, async () => {
        const old = deferred();
        const fresh = deferred();
        const state = { items: [] };
        const status = {};
        let calls = 0;
        const request = () => (++calls === 1 ? old.promise : fresh.promise);
        const app = actualFunctions(['setCatalogStatus', 'loadGroup', 'searchAllGroups'], {
          state, groupCache: new Map(), api: { satellites: request, search: request },
          byId: () => status, renderCatalog() {}, providerMessage: (s) => s, isAbort: (error) => error.name === 'AbortError',
        }, source.match(/^let catalogRequest = .*$/m)[0]);
        const run = (action, query) => action === 'group' ? app.loadGroup(query) : app.searchAllGroups(query);
        const first = run(older, 'B');
        const second = run(newer, 'C');
        const before = { ...status };
        if (outcome === 'success') old.resolve(older === 'group' ? [{ norad_id: '2' }] : { satellites: [{ norad_id: '2' }], groups_covered: 1, groups_total: 2 });
        else old.reject(Object.assign(new Error('obsolete'), { name: outcome === 'abort' ? 'AbortError' : 'Error' }));
        await first;
        assert.equal(state.catalogLoading, true);
        assert.equal(state.items.length, 0);
        assert.deepEqual(status, before);
        fresh.resolve(newer === 'group' ? [{ norad_id: '3' }] : { satellites: [{ norad_id: '3' }], groups_covered: 2, groups_total: 2 });
        await second;
        assert.equal(state.catalogLoading, false);
        assert.equal(state.items[0].norad_id, '3');
        assert.equal(state.isSearchResult, newer === 'search');
        assert.equal(status.textContent, newer === 'group' ? '' : '1 matches across all categories.');
      });
    }
  }
}

test('actual addSatellite and showSatellite report capacity without evicting tracks', () => {
  const tracked = new Map(Array.from({ length: 7 }, (_, i) => [String(i + 1), {}]));
  const selected = [];
  const loaded = [];
  const messages = [];
  const app = actualFunctions(['addSatellite', 'showSatellite'], {
    state: { tracked }, MAX_TRACKED: 8, canonicalId: String, nextColor: () => 'red',
    select: (id) => selected.push(id), loadTrack: (entry) => loaded.push(entry.id),
    setCatalogStatus: (...args) => messages.push(args),
  });
  assert.equal(app.showSatellite('60133'), true);
  assert.equal(tracked.size, 8);
  assert.equal(app.showSatellite('25994'), false);
  assert.equal(tracked.size, 8);
  assert.deepEqual(selected, ['60133']);
  assert.deepEqual(loaded, ['60133']);
  assert.match(messages[0][0], /Remove one/);
  assert.equal(app.showSatellite('1'), true, 'an existing track is usable at capacity');
  assert.equal(selected.at(-1), '1');
  for (let i = 1; i <= 7; i += 1) assert.ok(tracked.has(String(i)));
});

test('lesson framing honors the destination even for a selected track or a previous camera owner', async () => {
  const state = { tracked: new Map([['25544', { track: {} }], ['60133', { track: {} }]]), selected: '25544' };
  const homes = [];
  const app = actualFunctions(['addSatellite', 'showSatellite', 'select'], {
    state, canonicalId: String, globe: { select() {}, home: (id) => homes.push(id) },
    syncUrl() {}, renderObserverLabel() {}, renderTracked() {}, renderCatalog() {}, renderInspector() {}, renderStatus() {},
    refreshPlan() {}, refreshReport() {}, applySelection() {},
    lessonPlayer: null,
  });
  const player = createLessonPlayer({
    api: { lessons: async () => ({ lessons: [
      { id: 'iss', title: 'ISS', steps: [{ satellite: '25544' }] },
      { id: 'goes', title: 'GOES', steps: [{ satellite: '60133' }, { camera: { lat: 0, lon: -75, distance: 12 } }] },
    ] }) },
    element: lessonNode, card: lessonNode('section'), list: lessonNode('div'), layers: () => null,
    showSatellite: app.showSatellite, face() {}, onChange() {},
  });
  app.lessonPlayer = player;
  await player.start('iss');
  assert.equal(homes.at(-1), '25544', 'already-selected ISS still frames');
  await player.start('goes', 1);
  homes.length = 0;
  await player.start('iss');
  assert.deepEqual(homes, ['25544'], 'the previous camera cannot suppress destination framing');
  await player.start('goes', 1);
  homes.length = 0;
  await player.start('goes', 0);
  assert.deepEqual(homes, ['60133'], 'Back to a camera-less step frames an already selected track');
});

test('a lesson frames an already-tracked pending satellite when its data arrives', async () => {
  const pending = deferred();
  const entry = { id: '25544', track: null, framePending: false };
  const state = { tracked: new Map([['25544', entry]]), selected: '25544', window: { start: 0 } };
  const homes = [];
  const app = actualFunctions(['addSatellite', 'showSatellite', 'loadTrack'], {
    state, canonicalId: String, api: { track: () => pending.promise }, clearTimeout, trackProblem,
    select: (id) => { state.selected = id; },
    globe: { setTrack() {}, select() {}, home: (id) => homes.push(id) },
    lessonPlayer: { holdsCamera: () => false }, refreshHomePlans() {}, noteFreshness() {},
    renderTracked() {}, renderCatalog() {}, renderInspector() {}, renderStatus() {},
  });
  const loading = app.loadTrack(entry);
  assert.equal(app.showSatellite('25544', { frame: true }), true);
  assert.equal(entry.framePending, true);
  assert.deepEqual(homes, []);
  pending.resolve({ data: { name: 'ISS', samples: [{ time: '2026-11-14T12:00:00Z', x: 7000, y: 0, z: 0, latitude_deg: 0, longitude_deg: 0, altitude_km: 400, speed_km_s: 7.5 }], sun_km: { x: 1, y: 0, z: 0 } } });
  await loading;
  assert.deepEqual(homes, ['25544']);
  assert.equal(entry.framePending, false);
});

for (const [label, data, message] of [
  ['empty samples', { name: 'ISS', samples: [] }, 'The server returned no track samples for this time window.'],
  ['missing samples', { name: 'ISS' }, 'The server returned no track samples for this time window.'],
  ['a malformed sample', { name: 'ISS', samples: [{ time: '2026-11-14T12:00:00Z', x: NaN, y: 0, z: 0, latitude_deg: 0, longitude_deg: 0, altitude_km: 400, speed_km_s: 7.5 }], sun_km: { x: 1, y: 0, z: 0 } }, 'The server returned a malformed track sample.'],
  ['an unparseable sample time', { name: 'ISS', samples: [{ time: 'not-a-time', x: 1, y: 2, z: 3, latitude_deg: 0, longitude_deg: 0, altitude_km: 400, speed_km_s: 7.5 }], sun_km: { x: 1, y: 0, z: 0 } }, 'The server returned a malformed track sample.'],
  ['a missing geodetic field', { name: 'ISS', samples: [{ time: '2026-11-14T12:00:00Z', x: 1, y: 2, z: 3, latitude_deg: 0, longitude_deg: 0, altitude_km: 400 }], sun_km: { x: 1, y: 0, z: 0 } }, 'The server returned a malformed track sample.'],
  ['a missing sun position', { name: 'ISS', samples: [{ time: '2026-11-14T12:00:00Z', x: 1, y: 2, z: 3, latitude_deg: 0, longitude_deg: 0, altitude_km: 400, speed_km_s: 7.5 }] }, 'The server returned a track without a sun position.'],
]) {
  test(`loadTrack rejects ${label} and keeps the previous track`, async () => {
    const previous = { samples: [{ time: '2026-11-14T12:00:00Z', x: 1, y: 2, z: 3 }] };
    const entry = { id: '25544', track: previous, error: null, loading: false };
    const state = { tracked: new Map([['25544', entry]]), selected: '25544', window: { start: 0 }, observer: null };
    const installed = [];
    const app = actualFunctions(['loadTrack'], {
      state, trackProblem,
      api: { track: async () => ({ data, provenance: { cache_status: 'fresh' }, warnings: [] }) },
      globe: { setTrack: (...args) => installed.push(args), select() {}, home() {} },
      clearTimeout, setTimeout: () => 0,
      isAbort: () => false, providerMessage: (message) => message,
      noteFreshness() {}, refreshHomePlans() {}, lessonPlayer: null,
      renderTracked() {}, renderCatalog() {}, renderInspector() {}, renderStatus() {},
    }, source.match(/^const TRACK_RETRY_MS = .*$/m)[0]);
    await app.loadTrack(entry);
    assert.equal(entry.track, previous, 'the previous track stays shown');
    assert.deepEqual(installed, [], 'globe.setTrack never sees the invalid track');
    assert.equal(entry.error, message);
    assert.equal(entry.loading, false);
  });
}

test('a permanent track failure sets the error but schedules no automatic retry', async () => {
  const entry = { id: '25544', track: null, error: null, loading: false };
  const state = { tracked: new Map([['25544', entry]]), selected: '25544', window: { start: 0 }, observer: null };
  const timers = [];
  const app = actualFunctions(['loadTrack'], {
    state, trackProblem,
    api: { track: async () => ({ data: { name: 'ISS', samples: [] }, provenance: { cache_status: 'fresh' }, warnings: [] }) },
    globe: { setTrack() {}, select() {}, home() {} },
    clearTimeout, setTimeout: (fn, ms) => { timers.push(ms); return 0; },
    isAbort: () => false, providerMessage: (message) => message,
    noteFreshness() {}, refreshHomePlans() {}, lessonPlayer: null,
    renderTracked() {}, renderCatalog() {}, renderInspector() {}, renderStatus() {},
  }, source.match(/^const TRACK_RETRY_MS = .*$/m)[0]);
  await app.loadTrack(entry);
  assert.equal(entry.error, 'The server returned no track samples for this time window.');
  assert.equal(entry.permanent, true);
  assert.deepEqual(timers, [], 'a deterministic failure never retries into the provider');
});

test('a transient track failure still schedules the automatic retry', async () => {
  const entry = { id: '25544', track: null, error: null, loading: false };
  const state = { tracked: new Map([['25544', entry]]), selected: '25544', window: { start: 0 }, observer: null };
  const timers = [];
  const app = actualFunctions(['loadTrack'], {
    state, trackProblem,
    api: { track: async () => { throw new Error('network down'); } },
    globe: { setTrack() {}, select() {}, home() {} },
    clearTimeout, setTimeout: (fn, ms) => { timers.push(ms); return 0; },
    isAbort: () => false, providerMessage: (message) => message,
    noteFreshness() {}, refreshHomePlans() {}, lessonPlayer: null,
    renderTracked() {}, renderCatalog() {}, renderInspector() {}, renderStatus() {},
  }, source.match(/^const TRACK_RETRY_MS = .*$/m)[0]);
  await app.loadTrack(entry);
  assert.equal(entry.error, 'network down');
  assert.equal(timers.length, 1, 'a transient failure keeps the automatic retry');
});

test('a superseded home-plan refresh stops instead of installing old-observer plans', async () => {
  const first = deferred();
  const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
  const state = {
    observer: { lat: 1, lon: 2, alt: 0 },
    tracked: new Map([['25544', { id: '25544', track: {} }], ['60133', { id: '60133', track: {} }]]),
  };
  const app = actualFunctions(['refreshHomePlans'], {
    state,
    api: { nextVisible: (id) => (id === '25544' ? first.promise : Promise.resolve({ data: { passes: [], dark_start: null, dark_end: null } })) },
    isAbort: (error) => error?.name === 'AbortError',
    providerMessage: (message) => message,
    renderTracked() {},
  }, [
    source.match(/^const PASS_REFRESH_MS = .*$/m)[0],
    source.match(/^const PLAN_HOURS = .*$/m)[0],
    'const homePlans = new Map();',
    'let homePlansGeneration = 0;',
    'globalThis.plans = homePlans;',
    'globalThis.supersede = () => { homePlansGeneration += 1; homePlans.clear(); };',
  ].join('\n'));
  const running = app.refreshHomePlans();
  app.supersede(); // the user saved a new observer: map cleared, generation bumped
  state.observer = { lat: 50, lon: 6, alt: 0 };
  first.reject(abort); // the new observer's request aborts the old one through the shared api key
  await running;
  assert.equal(app.plans.size, 0, 'the superseded refresh installed nothing into the cleared map');
});

test('overlapping refreshes for the same observer never strand a plan in loading', async () => {
  const first = deferred();
  let calls = 0;
  const state = { observer: { lat: 1, lon: 2, alt: 0 }, tracked: new Map([['25544', { id: '25544', track: {} }]]) };
  const app = actualFunctions(['refreshHomePlans'], {
    state,
    api: { nextVisible: () => { calls += 1; return first.promise; } },
    isAbort: () => false, providerMessage: (message) => message, renderTracked() {},
  }, [
    source.match(/^const PASS_REFRESH_MS = .*$/m)[0],
    source.match(/^const PLAN_HOURS = .*$/m)[0],
    'const homePlans = new Map();',
    'let homePlansGeneration = 0;',
    'globalThis.plans = homePlans;',
  ].join('\n'));
  const runA = app.refreshHomePlans(); // sets the plan loading and awaits the fetch
  const runB = app.refreshHomePlans(); // same observer: skips the loading plan without aborting run A
  first.resolve({ data: { passes: [], dark_start: null, dark_end: null } });
  await Promise.all([runA, runB]);
  assert.equal(calls, 1, 'the overlapping refresh did not duplicate the request');
  assert.equal(app.plans.get('25544').loading, false, 'the in-flight plan clears loading instead of stranding it');
});

test('a transient failure after a deterministic one still schedules the retry', async () => {
  const entry = { id: '25544', track: null, error: null, loading: false, permanent: true };
  const state = { tracked: new Map([['25544', entry]]), selected: '25544', window: { start: 0 }, observer: null };
  const timers = [];
  const app = actualFunctions(['loadTrack'], {
    state, trackProblem,
    api: { track: async () => { throw new Error('network down'); } },
    globe: { setTrack() {}, select() {}, home() {} },
    clearTimeout, setTimeout: (fn, ms) => { timers.push(ms); return 0; },
    isAbort: () => false, providerMessage: (message) => message,
    noteFreshness() {}, refreshHomePlans() {}, lessonPlayer: null,
    renderTracked() {}, renderCatalog() {}, renderInspector() {}, renderStatus() {},
  }, source.match(/^const TRACK_RETRY_MS = .*$/m)[0]);
  await app.loadTrack(entry);
  assert.equal(entry.error, 'network down');
  assert.equal(timers.length, 1, 'the per-attempt flag resets, so a later transient failure retries');
});

// Drives the real frame() by hand, with its module-level timers and a readable frameFailed.
function frameFixture({ state, globe, needsNewWindow = () => false, setWindowAround = () => {} }) {
  const scheduled = [];
  const errors = [];
  const app = actualFunctions(['frame'], {
    state, globe,
    byId: () => ({ open: false, value: '1' }),
    needsNewWindow, setWindowAround, setPlaying() {},
    updateSightLine() {}, renderLabel() {},
    renderTimeline() {}, renderLiveStatus() {}, renderNow() {}, renderCountdowns() {},
    console: { error: (error) => errors.push(error) },
    requestAnimationFrame: (callback) => scheduled.push(callback),
  }, [
    ...['lastDomUpdate', 'lastCountdown', 'frameFailed'].map((name) => source.match(new RegExp(`^let ${name} = .*$`, 'm'))[0]),
    source.match(/^const COUNTDOWN_REFRESH_MS = .*$/m)[0],
    'globalThis.frameState = () => ({ frameFailed, lastDomUpdate, lastCountdown });',
  ].join('\n'));
  return { app, scheduled, errors };
}

test('an update error does not freeze the globe: the next frame renders and a recurring error is logged again', () => {
  const state = { live: false, playing: false, time: 1000, window: { start: 0, end: 100000 }, skyView: 'home' };
  let fail = true;
  let renders = 0;
  const { app, scheduled, errors } = frameFixture({
    state,
    globe: {
      update() { if (fail) throw new TypeError('Cannot read properties of undefined'); },
      render() { renders += 1; },
    },
  });
  app.frame(1000, 0);
  assert.equal(renders, 0, 'the failing frame never reaches render');
  assert.equal(errors.length, 1, 'the first error is logged');
  assert.equal(scheduled.length, 1, 'the next frame is still scheduled');
  fail = false;
  app.frame(1100, 1000);
  assert.equal(renders, 1, 'the frame after the error renders again');
  assert.equal(app.frameState().frameFailed, false, 'a clean frame clears the failure flag');
  fail = true;
  app.frame(1200, 1100);
  assert.equal(errors.length, 2, 'a recurring error is logged again instead of being swallowed');
  assert.equal(scheduled.length, 3, 'the loop keeps scheduling frames');
});

test('an exception in the live time update cannot kill the frame loop', () => {
  const state = { live: true, playing: false, time: 0, window: { start: 0, end: 100000 }, skyView: 'home' };
  let broken = true;
  let renders = 0;
  const { app, scheduled, errors } = frameFixture({
    state,
    globe: { update() {}, render() { renders += 1; } },
    needsNewWindow: () => true,
    setWindowAround: () => { if (broken) throw new Error('window blew up'); },
  });
  app.frame(1000, 0);
  assert.equal(errors.length, 1, 'the time-update error is caught');
  assert.equal(renders, 0);
  assert.equal(scheduled.length, 1, 'the next animation frame is still scheduled');
  scheduled[0](2000);
  assert.equal(scheduled.length, 2, 'the scheduled callback is the real next frame and reschedules');
  assert.equal(errors.length, 1, 'a continuing failure is still logged only once');
  broken = false;
  scheduled[1](3000);
  assert.equal(renders, 1, 'once the fault clears, frames render again');
  assert.equal(app.frameState().frameFailed, false, 'a clean frame rearms error logging');
  assert.equal(scheduled.length, 3);
  broken = true;
  scheduled[2](4000);
  assert.equal(errors.length, 2, 'a fault after a clean frame is logged again');
  assert.equal(scheduled.length, 4, 'the loop survives every failure');
});

test('the lesson tab adapter refreshes only when the tab changes', () => {
  const adapter = source.match(/openTab: (\(name\) => \{[^\n]+\}),/)[1];
  const state = { tab: 'orbit' };
  const calls = [];
  const context = vm.createContext({ state, showTab: (name) => { calls.push(name); state.tab = name; } });
  vm.runInContext(`openTab = ${adapter}`, context);
  context.openTab('orbit');
  context.openTab('data');
  context.openTab('data');
  assert.deepEqual(calls, ['data']);
});

for (const previous of [{ live: true, playing: false, speed: '1' }, { live: false, playing: true, speed: '60' }, { live: false, playing: false, speed: '10' }]) {
  test(`lesson playback restores prior timeline settings ${JSON.stringify(previous)}`, () => {
    const state = { ...previous, time: 10, window: { start: 0, end: 100 } };
    const speed = { value: previous.speed, options: [1, 10, 60, 600].map((value) => ({ value: String(value) })) };
    const app = actualFunctions(['playTimeline'], {
      state, byId: () => speed,
      setLive(value) { state.live = value; if (value) state.playing = false; },
      setPlaying(value) { state.playing = value; },
    }, source.match(/^let lessonTimeline = .*$/m)[0]);
    app.playTimeline(600);
    app.playTimeline(10); // Another playing step must not overwrite the user's snapshot.
    assert.equal(state.playing, true);
    assert.equal(state.live, false);
    app.playTimeline(null);
    assert.equal(state.live, previous.live);
    assert.equal(state.playing, previous.playing);
    assert.equal(speed.value, previous.speed);
    app.playTimeline(null);
    assert.equal(speed.value, previous.speed, 'release is idempotent');
  });
}

function lessonNode(tagName, className = '', textContent = '') {
  return {
    tagName, className, textContent, children: [], dataset: {}, attributes: {}, listeners: {},
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this.listeners[name] = callback; },
    click() { if (!this.disabled) this.listeners.click?.(); },
  };
}
const allNodes = (node) => [node, ...node.children.flatMap(allNodes)];
const lessonButton = (card, name) => allNodes(card).find((node) => node.tagName === 'button' && node.textContent === name);

for (const count of [7, 8]) {
  test(`the actual satellite selection/player chain handles ${count} occupied slots and recovers without eviction`, async () => {
    const state = { tracked: new Map(Array.from({ length: count }, (_, i) => [String(i + 1), {}])) };
    const scene = [];
    const app = actualFunctions(['addSatellite', 'showSatellite'], {
      state, MAX_TRACKED: 8, canonicalId: String, nextColor: () => 'red',
      select: (id) => { state.selected = id; }, loadTrack() {}, setCatalogStatus() {},
    });
    const card = lessonNode('section');
    const player = createLessonPlayer({
      api: { lessons: async () => ({ lessons: [{ id: 'orbits', title: 'Orbits', steps: [
        { satellite: '60133', view: 'cloud', camera: { lat: 5, lon: -75 } },
        { satellite: '25994', view: 'heat', camera: { lat: 0, lon: 10 } },
      ] }] }) },
      element: lessonNode, card, list: lessonNode('div'), showSatellite: app.showSatellite,
      layers: () => ({ views: () => ['cloud', 'heat'], beginLesson: () => scene.push('begin'), show: (id) => scene.push(id) }),
      face: (...args) => scene.push(args), onChange() {},
    });
    assert.equal(await player.start('orbits'), count === 7);
    if (count === 7) {
      assert.equal(state.selected, '60133');
      const before = structuredClone(scene);
      lessonButton(card, 'Next').click();
      assert.equal(player.current().step, 0);
      assert.deepEqual(scene, before);
    } else {
      assert.equal(player.current(), null);
      assert.deepEqual(scene, []);
    }
    assert.equal(state.tracked.size, 8);
    for (let i = 1; i <= count; i += 1) assert.ok(state.tracked.has(String(i)), 'existing tracks are retained');
    assert.ok(allNodes(card).some((node) => node.attributes.role === 'alert'));
    state.tracked.delete('1'); // The user's explicit removal frees one slot.
    lessonButton(card, 'Retry scene').click();
    assert.equal(player.current().step, count === 7 ? 1 : 0);
    assert.equal(state.selected, count === 7 ? '25994' : '60133');
    assert.equal(state.tracked.size, 8);
  });
}

test('the actual player can select an already tracked satellite at capacity', async () => {
  const state = { tracked: new Map(Array.from({ length: 8 }, (_, i) => [String(i + 1), {}])) };
  const app = actualFunctions(['addSatellite', 'showSatellite'], {
    state, MAX_TRACKED: 8, canonicalId: String,
    select: (id) => { state.selected = id; },
    setCatalogStatus() { assert.fail('a tracked satellite must not be refused'); },
  });
  const player = createLessonPlayer({
    api: { lessons: async () => ({ lessons: [{ id: 'existing', title: 'Existing', steps: [{ satellite: '1' }] }] }) },
    element: lessonNode, card: lessonNode('section'), list: lessonNode('div'), layers: () => null,
    showSatellite: app.showSatellite, face() {}, onChange() {},
  });
  assert.equal(await player.start('existing'), true);
  assert.equal(state.selected, '1');
  assert.equal(state.tracked.size, 8);
});

for (const visible of [true, false]) {
  for (const warnings of [
    [{ message: 'Showing saved elements.' }, { message: 'The elements are 22 days from this time.' }],
    [{ message: 'The elements are 22 days from this time.' }],
  ]) {
    test(`actual headline retains every uncertainty warning for ${visible ? 'positive' : 'negative'} answers (${warnings.length})`, () => {
      const headline = { children: [], textContent: '', replaceChildren() { this.children = []; }, append(...nodes) { this.children.push(...nodes); } };
      const app = actualFunctions(['renderHeadline', 'visibleWords', 'hhmm'], {
        byId: () => headline,
        selectedEntry: () => ({ name: 'ISS', track: {}, color: 'red' }),
        state: { observer: {}, utc: true, plan: { warnings, tonight: { dark_start: '2026-11-14T20:00:00Z' } } },
        nextVisible: () => visible ? { start: { at: new Date(Date.now() + 86400000).toISOString(), azimuth_deg: 225 }, end: { at: new Date(Date.now() + 86700000).toISOString() }, peak: { elevation_deg: 40, azimuth_deg: 2 }, brightness: { magnitude: -3.8, label: 'very bright' } } : null,
        brightnessWord,
        element: (tag, className, textContent) => ({ tag, className, textContent, dataset: {}, append() {}, setAttribute() {}, addEventListener() {} }),
        formatCountdown: () => 'in 1 day', formatClock: () => '20:00:00', relativeDay: () => 'tomorrow', compassWord: () => 'southwest',
        SIGHTING_CAVEAT: 'Weather and brightness are not included.', PLAN_HOURS: 48,
        showDetail() {}, showTab() {}, openObserverDialog() {}, compass: () => ({ className: 'compass' }),
        windowActions: (entry, window, place) => [{ className: `actions-${place}`, textContent: `${entry.name} ${window.start.azimuth_deg}` }],
      });
      app.renderHeadline();
      // Only a viewing window can go in a calendar or get a reminder.
      const actions = headline.children.filter((node) => node.className === 'actions-hero');
      assert.deepEqual(actions.map((node) => node.textContent), visible ? ['ISS 225'] : []);
      const safety = headline.children.filter((node) => node.className.includes('plan-warning')).map((node) => node.textContent).join(' ');
      for (const warning of warnings) assert.ok(safety.includes(warning.message));
      assert.match(safety, /Weather and brightness/);
      const main = headline.children.find((node) => node.className === 'headline-main').textContent;
      assert.equal(main, visible ? 'Visible tomorrow at 20:00' : 'Not visible in the next 48 hours');
      assert.match(headline.textContent, visible ? /ISS: Visible tomorrow at 20:00, look southwest, up to 40°/ : /not visible/, 'the answer is announced once');
      // A visible window shows one brightness word on the hero.
      assert.equal(headline.children.filter((node) => node.className === 'headline-bright').length, visible ? 1 : 0);
    });
  }
}

test('short-screen CSS hides optional details, not headline safety text', () => {
  const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.headline-sub:not\(\.plan-warning\)\s*\{\s*display: none;/);
  assert.doesNotMatch(css, /\.headline-sub\s*\{[^}]*display:\s*none/);
});

test('a stale track is fetched again until the fresh copy arrives, then dependants refresh', async () => {
  const timers = [];
  const calls = [];
  const entry = { id: '25544', provenance: { cache_status: 'stale' }, warnings: [{ code: 'stale_elements', message: 'Showing elements saved 41 days ago while newer ones load.' }] };
  const state = { tracked: new Map([['25544', entry]]), selected: '25544' };
  const app = actualFunctions(['noteFreshness', 'isRefreshing'], {
    state, homePlans: new Map([['25544', {}]]),
    setTimeout: (callback, delay) => { timers.push([callback, delay]); return timers.length; }, clearTimeout() {},
    loadTrack: () => calls.push('track'), refreshPlan: (force) => calls.push(['plan', force]), refreshReport: () => calls.push('report'),
  }, source.match(/^const STALE_RETRY_MS = .*$/m)[0]);
  app.noteFreshness(entry);
  assert.equal(app.isRefreshing(entry), true, 'quiet while the server refreshes');
  assert.equal(timers[0][1], 4000);
  timers[0][0]();
  assert.deepEqual(calls, ['track']);
  entry.provenance = { cache_status: 'fresh' };
  app.noteFreshness(entry);
  assert.equal(app.isRefreshing(entry), false);
  assert.deepEqual(calls, ['track', ['plan', true], 'report'], 'passes and the report are recomputed from the fresh elements');
  assert.equal(app.homePlans.has('25544'), false);
});

test('a failed refresh stops asking and is no longer treated as updating', () => {
  const timers = [];
  const entry = { id: '1', provenance: { cache_status: 'stale' }, warnings: [{ message: 'Showing elements saved 41 days ago because the latest refresh failed.' }] };
  const app = actualFunctions(['noteFreshness', 'isRefreshing'], {
    state: { tracked: new Map([['1', entry]]), selected: null }, homePlans: new Map(),
    setTimeout: (callback, delay) => timers.push(delay), clearTimeout() {},
  }, source.match(/^const STALE_RETRY_MS = .*$/m)[0]);
  app.noteFreshness(entry);
  assert.deepEqual(timers, []);
  assert.equal(app.isRefreshing(entry), false, 'so an old copy can be flagged');
});

// A minimal element for the functions below: enough DOM to build and read buttons.
function fakeNode(tag, className = '', text = '') {
  return {
    tag, className, textContent: text, dataset: {}, children: [], listeners: {}, attributes: {},
    append(...nodes) { this.children.push(...nodes); },
    prepend(...nodes) { this.children.unshift(...nodes); },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this.listeners[name] = callback; },
  };
}

function shortcutApp({ dialog = null } = {}) {
  const calls = [];
  const modes = { 'mode-sky': 'true', 'layers-open': 'false', 'learn-open': 'false' };
  const nodes = {
    'filter-input': { focus: () => calls.push('focus search') },
    'play-button': { click: () => calls.push('play') },
    ...Object.fromEntries(Object.keys(modes).map((id) => [id, {
      getAttribute: () => modes[id],
      click: () => { calls.push(`mode ${id}`); for (const key of Object.keys(modes)) modes[key] = String(key === id); },
      focus() {},
    }])),
  };
  const app = actualFunctions(['shortcutTarget', 'handleShortcut'], {
    byId: (id) => nodes[id],
    document: { querySelector: () => dialog },
    setSearchOpen: (open) => calls.push(`search ${open}`),
    setLive: (live) => calls.push(`live ${live}`),
    lessonPlayer: null,
  }, source.match(/^const MODES = .*$/m)[0]);
  const press = (key, target = { closest: () => null }, extra = {}) => {
    const event = { key, target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra };
    app.handleShortcut(event);
    return event.defaultPrevented;
  };
  return { press, calls };
}

test('keyboard shortcuts search, switch modes, play and go live', () => {
  const { press, calls } = shortcutApp();
  assert.equal(press('/'), true);
  assert.equal(press(']'), true);
  press(']');
  press(']');
  press('[');
  press(' ');
  press('L');
  assert.deepEqual(calls, ['focus search', 'search true', 'mode layers-open', 'mode learn-open', 'mode mode-sky', 'mode learn-open', 'play', 'live true']);
});

test('keyboard shortcuts never fire while typing, in a dialog, with modifiers or on a control', () => {
  const inField = { closest: (selector) => (selector.includes('input') ? {} : null) };
  const onButton = { closest: (selector) => (selector.startsWith('button') ? {} : null) };
  const { press, calls } = shortcutApp();
  assert.equal(press('/', inField), false);
  assert.equal(press('l', { isContentEditable: true, closest: () => null }), false);
  assert.equal(press(']', undefined, { ctrlKey: true }), false);
  assert.equal(press('[', undefined, { metaKey: true }), false);
  // Space on a focused button presses that button, not the timeline.
  assert.equal(press(' ', onButton), false);
  assert.equal(press('x'), false);
  assert.deepEqual(calls, []);
  const modal = shortcutApp({ dialog: {} });
  assert.equal(modal.press('/'), false);
  assert.deepEqual(modal.calls, []);
});

test('presenter mode routes the clicker keys to the lesson and suspends the other shortcuts', () => {
  const steps = [];
  const app = actualFunctions(['shortcutTarget', 'handleShortcut'], {
    byId: () => ({ getAttribute: () => 'false', click() {}, focus() {} }),
    document: { querySelector: () => null },
    setSearchOpen: () => {}, setLive: () => {},
    presentStepDelta,
    lessonPlayer: { presenting: () => true, step: (delta) => steps.push(delta) },
  }, source.match(/^const MODES = .*$/m)[0]);
  const press = (key) => {
    const event = { key, target: { closest: () => null }, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    app.handleShortcut(event);
    return event.defaultPrevented;
  };
  assert.equal(press('PageDown'), true);
  assert.equal(press('ArrowRight'), true);
  assert.equal(press(' '), true);
  assert.equal(press('ArrowLeft'), true);
  assert.equal(press('PageUp'), true);
  assert.deepEqual(steps, [1, 1, 1, -1, -1]);
  assert.equal(press('/'), false, 'the search shortcut is suspended, not prevented');
  assert.equal(press('l'), false, 'the live shortcut is suspended');
  assert.deepEqual(steps, [1, 1, 1, -1, -1], 'other keys do not step');
});

test('presenter mode keeps native Space activation on focused controls', () => {
  const steps = [];
  const app = actualFunctions(['shortcutTarget', 'handleShortcut'], {
    byId: () => ({ getAttribute: () => 'false', click() {}, focus() {} }),
    document: { querySelector: () => null },
    setSearchOpen: () => {}, setLive: () => {},
    presentStepDelta,
    lessonPlayer: { presenting: () => true, step: (delta) => steps.push(delta) },
  }, source.match(/^const MODES = .*$/m)[0]);
  const press = (key, target) => {
    const event = { key, target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    app.handleShortcut(event);
    return event.defaultPrevented;
  };
  const onButton = { closest: (selector) => (selector.startsWith('button') ? {} : null) };
  // Space on a focused control (Exit presentation, Close, an answer choice)
  // activates that control natively instead of stepping the lesson.
  assert.equal(press(' ', onButton), false);
  assert.deepEqual(steps, []);
  // Clicker keys still step when focus is not on a control, and page keys
  // keep stepping even on a control (they have no native button behavior).
  assert.equal(press(' ', { closest: () => null }), true);
  assert.equal(press('PageDown', onButton), true);
  assert.deepEqual(steps, [1, 1]);
});

test('a viewing window offers a calendar file and a reminder that toggles', async () => {
  const start = Date.now() + 3 * 3600000;
  const visible = { start: { at: new Date(start).toISOString(), azimuth_deg: 225 }, peak: { at: new Date(start + 120000).toISOString(), elevation_deg: 40, azimuth_deg: 180 }, end: { at: new Date(start + 300000).toISOString(), azimuth_deg: 90 } };
  const entry = { id: '25544', name: 'ISS' };
  const held = new Set();
  const added = [];
  const announced = [];
  const downloads = [];
  let permission = 'default';
  const app = actualFunctions(['windowActions', 'windowEvent', 'calendarTime', 'reminderNote', 'notificationsAllowed', 'toggleReminder'], {
    element: fakeNode, icon: (name) => ({ icon: name }), state: { utc: false }, Date,
    hhmm: (time) => new Date(time).toISOString().slice(11, 16), compassWord: () => 'southwest', LEAD_MS: 600000,
    reminderId: (norad, at) => `${norad}@${at}`,
    reminders: { has: (id) => held.has(id), add: (item) => { added.push(item); held.add(`${item.norad}@${item.start}`); return item; }, cancel: (id) => held.delete(id) },
    eventFromWindow: (window, meta) => ({ ...meta, start: Date.parse(window.start.at) }),
    downloadIcs: (event, options) => downloads.push([event, options.formatTime(start)]),
    announce: (message) => announced.push(message),
    Notification: { get permission() { return permission; }, requestPermission: async () => { permission = 'denied'; return permission; } },
  });
  const [actions, note] = app.windowActions(entry, visible, 'hero');
  assert.equal(actions.className, 'headline-actions');
  const [calendar, remind] = actions.children;
  assert.equal(calendar.textContent, 'Add to calendar');
  assert.equal(remind.textContent, 'Remind me');
  assert.equal(note.textContent, 'Reminds you 10 minutes before, while this tab is open.');
  calendar.listeners.click();
  assert.deepEqual(downloads[0][0], { norad: '25544', name: 'ISS', start });
  assert.match(announced[0], /calendar file/);

  // Permission is asked on the click; a refusal still sets a reminder, shown in the page.
  await remind.listeners.click();
  assert.equal(permission, 'denied');
  assert.deepEqual(JSON.parse(JSON.stringify(added)), [{ norad: '25544', name: 'ISS', start, look: 'southwest' }]);
  const [again, setNote] = app.windowActions(entry, visible, 'pass');
  assert.equal(again.className, 'pass-actions');
  assert.equal(again.children[1].textContent, 'Cancel reminder');
  assert.match(setNote.textContent, /Keep this tab open.*in this page.*notifications are off/);
  await again.children[1].listeners.click();
  assert.equal(held.size, 0);
  assert.match(announced.at(-1), /cancelled/);

  // A window about to open can still go in a calendar, but is past reminding.
  const soon = { ...visible, start: { ...visible.start, at: new Date(Date.now() + 30000).toISOString() } };
  const late = app.windowActions(entry, soon, 'hero');
  assert.equal(late.length, 1);
  assert.deepEqual(late[0].children.map((node) => node.textContent), ['Add to calendar']);
});

test('the khonsu setup location is used, marked, and never saved in the browser', async () => {
  const written = [];
  const storage = { getItem: () => null, setItem: (...args) => written.push(args), removeItem: (key) => written.push([key]) };
  const state = { observer: null, sharedObserver: null };
  const saved = [];
  const app = actualFunctions(['adoptSharedObserver'], {
    state, storage, api: { settings: async () => ({ observer: { lat: 49.61, lon: 6.13, alt: 0.3, name: 'Luxembourg' } }) },
    sharedObserver: async ({ fetchSettings }) => { const { observer } = await fetchSettings(); return { observer: { lat: observer.lat, lon: observer.lon, alt: observer.alt }, name: observer.name }; },
    saveObserver: (observer, options) => saved.push([observer, options]),
  });
  await app.adoptSharedObserver();
  assert.equal(JSON.stringify(saved), JSON.stringify([[{ lat: 49.61, lon: 6.13, alt: 0.3 }, { shared: { name: 'Luxembourg' } }]]));
  // A location the user set while the request was on its way wins.
  state.observer = { lat: 1, lon: 2, alt: 0 };
  await app.adoptSharedObserver();
  assert.equal(saved.length, 1);

  const label = { textContent: '' };
  const home = { textContent: '', classList: { toggle() {} }, hidden: false };
  const button = { attributes: {}, classList: { toggle() {} }, setAttribute(name, value) { this.attributes[name] = value; } };
  const nodes = { 'observer-open': button, 'observer-label': label, 'home-location-label': home, 'home-location': home };
  const view = actualFunctions(['renderObserverLabel'], {
    byId: (id) => nodes[id], savedPlaceName: () => '', shortCoordinate: (value, north) => `${value}° ${north}`,
    state: { observer: { lat: 49.61, lon: 6.13, alt: 0.3 }, sharedObserver: { name: 'Luxembourg' } },
  });
  view.renderObserverLabel();
  assert.equal(home.textContent, 'From Luxembourg (from khonsu setup)');
  assert.equal(label.textContent, 'Luxembourg');
  assert.match(button.attributes['aria-label'], /Luxembourg \(from khonsu setup\)/);
  const unnamed = actualFunctions(['renderObserverLabel'], {
    byId: (id) => nodes[id], savedPlaceName: () => 'Somewhere saved', shortCoordinate: (value, north) => `${value}° ${north}`,
    state: { observer: { lat: 49.61, lon: 6.13, alt: 0.3 }, sharedObserver: { name: '' } },
  });
  unnamed.renderObserverLabel();
  assert.equal(home.textContent, 'From 49.61° N, 6.13° E (from khonsu setup)');

  // saveObserver keeps a shared default out of the browser's storage.
  const source = readFileSync(new URL('./main.js', import.meta.url), 'utf8');
  assert.match(source, /if \(!shared\) \{\s*if \(observer\) storage\.setItem\('khonsu\.observer'/);
  assert.deepEqual(written, []);
});

// A minimal element that keeps its children and text, for the pass row and detail.
function textNode(tag, className = '', textContent = '') {
  return {
    tag, className, children: [], attributes: {}, dataset: {},
    get textContent() { return textContent + this.children.map((child) => typeof child === 'string' ? child : child.textContent).join(''); },
    set textContent(value) { textContent = value; },
    append(...nodes) { this.children.push(...nodes); },
    setAttribute(name, value) { this.attributes[name] = value; },
  };
}

test('visible pass rows show one brightness word, marked as an estimate', () => {
  const app = actualFunctions(['passElevation'], { element: textNode, brightnessWord });
  const row = (brightness) => app.passElevation({ maximum_elevation_deg: 47.4, visible: { brightness } });
  const bright = row({ magnitude: -1.2, label: 'bright' });
  assert.equal(bright.textContent, 'up to 47° · estimated brightness: bright');
  assert.ok(bright.children.some((node) => node.className === 'sr-only' && /estimated/.test(node.textContent)));
  assert.equal(row(undefined).textContent, 'up to 47°');
  // A pass you can't see keeps its reason and no word.
  assert.equal(app.passElevation({ maximum_elevation_deg: 12, visible: null, reason: 'Too low' }).textContent, 'up to 12° · too low');
});

test('the pass detail gives the magnitude, says estimate and explains it', () => {
  const app = actualFunctions(['brightnessBlock'], { element: textNode, brightnessWord, brightnessDetail, brightnessExplanation });
  const known = app.brightnessBlock({ magnitude: -3.84, label: 'very bright' });
  assert.match(known.textContent, /^Very bright · magnitude −3\.8 at its highest · estimate/);
  assert.match(known.textContent, /About this estimate.*flares, tumbling/);
  const unknown = app.brightnessBlock(null);
  assert.match(unknown.textContent, /^Brightness unknown/);
  assert.match(unknown.textContent, /Why unknown\?.*does not guess/);
});
