# Khonsu web UI: user-centered design research

Goal of the overhaul: a simpler, more elegant and more intuitive UI, designed from the user's perspective.
Scope: the web app (`khonsu web`). The TUI and CLI are out of scope, but the information architecture below keeps their vocabulary.
Method: I read the README, `docs/web-app.md` and the current shell (`internal/webui/src/index.html`, `main.js`). I then ran desk research on comparable products, app store reviews, forums, practitioner guides and UX pattern literature. Sources are cited inline and listed at the end.

> **Evidence caveat.** Reddit could not be fetched directly, and searches restricted to reddit.com returned no threads. The user voice here therefore comes from App Store and Google Play reviews (Spot the Station, ISS Detector, Heavens-Above, Stellarium, My Aurora Forecast), Hacker News comments (KeepTrack), the Windy community forum, AMSAT and club guides, and NASA and JPL education material. Several "best tracker" roundups are written by competing products, and I flag those where I rely on them. Treat the personas as **evidence-informed proto-personas**. Validate them with the quick studies in section 9.

---

## 0. Summary

1. **Most people come with one question: "When can I see it from here, and where do I look?"** The most popular products put that answer on the first screen: NASA Spot the Station (4.8★ from about 7.6K ratings), ISS Detector and Clear Outside. In Khonsu today the answer sits behind three things: a location dialog that only takes latitude and longitude, a selected satellite, and the fourth tab ("Sky") in the right-hand inspector.
2. **Khonsu's real differentiators are explanation and Earth, not tracking.** It explains in plain, sourced words why a satellite flies where it does and what it measures. It also shows the planet those satellites watch. No comparable sighting app does this well. The new IA should give these a clear place to live without letting them crowd out the "tonight" answer.
3. **The globe should be the shared stage, not the whole product.** The best globe and map products (Windy, Flightradar24, Zoom Earth, Google Maps) use the same pattern: the map is always the picture, a thin edge of controls sits around it, you tap an object to get a sheet that reveals detail in steps, and time is something you drag. Khonsu already has most of these pieces, but it shows them all at once: a catalog, an inspector with four tabs, a layers panel, chips, a timeline with a speed selector, and camera tools.
4. **Proposal:** four modes on one persistent globe: **Tonight**, **Explore**, **Earth** and **Learn**. Tonight is the home screen. A satellite opens in one object sheet that works the same way from every mode. Remove from the first view, or demote: lat/lon entry, NORAD IDs, group pickers, the Kp and Launch chips, the time zone toggle, playback speed and the Data sources button.
5. **The top three fixes for casual users, which cost little:** (a) a place-name location search that works offline from a bundled city list, with a soft-ask "Use my location"; (b) a single "next time worth looking up" answer that covers every followed satellite, with direction, height, duration and clouds; (c) a red night mode for use outdoors.

---

## 1. Khonsu today, seen from the user's side

What a first-time visitor meets (from `index.html` and the docs):

| Area | What's there | User-perspective friction |
|---|---|---|
| Top bar | Brand, status text, **Kp** and **Launch** chips, Learn, Resume lesson, **Data**, **Local time** toggle, **Set location** | Seven controls with equal weight. The most important one, location, is last. "Data" means *credits*, which clashes with the satellite **Data** tab. |
| Left panel | "Tracking" list, "Add satellites" group picker, "Filter or NORAD ID" | Organised as a catalog. A casual user doesn't know groups or NORAD IDs. |
| Globe | Headline (the next window for the selected satellite), Layers button, follow, frame and zoom | Good. The headline is the closest thing to the answer people want, but it covers only one satellite and is easy to miss. |
| Right inspector | Satellite name, then tabs **Overview · Orbit · Data · Sky** | Passes, the #1 task, are in the **last** tab under a vague label ("Sky"). "Overview" shows raw readouts first. |
| Bottom | Live, Play, speed (1×–600×), 25 h scrubber, time | A full analyst timeline is always visible, even when the user only wants tonight. |
| Location dialog | Latitude °, Longitude °, **Altitude km**, Use my location, Pick on globe | No place-name search. Typing coordinates is a barrier for casual users. Altitude in km confuses people and is almost never needed. |
| Mobile (<1040 px) | Panels stack below the globe | No bottom sheet, no single answer first, no outdoor or night mode. |

Strengths to keep: no account; a privacy-respecting copy; sourced sentences; *estimate* tags; deep links to lesson steps; the cloud check is opt-in; keyboard-resizable panels; good ARIA labelling; offline lessons.

---

## 2. What the evidence says

### 2.1 Sighting users want one answer, then a nudge

- NASA Spot the Station puts a **"Next Sighting(s) List" on the home page**, with a countdown, notifications, a 2D/3D map and an AR path ([How-To Geek](https://www.howtogeek.com/how-to-track-and-see-the-international-space-station/), [App Store](https://apps.apple.com/us/app/spot-the-station/id6449235044)). Its web table has five columns: **Date · Visible (min) · Max Height (°) · Appears (° + compass) · Disappears**. NASA explains height in human terms: "a fist at arm's length is about 10°" ([Spot the Station, Houston](https://spotthestation.nasa.gov/sightings/view.cfm?country=United_States&region=Texas&city=Houston)).
- The reviews that praise it praise simplicity: "I really like the simplicity of how the map works", "Simple utility that does the job well". The reviews that criticise it criticise navigation: "In the prior version … I could easily scroll the observation opportunities … just navigate around (UI) is just awful", and "stuck on that screen and I can't do anything else" ([App Store reviews](https://apps.apple.com/us/app/spot-the-station/id6449235044?see-all=reviews)). One review says it doesn't tell you which direction the station comes from ([review roundup](https://en.androidguias.com/explore-space-with-the-spot-the-station-app/)). **Lesson: the list *is* the product, and direction is essential.**
- ISS Detector sells "an alarm a few minutes before a pass" and a weather check. Its top complaints are unreliable notifications, alerts at night, and settings that are ignored ("only visible passes" still alerts for daytime passes) ([App Store reviews](https://apps.apple.com/gb/app/iss-detector/id1198597805), [JustUseApp](https://justuseapp.com/en/app/1198597805/iss-detector/reviews)). **Lesson: users want a trustworthy filter for "worth looking", and they hate noise.**
- Clouds are the classic disappointment: "got the relative azimuth and range info … It's F'n cloudy :(" ([AnandTech forum](https://forums.anandtech.com/threads/iss-begins-flybys-over-the-usa.305748/)). ISSINFO Pro and ISS Detector sell cloud forecasts as premium features ([How-To Geek](https://www.howtogeek.com/how-to-track-and-see-the-international-space-station/)). Khonsu has cloud cover, but it sits behind a "Check clouds near me" button inside the Sky tab.
- Heavens-Above is called "the most popular website for tracking satellites" (Sky & Telescope via [Wikipedia](https://en.wikipedia.org/wiki/Heavens-Above)). Reviewers describe it as "more information than a first-time observer needs" with a "dated interface", and say magnitude (where lower means brighter) is what beginners trip over ([webiano review](https://webiano.digital/heavens-above-tells-you-when-space-will-pass-your-house/), [Heavens-Above help](http://www.heavens-above.com/PassesHelp.aspx)). Its Android app has a **red-on-black night mode** and works offline ([AppBrain](https://www.appbrain.com/app/heavens-above/com.heavens_above.viewer)).
- A common recommendation is to pair two apps: "an alert app for the nudge and a reference app for the numbers" ([telescopeguides](https://telescopeguides.com/mobile-apps-for-tracking-satellites-and-the-iss/)). Khonsu can be both if it layers them: the nudge first, the numbers one tap away.

### 2.2 "What was that?" is a real, separate task

- Many guides answer "what was that line of lights?" (Starlink trains) and "single bright steady light = probably the ISS". Some tools let you **rewind to the time you saw it** and see what passed over you ([Satfleet](https://satfleetlive.com/blogs/line-of-lights-in-the-sky/), [Orbital Radar](https://orbitalradar.com/what-is-that-light-in-the-sky), [OrbitalNodes](https://orbitalnodes.ai/identify/)). Khonsu's timeline and pass engine could answer "what crossed my sky at 21:40?" with little new computation.

### 2.3 Hobbyists and hams want dense, trustworthy pass data

- AMSAT and club guides say to write down: **Satellite, Time, AOS azimuth, Max elevation and azimuth, LOS azimuth**, plus uplink and downlink frequencies, mode and tone. Max elevation is "the single best predictor of whether a pass is worth working" ([KS1G / LARG deck](https://k4lrg.org/assets/satellites/First%20FM%20Satellite%20Contact%20LARG%202021-08-21.pptx.pdf), [G7RDX](https://g7rdx.co.uk/vhf/amateur-satellite-tracking-guide/), [SARCNET](https://www.sarcnet.org/amateur-radio-satellite-communications.html)).
- Look4Sat, which is open source, offline and Gpredict-inspired, shows a pass list for the next 10 days, live pass progress with a **polar plot**, transceiver info, and a footprint map ([GitHub](https://github.com/rt-bishop/Look4Sat)). A ham review of ISS Detector says that when you're on the radio you **don't want "visible only"** filtering ([AppGrooves](https://appgrooves.com/app/iss-detector-satellite-tracker-by-derk-vrijdag)).
- Khonsu already has passes, a sky plot, SatNOGS transmitters and JSON/ICS export, but they live in different tabs.

### 2.4 Explorer-grade trackers overwhelm

- On KeepTrack (30k+ objects, 3D): "impressive but somewhat overwhelming", "unintuitive to navigate … overly eager tooltips everywhere". The developer agrees: "Common complaint is that the UI is overwhelming" ([Hacker News](https://news.ycombinator.com/item?id=41694712)). N2YO is called "heavily monetized" and utilitarian ([KeepTrack roundup, a competitor](https://keeptrack.space/top-10/10-free-satellite-tracking-tools)).
- **Lesson:** breadth (every group, every object) belongs one level down, not on the home screen.

### 2.5 Globe and map products that feel effortless

- **Windy:** "scrub the time and tap a layer … the globe is always the picture. The controls are a thin edge" ([space-radar issue analysing Windy](https://github.com/Sara-Managed-Projects/space-radar/issues/455), [screensdesign](https://screensdesign.com/showcase/windycom-weather-radar)). Its redesign drew backlash when layers became hidden ("many extra clicks to do the formerly simple tasks"), when icons gave no indication of their dataset, and when the bottom timeline grew taller and took vertical space on desktop ([Windy community](https://community.windy.com/topic/27233/new-ui-is-cumbersome-and-glitchy), [another thread](https://community.windy.com/topic/32488/please-bring-back-the-previous-interface-for-desktop/21)). **Lesson:** frequent layers should be one tap and labelled with words; keep the timeline thin on desktop.
- **Flightradar24:** tap an object, get a small bottom panel with the essentials, swipe up for more and swipe again for charts ([FR24 blog](https://www.flightradar24.com/blog/updated-individual-playback-in-the-flightradar24-app/), [WhistleOut](https://whistleout.com/CellPhones/Guides/what-is-flightradar24-app)).
- **Google Maps bottom sheet:** peek (identity) → half (primary actions) → full (details). Never stack sheets. The map stays interactive behind it ([pattern summary](https://uxpatternsguide.com/patterns/bottom-sheet/), [Android conventions](https://saglitz.com/design/android-patterns)). NN/g warns against stacked overlays and accidental dismissal ([NN/g](https://www.nngroup.com/articles/accidental-overlay-dismissal/)).
- **NASA Worldview:** a layer list on the left with "Add layers" (filter by discipline or hazard), a timeline at the bottom, comparison mode, and an interactive tour for first-timers ([Worldview booklet](https://www.earthdata.nasa.gov/s3fs-public/2025-03/worldview-booklet.pdf), [HAQAST tutorial](https://haqast.wisc.edu/nasa-worldview-tutorial/)).
- **NASA Eyes on the Earth:** opens on yesterday's Earth with satellites orbiting. It offers a **Vital Signs** menu (CO₂, sea level and more) and a ribbon of latest data below the globe, highlights recent events, and is careful to say that positions are "live" but measurements are "the latest published" ([NASA](https://www.nasa.gov/centers-and-facilities/jpl/nasas-eyes-on-the-earth-puts-the-world-at-your-fingertips/), [maps.com](https://www.maps.com/tracking-earths-vital-signs/)).
- **Zoom Earth:** full-screen imagery, a bottom timeline, and active storms highlighted automatically ([Zoom Earth](https://zoom.earth/), [techbloat](https://www.techbloat.com/best-free-hurricane-trackers-in-noaa-imagery-zoom-earth-and-more.html)).
- **EO Browser:** recommended to journalists because you can "choose a theme (volcanoes, wildfires, floods) then select highlights" ([eo4society](https://eo4society.esa.int/resources/eo-browser/), [GIJN](https://gijn.org/resource/guide-acquire-free-satellite-images/)). **Lesson:** curated entry points ("events") beat a raw layer catalog.

### 2.6 Night-sky planning apps are forecast-first

- Clear Outside: hourly cloud (low, mid, high), darkness times, the Moon and **ISS passes next to the clouds**. It is "easy to read … for quick decisions" ([Clear Outside](https://clearoutside.com/page/app/), [AstroBackyard](https://astrobackyard.com/best-weather-app-astronomy/)).
- Sky Tonight: a **"Visible Tonight"** page plus a "Stargazing Index" that combines the Moon, light pollution, cloud and visibility times. Satellite passes "now focus on the best visible opportunities". It uses bottom navigation for thumb reach ([Vito](https://vitotechnology.com/apps/sky-tonight), [Google Play](https://play.google.com/store/apps/details?id=com.vitotechnology.sky.tonight.map.star.walk&hl=en_US)).
- Aurora apps: users are confused by Kp. They get "KP becoming high" alerts when there is "no chance … based on my location" and ask for "percent chance at my location". One app's pitch is "No more decoding raw solar data. Just ask: 'Can I see it tonight?'" ([My Aurora Forecast reviews](https://justuseapp.com/en/app/1073082439/my-aurora-forecast-alerts/reviews), [Guide to Lofoten](https://guidetolofoten.com/best-aurora-tracking-apps/), [Aurora Forecast](https://apps.apple.com/us/app/aurora-forecast/id539875792)). **Lesson:** Khonsu's "Kp 3" chip answers a question few users ask. Turn it into "Aurora: unlikely from London tonight".

### 2.7 Night use and permissions

- Red night mode protects dark adaptation. Brightness matters as much as hue: use pure red and dim it far down ([Stellarium labs](https://stellarium-labs.com/blog/nightmode/), [telescopefinder](https://telescopefinder.com/why-red-flashlight-is-used-for-astronomy/)). Stellarium remembers night mode on relaunch, which reviewers like ([Stellarium reviews](https://justuseapp.com/en/app/1458716890/stellarium-mobile-star-map/reviews)).
- Location: ask in context, explain the benefit first, always offer a manual path (search a place), request the least precision needed, and handle denial gracefully ([uxpatternsguide](https://uxpatternsguide.com/patterns/location-permission-flow/), [mapping.live](https://mapping.live/geolocation-api-browser-support-permission-ux-and-fallback-strategies)).

### 2.8 Teachers want guided, presentable, linkable stories

- JPL's "Presenting with NASA's Eyes" lesson and SERC's "Eyes on Satellite Data" teacher course have teachers pick one satellite and connect its data to an environmental issue ([JPL Edu](https://jpl.nasa.gov/edu/teach/activity/presenting-with-nasas-eyes), [SERC](https://serc.carleton.edu/earth_analysis/eyes_on_satellite_data/course/week1/index.html)).
- NASA eClips has students learn orbit shapes (including geostationary "standing still") ([eClips guide](https://assets.science.nasa.gov/content/dam/science/cds/eclips/assets/documents/educator-guide-launchpad-satellite-orbits.pdf)).
- Google Earth Voyager pairs guided tours, quizzes and lesson plans ([TechCrunch](https://techcrunch.com/2017/06/26/google-earth-comes-to-the-classroom-with-new-educational-tours-and-lesson-plans), [TCEA](https://blog.tcea.org/google-earth-voyager/)).
- Khonsu's lessons already match this: they follow a live satellite, ask for predictions, and deep-link to a step. What's missing is a projector-friendly presentation view and a discoverable entry point.

---

## 3. Personas

### P1. Lina, the look-up-tonight sky-watcher (primary)

- **Who:** 34, curious and non-technical. She saw the ISS once at a friend's barbecue, or a "string of lights" (Starlink), and wants to see it again or show her kids.
- **Context:** on her **phone**, often in a garden, on a balcony or at a dark campsite, after sunset. One hand is free, the screen is dim, the connection may be patchy. She also checks briefly at a desk ("is it tonight?").
- **Mental model:** "satellite = moving star". She doesn't know elevation, azimuth or magnitude, but understands "high in the south-west, about 4 minutes, starts at 21:12".
- **Quotes and evidence:** "I really like the simplicity", "navigating the viewing opportunities is just awful" (Spot the Station reviews); "It's F'n cloudy" (AnandTech); people searching "what was that line of lights?"
- **Success:** she goes outside at the right minute, looks the right way and sees it. Or the app honestly tells her it's not worth it tonight because of clouds or a low pass.
- **Frustrations:** coordinates, jargon, noisy or unreliable alerts, bright white screens at night, lists with no direction.
- **Khonsu fit today:** weak. Location takes lat/lon, and passes sit in tab 4 of the selected satellite.

### P2. Dev, the hobbyist observer and radio amateur

- **Who:** 52, a licensed ham (or amateur astronomer or astrophotographer). He uses Heavens-Above, Gpredict and Look4Sat, and likes open source, offline and no ads.
- **Context:** plans at a **desk** (big screen, several satellites), then goes to the **field** with a laptop or phone, sometimes with a handheld Yagi. He works passes of 5–15 minutes.
- **Quotes and evidence:** AMSAT deck: write down "Satellite, Time, AOS Az, Max El & Az, LOS Az"; "max elevation is the single best predictor"; ham reviewers turn off "visible passes only".
- **Success:** a dense, sortable list of upcoming passes for his watchlist (AOS, TCA, LOS, max elevation, direction, duration, frequencies), with a polar plot, exportable to his calendar, trustworthy about element age.
- **Frustrations:** paywalled ham data, sighting-only filters, hidden settings, stale elements, too much hand-holding.
- **Khonsu fit today:** good parts (passes, sky plot, SatNOGS radio, JSON and ICS, element age warnings), but scattered across tabs and limited to one satellite at a time.

### P3. Ms. Okafor, the science teacher (and her students)

- **Who:** 41, teaches secondary Earth science or physics. She is comfortable with web tools but has little preparation time.
- **Context:** a **classroom projector** at 1280×720 to 1920×1080 with students at the back, or a student laptop or Chromebook. Usually daytime. A 10–20 minute segment.
- **Evidence:** JPL and SERC teacher materials built on NASA Eyes; NASA eClips orbit-shape lesson; Google Earth Voyager stories with lesson plans.
- **Success:** opens a link to a specific lesson step, presents without fumbling (large text, no clutter), students make a prediction, the real satellite moves, and every claim has a citable source.
- **Frustrations:** busy chrome, tiny text, needing an install (Khonsu itself needs `khonsu web` running locally, which suits a teacher's laptop better than student devices), content that's wrong or unsourced.
- **Khonsu fit today:** strong content (10 lessons, 7 stories, sourced). It is hidden behind a top-bar "Learn" button and has no presentation view.

### P4. Sam, the Earth-curious explorer (science fan, student, journalist)

- **Who:** 27, reads NASA Earth Observatory, follows hurricanes and wildfires, and wants to know "what does the planet look like right now?" and "which satellite saw that?"
- **Context:** a **desktop** browser, sitting down, 5–30 minutes of exploring. Sometimes on a phone after a news story.
- **Evidence:** Zoom Earth's popularity for storms; EO Browser's "theme → highlights" for journalists; NASA Eyes "Vital Signs" and "latest events"; aurora users wanting "can I see it tonight?"
- **Success:** finds today's clouds or a story about an event in two clicks, understands what infrared or radar shows, and jumps from the picture to the satellite that made it and back.
- **Frustrations:** a raw layer catalog with no explanation, undated imagery, not knowing whether a picture is "live".
- **Khonsu fit today:** good (GIBS layers, picture dates, Data tab, Stories), but split across the Layers popover, the satellite Data tab and Learn.

> Secondary audiences: developers and CLI users, who are served by the JSON API, and satellite-operations professionals, who are not a target. Don't design the web UI around them.

---

## 4. Top tasks

### 4.1 Per persona, in their own words

| Persona | Top tasks (user language) | Context | "Done" looks like |
|---|---|---|---|
| **Lina** | 1. "When can I see the space station from here?" 2. "Which way do I look, and for how long?" 3. "Will it be cloudy?" 4. "What was that light I just saw?" 5. "Remind me." | Phone, outdoors, dark, one-handed | Looks up at the right time and place, or knows tonight is a no |
| **Dev** | 1. "Show me all good passes for my satellites in the next day or two." 2. "AOS, max elevation and LOS directions, and the frequencies." 3. "Sky plot of this pass." 4. "Put it in my calendar." 5. "Are these elements fresh?" | Desk to field, laptop or phone | Ready to work the pass with nothing missing |
| **Ms. Okafor** | 1. "Show the class how an orbit works, with a real satellite." 2. "Open exactly the step I prepared." 3. "Make it big and clean on the projector." 4. "Show a real event (Lake Mead, hurricane)." 5. "Where's the source?" | Projector, 10–20 min | The lesson runs smoothly and students engage |
| **Sam** | 1. "What does Earth look like today, clouds and all?" 2. "Show me what happened in [event]." 3. "What does this satellite measure? What does infrared show?" 4. "Why does it fly like that?" 5. "Can I see the aurora tonight?" | Desktop, exploring | Understands the picture and its provenance |

### 4.2 Ranked task list (across personas)

Score = reach (how many personas, weighted by persona priority: P1 ×3, P4 ×2, P2 ×1.5, P3 ×1.5) × frequency × how critical it is for success. The ranking is a judgement from the evidence above. Validate it with a top-task survey (section 9).

| # | Task | Who | Where Khonsu is today | Gap |
|---|---|---|---|---|
| 1 | **Find out when I can next see something, and whether it's worth going out** (time, duration, height, clouds, countdown) | P1, P2, (P3) | Headline over the globe for one satellite; Sky tab; clouds on request | Not the home screen; one satellite at a time; clouds opt-in; location is lat/lon |
| 2 | **Know where to look in the moment** (direction, start and end, a "fist" height, a live arrow) | P1, P2 | Sky plot in the Sky tab; Now readouts | Not designed for outdoor, night or phone use |
| 3 | **Set my location easily** (place name or GPS) | everyone with tasks 1–2 | lat/lon/alt dialog, geolocation, pick on globe | No place-name search; altitude in km is noise |
| 4 | **Find and follow a specific satellite by name** | P1, P2, P4 | Group picker, filter or NORAD ID, "Search all groups" | Organised by catalog; search isn't global by default |
| 5 | **Understand what it is and why it's up there** (orbit, operator, what it measures) | P4, P3, P1 | Orbit, Data and Overview tabs | Good content split across three tabs; raw readouts lead |
| 6 | **See Earth now, or a past event** (clouds, imagery, a story) | P4, P3 | Layers popover, Data "Show on globe", Learn > Stories | Three entry points; no "Earth" place |
| 7 | **Follow a guided lesson or story, or teach one** | P3, P4 | Learn button, docked lessons | Entry hidden; no presentation mode |
| 8 | **Identify what I just saw** | P1 | Not supported (possible via the timeline) | New capability, low cost |
| 9 | **Can I see the aurora tonight?** | P1, P4 | Kp chip plus an aurora oval layer | Raw Kp; not personal |
| 10 | **Plan several satellites' passes; export and share** (ICS, link) | P2, P3 | URL sharing; ICS via CLI | No multi-satellite pass list in the web UI |
| 11 | Look ahead or replay with the timeline | P3, P4, P2 | Always-on 25 h scrubber with speeds | Fine, but it shouldn't dominate |
| 12 | Check space weather and launches | P4, P2 | Chips | A low-frequency curiosity; demote |

---

## 5. UI pattern research: how the best products structure the experience

| Product | Entry point | Primary action | Time control | Layers | Progressive disclosure | Mobile | Night | Onboarding |
|---|---|---|---|---|---|---|---|---|
| **Spot the Station** | List of next sightings + countdown | Turn on alerts; open a sighting | None (list of dates) | n/a | List row → map / AR | Native, list-first | Not noted | Location prompt; safety screen (criticised) |
| **ISS Detector** | Next pass + countdown | Alarm before the pass | Pass list | Paid satellite packs | Pass → radar or sky view | Native | – | Location |
| **Heavens-Above** | Location → "10-day predictions" menu | Pick ISS / Starlink / Daily | Date pickers | n/a | Table → star chart | Android app, ads | **Red mode** | None; dated |
| **Clear Outside** | Hourly forecast grid for your location | Scan for green hours | 7-day hourly scroll | Cloud low, mid, high | Row → details | Native, web | Dark | Location only |
| **Sky Tonight / Stellarium** | Sky view + "Visible Tonight" | Point the phone; open an object | Time travel slider | Sky overlays | Object → info card → full | Bottom nav, minimized panels | **Red mode, remembered** | Short |
| **Windy** | Full-screen map, your location | Tap a layer chip; drag time | **Thin bottom timeline + play** | One-tap chips; menu for more | Tap the map → point forecast | Bottom sheet | Dark | None needed |
| **Flightradar24** | Live map | Tap an object | Playback per flight | Filters, map styles | **Peek → half → full** sheet | Bottom sheet | Dark map | Minimal |
| **Zoom Earth** | Latest imagery; storms highlighted | Pick a storm or layer | Bottom timeline | Layer menu | Storm page | Web + app | – | None |
| **NASA Worldview** | Today's true colour | Add layers | Bottom-left timeline, animation | Layer list + "Add layers" with categories | Layer info, compare A/B | Weak on phones | – | **Guided tour** |
| **NASA Eyes on the Earth** | Yesterday's Earth + orbiting satellites | Pick a satellite or Vital Sign | Time controls | Vital Signs menu, latest-data ribbon | Satellite → info → data | Web, works on phones | – | Light |
| **satellitemap.space / KeepTrack** | Every object at once | Search, filter | Time controls | Many | Many panels | Weak | – | Overwhelming (HN) |
| **Google Maps** | Map at your location + search | Search a place | n/a | Layer button | **Peek → half → full**, never stacked | Bottom sheet | Auto dark | Contextual permission asks |
| **Weather apps (Apple Weather, Clear Outside)** | The *answer* (now plus next hours) | Scroll the forecast | Hourly/daily strips | Map as secondary | Card → detail | Card stack | Dark | None |

### Patterns worth adopting

1. **Answer-first entry (forecast pattern).** The first screen states the outcome in a sentence and a number ("ISS visible in 2 h 14 m, 4 min, high in the SW, clouds 20%"), then a scannable list. *Sources: Spot the Station, Clear Outside, weather apps.*
2. **One persistent canvas, thin edges.** The globe never navigates away. Modes change the panel and the default layers. Controls hug the edges. *Windy, Zoom Earth, Eyes.*
3. **Select an object, get a sheet.** On mobile: peek (identity + the one key fact) → half (primary actions) → full (everything). On desktop the same content goes in a side panel. One sheet at a time; never stack. *Flightradar24, Google Maps, NN/g.*
4. **Layers as labelled one-tap presets, with the catalog one level down.** "Clouds now", "Daily Earth", "Night lights", "Temperature" as chips with words, not icons alone. "More views…" opens the full list grouped by kind. *Windy, plus the lessons from its redesign backlash; Worldview's Add layers.*
5. **Time is draggable, but only when it matters.** Thin bottom bar on Explore and Earth. In Tonight, time is the list, plus an optional "tonight" strip from dusk to dawn. Play and speed controls go behind the play button. *Windy, Zoom Earth, Worldview.*
6. **Curated entry points beat raw catalogs.** "Events" or "Stories" first, layers second (EO Browser themes, Eyes events, Zoom Earth storms). "Bright satellites" and "Following" first, groups second.
7. **Personal translation of raw indices.** Kp becomes "aurora chance from your location", magnitude becomes "bright / faint", azimuth becomes compass words plus an arrow, elevation becomes "high / a fist above the horizon". *Aurora app reviews, Spot the Station definitions.*
8. **Night mode as a first-class, remembered state.** Pure red, very dim, no white flashes, the imagery globe suppressed. Offer it automatically in Tonight after dusk. *Stellarium, Heavens-Above.*
9. **Contextual, soft-ask onboarding.** No tour wall. First visit to Tonight: "Where are you watching from?" with place search and "Use my location", plus the privacy line. Lessons offer "Start here". *Location permission literature, Worldview tour (optional).*
10. **Reminders without accounts.** Khonsu is a local web app, so offer *Add to calendar* (ICS, already in the CLI) and *Remind me while this tab is open* (Web Notifications). Never alert at night unless asked. *ISS Detector complaints.*

---

## 6. Design principles

1. **Answer first, explain second, numbers last.** Every screen leads with the human answer ("visible in 2 h, look south-west"). The sourced explanation follows one step down, and the raw values (az/el, NORAD ID, elements) sit at the bottom. This is Khonsu's "turns numbers into answers" promise, made structural.
2. **Start from where the user is.** Location and the coming night make up the default context. Ask for location once, by place name, with GPS optional and the privacy explained in one line. Everything time-related speaks the user's local time.
3. **One stage, one selection, one sheet.** The globe is always there. Selecting a satellite opens the same sheet from every mode, with peek, half and full states. No stacked panels, no competing inspectors.
4. **Curate before you catalog.** Show "worth looking at tonight", "bright satellites", "today's Earth" and "stories". Groups, NORAD IDs, the full layer list and the 25 h timeline are one deliberate step away. They never disappear (Dev needs them), but they don't greet Lina.
5. **Plain words, honest uncertainty.** Use compass words, "about 4 minutes", "a fist above the horizon". Keep the *estimate* tag, picture dates and element age, presented as calm qualifiers rather than warnings. Translate indices into a personal chance.
6. **Designed for the dark and the thumb.** The Tonight surfaces must work on a phone held in one hand at night: big targets in the bottom half, a red night mode, no bright flashes, readable at arm's length.
7. **Every view is linkable and presentable.** Lessons, satellites, passes and Earth views keep shareable URLs (never including location). A presentation option enlarges text and hides chrome for projectors.
8. **Quiet by default, deep on demand.** Only fetch and show what the user opens. This already matches the privacy model, and the UI should reflect it: sections load when expanded, and nothing blinks or alerts unless asked.

---

## 7. User-centered information architecture

### 7.1 What the home screen answers first

When you open Khonsu, it should answer, in this order:

1. **"Is there something worth looking up for, and when?"** The next viewing window across everything the user follows (the ISS by default, plus the bright-satellites set), with a countdown, duration, direction and cloud cover. Fetch cloud cover automatically *only after* the user agrees once ("Include cloud forecast? This sends your location, rounded to about 10 km, to Open-Meteo"), then remember the choice.
2. **"Where do I look?"** A compact sky plot or arrow for that window, and the appear → highest → fade directions in words.
3. **"How's tonight overall?"** One conditions strip: dark from 17:02 to 06:41 · clouds 20% → 70% after midnight · aurora unlikely here · (optionally) Moon phase.
4. **"What else tonight?"** A short list of other windows (and, for those who opt in, all passes, including not-visible ones, for radio).

If no location is set, the home screen asks only that: "Where are you watching from?" (search box + "Use my location"). The globe sits behind it, showing the ISS live, so the page is still alive.

### 7.2 Primary navigation: four modes on one globe

| Mode | Question it answers | Panel content | Globe defaults | Primary persona |
|---|---|---|---|---|
| **Tonight** (home) | "When and where can I see something from here?" | Next window, conditions, list of windows, followed satellites | Your location marked, the selected pass's track highlighted, minimal imagery (dark-friendly) | Lina, Dev |
| **Explore** | "What's up there, and what is this one?" | Search (all groups), Following list (max 8), curated sets (Bright, Space stations, Weather, Earth observation, Navigation, Radio), group browser | Followed satellites, orbits, ground tracks; full timeline | Sam, Dev |
| **Earth** | "What does the planet look like, and what did satellites see?" | Preset views (Clouds now, Daily Earth, Night lights, Temperature, Infrared), Events/Stories, aurora oval, picture dates and credits | GIBS imagery on; satellites dimmed | Sam, Ms. Okafor |
| **Learn** | "Teach me how it works." | Start here, Lessons, Stories, Kinds of data, Sharp or often; Resume | Driven by the lesson | Ms. Okafor, Sam |

**Why these four:**
- They follow the four persona intents and Khonsu's own tagline ("Know when to look up, what you're looking at, and why it's up there", plus "a view of the planet they watch").
- *Tonight* and *Explore* split the two very different jobs that the current app blends: the observer's question about time and place, and the explorer's question about what an object is. This is the Spot the Station vs KeepTrack divide, and putting both on one screen is the main source of clutter today.
- *Earth* gives imagery a home. It is currently scattered across the Layers popover, the Data tab's "Show on globe" and Stories. Users like Sam navigate by "what's happening on Earth", not by satellite.
- *Learn* is already a mode in practice (it replaces the left column). Promoting it to a peer tab makes it discoverable for teachers.
- Four labels fit a mobile bottom bar (thumb reach, as Sky Tonight does) and a desktop segmented control in the top bar. Three would force Earth into Explore and bring back the clutter. Five or more (for example a separate "Space weather") fragments things for little value.

Alternatives considered:
- **Three modes (Sky / Satellites / Learn), with Earth as a layer toggle.** Simpler, but it buries Khonsu's Earth-imagery differentiator and repeats today's "Layers popover" problem.
- **A satellite-centric app (pick a satellite → tabs).** This is today's model. It fails task #1 when the user doesn't yet have a satellite in mind.

**Cross-cutting elements** (available in every mode):
- **Location pill** (top bar): "London ▾". Opens a sheet with place search, GPS and "advanced: coordinates and altitude".
- **Global search** (top bar on desktop; a search icon on mobile): satellites, lessons and stories, places ("Hurricane Helene"). This replaces "Filter or NORAD ID", which a NORAD ID still works in.
- **The object sheet** for the selected satellite (7.4).
- **Overflow menu (⋯):** Night mode, Time zone (Local/UTC), Data sources & credits, Presentation mode, Space weather & launches, About/privacy.

### 7.3 Where every current feature goes

| Current element | New home | Change |
|---|---|---|
| Sky tab (passes, countdown, sky plot, clouds) | **Tonight** panel + the sheet's **See it** section | Promote; cover all followed satellites; clouds once opted in |
| Headline over the globe | Tonight "next window" card | Merge |
| Location dialog (lat/lon/alt) | Location pill → place search (offline bundled city list, e.g. GeoNames cities ≥15k; no external request) + GPS + advanced coordinates | Altitude hidden under Advanced |
| Tracking list (8) | **Following** (Explore panel, Tonight list) | Rename to user language |
| Group picker / filter / Search all groups | Explore: global search first; curated sets; "Browse all groups" | Demote groups |
| Overview tab readouts | Sheet header (live status in words) + "Details" (raw numbers) | Words first |
| Who runs it / Radio | Sheet → **About** section (Who runs it), **Radio** in See it for radio-capable satellites | Keep lazy loading |
| Orbit tab: *Why is it up there?* | Sheet → **Why it's up there** section | Keep; first two sentences in the half sheet |
| Data tab (what it measures, Show on globe, Scene locations) | Sheet → **What it measures**; "Show on globe" switches to Earth mode with that view | Bridges satellite and Earth |
| Layers popover | **Earth** mode presets + "More views"; a small layer chip row also in Explore | Labelled chips |
| Aurora overlay | Earth preset + Tonight conditions line ("Aurora: unlikely here") | Personalise |
| Kp / Launch chips | Tonight conditions (aurora only when relevant) + ⋯ → Space today | Demote |
| Learn button, Resume lesson | **Learn** mode tab; resume as a pill on the Learn tab | Promote |
| Data (credits) button | ⋯ → Data sources & credits; plus per-picture credits on the globe (keep) | Rename and demote |
| Local time / UTC toggle | ⋯ → Settings | Demote |
| Timeline (Live, play, speed, 25 h slider) | Explore, Earth, Learn: thin bar; speed in the play button's menu. Tonight: hidden, or a dusk→dawn strip | Contextual |
| Camera tools (follow, frame, ±) | Bottom-right floating cluster; ± hidden on touch (pinch) | Quieter |
| Resizable panels | Keep (desktop) | – |

### 7.4 The object sheet (selected satellite)

The same structure everywhere. On mobile it has three detents; on desktop it is a right-hand panel.

- **Peek (always visible when selected):** colour swatch, name, a one-line "what it is" ("Space station · crewed · 420 km up"), and the single most relevant fact for the current mode:
  - Tonight: "Next visible: today 21:12, 4 min, SW → E"
  - Explore: "Now over the South Atlantic, heading north-east"
  - Earth: "Measures: visible light, infrared → Show its view"
- **Half:** primary actions (Follow / Unfollow, Show on globe or Frame, Add to calendar, Share), then the first card of each section.
- **Full:** sections in a fixed order, as an anchored scroll rather than hidden tabs (tabs hide content; anchors keep one mental model on desktop and mobile):
  1. **See it from here.** Upcoming passes (viewing windows first; a toggle for all passes for radio work), each with direction words, a fist-height hint, duration and clouds; a sky plot; Radio (SatNOGS) for satellites with transmitters.
  2. **Why it's up there.** Orbit type chips and sourced sentences; a "Take the lesson" link.
  3. **What it measures.** Instruments, kinds of data, Show on globe; scene locations.
  4. **About.** Who runs it (Wikidata, GCAT, Space-Track).
  5. **Details.** Altitude, speed, lat/lon, az/el now, NORAD ID, element epoch and age, links.

The default anchor follows the mode: Tonight → See it, Explore → Why it's up there, Earth → What it measures.

### 7.5 User journeys for the top 5 tasks (proposed design)

**J1. "When can I see the space station?" (Lina, first visit, phone)**
1. She opens Khonsu. Tonight shows: "Where are you watching from?", a place search, and "Use my location · stays on this device".
2. She types "Lond…" and picks *London, United Kingdom* from the bundled list (no network needed).
3. The answer appears at once: **"ISS: visible tonight at 21:12 · 4 min · starts low in the SW, climbs high in the S"**, with a countdown of 2 h 14 m.
4. A one-time card: "Add cloud forecast? Sends your area (about 10 km) to Open-Meteo." She taps *Yes*, and the window now shows "☁ 20%".
5. She taps *Add to calendar* or *Remind me (tab open)*. **Done in about 20–30 s, with 3 taps and one search.**
6. If there's no window: "No good passes tonight. Next: Thu 05:41, before dawn." This honest no is also a success.

**J2. "Which way do I look?" (Lina, outdoors at 21:10)**
1. She opens Khonsu; it remembers the location. Because it's after dusk, a banner offers "Switch to night mode?" and she taps it. The screen turns dim red.
2. The Tonight card has become a **live card**: "Starts in 1 m 40 s · Look **SW**, low (one fist above the horizon)". A big compass arrow sits in the sky plot.
3. During the pass: "Now **S**, high (about 4 fists) · fades in 1 m 20 s, near the top", which explains the mid-sky fade (entering Earth's shadow).
4. Afterwards: "Saw it? Next one: tomorrow 21:58." **Done, with no navigation.**

**J3. "Find the Hubble telescope and see why it's up there" (Sam, desktop)**
1. He presses `/` or clicks Search, types "hubble", and picks *HST*.
2. The globe flies to it. The sheet (in Explore mode) opens at **Why it's up there**: "Low Earth orbit, about 530 km, circles Earth 15 times a day…", with sources.
3. He clicks *Follow* (now 2 of 8). The sheet's **See it from here** shows "Hubble rarely rises high from London" (based on its inclination), which is an honest answer.
4. He scrolls to **About** for the operator and launch, or clicks the *Take the lesson* link. **Done in about 4 clicks.**

**J4. "What does Earth look like today, and what happened with Hurricane Helene?" (Sam / Ms. Okafor)**
1. Click **Earth**. The globe switches to "Clouds now" (true colour plus GOES/Himawari IR) with picture dates in the corner.
2. The preset chips across the top read Clouds now · Daily Earth · Night lights · Temperature · Infrared · More views…
3. The panel lists **Events & stories** first: "Hurricane Helene: flooding mapped by radar through cloud". She clicks it, and the story docks (the Learn layout) and flies the camera.
4. A step offers "Which satellite saw this? Sentinel-1", which opens the object sheet at **What it measures**. **The bridge from picture → satellite → explanation is one click each way.**

**J5. "Teach orbits to my class" (Ms. Okafor, projector)**
1. Before class: Learn → Lessons → "Why GOES-19 seems to stay still". She copies the link to step 1.
2. In class she opens the link and chooses ⋯ → **Presentation mode**: larger type, top bar and timeline minimised, the lesson card at a readable size, and the globe large.
3. Step 2 asks the students to predict, then plays the timeline (driven by the lesson). Sources show as footnotes.
4. *Next* and *Back* respond to the arrow keys and a presenter clicker (PageUp/PageDown). Esc leaves presentation mode first. **Done without touching the catalog or layers.**

(Secondary: **J6. Dev's pass plan.** Tonight → "All passes" toggle → a table for all followed satellites: Sat · AOS time/az · Max el/az · LOS az · duration · freq. He sorts by max elevation, then uses *Export .ics* or *Copy as text*. **J7. "What did I see at 21:40?"** Tonight → "Identify a sighting" → set the time and rough direction → a list of satellites above 10° at that minute, bright ones first.)

### 7.6 What to demote, hide or cut from the first view

- **Hide by default:** lat/lon/altitude entry (Advanced), NORAD IDs (Details and search still accept them), group picker (Browse all groups), playback speed (play-button menu), local/UTC toggle (settings), the Data sources dialog (overflow), zoom buttons on touch.
- **Demote:** Kp and Launch chips (Space today in the overflow; aurora reduced to a personal line in Tonight); raw readouts (Details); "Search all groups" (it becomes the default search behaviour, with the cold-cache cost explained only when it's slow).
- **Rename:** Sky → **See it** · Overview → split into the header and **About** · Data (satellite) → **What it measures** · Data (credits) → **Sources & credits** · Tracking → **Following** · Layers → **Earth** (mode) / **Views** (chips).
- **Don't build (yet):** AR camera view (high cost; on desktop and laptop it has no compass); push notifications beyond an open tab (needs a service worker and conflicts with the local-server model; calendar export covers most of the need).

---

## 8. Wireframes (ASCII)

### 8.1 Desktop: home (Tonight), location set

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ☾ Khonsu   [ Tonight ] Explore  Earth  Learn        🔍 Search satellites, lessons…   │
│                                                     📍 London ▾          ⋯          │
├────────────────────────────┬─────────────────────────────────────────────────────────┤
│ NEXT TIME TO LOOK UP       │                                                         │
│ ┌────────────────────────┐ │                    .-~~~~~~-.                           │
│ │ ISS                    │ │                 .'  ·  ·     '.        N                │
│ │ in 2 h 14 m            │ │                /  ·   ╲  ·     \     ┌─────┐            │
│ │ Today 21:12 · 4 min    │ │               |   ·    ╲ ISS    |    │  ·  │ sky plot   │
│ │ SW (low) → S (high)    │ │               |     ◉London ╲   |    │ ↗ · │ of the     │
│ │ ☁ 20%   ✦ bright       │ │                \      ·      ╲ /     │·  ↗ │ selected   │
│ │ [Add to calendar] [⏰] │ │                 '.  ·     ·  .'      └─────┘ window     │
│ └────────────────────────┘ │                   '-~~~~~~-'            S               │
│                            │                                                         │
│ TONIGHT · dark 17:02–06:41 │                                                         │
│ ☁ clear → cloudy after 01  │                                                         │
│ Aurora: unlikely here      │                                                         │
│                            │                                                         │
│ MORE WINDOWS     All passes│                                     ┌───────────────┐   │
│ 21:12 ISS      4m  S  ☁20% │                                     │ Views ▾  ◎ ⌂  │   │
│ 22:47 ISS      2m  W  ☁40% │                                     └───────────────┘   │
│ 05:41 Tiangong 3m  NE ☁70% │                                                         │
│                            │                                                         │
│ FOLLOWING (3)    + Add     │                                                         │
│ ● ISS  ● Tiangong ● HST    │                                                         │
├────────────────────────────┴─────────────────────────────────────────────────────────┤
│ Times in GMT · Elements 6 h old · Sources & credits                                  │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

Notes: there's no timeline in Tonight because the list *is* the timeline. Clicking a row highlights that pass on the globe and in the sky plot. Clicking a satellite name opens the object sheet on the right.

### 8.2 Desktop: home, first visit (no location)

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ☾ Khonsu   [ Tonight ] Explore  Earth  Learn        🔍 Search…        📍 Set place  │
├────────────────────────────┬─────────────────────────────────────────────────────────┤
│ Where are you watching     │                                                         │
│ from?                      │            (globe, ISS moving live)                     │
│ ┌────────────────────────┐ │                                                         │
│ │ 🔍 City or town        │ │                                                         │
│ └────────────────────────┘ │                                                         │
│ [ ◎ Use my location ]      │                                                         │
│ Stays on this device.      │                                                         │
│ Never put in shared links. │                                                         │
│ Enter coordinates ›        │                                                         │
│                            │                                                         │
│ Or just look around:       │                                                         │
│ › Explore satellites       │                                                         │
│ › Today's Earth            │                                                         │
│ › Start a lesson           │                                                         │
└────────────────────────────┴─────────────────────────────────────────────────────────┘
```

### 8.3 Mobile: home (Tonight), with the night-mode variant

```
┌──────────────────────────┐        ┌──────────────────────────┐
│ ☾ Khonsu   📍London  ⋯   │        │ (night mode: dim red)    │
│ ┌──────────────────────┐ │        │                          │
│ │ ISS                  │ │        │  ISS · starts in 1:40    │
│ │ in 2 h 14 m          │ │        │                          │
│ │ 21:12 · 4 min        │ │        │        N                 │
│ │ SW low → S high      │ │        │     ┌───────┐            │
│ │ ☁ 20%                │ │        │  W  │   ↗   │  E         │
│ │ [Calendar] [Remind]  │ │        │     │ ↗     │            │
│ └──────────────────────┘ │        │     └───────┘            │
│ ┌ globe (compact) ─────┐ │        │        S                 │
│ │      .-~~-.          │ │        │                          │
│ │    /  ◉  ╲ \         │ │        │  LOOK  SOUTH-WEST        │
│ │    \   ISS╲/         │ │        │  low · 1 fist up         │
│ │      '-~~-'          │ │        │                          │
│ └──────────────────────┘ │        │  then climbs high S      │
│ Tonight: dark 17:02–6:41 │        │  fades near the top      │
│ Aurora: unlikely here    │        │                          │
│ ──────────────────────── │        │                          │
│ 21:12 ISS      4m  ☁20%› │        │                          │
│ 22:47 ISS      2m  ☁40%› │        │                          │
│ 05:41 Tiangong 3m  ☁70%› │        │      [ Exit night ]      │
├──────────────────────────┤        └──────────────────────────┘
│ ◐Tonight ◎Explore 🌍Earth│
│          📖Learn         │  ← bottom bar, 4 tabs, thumb reach
└──────────────────────────┘
```

### 8.4 Desktop: selected satellite (Explore mode)

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ☾ Khonsu    Tonight [ Explore ] Earth  Learn        🔍 sentinel-2          📍London ⋯│
├────────────────────────────┬──────────────────────────────────┬──────────────────────┤
│ FOLLOWING (3/8)            │                                  │ ● Sentinel-2A    ✕   │
│ ● ISS                      │          .-~~~~~~-.              │ Earth imager · ESA   │
│ ● Sentinel-2A   ◀ selected │       .'  ╱╱╱╱      '.           │ 786 km · sun-sync    │
│ ● GOES-19                  │      /   ╱╱ ●S2A      \          │ Now over Namibia, ↑N │
│                            │     |   ╱╱             |         │ [Following ✓][Frame] │
│ BROWSE                     │     |  ╱╱  ◉           |         │ [Share]              │
│ › Bright satellites        │      \╱╱              /          │──────────────────────│
│ › Space stations           │       '.            .'           │ See it · Why · Data ·│
│ › Weather                  │         '-~~~~~~-'               │ About · Details      │
│ › Earth observation        │                                  │──────────────────────│
│ › Navigation               │                                  │ WHY IT'S UP THERE    │
│ › Radio (amateur)          │                                  │ [Sun-synchronous]    │
│ › All groups…              │                                  │ Crosses the equator  │
│                            │   Views: [Plain][Clouds now]     │ at 10:30 local solar │
│                            │          [Daily Earth] More…     │ time ¹ · Repeats     │
│                            │                         ◎ ⌂      │ every 10 days ² est. │
│                            │                                  │ › Lesson: same time  │
│                            │                                  │   every pass         │
│                            │                                  │ WHAT IT MEASURES     │
│                            │                                  │ Visible + SWIR …     │
│                            │                                  │ [Show its view →     │
│                            │                                  │  Earth]              │
├────────────────────────────┴──────────────────────────────────┴──────────────────────┤
│ ● Live  ▶ ─────────────────●─────────────────────────────── 14:05 Tue 29 Dec        │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

The section links (See it · Why · Data · About · Details) are anchors within one scroll, not hidden tabs.

### 8.5 Mobile: selected satellite (bottom sheet, three detents)

```
 PEEK                          HALF                          FULL
┌──────────────────────────┐  ┌──────────────────────────┐  ┌──────────────────────────┐
│ ☾ Khonsu   📍London  ⋯   │  │      (globe, smaller)    │  │ ← ISS                 ✕  │
│                          │  │       .-~~-.             │  │ See it · Why · Data · …  │
│        (globe)           │  │      / ●ISS\             │  │──────────────────────────│
│       .-~~~~-.           │  │      \  ◉  /             │  │ SEE IT FROM HERE         │
│     /   ●ISS   \         │  │       '-~~-'             │  │ 21:12 4m SW→S  ☁20% ✦  › │
│     \     ◉    /         │  ├──────────── ═══ ─────────┤  │ 22:47 2m W→NW  ☁40%    › │
│       '-~~~~-'           │  │ ● ISS                    │  │ □ show all passes        │
│                          │  │ Space station · crewed   │  │ [sky plot of selected]   │
├────────── ═══ ───────────┤  │ Next visible 21:12 · 4m  │  │ Radio: 145.800 FM voice  │
│ ● ISS                    │  │ SW low → S high · ☁20%   │  │──────────────────────────│
│ Next visible 21:12 · 4m ›│  │ [Follow✓][Calendar][Share│  │ WHY IT'S UP THERE        │
├──────────────────────────┤  │ Why it's up there        │  │ Low Earth orbit, about   │
│ ◐Tonight ◎Explore 🌍 📖  │  │ Circles Earth ~15.5×/day │  │ 420 km… ¹                │
└──────────────────────────┘  │ about 420 km up… more ›  │  │ …                        │
                              ├──────────────────────────┤  │ ABOUT · DETAILS          │
                              │ ◐Tonight ◎Explore 🌍 📖  │  └──────────────────────────┘
                              └──────────────────────────┘
```

Rules: one sheet only. Swipe down from full goes to half, then peek, and ✕ deselects. The map stays interactive at peek and half. Sheet content scrolls internally only at full (Android/Material convention).

### 8.6 Desktop: Earth mode (for reference)

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ☾ Khonsu    Tonight  Explore [ Earth ] Learn        🔍 Search…             📍London ⋯│
├────────────────────────────┬─────────────────────────────────────────────────────────┤
│ VIEWS                      │ [Clouds now][Daily Earth][Night lights][Temp][Infrared] │
│ ◉ Clouds now               │                                                         │
│ ○ Daily Earth              │                   (globe with GIBS imagery)             │
│ ○ Night lights             │                                                         │
│ ○ Land / sea temperature   │                                                         │
│ ○ Infrared (GOES East)     │                                                         │
│ □ Aurora estimate          │                                                         │
│ More views…                │                                                         │
│                            │                                                         │
│ EVENTS & STORIES           │ ┌──────────────────────────────┐                        │
│ › Hurricane Helene floods  │ │ Picture 28 Dec · fetched 2 h │                        │
│ › Lake Mead 2000 vs 2022   │ │ GOES-East IR · NASA GIBS  ▾  │                        │
│ › Arctic sea ice minimum   │ └──────────────────────────────┘                        │
│ › All stories…             │                                                         │
├────────────────────────────┴─────────────────────────────────────────────────────────┤
│ ● Latest  ◀ 27 Dec ─────────────── 28 Dec ●                                          │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 9. How to validate (lightweight, before and after building)

1. **Top-task survey (n ≈ 30–100).** Share it in astronomy, ISS and ham communities and teacher groups. Respondents pick their top 5 from the 12 tasks in 4.2. This confirms or reorders the ranking.
2. **First-click and tree test** on the four-mode IA (for example with Optimal Workshop or paper). Example tasks: "Find when you can next see the ISS", "Find what Sentinel-2 measures", "Show today's clouds", "Open the lesson about GOES". Target: at least 80% correct first click.
3. **5-second test** of the Tonight home screen: "What is this screen telling you?" Success means people recall a time and a direction.
4. **Moderated usability, 5 per persona**, on a phone (outdoors at dusk for P1), a desktop (P4), and a projector (P3). Key metric: **time from cold start to "I know when and where to look", under 30 s** (today it involves lat/lon entry plus tab navigation). Also measure the success rate for "identify what you saw" and "start the prepared lesson step".
5. **Night field check:** red-mode readability and glare at minimum brightness on two phones.
6. **Instrumentation is off by default** (privacy), so rely on study sessions rather than analytics.

---

## 10. Open questions for the team

- **Bundled place list:** size (GeoNames cities15000 is about 2 MB uncompressed; a trimmed name+lat+lon list is far smaller), licence (CC-BY: credit it in Sources), and i18n of place names.
- **Default "bright satellites" set** for Tonight, beyond the ISS: Tiangong, HST, and possibly recent Starlink trains. This needs a curated list, because brightness isn't modelled (README limits). Wording must avoid promising visibility.
- **Cloud forecast:** an opt-in once, remembered, versus per-request. The privacy docs currently describe it as per-request.
- **Browser notifications while the tab is open:** worth it, or is calendar export enough?
- **Presentation mode:** a separate toggle, or should the Learn layout scale up automatically at large viewport sizes?
- **TUI parity:** consider mirroring the mode names (Tonight / Explore / Earth / Learn) in the TUI and CLI help for one shared vocabulary.

---

## Sources

User and app evidence
- NASA Spot the Station: App Store https://apps.apple.com/us/app/spot-the-station/id6449235044 · reviews https://apps.apple.com/us/app/spot-the-station/id6449235044?see-all=reviews · Google Play https://play.google.com/store/apps/details?id=gov.nasa.hq.SpotTheStation · sighting table example https://spotthestation.nasa.gov/sightings/view.cfm?country=United_States&region=Texas&city=Houston · review roundup https://en.androidguias.com/explore-space-with-the-spot-the-station-app/
- How-To Geek, How to track and see the ISS: https://www.howtogeek.com/how-to-track-and-see-the-international-space-station/
- ISS Detector: https://apps.apple.com/gb/app/iss-detector/id1198597805 · https://apps.apple.com/us/app/iss-detector/id1198597805?see-all=reviews · https://justuseapp.com/en/app/1198597805/iss-detector/reviews · https://appgrooves.com/app/iss-detector-satellite-tracker-by-derk-vrijdag
- AnandTech forum, ISS flybys: https://forums.anandtech.com/threads/iss-begins-flybys-over-the-usa.305748/
- Heavens-Above: https://en.wikipedia.org/wiki/Heavens-Above · http://www.heavens-above.com/PassesHelp.aspx · https://webiano.digital/heavens-above-tells-you-when-space-will-pass-your-house/ · https://www.appbrain.com/app/heavens-above/com.heavens_above.viewer
- Tracker comparisons (some written by competitors): https://telescopeguides.com/mobile-apps-for-tracking-satellites-and-the-iss/ · https://keeptrack.space/top-10/10-free-satellite-tracking-tools · https://azmth.space/best-free-satellite-tracker · https://en.wikipedia.org/wiki/List_of_satellite_pass_predictors
- KeepTrack on Hacker News: https://news.ycombinator.com/item?id=41694712
- "What was that light?": https://satfleetlive.com/blogs/line-of-lights-in-the-sky/ · https://orbitalradar.com/what-is-that-light-in-the-sky · https://orbitalnodes.ai/identify/
- Amateur radio: https://github.com/rt-bishop/Look4Sat · https://ly4a.com/2026/10/17/gpredict-satellite-tracking-doppler-rotator-guide/ · https://k4lrg.org/assets/satellites/First%20FM%20Satellite%20Contact%20LARG%202021-08-21.pptx.pdf · https://g7rdx.co.uk/vhf/amateur-satellite-tracking-guide/ · https://www.sarcnet.org/amateur-radio-satellite-communications.html
- Aurora apps: https://justuseapp.com/en/app/1073082439/my-aurora-forecast-alerts/reviews · https://guidetolofoten.com/best-aurora-tracking-apps/ · https://hello-aurora.com/blog/aurora-forecast · https://apps.apple.com/us/app/aurora-forecast/id539875792
- Stellarium Mobile: https://apps.apple.com/us/app/stellarium-mobile-star-map/id1458716890 · https://justuseapp.com/en/app/1458716890/stellarium-mobile-star-map/reviews
- Sky Tonight: https://vitotechnology.com/apps/sky-tonight · https://play.google.com/store/apps/details?id=com.vitotechnology.sky.tonight.map.star.walk&hl=en_US · https://www.designrush.com/best-designs/apps/sky-tonight-app-design
- Clear Outside and Astrospheric: https://clearoutside.com/page/app/ · https://astrobackyard.com/best-weather-app-astronomy/

Education
- JPL, Presenting with NASA's Eyes: https://jpl.nasa.gov/edu/teach/activity/presenting-with-nasas-eyes
- SERC, Eyes on Satellite Data: https://serc.carleton.edu/earth_analysis/eyes_on_satellite_data/course/week1/index.html
- NASA eClips Satellite Orbits: https://assets.science.nasa.gov/content/dam/science/cds/eclips/assets/documents/educator-guide-launchpad-satellite-orbits.pdf
- Google Earth Voyager in classrooms: https://techcrunch.com/2017/06/26/google-earth-comes-to-the-classroom-with-new-educational-tours-and-lesson-plans · https://blog.tcea.org/google-earth-voyager/

Globe, map and Earth products
- Windy: https://github.com/Sara-Managed-Projects/space-radar/issues/455 · https://screensdesign.com/showcase/windycom-weather-radar · https://community.windy.com/topic/27233/new-ui-is-cumbersome-and-glitchy · https://community.windy.com/topic/32488/please-bring-back-the-previous-interface-for-desktop/21
- Flightradar24: https://www.flightradar24.com/blog/updated-individual-playback-in-the-flightradar24-app/ · https://www.flightradar24.com/blog/inside-flightradar24/an-overview-of-the-updated-flight-information-panel-on-flightradar24-com/ · https://whistleout.com/CellPhones/Guides/what-is-flightradar24-app
- NASA Worldview: https://www.earthdata.nasa.gov/s3fs-public/2025-03/worldview-booklet.pdf · https://haqast.wisc.edu/nasa-worldview-tutorial/
- NASA Eyes on the Earth: https://www.nasa.gov/centers-and-facilities/jpl/nasas-eyes-on-the-earth-puts-the-world-at-your-fingertips/ · https://www.maps.com/tracking-earths-vital-signs/
- Zoom Earth: https://zoom.earth/ · https://www.techbloat.com/best-free-hurricane-trackers-in-noaa-imagery-zoom-earth-and-more.html
- EO Browser: https://eo4society.esa.int/resources/eo-browser/ · https://gijn.org/resource/guide-acquire-free-satellite-images/ · https://citizenevidence.org/2023/03/21/summit-series-a-beginners-guide-to-sentinel-hub/

UX patterns
- Bottom sheets: https://uxpatternsguide.com/patterns/bottom-sheet/ · https://saglitz.com/design/android-patterns · NN/g, accidental overlay dismissal https://www.nngroup.com/articles/accidental-overlay-dismissal/
- Location permission: https://uxpatternsguide.com/patterns/location-permission-flow/ · https://uxpatternsguide.com/patterns/permission-prompt-with-no-context/ · https://mapping.live/geolocation-api-browser-support-permission-ux-and-fallback-strategies
- Red night mode: https://stellarium-labs.com/blog/nightmode/ · https://telescopefinder.com/why-red-flashlight-is-used-for-astronomy/

Khonsu internal: `README.md`, `docs/web-app.md`, `internal/webui/src/index.html`, `internal/webui/src/main.js` (read only; nothing edited).
