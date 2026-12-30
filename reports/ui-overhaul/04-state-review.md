# Khonsu: state-of-the-project review

Snapshot: `main` @ 640b0ce (2026-12-29). Untracked demo files only (`assets/khonsu-social-demo.mp4`, `docs/demos/social-video.*`). No tracked files were edited.

**Short version:** The engine and the shell are in good shape. Go builds, vets and tests clean on 30 packages, and all 236 web tests pass. The committed web bundle is reproducible, and the orbit, visibility and provenance work is careful. The weak spot is the web UI: `main.js` is a 1,575-line controller that holds the state, the DOM wiring, the overlay stacking and the render scheduling all at once. The feature modules around it are well factored, using dependency injection and pure helpers, so a UI overhaul can be done step by step without a rewrite. On the product side there is a lot of breadth (about 19 data providers, 10 lessons, 7 stories, a standalone viz exporter, an extension system), while the things a stargazer reaches for first are missing: pass alerts, calendar export from the app, an install/offline web app, one shared location setting, and onboarding.

---

## 1. Capability inventory

Surfaces: **C**=CLI, **T**=TUI, **W**=Web app, **A**=JSON API, **X**=extension/example.

| Capability | Surfaces | Maturity | Notes |
|---|---|---|---|
| Group browse / catalog list | C (`list`), T (Explore), W (group picker), A (`/api/satellite-groups`, `/api/satellites`) | solid | Embedded group catalog, shared cache. |
| Search all groups | C (`search`), T (`/` then `a`), W ("Search all groups"), A (`/api/v1/search`) | solid | Up to 44 provider requests on a cold cache. Discloses partial coverage. |
| Live position | C (`predict`, `track`), T (Track, Predict), W (Now tab, globe), A (`/api/v1/position`) | solid | `track` help text is just `"khonsu track <NORAD-ID>"` (cmd/track.go:17). |
| Satellite report (orbit class, apogee/perigee, explanation) | C (`report`), T (Detail, Reports), W (Orbit tab), A (`/api/v1/report`) | solid | Export formats differ: TUI has text/json/json-v1/csv, CLI has text/json, web has none. |
| "Why is it up there?" explanation | C (`report`), W (Orbit), A | solid | Sourced sentences. Matching lessons are offered. |
| Geometric passes | C (`passes`), T (Detail→Passes + sky view), W (Sky tab), A (`/api/v1/passes`) | solid | CLI `passes` *requires* `--lat/--lon` (cmd/passes.go:16), but `tonight` falls back to saved settings. |
| Viewing windows (sunlit + dark + elevation) | C (`tonight`), W (Sky "Window" badge + countdown), A (`/api/v1/tonight`) | solid | **Missing in TUI** (the TUI spec tells you to use `khonsu tonight`). |
| Sky plot of a pass | T (ASCII), W (SVG `sky.js`), A (`/api/v1/look`) | solid | Web plot has no in-plot legend for white vs colour (PR69 note). |
| Ground track / sampled path | T (ASCII map), W (globe), A (`/api/v1/track`) | solid | The browser interpolates 1-minute samples and has no SGP4 of its own. |
| Time travel / playback | W (slider, about 25 h, speeds, Live) | solid | Web only. TUI Predict takes offsets. |
| Observer location | C (`setup`, `--lat/--lon`), T (Settings), W (dialog, geolocation, globe click) | partial | **Two separate stores**: web uses `localStorage['khonsu.observer']`, CLI/TUI use `tui.yaml`. |
| Cloud cover per pass | W ("Check clouds near me"), A (`/api/v1/cloud-cover`) | solid | Opt-in. Location rounded to about 10 km. |
| Globe imagery layers (GIBS base, GOES/Himawari IR, "what satellites measure" views, legends) | W, A (`/api/v1/imagery`, `/imagery-legend`, `/sources`) | solid | Dated fallback, bundled legends, unlit palettes (PR70 fixes landed). |
| Aurora oval estimate | W (Layers), A (via space-weather Kp) | partial | Kp-only rough oval, clearly labelled as an estimate. |
| Space weather chip + history + DONKI events | W (sky bar), A (`/space-weather`, `-history`, `/space-events`) | solid | Lazy loading on popover open is tested. |
| Upcoming launches | W (chip), A (`/api/v1/launches`) | solid | Web/API only. |
| Who runs it (Wikidata, GCAT, Space-Track) | W (Overview), A (`/satellite-details`, `/catalog-record`, `/space-track`) | solid | Space-Track needs `khonsu setup` or env vars. |
| Radio transmitters (SatNOGS) | W, A (`/transmitters`) | solid | |
| What it measures (instruments, data kinds) | W (Data tab), A (`/satellite-data`) | solid | Hand-written knowledge.json. |
| Recent scene locations (Earth Search) | W, A (`/recent-scenes`) | partial | Marks the scene centre only (no footprint or image). Sentinel-2/Landsat only. |
| Learn hub (kinds, sharp-vs-often, stories, lessons) | W (Learn panel), C (`learn`, `learn --text`), A (`/lessons`, `/learn`, `/sea-ice`, `/sea-level`) | solid / heavy | 10 lessons and 7 stories, deep-linkable. Lesson camera/back/capacity bugs fixed. |
| Share link | W (URL holds tracked + selected + lesson step) | solid | |
| Resizable panels | W | solid | Saved in `khonsu.panels`. |
| Report save to file | T (Reports, editable path) | solid | TUI only. CLI uses stdout. |
| Versioned machine output (schema v1) | C (`--format json --schema-version 1.0`), A (`/api/v1/*`), T (`json-v1`) | solid | JSON Schema plus fixtures. Unversioned TUI `json` kept for compatibility. |
| Executable extensions (`khonsu-<cmd>` on PATH) | C (`plugin list`, `plugin init --language go\|python`) | solid | Unix and Windows process handling, tested in CI. |
| ICS calendar of passes | X (`examples/calendar`, Python) | partial | Only through a pipe into a Python extension. Not in the web app or TUI. |
| Standalone orbit viewer HTML | C (`viz`) | partial | A separate Three.js bundle (`pkg/templates/viewer.bundle.js`, 692 KB) and a second Node toolchain that duplicate the web globe. |
| Legacy TLE text | C (`tle`) | solid | Legacy. GP JSON is primary. |
| API-only server | C (`server`/`serve`) | rough | Serves **only orbital routes**. No data/learn/feed routes, no `--file`/`--cache-dir` (pkg/server/server.go:41-50 vs app.go:538-543). |
| Legacy prototype | `public/` + `server --static-dir` + `/api/location` + `server.StartServer()` | rough/dead | `StartServer` binds `:8080` on all interfaces (pkg/server/server.go:265-268) and has no callers. `public/*.test.mjs` is not run by any script or CI. |
| Go library examples | X (`examples/basic`, `celestrak_tle`, `visualization`, `tui-demo`) | partial | They compile and `tui-demo` is tested, but README/docs don't reference `basic`, `celestrak_tle` or `visualization`. They also pin the exported `pkg/*` API. |
| Packaging | GoReleaser archives, Homebrew cask, Scoop, `go install` | solid | No Linux packages (nfpm/AUR), no container, no hosted demo. |

## 2. Health

### Build and test results

| Step | Result |
|---|---|
| `go build ./... && go vet ./... && go test ./...` (plain `go`) | **Failed before running.** The environment toolchain shim is the cause, not the code: `mise ERROR No version is set for shim: go. Run \`mise use -g go@1.25.14\` to set a default, or \`mise x go@1.25.14 -- go\` to run it once.` |
| Same via `mise x go@1.25.14 -- go …` | **Pass.** Build OK, vet clean, 30 packages `ok`, 0 failures. |
| `npm ci` | OK. 0 vulnerabilities. Warning: `esbuild@0.25.11 (postinstall) … not yet covered by allowScripts`. |
| `npm test` | **236/236 pass**, 0 skipped, about 410 ms. |
| `npm run build` | OK. |
| `git status --porcelain internal/webui/dist` | **Empty: dist is in sync** with the source. Nothing needed restoring. |

Go version drift: `go.mod` says `go 1.22` / `toolchain go1.23.1`, the README says "Go 1.23.1 or newer", CI uses 1.23 for test/vet and 1.26 for releases, and the local shim expects 1.25.14. Pick one minimum and one release version and pin them (for example `go 1.23` in go.mod and `.mise.toml`).

### Code-quality hotspots (web UI)

1. **`main.js` is the god module** (internal/webui/src/main.js, 1,575 lines). It contains:
   - **Ambient state split three ways.** There is a `state` object (main.js:30-53, 22 fields) plus about 25 module-level `let`s (main.js:55-82: `liveDataOn`, `readingColumn`, `lessonReturnColumn`, `catalogKey`, `selectionToken`, `catalogRequest`:272, `whyLessonsToken`:738, `lessonTimeline`:930, `dataRequest`:1073…). The third part is state read straight from the DOM: `byId('filter-input').value` in `renderCatalog` (main.js:327), and `byId('speed-select').value` read on **every animation frame** (main.js:1005).
   - **Manual render choreography.** There are about 50 `state.x =` assignments, each followed by hand-picked `render*()` calls (`renderPasses` ×10, `renderCatalog` ×10, `renderTracked` ×6, `renderInspector` ×6, …). It is easy to miss one, and nothing marks a view as dirty.
   - **Tight coupling to the markup.** There are 129 `byId()` calls against 89 hard-coded IDs in index.html, and 42 `addEventListener` registrations spread across `wireTabs/Controls/Observer/DataDialog/Learn/LayersPanel` (main.js:1142-1398).
   - **Implicit overlay stacking.** Five separate Escape handlers check each other's DOM to decide who closes first: main.js:1151 (Layers checks `sky-popover` and `dialog[open]`), main.js:1229-1241 (Learn/lesson checks four IDs), main.js:1300 (pick hint), skybar.js:221, grouppicker.js:101. Adding any new overlay means editing all of them.
   - **Mixed concerns in one frame loop** (main.js:999-1034). Simulation clock, globe render, 250 ms DOM throttle and 15 s countdown all live together, guarded by a `try` that logs only the first failure (`frameFailed`). After that, every later failure is silent.
   - **Imperative DOM building.** `renderPassesContent` (main.js:538-597) and `renderTracked` (main.js:390-427) rebuild subtrees with `element()` and `replaceChildren`. Focus survives only through `keepFocus`/`data-focus` (main.js:98-105).
2. **Inconsistent focus-preservation patterns.** `data-focus` + `keepFocus` (main.js, datatab.js:48) and `data-lesson-focus` with its own fallback chain (lesson.js:246-294) solve the same problem in two different ways.
3. **Tests that depend on source text.** main.test.js:7-19 pulls functions out of main.js with a regex (`^function name(...)…^}`) and runs them in `vm` with hand-built globals. Any refactor of main.js, even renaming, splitting a function or changing an arrow-function style, breaks these tests without changing behaviour. This is the biggest obstacle to restructuring safely. All 236 tests use fake nodes, and none use a real DOM, focus, layout or WebGL (PR70/PR71 test-gap notes say the same).
4. **CSS** (styles.css, 399 lines, 36 KB in dist).
   - There is a small `:root` token set (styles.css:1-12: 9 colours + mono), but about **69 distinct raw colour literals** remain. Examples: `rgba(170,184,222,.13)` ×6, `rgba(235,209,147,.55)` ×5 (that one is `--accent` at 55%), `#0c1124` ×3.
   - No spacing, radius or type scale. Font sizes span 9, 10, 11, 11.5, 12, 12.5, 13, 14, 16 and 17 px. Radii span 3, 4, 6, 8, 9, 10, 12 px and 50%.
   - 20 lines over 200 characters. For example, the `.app` grid template is one line (styles.css:25).
   - Three separate `@media (max-width: 1040px)` blocks (styles.css:226, 306, 327). Dark-only (`color-scheme: dark`, index.html:6).
   - JS duplicates tokens: `'#ebd193'` hard-coded at main.js:642, `PALETTE` in logic.js:5, kind palettes in kindvisual.js:83-91, Three.js colours in globe.js:36-116.
5. **Duplicated toolchains and globes.** `pkg/templates` (viz viewer: its own package.json, esbuild, Three.js, `viewer.js` 253 lines, a 692 KB committed bundle, its own CI job) and `internal/webui` (globe.js 566 lines) both ship Three.js orbit renderers. Only `viewer-state.js#sampleAt` is shared (main.js:8 imports across packages via `../../../pkg/templates/`).
6. **Dead or legacy code.**
   - `server.StartServer()` (pkg/server/server.go:263-268, no callers).
   - `public/` prototype, plus its untested `catalog-requests.test.mjs` and the `/api/location` route (server.go:46).
   - The TUI `Theme` setting is persisted but has no control (pkg/tui/settings.go:27,41, and the TUI spec says so).
   - An unversioned TUI `json` format sits next to `json-v1`.
   - Exported-for-test helpers are fine and are not dead code.
7. **Go-side hotspots** that matter less for the UI work: pkg/tui/model.go (1,168 lines), pkg/server/app.go (627 lines), and one-line mega flag declarations (cmd/passes.go:16, cmd/server.go:13).

### Prior review notes (reports/)

All numbered findings PR69-001…003, PR70-001…006, PR71-01…07 and HEAD-01…05 are listed as fixed in `reports/review-fixes-summary.md`, and the code agrees where I spot-checked: focus restoration now exists in lesson.js:246-294, and the legends exist. **Still unresolved or unverified:**

- **No real-browser verification** of WebGL, mobile composition, 200% zoom, keyboard/screen-reader use, or focus after `replaceChildren`. Sources: pr-71 follow-ups #4 and #5, and the "Remaining limits" section of the summary.
- **The lesson bottom card overlaps the camera controls and credits on mobile.** It is capped at 52% of the viewport. Unverified (pr-71 #5).
- **Colour-dependent quizzes** (ice identification). The globe's ARIA label doesn't describe imagery (pr-71 #6). The browse-resolution caveat (about 19.6 km/pixel vs native instrument resolution) and "blue ≠ only ice" are not stated in the UI (pr-71 #2, #3).
- **Data view buttons say "Showing" before the async globe result arrives** (pr-70 test gaps). Not re-verified.
- **The sky plot has no legend** for the white window segment, and its accessible title doesn't describe the path (pr-69 graph notes).
- **Citations are not automatically revalidated.** Two JPL sea-level citations were replaced with NASA copies, but content tests check shape, not whether the passage supports the claim.
- **Outdated screenshots.** `assets/web-sees.jpg` and `web-app.jpg` still show the old "Sees/Visible" vocabulary (pr-69). Not re-checked.
- **The TUI spec still points at GitHub issues 16-29** as the backlog (docs/tui-spec.md "Follow-up"). Their status was not checked.

## 3. Parity and gaps

### Parity gaps that matter

- **Observer location is not shared.** Web uses `localStorage`, CLI/TUI use `tui.yaml`. A user who runs `khonsu setup` and then `khonsu web` has to set the location again. Fix: have the web app read a server-provided default (`/api/v1/settings`, loopback only) and keep the browser override.
- **No viewing windows in the TUI.** The TUI shows geometric passes only, while "can I see it tonight" is the main question. The TUI already shares `internal/orbit`, so this is cheap to add.
- **No export from the web app.** There is no report download, no CSV and no ICS, even though the TUI has text/json/csv and an ICS path exists only through a Python extension. The web Sky tab is where people would expect "Add to calendar".
- **`passes` and `tonight` treat the observer differently.** `passes` requires `--lat/--lon`, `tonight` defaults to saved settings. Make both fall back to settings.
- **`khonsu server` is a subset of `khonsu web`.** It has no data/learn/feed routes and no `--file`/cache flags. Either make it `web --no-ui` with the same handler, or document the subset clearly.
- **Learn is not in the TUI**, which is acceptable. `khonsu learn --text` covers the terminal. No action needed.

### Over-built relative to likely use (simplify, hide or cut)

| Candidate | Why | Suggestion |
|---|---|---|
| `viz` standalone viewer + `pkg/templates` toolchain | A second Three.js renderer, a 692 KB committed bundle and its own CI job, all to export an HTML file. | Either build it from the webui globe module (one renderer), or deprecate it in favour of `khonsu web --file` plus share links. |
| Legacy `public/` + `server --static-dir` + `/api/location` + `StartServer` | Dead prototype. `StartServer` binds all interfaces. | Delete. |
| About 19 providers in the default UI (DONKI "research grade" events, a year of Kp history, GCAT full-table download, Space-Track account flow, Earth Search scene centres) | Each is lazy and polite, but together they create a lot of surface, failure modes and copy. Scene centres without the imagery have low value. | Move to a "More data" or advanced disclosure. Consider dropping scene locations and DONKI from the default view. |
| Learn hub: 4 chapters, 10 lessons, 7 stories, charts, spectra, per-kind diagrams | Excellent content, but it is the largest UI area by code (learn/lesson/kindvisual/charts: about 1,040 lines) and the biggest source of review findings. It competes with the core "track and see" flow. | Keep it, but treat it as a separate mode or route in the overhaul. Freeze new stories until the UI is restructured. |
| Extension system's process-control depth (Windows Job Objects, Unix foreground process groups) | Solid and tested, but one example consumer exists. | Keep it, but don't extend it. Offering ICS natively removes the main use case. |
| TUI `json` (unversioned) + `Theme` field | Compatibility leftovers. | Drop at the next minor version, with a note. |

### Missing fundamentals

- **Pass notifications:** none in any surface. On the web, use the Notifications API with a local timer while the tab is open, which needs no server push. In the CLI, `tonight --notify` or a cron-friendly exit code is enough.
- **ICS export:** only through the Python extension. Add a native `--format ics` to `passes`/`tonight` and an `/api/v1/tonight.ics` route plus a web button. It is about 50 lines of Go.
- **PWA/offline:** no manifest and no service worker (index.html has none). The server is local, so mostly this needs installability plus caching the shell and last-known elements.
- **Settings persistence:** partial. Web keeps 4 keys (`khonsu.observer`, `.utc`, `.layers`, `.panels`). Tracked satellites live only in the URL. There is no settings panel, no reset, and nothing shared with CLI/TUI (see above).
- **i18n:** none. Every string is an inline English literal across main.js and the modules, and lesson content lives in knowledge.json. At minimum, collect UI chrome strings into one module during the overhaul so translation stays possible later.
- **Onboarding:** none. On first run the app silently tracks the ISS (main.js:1569-1572) with no location set. Needed: a first-run "Where are you?" step leading to "Here's what you can see tonight".
- **Error states:** good. WebGL fallback, context-loss, stale-element and provider-failure messages all exist. Gaps: the frame loop swallows repeat errors (main.js:1027-1030), and there is no global "offline" banner.
- **Usage insights without telemetry:** none. A local-only `khonsu doctor` or "About this install" panel (cache sizes, provider health, last fetch per provider) would help support without collecting anything.
- **Distribution:** GoReleaser, Homebrew cask and Scoop are solid. Missing: Linux packages (nfpm deb/rpm, AUR), a container image, and a **hosted demo**. The server is deliberately loopback-only and unauthenticated, so a demo needs either a static build with frozen data (`--file` snapshot plus a pre-rendered imagery cache) or a rate-limited proxy.
- **Light theme / contrast modes:** dark only.

## 4. Technical recommendations for the UI overhaul

### 4.1 Restructure main.js (stay with no framework, keep esbuild)

The modules around main.js already follow a good pattern: `createX({ deps })` factories with injected `element`, `api` and callbacks. Extend that pattern to main.js instead of adopting a framework.

```
src/
  app/store.js        tiny store: get(), set(patch), select(fn, cb) → unsubscribe; batched notify via queueMicrotask
  app/clock.js        sim clock (live/playing/speed/window) — owns rAF, emits ticks; no DOM
  app/actions.js      addSatellite, select, setObserver, loadGroup… (async, token-guarded, write to store)
  app/overlays.js     one overlay stack: push(name, {close, el}), Escape pops top; replaces 5 handlers
  app/url.js          URL <-> store sync (tracked, selected, lesson)
  app/prefs.js        all localStorage keys + migrations (from logic.js safeStorage/migrateStorage)
  views/catalog.js    renderCatalog/renderCatalogActions/renderTracked
  views/inspector/{now,orbit,data,passes}.js
  views/timeline.js   slider, play/live/speed, labels
  views/headline.js, views/status.js, views/observerDialog.js, views/dataDialog.js
  features/…          existing globe, layers, skybar, dossier, datatab, learn, lesson, grouppicker (unchanged API)
  ui/dom.js           element(), keepFocus() (single focus-key convention), list reconciler
  main.js             <100 lines: build store, mount views, start clock
```

- **Store contract:** move every `state.*` field and every module-level `let` into the store. Move DOM-held state there too, specifically the filter query and playback speed. Each view gets `mount(root, store, actions)` and subscribes to the slice it needs, which replaces the manual `render*()` calls. Keep high-frequency updates (globe, label, readouts) on the clock tick and off the store, so the store doesn't notify 60 times a second.
- **Token-guarded async in one place:** `catalogRequest`, `dataRequest`, `whyLessonsToken` and `selectionToken` become one `latest(key)` helper inside actions.
- **Overlay manager:** one place for Escape and outside-pointer handling, focus return and `inert` on the background. Layers, the sky popover, the group popover, Learn, the lesson card, the pick hint and native dialogs register with it.
- **One focus convention:** `data-focus` everywhere. Retire `data-lesson-focus`.

### 4.2 CSS design-token layer

- Split into layers with `@layer tokens, base, layout, components, utilities`. Use files such as `tokens.css`, `base.css`, `layout.css` and `components/*.css`, concatenated by esbuild (it already copies styles.css, so switch to a CSS entry point).
- **Tokens:**
  - Colour: surface/raised/overlay/line/ink/soft/muted/accent/warn/danger/good, plus alpha variants via `color-mix()` instead of raw `rgba`.
  - Spacing: 4 px scale.
  - Radius: 4, 6 and 999 only.
  - Type: 11, 12, 13, 15 and 17 px only.
  - Also z-index layers and motion durations.
  - Replace all 69 raw colours.
- **Shared tokens with JS:** expose a `tokens.js` that reads `getComputedStyle(document.documentElement)` once. The globe, charts, sky plot and `PALETTE` then use it, which removes main.js:642, globe.js colours and so on as separate sources of truth. This also makes a light theme mostly a matter of overriding tokens.
- Merge the three `max-width: 1040px` blocks. Name breakpoints in one place, and use container queries for the panels, since they are resizable.

### 4.3 Testing approach

1. **First, replace the regex/`vm` extraction in main.test.js** with real imports. This falls out naturally once main.js is split into modules with no boot side effect. Do it before moving any logic, by porting each extracted-function test to target the new module.
2. **Unit:** keep `node --test` for pure logic (logic.js, charts, aurora, resize) and for store/actions with a fake api.
3. **DOM:** add `happy-dom` or `linkedom` (a dev dependency only) for view tests that check real focus, `hidden`, ARIA and event flow. This covers the focus and overlay gaps the reviews flagged.
4. **E2E smoke:** run Playwright against `khonsu web --file examples/tui-demo/iss.tle --no-open --addr 127.0.0.1:0`, which is deterministic and makes no provider requests. Cover about 6 flows: first load, add satellite, set location, open pass + sky plot, Layers Escape stacking, open lesson + Back. Add screenshot diffs at 390×844 and 1440×900. Run it in the existing `webui` CI job. WebGL can use SwiftShader.
5. Keep the dist-in-sync check. Add an axe-core pass in the Playwright job.

### 4.4 Safe incremental migration order

Each step ships on its own, keeps dist in sync and keeps all tests green.

1. **Groundwork:** pin the Go version, delete `public/`, `StartServer` and `/api/location`, and port main.test.js away from regex extraction. Add happy-dom and the Playwright smoke test against the current UI as a behaviour baseline.
2. **Tokens:** add `tokens.css` and replace raw values with no visual change, checked by screenshot diff. Add `tokens.js` for globe, charts and sky.
3. **Store + prefs + url:** move `state`, the module-level `let`s and the DOM-held values into the store. Leave the existing render functions in place, but call them from store subscriptions.
4. **Overlay manager:** route the five Escape handlers through it. Playwright covers the stacking order.
5. **Extract views one at a time**, smallest blast radius first: timeline, then headline/status, catalog/tracked, inspector tabs (Now, then Orbit, Passes, Data), then the dialogs. After each extraction, main.js shrinks and the Playwright baseline must still pass.
6. **Clock:** split simulation time from rendering, and surface repeated frame errors instead of swallowing them.
7. **Only now redesign the layout and visuals.** The views are isolated, so a new shell (for example a "Tonight" first screen, Learn as its own route, and a mobile bottom sheet) replaces the `views/*` mounts without touching actions or features.
8. **Fundamentals on the new shell:** onboarding, shared observer (`/api/v1/settings`), ICS button, notifications, PWA manifest and service worker, string catalogue.
9. **Consolidate the globe:** build `viz` from the webui globe module, or deprecate it, and remove `pkg/templates` Node toolchain.
