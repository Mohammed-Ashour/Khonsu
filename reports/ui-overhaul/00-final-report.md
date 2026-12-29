# Khonsu UI overhaul and next steps: final report

29 December 2026 · branch `feat/ui-overhaul` (9 commits on top of `main` @ 640b0ce, not pushed)

This report pulls together five pieces of work:

1. A UX audit of the running app, with seven user tasks walked through step by step and 35 screenshots ([01-ux-audit.md](01-ux-audit.md)).
2. User-centered design research: personas, a ranked list of tasks, patterns from comparable products and wireframes ([02-user-centered-design.md](02-user-centered-design.md)).
3. User segments, competitors and a roadmap ([03-segments-roadmap.md](03-segments-roadmap.md)).
4. A review of the code and capabilities as they stand ([04-state-review.md](04-state-review.md)).
5. The overhaul, built on the branch and checked against Impeccable's design rules ([impeccable.style](https://impeccable.style)).

---

## 1. What we found

**Khonsu's content is better than its interface.** The orbit and instrument explanations are sourced and plain-spoken, the privacy model is careful, and the accessibility groundwork is solid. The problem is that the interface lays out *features* when people want *answers*:

| User task | Actions before | Main blocker |
|---|---|---|
| When can I see the ISS tonight, and where do I look? | ~9 | Location only by coordinates. The passes sit in the 4th tab ("Sky"). Passes you can't see look as good as the visible ones. |
| What is that satellite? | 4, across 3 tabs | The plain-language line is under the "Data" tab, and the top bar also has a "Data" button. |
| Find a satellite (e.g. Hubble) | 3, and you have to understand groups | The filter only searches the current group. |
| Show me Earth and clouds now | 3–5 | Presets sit at the bottom of a 13-option form. |
| Is anything happening in the sky tonight? | 2+, and the answer is never stated | Raw "Kp 2.3" chip, and aurora buried in Layers. |

The interface also had wider problems:
- **No shared design system.** There were 11 button styles, 7 pill styles, 11 font sizes and about 69 raw colours.
- **Three fixed columns.** The globe got 852 of 1440 px.
- **Alarming first screen.** It opened on an orange warning: "elements saved 984 hours ago".
- **Broken mobile and tablet layouts.**
  - On phones the location button was off screen.
  - A 1024 px tablet got the phone layout.

The four agents' findings agreed.

## 2. Design principles used

These come from the user research and Impeccable's rules for task-focused apps:

1. **Answer first, then explain, numbers last.** Every view leads with the human answer: "Visible tomorrow morning at 06:41 · look southwest".
2. **Your sky is home.** Your location and the coming night set the default context.
3. **One place to read, one place to look.** There is one content column and one globe. Details open by drilling down, not in a second inspector.
4. **Show a curated set before the full catalog.** Groups, catalog numbers, coordinates, the full layer stack and the 25-hour timeline are one deliberate step away. Nothing was deleted.
5. **Calm by default.** Orange means "act now". Uncertainty is stated plainly, not as an alarm.
6. **No AI slop** (Impeccable):
   - no small uppercase labels above headings;
   - no Unicode symbols standing in for icons;
   - no decorative glass, glow or side stripes;
   - no cards inside cards;
   - one element stands out per view, with one primary action;
   - monospace only for real numbers;
   - one deliberate animation.
7. **Built for night and for thumbs.** The dark theme is justified because people use the app outdoors at night. Touch targets are at least 44 px.

## 3. The new structure (built)

The app now has **three modes around one persistent globe**:

```
Top bar:  Khonsu · Search satellites… · location pill · ⋯ (Local/UTC, Data sources & privacy, About)

SKY (home)   Your sky tonight
             From 49.6° N, 6.1° E · Space weather: quiet · Next launch: Falcon 9 in 7 h
             Aurora: unlikely from here
             ┌ Visible tomorrow morning at 06:41 ─────────── compass ┐   ← the one hero
             │ ISS · in 11 h · look southwest, up to 19°            │
             └ See all passes                                       ┘
             Your satellites (3 of 8): each with its next visible pass, in words
             → Satellite detail: name, one-line "what it is", live status in words,
               follow / frame / remove; tabs Passes · Orbit · Instruments;
               "More": live readouts, Who runs it, Radio (still loaded only when opened)
EARTH        Presets first (Plain, Clouds now, Daily Earth, one instrument's view, Aurora),
             then "Customise layers" with the full previous form
LEARN        Wider column; lessons dock with Back/Next pinned at the bottom
```

I picked three modes over the research's four (Tonight / Explore / Earth / Learn). Sky combines "tonight" with "your satellites + search", which keeps the "answer first" home screen without adding another mode. If users later browse much more than they plan sightings, Explore can still become its own mode.

### What changed, by area

| Area | Before | After |
|---|---|---|
| Layout | 3 columns plus a 64 px timeline that was always shown | 1 resizable column (360 px) + globe. The timeline folds into a "Live" pill that opens when you press play. |
| Home | Catalog of 20 station modules, and a column of numbers | "Your sky tonight" with the hero answer and each satellite's next visible pass |
| Passes | 13 flat rows with a 10 px "Window" badge | Grouped by night, visible passes first. The rest are folded away with a reason (*Too low*, *In Earth's shadow*, *Daylight*). The sky plot shows start and end times and describes the path in words. |
| Location | Latitude/longitude/altitude form | "Where are you?", with **Use my current location** as the primary action, *Pick on the globe*, and coordinates behind a disclosure. The globe turns to face you after you save. |
| Satellite identity | Split across Overview, Data and Orbit | Header with a one-line description and a status line ("423 km up · in Earth's shadow · below your horizon"). Tabs: Passes · Orbit · Instruments. |
| Search | Filter limited to one group, and NORAD IDs on every row | One field. "Search all categories" runs only when you click it, so you never get 44 surprise requests. Categories are a facet. Catalog numbers are hidden from rows but still searchable. |
| Status | Top-bar sentence and an orange warning about stale data | Quiet "Updating orbit data…". Orange only when the data is over 3 days old and couldn't be refreshed. |
| Space weather | "Kp 2.3", "Launch in 8 h" | "Space weather: quiet", "Next launch: Falcon 9 in 7 h", "Aurora: unlikely from here" |
| Naming | "Data" meant two things. "Sky" meant two things. | Instruments tab, and Data sources & privacy in the ⋯ menu |
| Visual system | Mixed raw values, serif plus monospace headings, Unicode icons | Tokens (colour, spacing, radius, type, motion), shared components, an SVG icon sprite, and one bundled OFL font (Atkinson Hyperlegible Next, recorded in THIRD_PARTY_NOTICES). The shell is deep indigo, and gold means "you can see it now". |
| Mobile | Top bar scrolled sideways; globe scrolled out of view | Globe pinned at the top (40%, or 18% when the panel is expanded), the column scrolls under it, a bottom tab bar switches modes, and nothing scrolls sideways |
| Tablet | Phone layout at 1024 px | Keeps both regions. Stacking happens only below 700 px. |

Tasks after the overhaul: *see the ISS tonight* takes **2 actions** (set your location, read the hero). *What is it* takes **1**, *clouds now* **2**, and *anything happening tonight* **0**, because the conditions line answers it.

### Bugs found and fixed along the way
- **Stale vs fresh data mismatch (a real bug).** A track loaded from saved data was never requested again. Its warning, and positions computed from weeks-old data, stayed on screen while the Orbit tab already said "fresh". Tracks are now requested again, with backoff, until the fresh copy arrives.
- **Ages in hours.** The server wrote ages as hours ("984 hours"). It now writes days once the age passes two days, and a new Go test covers it.
- **Parallel pass requests cancelled each other** through a shared request key. Instruments and header requests also cancelled each other.

### Verification
- Web tests: **249 / 249 pass** (236 before). Tests that changed with the UI were rewritten with the same coverage, and new tests cover the date and pass-reason helpers, the sky-plot text, aurora, the refresh of stale data and mode switching. `dist/` is rebuilt and in sync with the source.
- Go: `go test ./...` passes on all 30 packages.
- Impeccable detector on the rendered page: 3 findings down to 1, at both 1280 px and 390 px. The one left, "monotonous spacing", points at `body` as a whole, not at an element.
- Screenshots: before in `/tmp/khonsu-audit/shots/`, after in `/tmp/khonsu-after/shots/` (desktop 1440, tablet 1024, phone 390).
- `docs/web-app.md` "Using it" is rewritten for the new UI.

### Known gaps and risks
- The phone layout was checked in Chromium emulation only, not on a real device or outdoors at night.
- The "Updating orbit data…" state has unit tests only. A stale-data cold start couldn't be reproduced live.
- The README screenshots and GIFs (`assets/web-*.jpg`, `web-demo.gif`) now show the old UI and need to be re-recorded. (Done since; see section 8.)
- THIRD_PARTY_NOTICES was edited by hand for the font. Regenerating it with the local Go version would also change an unrelated stdlib line.
- I picked a stacked phone layout over a draggable bottom sheet, because it's simpler and keeps the globe visible during lessons. A true three-position sheet is still a possible P1.

## 4. UI proposals not yet built

**P1, next UI iteration**
1. **Search by place name** for location, using an offline city list bundled in the binary (~150 KB gzipped, GeoNames CC-BY, credited in Sources). This is the biggest remaining barrier for casual users.
2. **Red night mode** for outdoor use, offered after dusk.
3. **"Start here"** in Learn, plus presentation mode for projectors (larger type, less chrome, PageUp/PageDown for clickers).
4. Orbit annotations on the globe: inclination band and equator crossing.
5. An edited *Who runs it* that drops raw Wikidata fields such as "Types: … physical location".
6. Keyboard shortcuts: `/` for search, `[` `]` for modes, space to play, `L` for live.
7. Optionally a true bottom sheet on phones.

**P2**
- A "fist height" helper ("about two fists above the horizon").
- Faint dots for untracked satellites, with hover to identify.
- Thumbnails for the Earth presets.
- A three-step first-run guide.
- A light theme.

## 5. Functionality: what to build next for each user segment

Khonsu's edge is that it **explains the real satellite in front of you**: why it flies there, what it measures and what that showed, with a source for every sentence. Competitors give numbers and alerts (Heavens-Above, N2YO, Spot the Station), imagery without satellites (Worldview, Copernicus Browser), or 3D catalogs with no explanation (KeepTrack, satellitemap.space). What keeps people from getting that value: **trying it requires installing a binary**, **the "look up" loop doesn't close** (no reminders, calendar or brightness), and **trust issues** (open bugs on units, UTC and clipped passes).

| Segment | Priority | What would make them adopt and return |
|---|---|---|
| Curious sky-watchers | Primary | A tonight answer with no install, a calendar or reminder, a brightness word, free Starlink trains, "what did I just see?" |
| Educators and students | Primary | A link to a lesson step, presentation mode, handouts, offline use. The content is already better than competitors'; getting it to classrooms is the blocker. |
| Earth-observation fans and journalists | Secondary | "This place, this date": which satellites saw it, plus deep links into Worldview and Copernicus Browser. Khonsu acts as a guide that points to those tools, not a replacement for them. |
| Amateur astronomers | Secondary | Magnitude, the Moon's phase and twilight on each pass, and a link out to transit-finder |
| Ham radio and SatNOGS | Tertiary | A Doppler table for passes, built from the SatNOGS transmitter data Khonsu already loads, with export |
| Developers and self-hosters | Multiplier | `khonsu watch` with ntfy and webhooks, an MCP server, Docker and Homebrew/Scoop packages, the stable v1 API |

### Roadmap

**Now (v0.5–v0.6): close the look-up loop and earn trust**
1. Fix the correctness backlog (#16, #17, #19, #20, #23, #27) and update the GitHub repo description. Effort M.
2. **Add to calendar** on every pass: ICS built in the browser, or `/api/v1/passes?format=ics`. Effort S. It adds one icon to the hero and the pass rows.
3. **Remind me** through a browser notification while the tab is open. Effort S.
4. **`khonsu watch`** (#41): a cron mode (`--once`), JSON output, and ntfy and webhook alerts. Effort M.
5. **Brightness estimate**, labelled as an estimate: one word on the pass plus the magnitude on hover. Effort M.
6. Packaging: Homebrew, Scoop (#48) and a Docker image. Share one location setting between the CLI/TUI and the web app (`/api/v1/settings`). Effort S.

**Next: anyone can try it, teachers can use it**
- A **public demo instance** (#40): server-side cache, location never logged, a "demo" label.
- An **installable PWA** with night mode.
- **Starlink trains** with a sourced sentence about orbit-raising.
- **Classroom mode**: presenter view, handouts, lesson deep links (#74).
- **"What did I just see?"**: a time and direction give candidates ranked by brightness.
- **"This place, this date"** with links to Worldview and Copernicus.
- A **Doppler table**.
- An **MCP server** (#42).

**Later, if usage justifies it**
- A static WASM build on GitHub Pages.
- i18n, after the strings are gathered into one module.
- Moon and twilight on passes.
- Embeds.
- An orbit sandbox.
- A compass helper instead of AR.
- A watch for re-entries.

**Don't build, or cut:**
- Rig and rotator control (offer it as an example extension instead).
- Flares.
- A full AR camera view.
- Swipe, timelapse or custom scripts for imagery (link out to Worldview and Copernicus instead).
- "Show everything" modes.
- Accounts or cloud sync.
- New lessons or stories, until classroom mode shows which ones get used.

**North-star metric:** *planned sightings per week*: viewing windows that get added to a calendar, turned into a reminder or shared. Count it only on the demo, with aggregate server counters. Local installs collect nothing.

**Positioning:** *Khonsu tells you when to look up, what you're seeing, and why it's up there, with a source for every sentence. Free, open, and it runs on your own computer, with no account.*

## 6. Technical follow-ups that make the next steps cheaper

From the state review:
1. **Stop testing `main.js` through regex extraction.** `main.test.js` pulls functions out of the source text, so splitting main.js into modules breaks tests even when behaviour stays the same. Port these tests first.
2. **Split `main.js`** (still the central controller) into a small store, actions, an overlay manager (one Escape stack in place of five handlers), and a module per view.
3. **Add Playwright smoke tests** against `khonsu web --file …` (deterministic, no provider requests), with screenshot diffs at 390 px and 1440 px and an axe pass. Running the Impeccable detector on the rendered page in CI is optional.
4. **Delete the legacy code:**
   - `public/`;
   - `server.StartServer`, which binds to every network interface and has no callers;
   - `/api/location`.
5. **Pin one Go version** across `go.mod`, CI and the README.
6. **Remove the second globe renderer.** Either build `khonsu viz` from the web globe module, or deprecate it in favour of `khonsu web --file`.

## 7. How to review the branch

```bash
cd .claude/worktrees/agent-a83daa5f4161575f6     # branch feat/ui-overhaul
git log --oneline main..HEAD
mise x go@1.25.14 -- go run . web                # try it
cd internal/webui && npm test
```

Commits: tokens, components and icons → Sky/Earth/Learn restructure → answer-first passes → visual pass → calm status and the stale-data fix → aurora, lesson controls and Learn width → phone flattening → docs → focus and Escape polish.

---

## 8. Implementation status (roadmap "Now")

Merged on `feat/ui-overhaul`:

| Item | Status |
|---|---|
| N1 Correctness backlog | #16, #17, #20, #22 and #27 were already fixed in code. #19, #23 and #27 also got the regression tests they lacked. #26 had two real bugs, fixed: TLE checksums were never checked, and lines starting with "3" or "4" were accepted. #23 is closed by the new `passes --min-elevation`. |
| N2 Add to calendar | Native `--format ics` on `passes` and `tonight`, and `format=ics` on the API. The web app builds the file in the browser. Go and the browser use the same event ID, checked by a shared fixture. Calendar files never include the observer's location. |
| N3 `khonsu watch` | Long-running or `--once` (for cron). Output as text or JSON, or sent to ntfy or a webhook. Each pass is alerted once per destination, even across restarts. See docs/watch.md. |
| N4 Remind me | Browser notifications while the tab is open, restored after a reload. If notifications are off, the reminder shows in the page instead. |
| N5 Brightness estimate | `m = m_std + 5·log10(r/1000) − 2.5·log10(1+cos φ)`. Standard magnitudes are a curated table of four objects (ISS, CSS, HST, Envisat); every other object shows "brightness unknown". Over 7 ISS points it differs from Heavens-Above by 0.29 magnitudes (root mean square). It is shown as one word plus "estimate". |
| N6 Packaging and shared location | Dockerfile (18.5 MB, runs as non-root). The web app now uses the `khonsu setup` location when the browser has none saved; `/api/v1/settings` gives it out only when the server listens on loopback. Homebrew and Scoop are already configured, but the tap and bucket repositories and the `TAP_GITHUB_TOKEN` secret still have to be created. |
| UI P1 | Offline place-name search (GeoNames CC BY 4.0, 15,901 places, 295 KB gzipped, loaded the first time the field is focused), red night mode (offered once after dusk) and keyboard shortcuts. |
| Place search: other names | The place search also matches 16,844 other Latin-script names from GeoNames alternateNamesV2 ("München", "Wien", "Moskva", "Al Qāhirah"). It keeps up to six per place, fewer below 500,000 people, preferring the country's own languages, romanizations and names many languages share. A result found this way shows the matched name first ("München", then "Munich, Bavaria, Germany"). Names in other scripts, codes and historic names are left out. The list is now 913 KB, 400 KB gzipped. |
| README assets | `web-demo.gif`/`.mp4` and the six `web-*.jpg` stills were re-recorded in the new UI from Greenwich, London, with Playwright and software WebGL. The tour plays at twice real speed because the textured globe renders at about 6 frames a second in software. The README text now uses the new labels (Passes, Orbit, Instruments, *Visible*, Earth, *Search all categories*). |

Verification: 297/297 web tests pass, all 32 Go packages pass, `dist/` matches the source, the fixtures validate against the schema, and the regenerated notices match apart from the Go stdlib copyright lines that depend on the local Go version.

Follow-ups:
- The hero's two action buttons stack vertically; put them on one row.
- Night mode tints the globe with a CSS filter, not real red globe colours.
- Real-device and outdoor testing.
- Create the Homebrew tap and the Scoop bucket.
- Next items: the public demo, the PWA and Starlink trains.
