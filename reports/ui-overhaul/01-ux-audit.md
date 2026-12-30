# Khonsu web app: UX audit and redesign proposal

Scope: `internal/webui/src` (index.html, styles.css, main.js and modules), as it ran on 2026-12-29 with live data (`go run . web --addr 127.0.0.1:8091`). The screenshots are from headless Chromium using SwiftShader WebGL, saved in `/tmp/khonsu-audit/shots/`. No tracked files were changed.

Screenshot index (referred to below as `[NN]`):

| # | File | State |
|---|---|---|
| 01 | 01-desktop-first-load-1500ms.png | First load, 1.5 s, no location |
| 02 | 02-desktop-first-load-settled.png | First load, ~10 s |
| 03 | 03-desktop-orbit-tab.png | Orbit tab, ISS |
| 04 | 04-desktop-data-tab.png | Data tab, ISS |
| 05 | 05-desktop-sky-tab-nolocation.png | Sky tab, no location |
| 06 | 06-desktop-overview-whoruns.png | Overview, "Who runs it" expanded |
| 07 | 07-desktop-location-dialog.png | Location dialog |
| 08 | 08-desktop-data-dialog.png | Data sources dialog |
| 09 | 09-desktop-chip-popover.png | Kp chip popover |
| 10 | 10-desktop-group-picker.png | Group picker open |
| 11 | 11-desktop-location-set-overview.png | Location set, 3 satellites tracked |
| 12 | 12-desktop-sky-tab.png | Sky tab, passes list |
| 13 | 13-desktop-sky-pass-selected.png | Pass selected, sky plot |
| 14 | 14-desktop-orbit-iss.png | Orbit tab, location set |
| 15 | 15-desktop-data-iss.png | Data tab, ISS |
| 16 | 16-desktop-data-landsat9.png | Data tab, Landsat 9 |
| 17 | 17-desktop-layers-open.png | Layers panel |
| 18 | 18-desktop-layers-clouds-now.png | "Clouds now" preset applied |
| 19–23 | 19…23-desktop-learn-*.png | Learn: Kinds, Sharp or often, Stories, Lessons, a kind expanded |
| 24–25 | 24/25-desktop-lesson-step*.png | Lesson "What is an orbit?", steps 1–2 |
| 26 | 26-desktop-focus-ring.png | Keyboard focus ring |
| 30–31 | 30/31-mobile-first-load*.png | 390×844 first load (viewport, full page) |
| 32–33 | 32/33-mobile-*.png | Mobile with location set, Sky tab full page |
| 34 | 34-mobile-layers.png | Mobile Layers |
| 35 | 35-mobile-learn.png | Mobile Learn |
| 36–37 | 36/37-mobile-lesson*.png | Mobile lesson |
| 38 | 38-tablet-1024.png | 1024×768 (falls into the stacked layout) |

(A shared story URL was not captured because the script could not find a story ID in `/api/v1/lessons`. Lessons were captured instead.)

---

## 1. Executive summary

Khonsu's content is unusually good. The text is sourced, honest and plain-language, the privacy model is careful, and the accessibility foundations are solid: real tablists, roving tabindex, keyboard resizers, a visible focus ring, live regions and reduced motion. The UI's problem is that it **presents features rather than answers**. Everything has equal weight: three permanent columns, a top bar of seven controls, a 64 px timeline, four tabs, a Layers panel with 15 options, and a Learn hub with four chapters. A first-time visitor sees a globe, a list of 20 space-station modules and a column of numbers (latitude, longitude, speed). The single most valuable answer, "*when can I see it, and where do I look*", sits in a small card at the top left and depends on entering coordinates.

The overhaul should make Khonsu **answer-first**:

1. Make **"Tonight / your sky"** the home: location first, then each tracked satellite's next viewing window.
2. Collapse the three columns into **one content column plus the globe**, using drill-down (list → satellite) instead of a separate inspector.
3. Organise the app into **three modes**, *Sky · Earth · Learn*, with search, location and time as global utilities.
4. Use progressive disclosure for numbers, raw provider data, sources and advanced layer stacking.
5. Unify ~11 button styles, 7 pill styles, 11 font sizes and 22 inline rgba colours into a small token system.

---

## 2. Task walkthroughs against the real app

Seven tasks, chosen by likely frequency and by the project's tagline ("Follow what crosses the sky"). "Actions" counts clicks, taps or form entries from a cold first load at 1440×900. "Friction" lists what slows or confuses a newcomer.

### T1. "When can I see the ISS tonight, and where do I look?" (the core job)

| Step | Current UI | Evidence |
|---|---|---|
| 0 | ISS is preselected (good). Headline card: "SEE IT YOURSELF / When can you see it? / [Set your location]" | [02] |
| 1 | Click *Set your location* → dialog with **Latitude / Longitude / Altitude km** fields and a 4-line privacy paragraph above them | [07] |
| 2 | Click *Use my location* (secondary-styled), then grant the browser permission (3), then *Save* (4) | index.html:151-160 |
| 5 | The headline now reads "Wed 30 Dec 06:41 · in 12 h 1 min, up to 19° in the SW, starting in the SW" | [11] |
| 6 | To see the path, open the **Sky** tab (4th tab, far right) | [12] |
| 7 | Scan 13 rows for the tiny "Window" badge. Only 2 of 13 rows qualify | [12] |
| 8 | Click the row → sky plot. *Show on globe* (9) | [13] |

**About 9 actions** to reach the sky path of the next viewing window.

Friction:
- **Coordinates are the first thing asked for.** There is no place-name entry, and "Use my location" is not styled as the primary action (index.html:152). The docs say "set your location by typing it" (web-app.md:21), but that means typing numbers.
- The privacy paragraph comes before the inputs (index.html:145). It is important, but it reads as a wall of text.
- **The passes list gives the most attractive rows the same weight as visible ones.** "Wed 30 Dec 01:45, 87°" looks like the best pass, but it is not a viewing window: the ISS is in Earth's shadow. No row says *why* it isn't visible. The "Window" badge is 10 px (styles.css:138). [12]
- Passes of 0° and 2° are listed alongside the rest (rows 1 and 7). [12]
- Times are absolute ("Wed 30 Dec 06:36"). Newcomers think in "tonight / tomorrow morning".
- The headline card has no action that leads to details. It isn't clickable and doesn't open the Sky tab.
- The sky plot has no start or end time labels and no direction arrow. The "white stretch = window" convention is explained only in docs. [13]
- The globe does not turn towards the observer after the location is saved. In [11] Luxembourg is on the far side, and the observer marker isn't visible.

### T2. "What is that satellite?" (identity and purpose)

| Step | Current UI |
|---|---|
| 1 | Select it. Overview shows Latitude, Longitude, Altitude, Speed, Sunlight: numbers, not identity [02] |
| 2 | Expand *Who runs it* → raw Wikidata fields ("Types: artificial satellite of the Earth, international space station, physical location, space laboratory") [06] |
| 3 | The plain-language one-liner ("The ISS is an orbiting laboratory…") is in the **Data** tab [04] |
| 4 | The orbit summary is in the **Orbit** tab [03] |

**4 actions across 3 tabs** to answer "what is it". The best sentence is in the tab labelled "Data", which is also the name of the top-bar sources button (see §3.6).

Friction: the tab labelled "Overview" is the least overview-like. Raw provider fields are shown unedited, including "physical location" and "Also matched: Zarya". Satellites that aren't tracked can't be clicked on the globe; only tracked ones render.

### T3. "Find and add a specific satellite" (e.g. Hubble, a weather satellite)

| Step | Current UI |
|---|---|
| 1 | Type "Hubble" in *Filter or NORAD ID*. It filters only the current group (Space Stations) → empty list |
| 2 | Notice the *Search all groups* button (it appears below the field) and click it. This can make up to 44 provider requests |
| 3 | Click the result |
| alt | Or open *Group* → scroll an alphabetical list of ~70 CelesTrak groups ("Other Comm", "SES", "Satellite-Based Augmentation System (WAAS/EGNOS/MSAS)") [10] |

**3 actions plus a mental model of "groups".** The two-level group-then-filter model reflects CelesTrak's data structure, not how users think.

Friction: the placeholder "ISS, 25544" is styled at 7.3:1 contrast (styles.css:59, `#a0a9c2`), so it looks like a typed value [01]. The list shows NORAD IDs as a third column, which is noise for most users. The list of 20 modules dominates the left column on first load. 8 satellites can be tracked, but nothing explains why there's a limit until you hit it.

### T4. "Show me Earth and the clouds right now"

| Step | Current UI |
|---|---|
| 1 | Find *Layers*: a small text button at the bottom right, above the zoom controls [02] |
| 2 | The panel opens with 3 fieldsets, 13 options and long descriptions [17] |
| 3 | Scroll to the bottom for the presets (*Clouds now*, *Recent daily Earth*, *Plain*), or tick 1 radio and 3 checkboxes |
| — | After imagery loads, the credit block takes the bottom 40 %, and the panel **shrinks and scrolls** (styles.css:210). The presets are pushed further out of view [18] |

**3–5 actions.** The most useful shortcuts, the presets, sit at the bottom of the panel (layers.js:365).

Friction: "What satellites measure" is a radio group that silently **replaces** the cloud layers. That exclusivity is explained only in docs. "Overlays" (aurora) is a 4th fieldset below the fold. The satellite tracks and labels stay drawn over imagery, so the picture is cluttered. The Data tab's *Show on the globe* does the same thing from a different entry point.

### T5. "Why does this orbit look like that?"

| Step | Current UI |
|---|---|
| 1 | Open the **Orbit** tab: a sourced explanation, an orbit-type chip and 3 lesson buttons [03][14] |

**1 action.** This is the best-designed task. Friction: the explanation isn't linked to the globe (nothing highlights the 51.6° inclination or the latitude band). Three stacked full-width "Lesson: …" buttons take more space than the explanation's last paragraph. The "estimate" legend sits inside the card even when no sentence is tagged. The readouts (Apogee, Eccentricity, Element epoch, "celestrak (fresh)") are below the fold and use jargon.

### T6. "Learn the basics"

| Step | Current UI |
|---|---|
| 1 | Click *Learn*. It **replaces the satellite list** in the 268 px column [19] |
| 2 | The default chapter is *Kinds of data*, which opens on a spectrum chart rendered ~230 px wide, with 8 px axis labels [19] |
| 3 | Lessons are the 4th chapter tab → *Start* (4) [22] |
| 5 | Lesson step: *Close / Back / Next* sit **above** the text. The hint "Look at the inclination and period in the Orbit tab" sends the eye to the opposite column [25] |

**4 actions to the first lesson.** Charts and figures in Learn are illegible at 268 px [19][20]. The scatter chart needs 11 leader lines to a numbered key [20]. On mobile, opening Learn scrolls the globe off screen [35], so the lesson can't be watched while you read it.

### T7. "Is anything happening in the sky tonight?" (aurora, space weather, launches)

| Step | Current UI |
|---|---|
| 1 | Notice the **"Kp 2.3"** chip (jargon) → popover with raw NOAA alerts ("WARNING: Geomagnetic K-index of 5 expected"), two "Loading…" lines and no meaning for *my* location [09] |
| 2 | Aurora is a separate checkbox at the bottom of Layers → Overlays |
| — | "Launch in 8 h": the chip doesn't say what is launching or from where |

**2+ actions, and the answer is never stated** ("Aurora unlikely at your latitude tonight").

### Summary

| Task | Actions now | Target | Main blocker |
|---|---|---|---|
| T1 See ISS tonight | ~9 | 2–3 | Coordinate entry; passes list doesn't rank or explain |
| T2 What is it | 4 (3 tabs) | 1 | Identity split across Overview/Data/Orbit |
| T3 Find a satellite | 3 + "groups" | 2 | Group-scoped filter |
| T4 Clouds now | 3–5 | 2 | Presets hidden at the bottom of a long form |
| T5 Why this orbit | 1 | 1 | Already good; link it to the globe |
| T6 Learn basics | 4 | 2 | Learn crammed into the narrowest column |
| T7 Anything tonight | 2+, no answer | 1 | Raw Kp; aurora hidden in Layers |

---

## 3. Heuristic audit

### 3.1 First-run experience (5-second test)

- **The most saturated text on first load is a warning.** The top bar says "Showing elements saved 984 hours ago while newer ones load" in orange (main.js:873-890, styles.css:30), and the Overview repeats it with "These elements are 42 days from the displayed time, so positions may be well off" [01][02]. A newcomer's first impression is "this is broken".
- **These warnings can contradict the rest of the UI.** At ~10 s, the Orbit tab shows "Element epoch Tue 29 Dec 11:36 / celestrak (fresh)" while the top bar and Overview still show the 984-hour stale warning [03 vs 02]. The track's `warnings` and `provenance` and the report seem to update separately. Worth confirming in code.
- The left column's first-load content is 20 space-station modules with NORAD IDs. This is noise until the user wants to add something.
- The right column's first-load content is five live-updating numbers. They are accurate, but they don't answer a question a newcomer has.
- Positive: the headline card "When can you see it?" is the right hook. It is just small, unstyled as a primary call to action, and competes with ~40 other interactive elements.

### 3.2 Information architecture and navigation

- **Three permanent columns plus a top bar plus a timeline** (styles.css:25) leave the globe 852 px of 1440 [02]. The left column switches between three things (catalog, Learn, lesson; main.js:1179-1200) and the right column is always the inspector, so the eye ping-pongs: lesson text on the left, the tab it refers to on the right [25].
- **Tab names don't match their content**: *Overview* = position numbers and two disclosures; *Data* = instruments and purpose; *Sky* = passes. "Sky" is also the name of the space-weather popover (`aria-label="Sky conditions"`, index.html:164) and of the CSS namespace `.sky-*`.
- **"Data" names two different things**: the top-bar *Data* button (sources and privacy dialog, index.html:20) and the *Data* tab (what a satellite measures, index.html:76).
- Learn sits beside the main modes as a top-bar text button with the same weight as *Data* and *Local time*.
- *Resume lesson* is a third state of a top-bar button (index.html:19).
- *Local time* is a toggle whose label shows the current state, not the action. aria-pressed helps screen readers, but sighted users can't tell it is a toggle.
- Time is always visible: a 64 px bar with a 60× speed default, though most tasks never touch it.

### 3.3 Visual hierarchy

- Nearly everything is a 1 px `--line` outline button at 32–34 px. Primary actions (Set location, Start lesson, Show on globe) look the same as tertiary ones (Local time, Data). The only filled button in the whole app is *Save* in the location dialog and *Next* in lessons.
- The mono uppercase "eyebrow" style (10 px, .12em tracking) is used for at least six different levels: column titles, section headings, the headline label, `why-title`, `sky-title`, layer legends and `learn-subtitle` (styles.css:51, 93, 167, 213, 257, 365). It flattens the hierarchy and is hard to read.
- In the Orbit and Data tabs, the gold-bordered `.why` card holds most of the content, so the "highlight" treatment *is* the default treatment [03][04].

### 3.4 Density and clutter

- The top bar holds brand, status sentence, 2 chips and 4 buttons at desktop size. On mobile, half of it scrolls off screen (§3.12).
- The Layers panel has 13 options, each with a 1–4 line description. The descriptions are useful, but always on [17].
- The Data tab for ISS has 3 instruments, 3 kind disclosures and 7 source links before you reach "Scene locations" [04].
- The Data sources dialog opens with a 9-line paragraph [08].
- 11 distinct font sizes are used: 9, 10, 11, 11.5, 12, 12.5, 13, 14, 16, 17 px, and more in SVG (`grep font-size styles.css`).

### 3.5 Typography

- The base size is **13 px** (styles.css:14), with 19 uses of 11 px and 5 of 10 px. Sourced sentences (the core content) are 12–12.5 px in the Learn column. Long-form reading needs 14–15 px.
- Serif brand (Iowan/Palatino) + Inter/system + a mono stack. Mono is used for numbers (good: tabular figures) but also for headings and chips ("Kp **2.3**", "Launch **in 8 h**", styles.css:165), which mixes voices inside one chip.
- The 9 px `sky-scale` labels in the sky plot (styles.css:144) and 10 px chart ticks are below comfortable minimums.

### 3.6 Colour

- Text contrast is fine: muted `#8f98b3` on `#0c1124` is 6.5:1, soft is 11:1, accent is 12.6:1.
- The placeholder `#a0a9c2` is 7.3:1, which is too strong (styles.css:59). Placeholders read as values [01].
- Orange `--warn` is used for routine notices (stale data, "set your location"), so real warnings lose force [01].
- Satellite track colours (sky-blue, coral, lime; `PALETTE` in logic.js) were chosen separately from the gold accent. On imagery [18], the lime track is hard to see against clouds.
- The CSS repeats **22 inline rgba values** based on two slightly different greys (`186,197,230` and `170,184,222`), and `#0c1124` is hardcoded 3 times instead of using a token.
- `var(--text)` is used but never defined (styles.css:390), so it falls back to the inherited colour.
- The success green `#bfe8c9` and `rgba(140,214,160,…)` are ad hoc (styles.css:295, 368).

### 3.7 Spacing consistency

There are paddings of 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16 and 18 px, and radii of 3, 4, 6, 8, 9, 10 and 12 px. Without a scale, cards such as `.pass-summary`, `.learn-card`, `.lesson-item`, `.learn-story`, `.why` and `.sky` all have slightly different insets (10/12, 8/10, 10/12, 10/12, 10/12/8, 10).

### 3.8 Iconography

- Camera tools use Unicode glyphs: ◎ follow, ⌂ home, + and − (index.html:56-59). Their rendering depends on the font, the meaning of ◎ and ⌂ is unclear, and "Frame the selected satellite" is not what "home" suggests.
- ▶ for play has no paused-state glyph pairing check. × for remove and ↗ for source links (via CSS `::before`) are also font glyphs.
- There is no location icon on the observer button, just a 7 px ring that fills when set (styles.css:39).

### 3.9 Wording and microcopy

Strong points: honest caveats, plain explanations, no hype. Problems:

| Where | Now | Issue |
|---|---|---|
| Top bar | "Satellite data from CelesTrak, epoch Tue 29 Dec 11:36:28." | "epoch" is jargon; this provenance belongs in a details view |
| Top bar | "Showing elements saved 984 hours ago while newer ones load." | "elements" is jargon; 984 hours should be "41 days"; alarming tone for a transient state |
| Chip | "Kp 2.3" | Jargon. Better: "Aurora: unlikely" / "Space weather: quiet" |
| Chip | "Launch in 8 h" | Doesn't say what launches. Better: "Falcon 9 · in 8 h" |
| Catalog | "Filter or NORAD ID", placeholder "ISS, 25544" | Better: "Search satellites" |
| Catalog | "Tracking" / "Add satellites" / "Group" | Better: "Your satellites" / "Add" / "Browse by category" |
| Tabs | Overview / Orbit / Data / Sky | See §4.3 |
| Sky | "Window" badge | Better: "Visible", plus a reason on the rows that aren't |
| Sky | "NEXT 48 HOURS · LOCAL TIME" | Fine, but group rows by night instead |
| Headline | "SEE IT YOURSELF / When can you see it?" | Good. Make it the hero |
| Location | "Set location" / "Set your location" / "Where are you?" | Three phrasings for one action |
| Orbit | "Class (estimate) LEO", "Data source celestrak (fresh)" | Raw enum values in the UI |
| Lesson | "Lesson, step 1 of 3" + "Satellites" button | Better: "Step 1 of 3"; "Satellites" is unclear, use "Back to satellites" |
| Layers | "What satellites measure" (also a Learn and docs heading) | Better: "Single-instrument views" |
| Timeline | 60× default | Unexplained. Add a tooltip: "1 second = 1 minute" |

### 3.10 Discoverability

- The globe can be clicked to pick a location only from inside the location dialog (*Pick on globe*). Most users won't find it.
- Tracked satellites can be selected on the globe (`onSelect`), but there's no hover affordance or hint.
- Panel resizers are invisible until hovered (styles.css:44).
- Lessons are offered from the Orbit tab (good cross-linking), but there's no "Start here" entry on first run.
- Aurora is hidden in Layers; scene locations are hidden at the bottom of the Data tab.

### 3.11 Accessibility

Good: tab semantics and roving tabindex (main.js:1325-1336), keyboard resizers, `:focus-visible` ring [26], status and alert regions, `aria-pressed` and `aria-expanded`, reduced-motion skeletons, focus management in lessons, careful Escape ordering (main.js:1151, 1229, 1300).

Issues:
- Target sizes: chips 26 px (styles.css:162), lesson progress buttons 28 px (styles.css:284), learn chips ~22 px (styles.css:371), the tracked-row remove button 30 px. On touch, aim for ≥44 px on mobile and ≥32 px on desktop.
- `.why-estimate` has `aria-hidden` in the legend but appears inline in sentences. Check that the tag is announced in the sentences.
- The live headline (`aria-live="polite"`, index.html:49) re-renders its countdown every minute. It could be chatty; consider announcing only on state change.
- The sky plot SVG and charts need text alternatives. The chart tables exist (good); the sky plot needs a summary sentence.
- Mobile: the top bar's overflow-x scroll hides its scrollbar (styles.css:228-229), so *Local time* and the **location button are off screen with no cue** [30].
- Colour alone marks the tracked/selected satellite (dot colour) and the viewing window (white stroke).

### 3.12 Mobile layout (390×844)

- The top bar overflows: *Data* is clipped, and *Local time* and *Set location* are off screen [30].
- The globe gets 56dvh, but the headline card covers its top third [30][32].
- The timeline is sticky at the bottom and takes ~95 px permanently [36].
- Order: globe → timeline → inspector → catalog. The satellite list is ~1,300 px down [31]. Passes are reached by scrolling past the timeline and tabs [33].
- The Layers panel covers the globe and is cut by the timeline [34].
- Learn and lessons scroll the globe away, so "watch the globe while reading" breaks [35][36].
- **Tablet (1024×768) gets the phone layout** because the breakpoint is 1040 px (styles.css:226). A landscape tablet would fit a two-column layout [38].

### 3.13 Loading, empty and error states

Good: catalog skeletons (styles.css:323), "Fetching its orbit… The first request can take a few seconds", per-satellite retry, WebGL fallback text, honest "Loading…" in dossiers.

Issues: stale-while-revalidate is shown as an orange warning instead of a quiet "updating…" (§3.1). Two bare "Loading…" lines in the Kp popover [09]. "Nothing yet. Pick a satellite below." is fine. "No viewing windows in the next 48 hours" for Landsat [16] gives no next step (e.g. "Try the ISS").

### 3.14 Component consistency

| Component | Variants found | Where |
|---|---|---|
| Buttons | `.text-button`, `.primary-button`, `.icon-button`, `.live-button`, `.row-action`, `.aurora-controls button`, `.layer-presets button`, `.learn-tab`, `.learn-chip`, `.sky-chip`, `.tab`, `.catalog-row`, `.pass-row`, `.scene-row` | styles.css:33,73,104,173,220,223,332,371,162,114 |
| Pills | `.badge`, `.sky-chip`, `.why-chips li`, `.learn-condition`, `.learn-chip`, `.data-source .data-status`, `.why-estimate` (radii 4/9/10/12) | styles.css:138,162,259,367,371,192,263 |
| Tabs | Underline tabs (inspector) and pill tabs (Learn chapters) | styles.css:114, 332 |
| Cards | `.why`, `.pass-summary`, `.sky`, `.learn-card`, `.learn-story`, `.lesson-item`, `.headline`, `.dossier-block` | — |
| Floating surfaces | `.layers-panel`, `.sky-popover`, `.group-popover`, `.dialog`, `.headline`, `.imagery-credit`, `.sat-label` (6 different background alphas: .8, .86, .92, .95, .96, solid) | — |
| Disclosures | `.dossier-section` summary (13 px soft), `.data-kind` summary (12 px), `.learn-card` summary (14 px bold), `.chart-table` summary (muted), `.imagery-legend` summary (undefined `--text`) | — |

Stale comment: styles.css:113 says "Six tabs share the 288px inspector"; there are 4 tabs and the inspector is 320 px.

---

## 4. Redesign proposal

### 4.1 Principles

1. **Answer first, then explain, then source.** Every view leads with one plain sentence. Numbers and sources come one level down.
2. **One place to read, one place to look.** One content column beside the globe, never two.
3. **Your sky is home.** Location is the first-run step, and passes are the default view.
4. **Progressive disclosure.** Raw provider data, readouts, advanced layer stacking and the timeline appear on request.
5. **Calm by default.** Orange means you should act. Transient states are quiet.

### 4.2 Information architecture (derived from tasks)

```
Global (always available)
├─ Search            (T3) one box: name, NORAD ID, category; searches the loaded groups first, then offers "Search everywhere"
├─ Your location     (T1) pill in the top bar; opens the location sheet
├─ Time              (all) compact "● Live 18:42" pill on the globe; expands to the scrubber
└─ ⋯ menu            Local/UTC, Data sources & privacy, Keyboard shortcuts, About

Modes (segmented control, left of the column / bottom tabs on mobile)
├─ SKY (default)     (T1, T2, T5)
│   ├─ Home: "Your sky tonight"
│   │    location line · sky-conditions line (T7) · your satellites, each with its next visible pass
│   └─ Satellite detail (drill-down, ← back)
│        header: name, one-line "what it is" (T2), [Follow] [Remove]
│        tabs: Passes · Orbit · Instruments          (3, not 4)
│        "More": Who runs it, Radio, live position readouts, scene locations, provenance
├─ EARTH             (T4, T7)
│   preset cards: Plain · Clouds now · Daily Earth · Night lights · Heat · Sea temperature · Aurora
│   "Customise layers" disclosure → current base/overlay/view form
│   active-picture credit and scale
└─ LEARN             (T6)
    Start here (3 recommended lessons) · Lessons · Stories · Kinds of data · Sharp or often
    Opens in a wide reading drawer; running a lesson docks it back into the column
```

What moves where:

| Current | Proposal | Why |
|---|---|---|
| Overview tab (lat/lon/alt/speed/sunlit/direction/elevation) | Collapsed "Live position" under *More*, plus a 2-value strip on the satellite header (altitude · above/below your horizon) | Nobody's first question is latitude |
| "Who runs it" / Radio disclosures | *More* section, edited labels (Operator, Launched, Country); hide "physical location" types and "Also matched" | T2 |
| Data tab one-liner | Satellite header subtitle | T2 in 1 step |
| Data tab instruments | **Instruments** tab | Removes the "Data" name collision |
| Sky tab | **Passes** tab, and the home list's per-satellite line | T1 |
| Headline card | Becomes the home view's hero row, clickable → Passes | T1 |
| Tracking list + Add satellites | Home list; adding goes through global Search | T3 |
| Group picker | Inside Search as a "Browse categories" facet, with friendly category names first (Stations, Weather, Earth observation, Navigation, Science, Starlink…) and the full CelesTrak list under "All groups" | T3 |
| Layers button + panel | Earth mode | T4 |
| Aurora checkbox | Earth preset *and* the sky-conditions line ("Aurora: unlikely at 49.6° N tonight · Kp 2.3") | T7 |
| Kp / Launch chips | One "sky conditions" line on Sky home; chips stay compact in the top bar on wide screens only | T7 |
| Data button (top bar) | ⋯ → "Data sources & privacy" | Low frequency |
| Local time button | ⋯ menu and a click on the time pill | Low frequency |
| Resume lesson button | Learn mode badge "1 in progress" plus a resume row at the top of Learn | Fewer top-bar states |
| Timeline bar | Collapsible time pill; auto-expands during playback and lessons | 64 px returned to the globe |
| Status sentence (top bar) | Gone. Provenance under satellite *More*; stale state shown as a quiet "Updating…" dot unless data is really old (> 3 days) and not refreshing | Calm first run |
| Orbit readouts | Under the explanation, labelled in plain words ("Highest point", "Lowest point", "Tilt", "Time per orbit"), with abbreviations in tooltips | T5 |

Cut or defer: NORAD IDs in list rows (show them on hover and in details); the duplicate "Set location" button in the Sky tab when the home already has one; the permanent "estimate" legend (show it only when a tagged sentence exists).

### 4.3 Layout: desktop (≥ 1100 px)

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ ☾ Khonsu   [ Search satellites…            ⌘K ]      ◉ Luxembourg 49.6°N  [⋯]    │  48px
├──────────────────────────┬───────────────────────────────────────────────────────┤
│ [ Sky | Earth | Learn ]  │                                                       │
│                          │                                                       │
│ YOUR SKY TONIGHT         │                     (globe)                           │
│ ◉ 49.6° N, 6.1° E  edit  │                                                       │
│ Quiet space weather ·    │                                                       │
│ aurora unlikely · launch │                                          ┌───┐        │
│ Falcon 9 in 8 h        › │                                          │ ⊕ │ zoom   │
│ ──────────────────────── │                                          │ ⊖ │        │
│ ● ISS                    │                                          │ ⌖ │ follow │
│   Visible tomorrow 06:41 │                                          │ ◱ │ frame  │
│   in 11 h · 19° SW     › │                                          └───┘        │
│ ● NOAA 20                │                                                       │
│   Not visible in 48 h  › │                                                       │
│ ● Landsat 9              │  credit · NASA GIBS 2026-12-28            ● Live 18:42│
│   Not visible in 48 h  › │                                                       │
│                          │                                                       │
│ + Add a satellite        │                                                       │
└──────────────────────────┴───────────────────────────────────────────────────────┘
  column 360px (resizable)    globe gets ≥ 60% width; time pill expands to:
                              [● Live] [▶] [60×]  ───●──────────── Tue 18:42
```

Satellite detail (drill-down in the same column):

```
│ ← Your sky                      │
│ ● ISS (ZARYA)          [⌖] [×]  │
│ Orbiting laboratory, crewed     │
│ since 2000. ↗ NASA              │
│ 418 km up · below your horizon  │
│ [ Passes | Orbit | Instruments ]│
│ ┌─────────────────────────────┐ │
│ │ Next visible: tomorrow 06:41│ │  hero card, accent border
│ │ in 11 h 59 min              │ │
│ │ Look SW, rises to 19°       │ │
│ │ [ Show in the sky ]         │ │
│ └─────────────────────────────┘ │
│ TONIGHT                         │
│  22:36   2°  ·  too low         │  muted rows with a reason
│ TOMORROW MORNING                │
│  06:36  19°  Visible ★        › │
│ Not visible (in shadow or       │
│ daylight) · 9 more           ▾  │
│ More about ISS               ▾  │  Who runs it · Radio · live position · data source
```

Learn opens as a **wide reading drawer** (min(720px, 55vw)) over the globe from the left edge, so charts get room. Starting a lesson closes the drawer and docks the lesson card into the 360 px column, with **Back / Next pinned at the bottom** of the card and the step counter at the top.

### 4.4 Layout: tablet (700–1099 px)

The same two-region layout with a 320 px column (or an overlaying column that can be collapsed with a toggle). Today's stacked layout should start at < 700 px instead of < 1040 px [38].

### 4.5 Layout: mobile (< 700 px)

```
┌──────────────────────────────┐
│ ☾ Khonsu        ◉ Lux    [⋯] │ 48px, nothing scrolls sideways
├──────────────────────────────┤
│                              │
│          (globe)             │  full-bleed, behind the sheet
│                     ⊕ ⊖ ⌖    │
│              ● Live 18:42    │
├──────────────────────────────┤
│ ▔▔▔▔                         │ bottom sheet, 3 snap points:
│ ISS · visible tomorrow 06:41 │  peek (≈96px): next answer
│ in 11 h · look SW, 19°     › │  half (≈50%): Sky home list
│ ──────────────────────────── │  full: detail / Learn / lesson
│ ● NOAA 20 · not visible      │
├──────────────────────────────┤
│  ✦ Sky    ◐ Earth   ✎ Learn  │ bottom tab bar, 56px, ≥44px targets
└──────────────────────────────┘
```

- Search opens full screen from a search icon in the sheet header.
- Lessons use the sheet at *half*, so the globe stays visible above. Next/Back stay pinned at the sheet's bottom edge.
- The timeline lives in the time pill; expanding it shows a full-width scrubber above the sheet.
- Vanilla implementation: a `position: fixed` sheet with CSS `transform: translateY()`, snap points set with pointer events (the same pattern as `resize.js`). There's no need for a library.

### 4.6 Location sheet (T1 redesign)

```
Where are you?
Khonsu uses this to work out passes. It stays in this browser.  More ▾

[ ◉ Use my current location ]          ← primary, filled
[   Click on the globe       ]
Enter coordinates ▾   lat [   ] lon [   ] altitude [ 0 ] km
```

The P1 extension is a bundled offline place list (e.g. ~5k cities as compact JSON served by the Go binary, ~150 KB gzipped) to support "Type a city". That needs no external network, so it fits the CSP.

### 4.7 Design tokens (dark night-sky theme)

```css
:root {
  /* Surfaces: deep night, raised by luminance, never by pure grey */
  --bg-0: #060914;   /* page, behind the globe */
  --bg-1: #0b1022;   /* column, top bar */
  --bg-2: #121a31;   /* cards, inputs */
  --bg-3: #1a2340;   /* hover, selected row */
  --overlay: rgb(9 13 28 / .86);   /* anything floating over the globe */
  --line: rgb(180 192 228 / .14);
  --line-strong: rgb(180 192 228 / .32);

  /* Text */
  --text-1: #eef0f6;  /* primary, 16.9:1 on bg-1 */
  --text-2: #c0c6d8;  /* secondary, 11:1 */
  --text-3: #8f98b3;  /* tertiary/meta, 6.5:1 (minimum for 12px+) */
  --text-placeholder: #6b7493;  /* ≈3.9:1, reads as a hint, not a value */

  /* Meaning */
  --accent: #ebd193;        /* moonlight gold: primary action, selection, "visible" */
  --accent-ink: #17120a;    /* text on gold */
  --accent-soft: rgb(235 209 147 / .14);
  --info: #8ec5ff;          /* links to sources, neutral highlights */
  --ok: #8cd6a0;
  --warn: #f5a56b;          /* only when the user should act or distrust data */
  --danger: #f2b8b0;
  /* Satellite palette: 8 hues at matched lightness (OKLCH L≈.80, C≈.12), legible on imagery and on bg */
  --sat-1: #7cc4ff; --sat-2: #ff9b85; --sat-3: #b4e07a; --sat-4: #d7a8ff;
  --sat-5: #6fe0cf; --sat-6: #ffc76b; --sat-7: #ff8fc4; --sat-8: #a9b8ff;

  /* Type: one sans, mono for numbers only */
  --font-sans: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-serif: "Iowan Old Style", "Palatino Linotype", Georgia, serif; /* brand only */
  --font-mono: ui-monospace, "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  --fs-xs: 12px;  /* meta, credits, chart ticks (never below 11) */
  --fs-sm: 13px;  /* secondary text, controls */
  --fs-md: 14px;  /* body, list rows: new base */
  --fs-lg: 16px;  /* card titles, satellite name */
  --fs-xl: 20px;  /* hero answer ("Visible tomorrow 06:41") */
  --fs-2xl: 24px; /* Learn drawer titles */
  --lh-tight: 1.25; --lh-body: 1.5;
  --fw-regular: 400; --fw-medium: 550; --fw-bold: 650;
  /* Eyebrow: kept for one level only (section labels), sans, not mono */
  --eyebrow: 600 11px/1.3 var(--font-sans); --eyebrow-tracking: .08em;

  /* Space: 4px base */
  --s-1: 4px; --s-2: 8px; --s-3: 12px; --s-4: 16px; --s-5: 24px; --s-6: 32px; --s-7: 48px;

  /* Radii */
  --r-sm: 6px;    /* buttons, inputs, rows */
  --r-md: 10px;   /* cards, popovers, panels */
  --r-lg: 16px;   /* dialogs, bottom sheet top corners */
  --r-pill: 999px;/* chips, badges, segmented control */

  /* Elevation */
  --e-0: none;                                                    /* in-flow cards: border only */
  --e-1: 0 1px 0 rgb(255 255 255 / .04) inset, 0 4px 12px rgb(0 0 0 / .30);  /* floating over globe */
  --e-2: 0 12px 32px rgb(0 0 0 / .45);                            /* popovers, drawer */
  --e-3: 0 24px 64px rgb(0 0 0 / .55);                            /* dialogs, sheet */
  --blur: saturate(140%) blur(10px);                              /* backdrop for --overlay (with fallback) */

  /* Sizing */
  --control-sm: 28px; --control-md: 36px; --control-touch: 44px;
  --topbar-h: 48px; --column-w: 360px;

  /* Motion */
  --ease: cubic-bezier(.2, .7, .2, 1); --dur-1: 120ms; --dur-2: 220ms;
}
@media (pointer: coarse) { :root { --control-md: 44px; } }
@media (prefers-reduced-motion: reduce) { :root { --dur-1: 0ms; --dur-2: 0ms; } }
```

Check `--sat-*` against the existing PALETTE contract in logic.js and its tests before changing values.

### 4.8 Component inventory to unify

| Component | Variants | Replaces |
|---|---|---|
| `Button` | primary (gold fill), secondary (line), ghost (text), danger-ghost; sizes sm/md; `icon-only` with an SVG icon | `.text-button`, `.primary-button`, `.icon-button`, `.live-button`, `.row-action`, `.aurora-controls button`, `.layer-presets button`, lesson buttons |
| `Segmented` | modes (Sky/Earth/Learn), Local/UTC, story date switch | `.learn-tabs` pills, `.lesson-compare` |
| `Tabs` | one underline style | `.tab` (keep its a11y), Learn chapters |
| `Chip` | status (non-interactive), toggle (aria-pressed), link-chip | `.badge`, `.sky-chip`, `.why-chips li`, `.learn-condition`, `.learn-chip`, `.data-status` pill, `.why-estimate` |
| `ListRow` | selectable, with leading dot/icon, title, meta line, trailing value/chevron | `.tracked-row`, `.catalog-row`, `.pass-row`, `.scene-row`, `.group-option` |
| `Card` | plain, emphasis (accent border; only one per view) | `.why`, `.pass-summary`, `.learn-card`, `.learn-story`, `.lesson-item`, `.sky` |
| `Disclosure` | one summary style with an SVG chevron | `.dossier-section`, `.data-kind`, `.learn-card` summary, `.chart-table`, `.imagery-legend` |
| `Readout` | `dl` key/value, mono values | `.readouts` (keep) |
| `SourcedSentence` | text + ↗ source link + optional "estimate" chip | why-list items in Orbit, Data, Learn, lessons |
| `Notice` | info / warn / error, optional action | `.note.is-warning`, `.scene-error`, `.form-error`, stale messages |
| `Floating` | overlay surface over the globe (`--overlay` + `--e-1`) | headline, credit, sat-label, camera tools, time pill |
| `Popover` / `Drawer` / `Sheet` / `Dialog` | one surface token set (`--bg-2`, `--r-md/lg`, `--e-2/3`) | `.sky-popover`, `.group-popover`, `.layers-panel`, `.dialog`, Learn drawer, mobile sheet |
| `Skeleton` | line, row, card | `.catalog-skeleton` |
| `Icon` | inline SVG sprite in index.html (`<symbol>`s) | Unicode ◎ ⌂ + − ▶ × ↗ and CSS data-URI chevrons |

All of this is vanilla CSS classes plus small `element()` helper functions. For example, a `button(label, {variant, icon})` helper in a new `ui.js` would let modules stop hand-assembling classes.

### 4.9 Microcopy changes

| Now | Proposed |
|---|---|
| Overview / Orbit / Data / Sky | (header summary) · **Passes** · **Orbit** · **Instruments** |
| Data (top bar) | ⋯ → **Data sources & privacy** |
| Tracking / Add satellites | **Your satellites** / **+ Add a satellite** |
| Filter or NORAD ID · "ISS, 25544" | **Search** · "Name or catalog number, e.g. Hubble" |
| Group | **Browse by category** |
| Set location / Set your location / Where are you? | **Set your location** everywhere; dialog title **Where are you?** |
| Window (badge) | **Visible** (with ★ or the accent) |
| (no reason on other rows) | **Too low** · **In Earth's shadow** · **Daylight** |
| Viewing window in 12 h 0 min | **Visible tomorrow at 06:41** · *in 12 h* |
| Wed 30 Dec 06:36 | **Tonight 22:36**, **Tomorrow 06:36**, then weekday |
| Up to 19° in the SW, starting in the SW | **Look southwest. It rises to 19°, about two fists above the horizon** (P2: fist heuristic) |
| Kp 2.3 | **Space weather: quiet** (chip), Kp in the detail |
| Launch in 8 h | **Falcon 9 · in 8 h** |
| Satellite data from CelesTrak, epoch … | (moved) **Orbit data: CelesTrak, updated 7 h ago** in *More* |
| Showing elements saved 984 hours ago while newer ones load. | (quiet) **Updating orbit data…**; if it fails and the data is > 3 days old: **Orbit data is 41 days old, so positions may be off.** [Retry] |
| Class (estimate) LEO / Apogee / Perigee / Eccentricity | **Orbit type: Low Earth orbit (estimate)** / **Highest** / **Lowest** / **Roundness** (Eccentricity on hover) |
| Data source celestrak (fresh) | **CelesTrak · up to date** |
| Lesson, step 1 of 3 · Satellites | **Step 1 of 3** · **Back to satellites** |
| Lesson: What is an orbit? (×3 buttons) | **Learn more:** What is an orbit? · What is a TLE? · Why orbits decay (inline links) |
| Layers | **Earth** (mode) |
| Clouds now / Recent daily Earth / Plain | keep, as the first cards: **Clouds now** · **Daily Earth** · **Plain globe** |
| What satellites measure (layer group) | **One instrument's view** |
| ◎ / ⌂ | SVG icons + labels on hover: **Follow** / **Frame satellite** |
| Local time (toggle) | Time pill menu: **Show times in: Local · UTC** |

### 4.10 Prioritised backlog

**P0: must do in the overhaul** (high impact, feasible in vanilla JS/CSS)

1. **Tokens and base type**: add the §4.7 tokens, set the base to 14 px, replace the 22 inline rgba values and hardcoded hexes, define the missing `--text`, delete the stale comment at styles.css:113. *(CSS only; low risk)*
2. **Two-region layout**: remove the permanent inspector column. The left column hosts Sky home → satellite detail (drill-down), Earth and the lesson card. The globe gains ~320 px. *(index.html grid, `renderReadingColumn`)*
3. **Sky home view**: location line, sky-conditions line (merging the chips' meaning), and tracked satellites with their next visible pass inline. The headline card becomes this view's hero and is clickable.
4. **Passes redesign**: group by night; show visible passes first and prominently; collapse non-visible passes with a reason (too low / in shadow / daylight; the server's `visible` list and the plan already distinguish these); relative day labels; start/end labels on the sky plot.
5. **Satellite header with "what it is"**: move the Data tab's first sourced sentence into the header. Rename the tabs to Passes · Orbit · Instruments. Move position readouts, Who runs it and Radio into a *More* disclosure.
6. **Location sheet**: *Use my current location* as the filled primary action, then *Click on the globe*, with coordinates behind a disclosure and privacy text shortened to one line plus *More*. Turn the globe to the observer after saving.
7. **Calm status**: drop the top-bar status sentence. Stale-while-revalidate shows a quiet "Updating…". Show a warning only for data > 3 days old that isn't refreshing, and fix the stale/fresh mismatch between Overview, top bar and Orbit [02 vs 03].
8. **Unified Search**: one field that filters loaded groups instantly and offers *Search everywhere* in-line (still on demand, to respect CelesTrak limits). Categories appear as a facet with friendly names on top. Fix the placeholder contrast.
9. **Earth mode**: preset cards at the top (Clouds now, Daily Earth, Plain, Night lights, Heat, Sea temperature, Aurora) with the full form under *Customise layers*. The credit no longer squeezes the panel.
10. **Component pass**: one Button, Chip, ListRow, Card, Disclosure and Icon sprite (§4.8), replacing the Unicode glyphs. Minimum targets: 32 px desktop, 44 px on `pointer: coarse`.
11. **Mobile shell**: no horizontal top-bar scroll; a bottom tab bar (Sky/Earth/Learn); a bottom sheet with snap points; the stacked layout only below 700 px; a 2-region layout for tablets.
12. **Rename the "Data" collision**: ⋯ → *Data sources & privacy*, and a tab named *Instruments*.

**P1: should do**

1. A Learn reading drawer (wide) with *Start here* first; Lessons before Kinds of data; charts sized for ≥ 560 px.
2. Lesson card: Back/Next pinned at the bottom, and a progress bar. The Orbit tab content a lesson refers to opens inside the lesson card or highlights on the globe, not in a far column.
3. Collapsible timeline (time pill) that auto-expands for playback and lessons.
4. A plain-language space-weather line: "Aurora unlikely at your latitude tonight", from Kp and observer latitude (aurora.js already models the oval), linking to the Earth → Aurora preset.
5. Offline place-name lookup for location, bundled by the Go server.
6. Globe annotations for the Orbit explanation: highlight the inclination latitude band and the equator crossing when the Orbit tab is open.
7. An edited "Who runs it": friendly labels, hiding Wikidata noise ("physical location", "Also matched").
8. A text alternative for the sky plot ("Rises in the WSW at 06:36, highest 19° in the SW at 06:41, sets SSE at 06:46"), and announce the headline only on state changes.
9. A ⋯ menu: Local/UTC, Data sources & privacy, Keyboard shortcuts (`/` search, `[ ]` modes, `space` play, `L` live).

**P2: nice to have**

1. A "Notify me before the pass" (Notification API, local only) and an `.ics` download for a pass.
2. A fist/hand-span elevation helper and a compass-facing AR-lite card for "where to look".
3. Untracked satellites shown as faint dots on the globe, with hover-to-identify (T2 from the globe).
4. Thumbnails for Earth preset cards (bundled tiny JPEGs generated at build time).
5. A first-run 3-step coach mark (Location → Next pass → Earth/Learn), dismissible and stored in localStorage.
6. Light "daylight" theme for outreach and projection use (the tokens make this cheap).

### 4.11 Constraints and risks for implementation

- **Tests that touch main.js extract functions by name with a regex** (`^(?:async )?function NAME\(`, main.test.js:9-17): `renderLabel`, `renderHeadline`, `playTimeline`, `addSatellite`, `showSatellite`, `loadTrack`, `select`, `setCatalogStatus`, `loadGroup`, `searchAllGroups`, `renderReadingColumn`, `setLearnOpen`, `revealLesson`, `startLesson`, `lessonChanged`, `wireLearn` and `wireLayersPanel`. Keep these as top-level `function` declarations with the same names and injected dependencies, or update the tests in the same change.
- **A CSS test** (main.test.js:437-441) requires the literal rule `.headline-sub:not(.plan-warning) { display: none; }` and forbids hiding `.headline-sub` entirely. The safety caveat (`plan-warning`) must stay visible wherever the hero answer moves. Carry the class names over or update the test.
- Module tests (layers, learn, lesson, skybar, dossier, datatab, grouppicker) exercise rendering through injected `element`. A shared `ui.js` helper layer should keep the injection pattern.
- The CSP forbids external assets: the icon sprite, fonts (keep system fonts; Inter only if bundled) and thumbnails must be embedded. `backdrop-filter` needs an opaque fallback for SwiftShader and low-end GPUs.
- `dist/` must be rebuilt and committed (`npm run build` in internal/webui).
- Privacy behaviours must survive the move: Who runs it, Radio and Scene locations stay **request-on-open**. Cloud cover stays **on demand**. Search everywhere stays **on demand**.
- Suggested order: tokens/components (P0-1, P0-10), then layout shell and mobile (P0-2, P0-11), then Sky home, Passes and header (P0-3–5), then location, status and search (P0-6–8), then Earth mode (P0-9). Each step keeps the app working and the tests green.
