# Presenter mode (presentation-mode)

Classroom presentation mode for lessons. Educators are a co-primary segment, so lessons get a one-click presenter view with larger type, reduced chrome, clicker-key navigation, and shareable deep links.

## Branch / head

- Branch: `feat/presentation-mode`
- Base: `1555fd4` (main)
- Head SHA: see `git rev-parse HEAD`

## Files changed

| File | Change |
|---|---|
| `internal/webui/src/lesson.js` | Presenter state, toggle button, `presenting` indicator banner, `step(delta)`, `presentStepDelta`, `present=1` in `lessonFromUrl`/`withLesson`, deep-link entry via `start(id, step, present)` |
| `internal/webui/src/main.js` | `syncUrl` carries the present flag; `startLesson` accepts `present`; `handleShortcut` routes clicker keys to the lesson and suspends other shortcuts while presenting; `onPresentChange` toggles the `.app.is-presenting` class |
| `internal/webui/src/styles.css` | `.app.is-presenting` layout (hide topbar/modes/resizer), larger lesson type, `Presenting` banner, reduced-motion guard, phone layout |
| `internal/webui/src/lesson.test.js` | URL round-trip of present flag, `presentStepDelta`, presenter toggle/stepping/deep-link tests |
| `internal/webui/src/main.test.js` | Presenter shortcut routing test |
| `internal/webui/dist/**` | Rebuilt with `npm run build` |
| `docs/web-app.md` | Presenter-mode section + deep-link format in Share bullet |

## What changed and why

1. **Presenter toggle.** A `Present` / `Exit presentation` button sits in the lesson's top row next to `Close`. It is a real `<button>` with `aria-pressed`, so it is keyboard reachable and announced. Entering presenter mode shows a gold `Presenting` banner and hides the topbar (search, menu, location) and the mode/tab bar, leaving only the globe and a larger lesson card.
2. **Clicker/keyboard navigation.** `presentStepDelta` maps PageDown/ArrowRight/Space → forward and PageUp/ArrowLeft → back; `handleShortcut` routes those keys to `lessonPlayer.step(delta)` while presenting and suspends `/`, `[`, `]`, Space (timeline) and `L`. Escape still closes the lesson (and thus presenter mode). No handlers were duplicated — the existing global `handleShortcut` is extended.
3. **Deep links.** `?lesson=<id>&step=<n>&present=1` opens directly into presenter mode at the right step. `lessonFromUrl`/`withLesson` round-trip the flag, and `syncUrl` writes it back so the address always reflects the current mode.
4. **Focus / a11y / reduced motion.** Hiding chrome never moves focus (the toggle keeps focus, or the step heading is restored on a deep link). The toggle carries `aria-pressed`. The presenter transition adds no new animation and includes a `prefers-reduced-motion` override.

## Test results

- `cd internal/webui && npm test`: **319 pass, 0 fail**
- `mise x go@1.25.14 -- go test ./...`: **all packages ok (32 ok, 0 fail)**
- `npm run build`: succeeded, `dist/` rebuilt.
- Raw output: `reports/presentation-mode/npm-test.log`, `reports/presentation-mode/go-test.log`.

## Media

Captured with Playwright (Chromium headless + SwiftShader WebGL) against `khonsu web --no-open --addr 127.0.0.1:8104` built from this branch, lesson `light-and-heat`.

| File | Description |
|---|---|
| `reports/presentation-mode/before.png` | 1440×900, lesson step 1 in normal mode |
| `reports/presentation-mode/after.png` | 1440×900, same step in presenter mode (topbar/modes hidden, larger type, `Presenting` banner) |
| `reports/presentation-mode/presenter.webm` | Screen recording: stepping 3 steps in presenter mode via PageDown (~12 s); also at `/tmp/khonsu-media/presentation-mode/presenter.webm` |
| `reports/presentation-mode/presenter.gif` | Same, converted (960 px wide, 12 fps, ~1.7 MB) |
| `reports/presentation-mode/before.gif` | Normal-mode stepping (Next button) converted to gif (~2.2 MB) |

Also stored in shared tmp: `/tmp/khonsu-media/presentation-mode/{presenter.webm,before.webm,before.png,after.png,presenter.gif,before.gif}`.

## Deviations

- `before.gif` was produced from a normal-mode stepping recording (Next button) rather than a `before.png` sequence — feasible and under 4 MB, reported here.
- The `Presenting` banner text is a concise `Presenting`; the key list is documented in `docs/web-app.md` rather than duplicated in the banner.

## Noticed but not fixed

- `npm test` requires `node_modules` to be installed (`npm install`) in a fresh worktree; the check-out does not carry it. `globe.test.js` fails with `ERR_MODULE_NOT_FOUND: three` until dependencies are installed. Pre-existing, unrelated to this change.
- The presenter `Presenting` banner and toggle are built in JS (`lesson.js`), so the keyboard-shortcuts dialog in `index.html` does not list the presenter keys. Left as-is to keep scope tight; documented in `docs/web-app.md`.
