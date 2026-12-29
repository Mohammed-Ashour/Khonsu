# Web app

`khonsu web` starts a local server and opens the app in your browser. The app is embedded in the binary, so installs need no Node and no checkout.

```bash
khonsu web                                  # Live data
khonsu web --no-open --addr 127.0.0.1:9000  # Choose the address yourself
khonsu web --file satellites.tle            # Local elements, no provider requests
```

| Flag | Default | Meaning |
|---|---|---|
| `--addr` | `127.0.0.1:8080` | Bind address. Port 0 picks a free port. |
| `--no-open` | off | Print the URL without opening a browser. |
| `--file` | none | Serve satellites from a TLE or GP JSON file as one group. |
| `--cache-dir`, `--cache-ttl` | Shared cache, 12h | The same catalog cache as the CLI and TUI. |

## Using it

The app has one reading column beside the globe and three modes, **Sky**, **Earth** and **Learn**, switched above the column (or from the tab bar at the bottom on a phone). The top bar holds search, your location and a menu (⋯) with the time zone, colours (*Red night mode*), *Data sources & privacy* and *Keyboard shortcuts*.

- **Your sky:** Sky is the home. *Your sky tonight* leads with the next time worth looking up for the selected satellite, in words: "Visible tomorrow morning at 06:41", then how long until then, which way to look and how high it climbs, drawn as a small compass, and, where Khonsu has an estimate, how bright it should look in one word (*Very bright · estimate*). Select it to open that satellite's passes. Under the answer, *Add to calendar* and *Remind me 10 min before* help you catch it (see **Plan a sighting**). Below it, each of your satellites shows its own next visible pass. A line under the location sums up the conditions: space weather in a word, the next launch, and, once your location is set, whether the aurora is possible from there (a rough estimate from NOAA's Kp index, not a forecast). Select space weather or the launch for the numbers behind them.
- **Locate:** *Set your location* opens *Where are you?*. Type in *City or town* to find a place by name: matches appear as you type, accents don't matter ("zurich" finds Zürich), and the arrow keys and Enter choose one. The list is built into Khonsu (about 16,000 towns and cities with at least 35,000 people, from GeoNames), loaded from your Khonsu server the first time you use the field, and searched in the browser, so nothing you type is sent anywhere. For a smaller place, choose the nearest larger town or use another option. Choosing a place saves it at sea level and shows its name in the top bar. *Use my current location* asks the browser and saves straight away. *Pick on the globe* lets you click your place, then save. Coordinates and altitude are under *Enter coordinates*. After saving, the globe turns to face you. If this browser has no saved location, the app starts from the one saved by `khonsu setup` or the TUI, shown as *From Luxembourg (from khonsu setup)* (with the place name when one was saved, otherwise the coordinates). It is not stored in the browser, so saving a location here replaces it, and a browser with a saved location never asks for it.
- **Find and add satellites:** type in the search field. It filters the chosen category as you type, and a catalog (NORAD) number works too, though rows only show names. *Browse by category* picks one of CelesTrak's groups, and its search box finds a category by any word ("weath" finds Weather). A category's list is kept for the session. Searching every category can make up to 44 provider requests on a cold cache, so it only runs when you press *Search all categories*, or press Enter when the chosen category has no match. You can follow up to eight satellites.
- **A satellite:** select one in your list or on the globe. Its header says what it is, in a sourced sentence when Khonsu describes it, and where it is now in words (height, sunlight, above or below your horizon). The buttons beside the name follow it, frame it or remove it. Three tabs follow:
  - *Passes* covers the next 48 hours, grouped by night. A visible pass of a satellite with a [brightness estimate](visibility.md#brightness-estimate) (the ISS, the Chinese space station, Hubble and Envisat) shows one word for it, such as *very bright*, and its sky plot adds the estimated magnitude, marked *estimate*, with *About this estimate*. Other satellites show *Brightness unknown*. Visible passes come first; the others are folded away with the reason they can't be seen: too low, in Earth's shadow, or in daylight. Visible means the satellite is sunlit, your sky is dark and it is at least 10° high; brightness, weather and obstructions may still prevent a sighting. Old or saved elements add a warning above the list. Select a pass for its sky plot, which labels where it starts and ends, marks the visible stretch in white and describes the path in words. *Show on the globe* jumps to its peak, and *Check clouds near me* adds the forecast cloud cover to each pass.
  - *Orbit* explains in plain words why it flies where it does: how high, how often it circles, how far north and south it reaches, and named patterns such as sun-synchronous or Molniya, with the local time it crosses the equator and how often its ground track repeats. All of this comes from the elements already loaded, so it makes no extra requests. Every sentence links to a public source, and sentences tagged *estimate* match a pattern within the tolerances in [orbit estimates](orbit-estimates.md#why-its-up-there). Lessons about this kind of orbit are offered below. The figures underneath use plain names with the technical term beside them, and say where the orbit data came from and how old it is. The same text appears in `khonsu report`.
  - *Instruments* lists what the satellite measures: its instruments, the kinds of data they collect and what that data is used for, each sentence with its source. Kinds that have a view offer *Show on the globe*. The descriptions are written by hand and built into Khonsu, so opening the tab sends nothing to any provider. [What satellites measure](what-satellites-measure.md) lists them. For Sentinel-2 and Landsat, *Scene locations* lists recent scenes from Earth Search; choose one to mark its centre on the globe.
  - *More about this satellite* holds the live position readouts and two sections that load only when you open them. *Who runs it* shows Wikidata's name, operator, country and launch details, the GCAT catalog record and the Space-Track record if you have an account. *Radio* lists the active transmitters in SatNOGS DB.
- **Plan a sighting:** the hero and the sky plot of every visible pass offer two actions. *Add to calendar* downloads a calendar file (`.ics`) for the viewing window: the title says which way to look ("ISS visible · look SW"), the notes say when it appears, peaks and fades, with the reminder that brightness, weather and obstructions may prevent a sighting, and the event has an alert 10 minutes before. The notes also give the [brightness estimate](visibility.md#brightness-estimate), or say it is unknown. The file is made in the browser and holds no location. Adding the same window again updates the event rather than duplicating it, and so does adding it from `khonsu tonight --format ics`, because both use the same event ID. *Remind me 10 min before* asks for notification permission the first time you press it and alerts you 10 minutes before the window opens. Reminders only work while the Khonsu tab is open; they are kept in this browser, so a reload restores them, and past ones are dropped. If notifications are blocked or unsupported, the alert appears in the page instead. A set reminder shows *Reminder set · Cancel*, and its pass shows a bell.
- **Night mode:** *Red night mode*, in the menu, turns the whole app deep red on black, with no blue or white light, and dims and reddens the globe and its pictures, so your eyes stay used to the dark. Turn your screen brightness down as well. The choice is remembered. After dusk at your location, *Your sky tonight* offers it once: *It's dark out. Switch to night mode?*
- **Earth:** choose what the globe shows. *Plain globe*, *Clouds now* (a recent true-colour picture with GOES East, GOES West and Himawari infrared clouds over it) and *Daily Earth* come first, then *Aurora*, an estimated oval from NOAA's Kp index that sits on top of any picture. *One instrument's view* offers a single kind of data instead of the clouds: GOES East's visible or infrared band, NOAA-20's shortwave infrared false colour or night lights, land surface temperature from Terra, or sea surface temperature. *Customise layers* holds the full form: one base picture, any of the cloud layers stacked over it in order, a view, and the aurora with a slider that tries another Kp value without saving it (*Back to now* returns to the live reading). Daily pictures use yesterday's, or an earlier day if that one isn't ready. The bottom left of the globe credits each picture with its product date and download age, and quantitative views have an expandable NASA GIBS scale. The scales are bundled locally, and the globe does not alter their colours with sunlight. Your choices are saved in this browser.
- **Status:** the top bar stays quiet. While newer elements load in the background it says *Updating orbit data…*, and the tracks, passes and orbit figures refresh once they arrive. It turns orange only if the data is more than three days old and could not be updated.
- **Time:** the time pill on the globe shows *Live* and the current time. Open it for play, speed (60× plays a minute each second) and a slider covering about 25 hours, starting an hour ago. Playing opens it. Choose local time or UTC from the menu.
- **Learn:** opens in the column, which widens on desktop. It has four chapters. *Kinds of data* pairs each kind with an example of the output and a diagram of how the instrument captures it, then explains whether it works at night and through cloud, what it is used for today, and which satellites collect it. Ten kinds can load a dated NASA GIBS image when expanded, with its instrument, interpretation and scale. Laser profiles and imaging spectra are explicitly illustrative, not retrieved measurements; the local illustration stays available offline or when an image fails. A spectrum chart compares instrument bands. *Sharp or often* compares the finest stated spatial resolution with observation cadence. *Stories* are seven real events: each step picks the satellite, places a picture from that day over the area and flies the camera there. A see-through picture gets a same-day true-colour picture under it, and two dates can be switched. Some steps draw a long record, such as NSIDC's monthly Arctic sea ice extent or NOAA's sea level anomaly, downloaded when you open that step. *Lessons* are ten guided tours. Seven follow a live satellite to explain an orbit: the ISS, GOES-19, Landsat 9, a GPS satellite and Molniya 1-29, then TLEs and orbital decay on the ISS. Their steps can open the Orbit tab and play the timeline. Three more compare views of the data. Steps may ask you to predict before showing the answer. The address holds the lesson or story and its step, so a link reopens the same step. Pictures need live data and WebGL.
- **Lesson layout:** a running lesson or story takes the column, leaving the globe, its labels, picture credits and camera tools in view. The step count, *Back to satellites* and *Close* sit at the top with a progress bar; *Back* and *Next* stay pinned at the bottom. Switching to Sky, Earth or Learn keeps the lesson, and *Resume lesson* returns to the same step and answer. Escape closes an open menu, search or popover first, then Earth or Learn, then the lesson, then a satellite's details; it does not interfere with native dialogs or location picking. The step heading receives focus on navigation, and only the step count and title are announced. Closing a playing lesson restores the prior timeline settings.
- **Panels and phones:** drag the edge of the column to resize it, or focus the edge and use the arrow keys (Shift for bigger steps). Double-click resets it. The width is saved in this browser, and the globe always keeps at least 360 px. Tablets keep the column beside the globe. On a phone the globe sits above the column, which you can expand with its handle, and the modes move to a tab bar at the bottom.
- **Keyboard:** `/` focuses search, `[` and `]` switch between Sky, Earth and Learn, Space plays or pauses the timeline, and `L` returns to live time. They do nothing while you type in a field, while a dialog is open, or with Ctrl, Alt or Cmd held. *Keyboard shortcuts* in the menu lists them.
- **Share:** the URL holds your satellites and the selection, so you can bookmark or send it. It never holds your location.

## Privacy and security

- Your location stays in this browser's storage. It goes only to your Khonsu server, to calculate passes, and is never placed in the URL.
- `/api/v1/settings` offers the location saved by `khonsu setup` or the TUI as a default, so the CLI, TUI and web app can share one place. It answers with that location only when the server listens on a loopback address such as `127.0.0.1`. Bound to any other address, including `0.0.0.0` in a container, it returns `observer: null`, because anyone who can reach the server could read it. The response is marked `no-store`, and the same-site and loopback-host checks below apply to it. A location saved in the browser takes priority: the web app asks for this route only on a first load with no saved location, and ignores any failure.
- The place search runs in the browser over a list that ships with Khonsu (GeoNames, CC BY 4.0). The list is fetched from your Khonsu server only when you first use the field, and nothing you type leaves the browser. The name of a chosen place is kept in this browser with the location.
- Calendar files are made in the browser and downloaded directly. They hold the satellite, the times and the directions, never your location. Reminders are kept in this browser (`khonsu.reminders`) with the satellite, its name, the start time and a direction word, and use the browser's own notifications; nothing is sent to a push service.
- The app loads nothing from other sites, and a Content Security Policy enforces this. Its typeface and icons are bundled. *Current position on a map* is a link you choose to follow.
- *Data sources & privacy*, in the menu, lists each source and credits it. Space weather and launch times are requested when the app opens, and send nothing about you or your satellites. Opening *Who runs it* or *Radio* sends the selected satellite's NORAD ID to Wikidata and SatNOGS, and to Space-Track if you've connected an account. GCAT is downloaded as one whole table and searched on your computer, so it never learns which satellite you chose. Opening *Scene locations* sends the satellite's platform name, such as `sentinel-2a`, to Earth Search, and only for Sentinel-2 and Landsat satellites. Cloud cover is the only feature that sends your location. It runs only when you ask, and sends coordinates rounded to about 10 km to Open-Meteo. Serving a local file with `--file` turns all of these requests off.
- The server only accepts GET and HEAD, refuses API calls from other websites, and on loopback answers only to loopback host names, which blocks DNS rebinding.
- The server listens on loopback by default and has no authentication. Binding it elsewhere prints a warning: anyone who can reach it can use it and trigger provider requests. Use a reverse proxy with authentication and rate limits if you need that. [Docker](#docker) covers the container image.

## Limits

- Positions between one-minute samples are interpolated. The app does not run SGP4 in the browser.
- The globe is a sphere. Day and night use the Sun's direction, without twilight or atmosphere modelling.
- Visibility has the [same criteria and limits](visibility.md) as `khonsu tonight`, including no weather. Brightness is the same [estimate](visibility.md#brightness-estimate), known only for a few objects. Cloud cover is shown beside each pass, but it does not change which passes count as visible.
- The browser needs WebGL for the globe. Without it, the details and passes still work.
- CelesTrak [limits repeat downloads](https://celestrak.org/usage-policy.php), and its responses can take a few seconds. Only the first request for data waits for it. A loaded group also provides all of its satellites, expired data is shown at once while newer data loads in the background, and failed requests back off. Searching uses the same saved data. Large groups such as Starlink take longer the first time.

## API

The server also exposes these JSON routes. The `/api/v1` routes other than search take `norad_id`. `lat`, `lon` and `alt` (km) describe an observer, and times are RFC3339. Versioned routes use the [v1 envelope](extensions.md), and failures return an `error` record with a 4xx or 5xx status. Times more than five years from the element epoch are rejected, and calculations stop after 30 seconds. Observer altitude can be at most 100 km. Search returns up to 500 results, and sets `truncated` when there are more.

| Route | Parameters | Returns |
|---|---|---|
| `/api/v1/position` | `time` | Position |
| `/api/v1/report` | `time` | Position, orbit estimates and the orbit explanation |
| `/api/v1/passes` | observer (required), `start`, `duration` (default 24h, 1m to 168h), `step` (default 1m, 1s to 1h, up to 250,000 samples per request), `min_elevation` (default 0: the elevation mask passes rise and set at, see [visibility](visibility.md#passes-above-an-elevation-mask)), `format` (`json` or `ics`) | Passes, with a `brightness` estimate where known, or an iCalendar file with `format=ics` |
| `/api/v1/tonight` | observer (required), `time`, `min_elevation` (default 10), `max_sun_elevation` (default -6), `format` (`json` or `ics`) | Viewing windows in the next dark period, each with a `brightness` estimate where known ([how](visibility.md#brightness-estimate)), or an iCalendar file with `format=ics` |
| `/api/v1/track` | `start`, `duration` (default 24h, 1m to 168h), `step` (default 1m, 1s to 1h), optional observer | Sampled path, up to 20,000 samples |
| `/api/v1/look` | observer (required), `start` and `end` (both required in practice), `samples` (default 60, 2 to 512) | Sky path |
| `/api/v1/settings` | | Plain JSON: `observer` (`lat`, `lon`, `alt` in km, optional `name`) saved by `khonsu setup` or the TUI, or `null`; `utc` when a time-zone choice is saved. The observer is only returned when the server listens on a loopback address. See [privacy](#privacy-and-security) |
| `/api/v1/search` | `q` | Plain JSON: `satellites`, `groups_covered`, `groups_total`, `truncated`, `warnings` |
| `/api/v1/sources` | | Plain JSON: `categories` of data sources, `imagery_layers`, `imaging_satellites` (the NORAD IDs that have scenes) and `live_data` |
| `/api/v1/space-weather` | | Feed: NOAA SWPC Kp, F10.7, storm scales and recent alerts |
| `/api/v1/launches` | | Feed: upcoming launches from Launch Library 2 |
| `/api/v1/satellite-data` | `norad_id` | Plain JSON: `described`, and a `profile` with the satellite's instruments, the kinds of data they collect, and sourced statements. Made from Khonsu's own notes, with no provider request |
| `/api/v1/lessons` | | Plain JSON: `lessons` and stories, each with its steps, sourced sentences, pictures, charts and questions |
| `/api/v1/learn` | | Plain JSON: `kinds` (with conditions, uses and the satellites that collect them), `instruments` (with selected bands, spatial resolution and observation intervals), `lessons`, `stories`, `regions` and their sources |
| `/api/v1/sea-ice` | `hemisphere` (north or south), `month` (1–12) | Feed: NSIDC Sea Ice Index extent for that month each year since 1979 |
| `/api/v1/sea-level` | | Feed: NOAA LSA global mean sea level from satellite altimeters, with NOAA's stated trend |
| `/api/v1/satellite-details` | `norad_id` | Feed: Wikidata items for the catalog number |
| `/api/v1/catalog-record` | `norad_id` | Feed: GCAT entry, or null |
| `/api/v1/space-track` | `norad_id` | Feed: Space-Track record, with an account |
| `/api/v1/transmitters` | `norad_id` | Feed: SatNOGS DB transmitters |
| `/api/v1/recent-scenes` | `norad_id` | Feed: newest Sentinel-2 or Landsat scenes from Earth Search |
| `/api/v1/space-weather-history` | | Feed: a year of daily Kp and F10.7 from CelesTrak |
| `/api/v1/space-events` | | Feed: recent NASA DONKI events (research grade) |
| `/api/v1/cloud-cover` | `lat`, `lon` | Feed: 48 hours of Open-Meteo cloud cover |
| `/api/v1/imagery-legend` | `layer` | Bundled NASA GIBS legend PNG for an allowlisted quantitative layer; available without live data |
| `/api/v1/imagery` | `layer`, optional `date` (a past day, for daily and story layers) and `bbox` (minLat,minLon,maxLat,maxLon, story layers only) | Image from NASA GIBS: worldwide, or a sharper picture of one area. Layers, including story layers, are listed by `/api/v1/sources`; a past day's picture is kept for 30 days |
| `/api/satellite-groups`, `/api/satellites?group=` | | Plain JSON lists |

Images return `X-Khonsu-Fetched-At` and `X-Khonsu-Stale`; daily images also return `X-Khonsu-Picture-Date` for the exact product day. Daily fallback tries three recent days, then can show a validated saved image from the past 30 days with its original date. An older undated cache file is not treated as dated evidence.

With `format=ics`, passes and tonight return `text/calendar; charset=utf-8` as a download named like `khonsu-25544-tonight-20261024.ics`. The calendar is the same as the CLI's `--format ics` (see [calendar files](extensions.md#calendar-files)). Invalid requests still return a JSON error.

Feed routes return `source` (with its credit), `fetched_at`, `stale`, `warning` and `data`. Khonsu caches each response under `sources/` in the cache directory, makes one request at a time to each provider and pauses a provider after a failure, showing saved data until it recovers.

## Docker

The repository's `Dockerfile` builds a static binary into a distroless image (about 20 MB) that runs as a non-root user and starts `khonsu web --no-open --addr 0.0.0.0:8080`. No image is published yet, so build it from a checkout:

```bash
docker build -t khonsu --build-arg VERSION=$(git describe --tags) .
docker run --rm -p 127.0.0.1:8080:8080 -v khonsu-cache:/cache khonsu
```

Keep `/cache` on a volume: it holds the element and provider caches, so a restart doesn't download everything again. Pass `-e KHONSU_SPACE_TRACK_USER=… -e KHONSU_SPACE_TRACK_PASSWORD=…` for a Space-Track account.

Inside the container the server has to bind `0.0.0.0`, so it prints the usual warning that it may be reachable from other machines, and it skips the loopback host check. `/api/v1/settings` returns no saved location for the same reason. Publishing the port on `127.0.0.1`, as above, keeps it on your machine. To reach it from elsewhere, put it behind a reverse proxy that adds authentication and rate limits: the server has neither, and every visitor can trigger provider requests.

## Space-Track account

Space-Track needs your own free account. Run `khonsu setup` (or `make setup` from a checkout), then restart `khonsu web`. The wizard checks the login with Space-Track and saves it to `accounts.yaml` in Khonsu's config directory. That file is not encrypted, and only your user can read it.

To avoid saving a password, set `KHONSU_SPACE_TRACK_USER` and `KHONSU_SPACE_TRACK_PASSWORD` instead. They take priority over a saved account. Khonsu uses these details only to log in to Space-Track.

## Changing the app

The source is in `internal/webui/src`, using plain JavaScript modules and Three.js. [Its README](../internal/webui/README.md) covers building it.
