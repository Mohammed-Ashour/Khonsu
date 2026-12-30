# Khonsu: user segments, competitive landscape and roadmap

*Product strategy review, 29 December 2026. Based on README.md, docs/web-app.md, docs/extensions.md, ARCHITECTURE.md, the open issues (#40–#74, especially the direction issue #60) and web research. Competitor claims are cited inline. Khonsu facts come from the repo.*

---

## 0. Summary

Khonsu already does something none of its competitors do. It **explains the real satellite in front of you**: why its orbit is the way it is, what it measures and what that data has shown, with a source for every sentence, plus a useful "when to look up" planner. Heavens-Above, N2YO, Spot the Station and the mobile apps give **numbers and alerts**. Worldview and Copernicus Browser give **imagery without the satellites**. KeepTrack and satellitemap.space give **3D catalogs without explanation**. Khonsu is the one place where "that dot overhead" connects to "what it sees" and "why it flies there".

Three things stop people from getting that value today:

1. **Trying it means installing a Go binary.** The two segments who would value the teaching most, curious sky-watchers and classrooms, are the least likely to run `go install` or download a release. A no-install way in (#40) matters more than any new feature.
2. **The "look up" loop doesn't close.** Khonsu tells you about a viewing window, but it can't remind you (no alerts in the web app, `khonsu watch` #41 not built). Adding to a calendar needs a CLI pipe. It also can't say whether the pass will be **bright** (the README says brightness isn't considered). Every serious competitor has alerts, and Heavens-Above and the paid apps have magnitudes. Without these there is no reason to come back.
3. **Trust and polish debt.** Open correctness issues (#16 radians shown as degrees, #17 UTC, #20 exit codes, #23 clipped passes, #27 speed labels), a stale GitHub description ("Track satellites and predict passes from your terminal…") and no Homebrew or Scoop package (#48). This hurts a project whose pitch is "honest and sourced".

**Recommended focus:** stop widening for now. Close the look-up loop (calendar, alerts, brightness, Starlink trains), give people a no-install way to try it, and make Learn something a teacher can hand to a class. Ham radio and EO analysis should be served by **thin bridges** (a Doppler table, deep links to Worldview and Copernicus Browser, extensions), not by rebuilding Gpredict or Worldview.

**Positioning:** *"Khonsu tells you when to look up, what you're seeing, and why it's up there, with a source for every sentence. Free, open, and it runs on your own computer with no account."*

**North-star metric:** **planned sightings per week**: viewing windows that a user saves to a calendar, sets an alert for or shares. Section 5 covers how to count this without tracking anyone.

---

## 1. User segments

Ordered by fit with Khonsu's stated direction (#60, "a web-first satellite explorer that teaches").

### S1. Curious sky-watchers ("I want to see the ISS / what was that train of lights?"). Primary.

- **Jobs to be done:** Tell me *when* to step outside and *where* to look. Tell me whether it'll be worth it (bright, clear sky). Tell me afterwards what I saw. Share it with family or kids.
- **What they use today:** NASA Spot the Station (free, push alerts, AR view, SMS and email from the website) ([Google Play](https://play.google.com/store/apps/details?id=gov.nasa.hq.SpotTheStation&hl=en_US), [NASA](https://www.nasa.gov/spot-the-station/)). ISS Detector (alerts that warn when it's too cloudy; Starlink is paid) ([App Store](https://apps.apple.com/us/app/iss-detector/id1198597805), [KeepTrack review](https://keeptrack.space/top-10/10-free-satellite-tracking-tools)). Sputnik! (free Starlink trains, countdown audio cues) ([App Store](https://apps.apple.com/us/app/sputnik/id393001070)). findstarlink.com. Heavens-Above.
- **Pain points:** Apps are ISS-only or paywall Starlink. Ads. Predictions are bare numbers with no idea what the object is. "Visible" passes that turn out faint. Sightings missed because nobody reminded them. Confusion over whether it was Starlink, a plane or the ISS ([StartGaze](https://www.startgaze.com/posts/2026-10-05-identify-moving-lights-night-sky/)).
- **What would make them adopt and come back:** a phone-friendly page they can open with no install. One clear "Tonight" answer with a brightness word ("bright / easy / faint"). One-tap calendar or alert. Starlink trains for free. A "what did I just see?" reverse lookup. They return when the alert fires.
- **Khonsu today:** strong countdown, sky plot, cloud forecast and plain-language explanation. Missing: no-install access, alerts, brightness, Starlink trains, "what was that?".

### S2. Amateur astronomers and astrophotographers. Secondary.

- **Jobs to be done:** Plan ISS or Tiangong shots, including transits across the Sun or Moon. Know which satellites will streak through a long exposure. Plan around clouds and moonlight. Identify trails in images afterwards.
- **What they use today:** Heavens-Above (magnitude per pass, star charts, Starlink by launch, a brightness limit filter) ([PassesHelp](http://www.heavens-above.com/PassesHelp.aspx), [InForum](https://www.inforum.com/step-by-step-how-to-see-starlink-satellites)). Stellarium with its Satellites plugin (standard magnitudes, an extinction-aware apparent magnitude, a Starlink special case) ([Stellarium docs](https://stellarium.org/doc/0.19/group__satellites.html), [source](https://github.com/Stellarium/stellarium/blob/master/plugins/Satellites/src/Satellites.cpp)). transit-finder.com (Sun and Moon transits, "3 clicks", centre line and travel distance) ([transit-finder.com](https://transit-finder.com/), [PetaPixel](https://petapixel.com/2016/01/26/iss-transit-finder-helps-you-shoot-photos-of-the-iss-against-the-sun-and-moon/)). Clear-sky forecast apps.
- **Pain points:** Planning tools are scattered across sites. Magnitudes are rough ([Heavens-Above](http://www.heavens-above.com/PassesHelp.aspx)). Transit paths shift from day to day.
- **What would make them adopt:** magnitude, the Moon's phase and brightness on the pass card, an exact seconds-level timeline and transit prediction. This is a deep niche already served by strong free tools. Khonsu should do **brightness and Moon context** (which S1 also needs) and leave transits and plate-solving to others or to extensions.

### S3. Amateur radio and SatNOGS operators. Tertiary.

- **Jobs to be done:** Plan passes for FM and linear birds, with AOS/LOS, maximum elevation and Doppler. Steer rotators and tune rigs. Schedule SatNOGS observations.
- **What they use today:** Gpredict (Doppler and rotator control through Hamlib rigctld and rotctld) ([Debian](https://packages.debian.org/sid/gpredict), [LY4A guide](https://ly4a.com/2026/10/17/gpredict-satellite-tracking-doppler-rotator-guide/)). Look4Sat (offline on Android, GPL, transceiver info, a Doppler calculator, radio control) ([GitHub](https://github.com/rt-bishop/Look4Sat), [F-Droid](https://f-droid.org/packages/com.rtbishop.look4sat/)). Orbitron (Windows, unmaintained since 2005–2007, Doppler, rotator, 35 languages) ([Softpedia](https://www.softpedia.com/get/Others/Miscellaneous/Orbitron.shtml), [SoftRadar](https://softradar.com/orbitron/)). SatNOGS Network for scheduling across the global station network ([SatNOGS wiki](https://wiki.satnogs.org/SatNOGS_Network)). N2YO radio passes ([N2YO API](https://www.n2yo.com/api/)).
- **Pain points:** Gpredict's UI is dated. Frequency lists go stale ([Look4Sat reviews](https://play.google.com/store/apps/details?id=com.rtbishop.look4sat&hl=en_US)). Planning is split across tools.
- **What would make them adopt:** a pass list filtered to the Amateur Radio group, with Khonsu's existing SatNOGS transmitters and a **Doppler table** (frequency shift at AOS, TCA and LOS), exportable. They will not leave Gpredict for rig control, and Khonsu shouldn't try to win that (scope #44 down).

### S4. Educators and students (secondary school, intro university, science outreach, planetariums). Primary.

- **Jobs to be done:** Teach orbits, remote sensing and climate evidence with something real and current. Run a 20–45 minute lesson on a projector or on student Chromebooks. Set homework. Trust that the content is accurate and sourced.
- **What they use today:** NASA's Eyes on the Earth (browser-based, real-time NASA missions, vital-signs data, no download) ([NASA JPL](https://www.nasa.gov/centers-and-facilities/jpl/nasas-eyes-on-the-earth-puts-the-world-at-your-fingertips/), [Vatican Observatory](https://www.vaticanobservatory.org/sacred-space-astronomy/nasas-web-based-eyes-apps-are-great-educational-tools/)). NASA Worldview tour stories ([Earthdata](https://www.earthdata.nasa.gov/data/tools/worldview)). KeepTrack, which pitches itself to students and educators ([README](https://github.com/thkruz/keeptrack.space/blob/main/README.md)). Stellarium. Slides.
- **Pain points:** School devices can't install binaries. NASA tools are beautiful but explain little about *why* (why sun-synchronous, why GEO looks still). Lessons need structure: objectives, questions, timing. Many classrooms aren't English-speaking.
- **What would make them adopt:** a **link** that opens a specific lesson on any browser. A projector-friendly presenter view. Printable or shareable question sheets. Lessons that run offline from a school laptop. Translations. Khonsu's 10 lessons and 7 stories with predictions and sources are *already* better pedagogy than the competitors. Distribution is the blocker.

### S5. Earth-observation enthusiasts, journalists and OSINT researchers. Secondary.

- **Jobs to be done:** "Which satellite saw this place on this date, and where can I get the image?" Compare before and after for floods, fires and lakes. Explain to readers what kind of data supports a claim, and its limits.
- **What they use today:** NASA Worldview (more than 1,200 products, swipe, opacity and spy compare, GIF animation, EONET events, embeds) ([Earthdata](https://www.earthdata.nasa.gov/data/tools/worldview), [NASA webinar](https://earthdata.nasa.gov/s3fs-public/2025-04/NASA%20Worldview%20Webinar%20April%202025.pdf)). Copernicus Browser, which replaced Sentinel Hub EO Browser after its UI was retired on 20 March 2026 (timelapse, compare, custom scripts; an account for timelapse) ([Sentinel Hub transition](https://medium.com/sentinel-hub/transition-guide-from-sentinel-hub-eo-browser-to-copernicus-browser-6c2b49e24da6), [EO Browser page](https://apps.sentinel-hub.com/eo-browser/), [Bellingcat toolkit](https://bellingcat.gitbook.io/toolkit/more/all-tools/sentinal-hub-playground)).
- **Pain points:** Powerful but expert-oriented. Choosing the right band or product is hard. Nothing explains *which satellite and why that one*. Over-claiming from imagery is common, which Khonsu's Puerto Rico caveat is designed to prevent.
- **What would make them adopt:** a "**this place, this date**" lookup that lists which imaging satellites passed over, their recent Sentinel-2 and Landsat scenes, and the right data kind, with **deep links into Worldview or Copernicus Browser** for the analysis. A citable explanation card they can quote. Khonsu should be the **guide and router**, not the analysis tool.

### S6. Developers, self-hosters and data people. Secondary (multiplier).

- **Jobs to be done:** Script pass predictions, home-automation alerts and dashboards. Use orbit facts and explanations in notebooks. Add satellite context to LLM agents.
- **What they use today:** the N2YO REST API (needs a key; 100 visual or radio pass requests a day) ([N2YO](https://www.n2yo.com/info/?a=22), [N2YO-MCP](https://github.com/MaxwellCalkin/N2YO-MCP)). Skyfield or sgp4 in Python. CelesTrak GP data directly, which has enforced one download per update since 26 March 2026 and blocks IPs after 50 HTTP errors in 2 hours ([CelesTrak](https://celestrak.org/NORAD/documentation/gp-data-formats.php), [usage policy](https://celestrak.org/usage-policy.php)).
- **Pain points:** Rate limits and keys. Hand-rolled caching to stay inside CelesTrak's policy. The switch to 6-digit catalog numbers on 11 July 2026 broke TLE-only code ([CelesTrak](https://celestrak.org/NORAD/documentation/gp-data-formats.php)).
- **What would make them adopt:** one keyless local binary with a well-behaved shared cache. A stable v1 JSON envelope (already there). `khonsu watch` with webhook and ntfy (#41). An MCP server (#42). A Docker image. Homebrew and Scoop (#48). Khonsu already uses GP JSON throughout, so it handles 6-digit IDs, which is a real and quiet advantage.

---

## 2. Competitive landscape

| Product | What it does well | Gaps Khonsu can exploit |
|---|---|---|
| **Heavens-Above** (web and Android) | The reference for visual passes: magnitude per pass, star chart per pass, Starlink grouped by launch, a brightness limit filter, 10-day predictions ([PassesHelp](http://www.heavens-above.com/PassesHelp.aspx), [InForum](https://www.inforum.com/step-by-step-how-to-see-starlink-satellites)). The app adds a live sky chart, AR Tracker, night mode, calendar export and offline predictions. Detailed brightness is Pro at US$4.99 ([Uptodown/store listing](https://heavens-above.en.uptodown.com/android), [Argos Atlas](https://argosatlas.com/en/blog/heavens-above/)) | Dense and dated UI. Ads. No explanation of what objects are or why. No Earth data. The app hasn't been updated much recently ([APKPure](https://apkpure.com/heavens-above/com.heavens_above.viewer)) |
| **N2YO** | Live map. Email and SMS alerts 10–60 minutes before a pass, plus an automated ISS alert and a phone line. Public REST API with visual and radio passes ([alerts](https://www.n2yo.com/info/?a=15), [tools](https://www.n2yo.com/info/?a=22)) | Needs an account for alerts. API limits (100 passes a day). Ad-heavy. No teaching or explanation |
| **NASA Spot the Station** | Free, official, trusted. Push alerts, countdown, AR view, multiple languages. SMS and email from the website ([Google Play](https://play.google.com/store/apps/details?id=gov.nasa.hq.SpotTheStation&hl=en_US), [NASA](https://www.nasa.gov/spot-the-station/)) | ISS only. No other satellites, no Starlink, no "why", no cloud forecast |
| **ISS Detector / Sputnik! / Starlink trackers** | Phone alerts. ISS Detector warns when it's too cloudy. Sputnik! has free Starlink trains, second-level accuracy and audio countdown ([ISS Detector](https://apps.apple.com/us/app/iss-detector/id1198597805), [Sputnik!](https://apps.apple.com/us/app/sputnik/id393001070), [sputnikapp.info](https://sputnikapp.info/)) | Starlink is paywalled in ISS Detector and others ([KeepTrack](https://keeptrack.space/top-10/10-free-satellite-tracking-tools)). Sputnik! is rarely updated (last 3.0.5, May 2024). No brightness-filtered alerts. No explanation |
| **Stellarium + Satellites plugin** | Full planetarium. Satellite magnitudes from qs.mag and RCS, with extinction. Starlink brightness model from published photometry. Iridium flare tool (2015) ([docs](https://stellarium.org/doc/0.19/group__satellites.html), [source](https://github.com/Stellarium/stellarium/blob/master/plugins/Satellites/src/Satellites.cpp), [0.14 changelog](https://launchpad.net/stellarium/+milestone/0.14.0)) | Heavy and desktop-first. Satellites are a side feature. Iridium flares are mostly obsolete because Iridium NEXT doesn't flare like the originals ([Wikipedia](https://en.wikipedia.org/wiki/Satellite_flare)) |
| **Gpredict** | The open-source standard for radio: Doppler for uplink and downlink, rotator control through Hamlib over TCP, one radio and rotator per module ([Debian](https://packages.debian.org/sid/gpredict), [LY4A](https://ly4a.com/2026/10/17/gpredict-satellite-tracking-doppler-rotator-guide/)) | Dated GTK UI. Forks exist to add phone or browser access ([gpredict-improved](https://github.com/JF9SOM/gpredict-improved)), which shows there is demand for browser access. No visual or teaching layer |
| **Look4Sat** | Offline-first Android app, GPL, no ads. 10-day passes, polar plot, transceivers, Doppler, radio control ([GitHub](https://github.com/rt-bishop/Look4Sat), [F-Droid](https://f-droid.org/packages/com.rtbishop.look4sat/)) | Android only. Radio-focused. Data sources can't be chosen ([Play reviews](https://play.google.com/store/apps/details?id=com.rtbishop.look4sat&hl=en_US)) |
| **Orbitron** | Classic Windows freeware: 20,000 objects, radar view, Doppler and rotator, 35 languages ([Softpedia](https://www.softpedia.com/get/Others/Miscellaneous/Orbitron.shtml)) | Unmaintained since 2005–2007 ([SoftRadar](https://softradar.com/orbitron/)). TLE-only, so it can't handle 6-digit catalog numbers |
| **SatNOGS** | A global open network of ground stations. Schedule passes on any station. Open DB of transmitters and observations under CC licences ([wiki](https://wiki.satnogs.org/SatNOGS_Network), [Wikipedia](https://en.wikipedia.org/wiki/SatNOGS)) | A partner, not a competitor. Khonsu already reads SatNOGS DB. It could link to observations and waterfalls for the selected satellite |
| **CelesTrak** | The authoritative free GP, SATCAT and space-weather data, plus documentation ([GP formats](https://celestrak.org/NORAD/documentation/gp-data-formats.php)) | A data source. Its strict 2026 rate enforcement makes a well-behaved caching client (which Khonsu is) more valuable |
| **satellitemap.space** | A WebGL globe with more than 30,000 satellites. Starlink trains, decays and reentries, Transit Finder, close approaches, Photo Simulator, shell colouring. Free with an optional account ([trains](https://satellitemap.space/vis/trains), [Starlink](https://satellitemap.space/constellation/starlink), [LEOSatNetwork](https://leosatnetwork.com/resources/satellitemap-space-real-time-starlink-tracker)) | Many tools, little explanation. Constellation-centric. A cautionary example of feature sprawl. Shows that Starlink trains are a mainstream draw |
| **KeepTrack.space** | Open-source (AGPL) TypeScript tracker that runs in the browser. 3D catalog with sensors, breakups, launch simulation and education groups. Active (14.3.1, 24 December 2026) ([README](https://github.com/thkruz/keeptrack.space/blob/main/README.md), [ScopeTrader](https://scopetrader.com/satellite-tracker-keeptrack-14.3.1/)) | Expert, defence-flavoured "astrodynamics for non-engineers". No Earth-data story, no sourced explanations. **Proves a browser-only, no-install tracker is viable**, which is Khonsu's biggest distribution gap |
| **NASA Worldview** | More than 1,200 GIBS products. Swipe, opacity and spy compare. GIF animation. EONET events. Embeds. Shareable state ([Earthdata](https://www.earthdata.nasa.gov/data/tools/worldview), [compare](https://www.earthdata.nasa.gov/learn/articles/worldview-comparison-feature)) | Flat map. Product-centric rather than satellite-centric. Little guidance on what a layer means. Khonsu should **link into** it rather than rebuild it |
| **Copernicus Browser** (formerly EO Browser) | Sentinel-1/2/3/5P. Compare, timelapse to GIF or MP4, custom scripts, 3D terrain, GeoTIFF ([transition guide](https://medium.com/sentinel-hub/transition-guide-from-sentinel-hub-eo-browser-to-copernicus-browser-6c2b49e24da6), [StarView guide](https://starview.pro/news/copernicus-browser-guide/)) | Expert UI. Account needed for timelapse. No orbit or satellite context. Again, link into it |
| **NASA Eyes on the Earth** | Beautiful real-time 3D of NASA missions. Vital-signs data with animation. Latest events. Runs in the browser on any device ([NASA JPL](https://www.nasa.gov/centers-and-facilities/jpl/nasas-eyes-on-the-earth-puts-the-world-at-your-fingertips/)) | NASA missions only. Not all data is live. No "when can I see it", no sourced "why" explanations, not open source |
| **transit-finder.com** | ISS, Tiangong and Hubble transits of the Sun and Moon, with a centre line and travel radius ([site](https://transit-finder.com/)) | Single purpose. Khonsu shouldn't compete. At most, link to it from ISS or Tiangong pass cards |

**What the landscape shows:**

1. **Alerts and brightness are table stakes** for anything people call a "pass predictor". Every consumer competitor has alerts. The leading ones have magnitude.
2. **Starlink trains are the most common reason a newcomer looks up**, and the mobile apps put them behind paywalls. A free, honest "Starlink train tonight?" is a wedge.
3. **Nobody explains.** Sourced, plain-language "why" is unique to Khonsu, and so is the link from orbit to data to event.
4. **Browser-only tools win distribution** (KeepTrack, satellitemap.space, Eyes, Worldview). A local binary is a trust and privacy strength but a discovery weakness.
5. **Radio and EO analysis are mature, deep niches.** Khonsu can win them as a bridge and lose them as a rebuild.

---

## 3. Differentiators and blocking gaps

### Khonsu's real differentiators (protect and amplify these)

1. **Sourced, plain-language explanations** of orbit and instruments, with estimates labelled. No competitor does this.
2. **Satellite to data to event**: Data tab, Learn (kinds, sharp vs often, stories), "Show on the globe", recent scenes.
3. **Viewing windows plus cloud forecast plus sky plot** in one calm view.
4. **Private and local**: no account, location never in URLs, a strict CSP, an offline mode.
5. **One binary, three surfaces** (web, TUI, CLI) and a **versioned JSON API plus extensions**.
6. **A well-behaved data citizen**: a shared cache, one request at a time per provider, GP JSON for 6-digit IDs, in line with CelesTrak's 2026 enforcement.
7. **Open source (MIT)**, which is more permissive than KeepTrack (AGPL) and Look4Sat (GPL), so it's easier to embed.

### Gaps ranked by how much they block each segment

| Gap | S1 Casual | S2 Astro | S3 Radio | S4 Edu | S5 EO/Journalist | S6 Dev | Notes |
|---|---|---|---|---|---|---|---|
| No-install access (hosted demo or static) | **Blocker** | High | Low | **Blocker** | High | Low | #40. KeepTrack and Eyes prove it can work |
| Alerts (web notifications, `watch`, ntfy, webhook) | **Blocker** | High | Med | Low | Low | High | #41 |
| "Add to calendar" in the web app (ICS) | High | High | Med | Low | — | Med | Only via the CLI pipe today |
| Brightness / magnitude estimate | High | **Blocker** | — | Med | — | Low | README: "Brightness isn't considered" |
| Starlink trains | High | Med | — | Med | — | — | Paywalled elsewhere |
| "What did I just see?" (sky direction and time → candidates) | High | Med | — | Med | — | — | Turns curiosity into a session |
| Installable PWA and mobile polish | High | Med | Low | Med | Low | — | Works for a hosted instance or LAN |
| Correctness backlog (#16, #17, #20, #23, #27) | Med | High | High | High | Med | **Blocker** | Trust |
| Packaging (Homebrew, Scoop, Docker) | Low | Med | Med | Med | Low | High | #48 |
| Classroom mode (lesson deep links, presenter view, handouts) | — | — | — | **Blocker** | Low | — | Builds on lessons that already exist |
| i18n | Med | Low | Low | High | Low | — | Long-term |
| Doppler table per pass | — | — | High | Low | — | Low | Transmitters already exist |
| Place-and-date "who imaged this?" plus deep links to Worldview and Copernicus | — | — | — | Med | **Blocker** | Med | Router, not rebuild |
| MCP server | — | — | — | Low | Med | High | #42 |
| Flares | Low | Low | — | — | — | — | Mostly obsolete. **Skip** |
| AR sky view | Med | Low | — | Med | — | — | Native-app territory. **Later at most** |
| Rig and rotator control | — | — | Med | — | — | — | Gpredict owns it. **Extension only** |

---

## 4. Roadmap

Principles for every item: (a) it closes a loop for a primary segment, or it is a thin bridge for a secondary one; (b) it adds **at most one** visible control and preferably lives inside an existing card; (c) it keeps "honest about certainty" (estimates labelled) and "private by default".

Effort assumes the Go backend plus vanilla JS web app: **S** is up to about 3 days, **M** about 1–2 weeks, **L** is more than 3 weeks.

### NOW (next 1–2 releases, v0.5–v0.6): "Close the look-up loop and earn trust"

| # | Item | Segment | User value | Effort | Simplicity fit |
|---|---|---|---|---|---|
| N1 | **Fix the correctness and trust backlog**: #16 radians as degrees, #17 UTC, #20 stderr and exit codes, #23 clipped passes, #27 speed labels, #19 cached elements. Update the GitHub repo description to the Khonsu pitch | All, S6 most | A sourced, honest tool can't print wrong units | M | Pure subtraction of defects |
| N2 | **"Add to calendar" on every pass and viewing window** in the web app. Generate the ICS in the browser (or `/api/v1/passes?format=ics`), reusing the calendar extension's format. Include direction, max elevation, cloud cover and a link back | S1, S2, S3 | Closes the loop with zero new infrastructure. Uses the user's own phone calendar for notifications | S | One icon on the existing pass card. No accounts, no server push |
| N3 | **`khonsu watch`** (#41): `--once` for cron and systemd, a long-running mode, sinks for stdout JSON, webhook and **ntfy**. Reuse the tonight planner. Deduplicate alerts across restarts | S1 (power users), S6 | Real phone push with no account or vendor (ntfy). Works with home automation | M | CLI-only; the web UI only shows a "Get alerts" help snippet |
| N4 | **Browser notifications while the app is open**: "Remind me 10 min before". Uses the Notification API, local only | S1 | The cheapest web alert for desktop users who leave a tab open | S | A bell toggle on the countdown, nothing else |
| N5 | **Brightness estimate, labelled as an estimate**: standard magnitude (from a published intrinsic-magnitude list where licensing allows, otherwise RCS-derived, as Stellarium does) adjusted for range and phase angle. Show one word ("bright / easy / faint / binoculars") with the magnitude on hover, and source it in docs/visibility.md. Optionally filter viewing windows to "worth going out" | S1, S2 | Turns "a window" into "worth going outside". Matches Heavens-Above and Stellarium | M | Replaces a number wall with one word, consistent with the honesty principle |
| N6 | **Packaging**: Homebrew tap, Scoop bucket (#48), and a Docker image for self-hosters (`khonsu web --addr 0.0.0.0`, behind the existing warning) | S6, S2, S3, S4 (IT) | Install in one line | S | No product surface added |

*Release story for v0.5: "Never miss a pass": calendar, reminders, brightness, `watch`.*

### NEXT (roughly the following 2–4 releases): "Anyone can try it; teachers can use it"

| # | Item | Segment | User value | Effort | Simplicity fit |
|---|---|---|---|---|---|
| X1 | **No-install access.** Phase 1 (M): a small **official public demo instance** with a strong server-side cache (one fetch per CelesTrak update, which is better for CelesTrak than thousands of separate clients). Location stays in the browser and is sent only to compute passes, rounded and never logged. Clearly labelled "demo; install for full privacy". Phase 2 (L, below): a static build | S1, S4, S5 | Removes the biggest adoption barrier. A link people can share. Lets the README GIF become a live link | M | Same app. The hosted mode might only disable Space-Track and *Search all groups* |
| X2 | **Installable PWA**: manifest, icons, cache of the app shell, "Add to Home Screen", dark red night mode for observing | S1, S2, S4 | Feels like an app on phones (with X1 or on a LAN). Heavens-Above has had a red night mode for years | S | A theme toggle and a manifest; no new screens |
| X3 | **Starlink trains**: flag objects from launches in the last ~3 weeks still at low altitude, group them into one "train" pass with the launch name and date (from Launch Library, already used), and explain in one sourced sentence why trains spread out and fade. Free | S1, S4 | The number one reason newcomers look up. Paywalled elsewhere. Teaches orbit-raising | M | Shown as one card per train, not 60 passes. A Starlink lesson can reuse it |
| X4 | **Classroom mode**: a deep link per lesson or story step (`#lesson=…&step=…`), a presenter view (larger type, hidden chrome, keyboard next and back), a printable handout of the questions and sources, and a "teacher notes" field (objectives, ~minutes, age level) in the lesson data. Fold in #74 (fewer popups) | S4 | Makes the existing best-in-class content usable in a 45-minute class | M | Mostly removes UI in presenter view. Uses the same lesson engine |
| X5 | **"What did I just see?"**: pick a direction and time (or "just now, over there" with a tap on the sky plot) and get the candidates ranked by brightness, each one opening its explanation | S1, S2 | Turns a moment of curiosity into a learning session, which is Khonsu's core loop | M | Lives inside Sky; one button |
| X6 | **"This place, this date"** for S5: click the globe with a date, get the imaging satellites that passed over (the track API already exists), the Sentinel-2 and Landsat scenes from Earth Search, and the recommended data kind, then **deep links** into NASA Worldview (layer, date and bbox in the URL) and Copernicus Browser. Copy a citable card | S5, S4 | Becomes the guide that routes people to the expert tools, and explains *which* satellite and *why* | M | Router, not rebuild. No compare or timelapse UI in Khonsu |
| X7 | **Doppler table on radio passes**: for satellites with SatNOGS transmitters, show the downlink and uplink shift at AOS, TCA and LOS (range rate is already computable) plus a CSV or JSON export. Link the satellite to SatNOGS observations | S3 | Enough for FM-bird planning. Lets Gpredict or Look4Sat do rig control | S–M | One collapsible section in the existing *Radio* block |
| X8 | **MCP server** (#42): `khonsu mcp` exposing tonight, passes, report and explanation, satellite-data and lessons, with sources in every response | S6, S5 | AI assistants can answer "can I see the ISS tonight and what does Sentinel-2 measure?" with citations. The N2YO-MCP project shows there is demand ([GitHub](https://github.com/MaxwellCalkin/N2YO-MCP)) | S–M | Wraps the existing v1 API |

### LATER: "Reach and depth, only if the metrics say so"

| # | Item | Segment | Effort | Why later |
|---|---|---|---|---|
| L1 | **Static, server-free web build**: compile the Go propagation and pass planner to WebAssembly (or port SGP4 to JS), ship a GitHub Pages site (#40) that fetches CelesTrak through a tiny cache or uses daily snapshots. Location never leaves the device | S1, S4 | L | The most elegant and private end state, but X1 delivers most of the value sooner. Constraints: CelesTrak's limits and CORS, and GIBS tiles |
| L2 | **i18n**: extract strings, start with 2–3 languages driven by educators (for example Spanish, French, Arabic, given the project's name and heritage). Explanation sentences need translated sources or a "source in English" label | S4, S1 | L (ongoing) | Needs stable copy first. Translate after the redesign (#51) settles |
| L3 | **Moon and twilight context on passes** (phase, illumination, astronomical darkness) and a link to transit-finder.com for ISS and Tiangong | S2 | S | Small, but serves a secondary segment |
| L4 | **Embeds**: a `<iframe>` "next ISS window from my town" or a lesson card for teachers' sites and blogs | S4, S1 | M | Needs X1 hosting |
| L5 | **Orbit sandbox** (#58), limited to "change one parameter, watch the explanation update", reusing the explanation engine | S4 | M–L | Strong for teaching, but only after the classroom basics prove used |
| L6 | **Simple device-orientation "point your phone" helper** (compass arrow plus elevation, not a full AR camera) | S1 | M | Spot the Station and Heavens-Above have AR. A compass arrow gets most of the benefit for much less work. Flaky on the web, so do it only if PWA use is real |
| L7 | **Reentry and decay watch for notable objects** (ties into #55, space weather to decay) | S1, S4 | M | Teaches decay with live examples. Only if it fits the Learn chapter |

### Deprioritize or cut (to stay simple)

- **Rig and rotator control (#44, Hamlib)**: cut from core. Offer it as an example *extension* consuming `passes --format json`. Gpredict and Look4Sat own this.
- **Flare prediction**: cut. The original Iridium flares are gone with Iridium NEXT ([Wikipedia](https://en.wikipedia.org/wiki/Satellite_flare)). Starlink flares are unpredictable to model.
- **Full AR camera view**: not on the web. At most L6.
- **Imagery analysis features** (compare and swipe, timelapse export, custom band scripts, more GIBS layers): don't rebuild Worldview or Copernicus Browser. Keep the current curated layers and add deep links (X6).
- **New stories and lessons**: pause adding them until classroom mode (X4) ships and shows which ones get used. Depth over breadth, per #60.
- **TUI feature parity (#46, #59)**: maintenance only. The TUI shares logic, but new experiences are web-first. Don't build alerts or brightness UI twice. The CLI and `watch` cover terminal users.
- **Big-catalog "see everything" modes** (all Starlink at once, debris clouds, close approaches): satellitemap.space and KeepTrack do this. It conflicts with "calm" and with CelesTrak's limits.
- **Space-Track integration**: keep, but don't invest. Few users have accounts.
- **Accounts, cloud sync, social features**: never. They contradict the positioning.

---

## 5. North-star metric and positioning

### North-star metric: **planned sightings per week**

*Definition:* the number of viewing windows that a user commits to per week, meaning they **add it to a calendar, set an alert (browser, `watch`, ntfy) or share it**.

*Why:* it measures the core promise ("a moment to look up"), not just traffic. It rises with every Now item. It only moves if the prediction is trusted.

*Measuring it without breaking privacy:*
- On the **hosted demo (X1)**: server-side aggregate counters only (ICS downloads, alerts enabled, share links created per day). No cookies, no IPs stored, published openly on a `/stats` page.
- **Local installs**: no telemetry by default. Optionally an opt-in, anonymous weekly ping, or skip it and rely on proxy signals.
- **Supporting metrics**: release downloads and Homebrew installs, GitHub stars (7 today), `watch` users (from voluntary surveys or issues), lesson completions on the hosted demo, and educator sign-ups to a low-key "using Khonsu in class" discussion thread.
- **Guardrail metric:** prediction trust, meaning reports of wrong passes or units per release, which should trend to zero (N1).

### Positioning statement

> **For people who look up and wonder, and the teachers who want them to understand what they're seeing,** Khonsu is the open-source sky companion that tells you **when to look up, what you're seeing, and why it's up there**, with a source for every sentence.
> **Unlike** pass predictors that give you a table of numbers, or Earth-data viewers built for experts, Khonsu connects the light crossing your sky to the orbit it follows and the planet it watches. It is free and runs on your own computer, with no account and no tracking.

*Short tagline (keep):* **"Follow what crosses the sky."** Subline: *"Know when to look up, what you're looking at, and why it's up there."* This is already in the README and is right. The GitHub repo description should match it.

---

## 6. Suggested sequencing at a glance

```
v0.5  N1 trust fixes · N2 calendar · N4 browser reminder · N6 packaging
v0.6  N3 khonsu watch (ntfy/webhook) · N5 brightness estimate
v0.7  X1 hosted demo · X2 PWA + night mode · X3 Starlink trains
v0.8  X4 classroom mode (+#74) · X5 "what did I see?"
v0.9  X6 place/date router · X7 Doppler table · X8 MCP
later L1 static WASM build · L2 i18n · L3–L7 as metrics justify
```

Mapping to existing issues: N1 covers #16, #17, #19, #20, #23, #27 and #50 (repo text). N3 is #41. N6 is #48. X1 and L1 are #40. X4 absorbs #74 and part of #62. X7 is a narrowed #44. X8 is #42. L5 is #58. L7 relates to #55. #46 and #59 become maintenance only.

---

## Sources

Heavens-Above: http://www.heavens-above.com/PassesHelp.aspx · https://www.inforum.com/step-by-step-how-to-see-starlink-satellites · https://argosatlas.com/en/blog/heavens-above/ · https://heavens-above.en.uptodown.com/android · https://apkpure.com/heavens-above/com.heavens_above.viewer
N2YO: https://www.n2yo.com/info/?a=15 · https://www.n2yo.com/info/?a=22 · https://www.n2yo.com/api/ · https://github.com/MaxwellCalkin/N2YO-MCP
Spot the Station: https://play.google.com/store/apps/details?id=gov.nasa.hq.SpotTheStation&hl=en_US · https://www.nasa.gov/spot-the-station/
ISS Detector / Sputnik!: https://apps.apple.com/us/app/iss-detector/id1198597805 · https://apps.apple.com/us/app/sputnik/id393001070 · https://sputnikapp.info/ · https://keeptrack.space/top-10/10-free-satellite-tracking-tools · https://telescopeguides.com/mobile-apps-for-tracking-satellites-and-the-iss/
Stellarium: https://stellarium.org/doc/0.19/group__satellites.html · https://github.com/Stellarium/stellarium/blob/master/plugins/Satellites/src/Satellites.cpp · https://launchpad.net/stellarium/+milestone/0.14.0 · https://en.wikipedia.org/wiki/Satellite_flare
Gpredict: https://packages.debian.org/sid/gpredict · https://ly4a.com/2026/10/17/gpredict-satellite-tracking-doppler-rotator-guide/ · https://github.com/JF9SOM/gpredict-improved
Look4Sat: https://github.com/rt-bishop/Look4Sat · https://f-droid.org/packages/com.rtbishop.look4sat/ · https://play.google.com/store/apps/details?id=com.rtbishop.look4sat&hl=en_US
Orbitron: https://www.softpedia.com/get/Others/Miscellaneous/Orbitron.shtml · https://softradar.com/orbitron/
SatNOGS: https://wiki.satnogs.org/SatNOGS_Network · https://en.wikipedia.org/wiki/SatNOGS
CelesTrak: https://celestrak.org/NORAD/documentation/gp-data-formats.php · https://celestrak.org/usage-policy.php
satellitemap.space: https://satellitemap.space/vis/trains · https://satellitemap.space/constellation/starlink · https://leosatnetwork.com/resources/satellitemap-space-real-time-starlink-tracker
KeepTrack: https://github.com/thkruz/keeptrack.space/blob/main/README.md · https://scopetrader.com/satellite-tracker-keeptrack-14.3.1/
NASA Worldview: https://www.earthdata.nasa.gov/data/tools/worldview · https://www.earthdata.nasa.gov/learn/articles/worldview-comparison-feature · https://earthdata.nasa.gov/s3fs-public/2025-04/NASA%20Worldview%20Webinar%20April%202025.pdf
Copernicus Browser / EO Browser: https://medium.com/sentinel-hub/transition-guide-from-sentinel-hub-eo-browser-to-copernicus-browser-6c2b49e24da6 · https://apps.sentinel-hub.com/eo-browser/ · https://bellingcat.gitbook.io/toolkit/more/all-tools/sentinal-hub-playground · https://starview.pro/news/copernicus-browser-guide/
NASA Eyes on the Earth: https://www.nasa.gov/centers-and-facilities/jpl/nasas-eyes-on-the-earth-puts-the-world-at-your-fingertips/ · https://www.vaticanobservatory.org/sacred-space-astronomy/nasas-web-based-eyes-apps-are-great-educational-tools/
Transit finder: https://transit-finder.com/ · https://petapixel.com/2016/01/26/iss-transit-finder-helps-you-shoot-photos-of-the-iss-against-the-sun-and-moon/
Misc: https://www.startgaze.com/posts/2026-10-05-identify-moving-lights-night-sky/
