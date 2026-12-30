# Visibility estimates

`khonsu tonight` answers whether you could see a satellite with the naked eye during the next dark period.

```bash
khonsu tonight --lat 51.48 --lon 0
khonsu tonight 48274 --min-elevation 20 --max-sun-elevation -12 --format json
```

Without an ID, it checks the ISS (25544). Without `--lat` and `--lon`, it uses the observer saved by `khonsu setup` or the TUI's Settings, as `khonsu passes` and `khonsu watch` do. An observer at exactly 0°, 0° counts as unset, because that is the default.

## Criteria

| Requirement | Default | Flag |
|---|---|---|
| Sky is dark: the Sun's centre is at or below this elevation at the observer | -6° (civil twilight) | `--max-sun-elevation` |
| Satellite is above this elevation | 10° | `--min-elevation` |
| Satellite is sunlit | Outside Earth's shadow | |

The dark period is the first one at or after the start time, searched up to 24 hours ahead. If less than an hour of it remains and it has no visible passes, the next dark period is used instead. In polar summer there may be none, which is a successful result with no passes. In polar night the period ends at the 24-hour limit and is marked as clipped.

If a pass meets the criteria in more than one stretch, only the longest is listed. `fades` means it ends by entering Earth's shadow, while `ends` means it drops below the minimum elevation or the sky brightens.

## Brightness estimate

For a few well-documented objects, each viewing window also gets an estimated brightness: a visual magnitude, where lower numbers are brighter, and a word for it. It is labelled as an estimate everywhere it appears. For every other object Khonsu says *brightness unknown* rather than guess, because GP data carries no size, shape or reflectivity.

### Model

```text
m = m_std + 5·log10(range / 1000 km) − 2.5·log10(1 + cos φ)
```

- `m_std` is the object's **standard (intrinsic) magnitude**: how bright it is at 1000 km range and 50% illuminated, that is a phase angle of 90°. This is the convention [Heavens-Above](https://www.heavens-above.com/SatInfo.aspx?satid=25544) publishes ("at 1000km distance, 50% illuminated") and the one Ted Molczan's list uses. Mike McCants' Quicksat magnitudes use full phase and the "brightest likely" orientation instead, and [come out about 1.4 magnitudes brighter](https://www.mmccants.org/tles/intrmagdef.html), so values from the two lists must not be mixed.
- **Range** is the distance from the observer to the satellite. Light falls with the square of distance, so doubling it makes the satellite about 1.5 magnitudes fainter, and ten times farther is 5 magnitudes fainter.
- **Phase angle** `φ` is the angle at the satellite between the Sun and the observer. The phase term scales the light by the lit fraction of a sphere's disc, `(1 + cos φ)/2`, relative to the half-lit reference: fully lit (`φ = 0°`) is 0.75 magnitudes brighter than the reference, and a quarter lit (`φ = 120°`) 0.75 fainter. This is the correction [Mallama (2021)](https://arxiv.org/abs/2101.00374) applies to Starlink standard magnitudes. Beyond about 172°, where almost none of the lit side faces you, Khonsu gives no estimate.

Khonsu evaluates the formula at the window's **highest point** (`at`, `magnitude`, `range_km`, `phase_angle_deg`), and samples the window every 10 seconds for its **brightest point** (`brightest_magnitude`, `brightest_at`), which can be lower in the sky but closer to full phase. Magnitudes are rounded to 0.1. The Sun's position and Earth's shadow are the same as for visibility.

A diffuse (Lambertian) sphere, `F(φ) = (sin φ + (π − φ)·cos φ)/π` divided by its value at 90°, is the other common phase law ([Fankhauser, Tyson and Askari 2023](https://arxiv.org/abs/2305.11123)). Khonsu does not use it, because it disagrees more with published ISS magnitudes (see the check below): it makes the satellite up to 1.2 magnitudes too faint when it is low in the east before dawn, at phase angles around 125–130°.

**Atmospheric extinction is not included.** Heavens-Above's published magnitudes do not include it either (its ISS magnitudes near the horizon are far brighter than extinction would allow), so including it would make the check below meaningless. Near the 10° minimum the light passes through about five times as much air as overhead, so a low satellite looks noticeably fainter than estimated.

### Standard magnitudes

| Object | NORAD | `m_std` | Source |
|---|---|---|---|
| ISS | 25544 | −1.8 | [Heavens-Above](https://www.heavens-above.com/SatInfo.aspx?satid=25544) |
| Chinese space station (Tianhe core) | 48274 | 0.0 | [Heavens-Above](https://www.heavens-above.com/SatInfo.aspx?satid=48274) |
| Hubble Space Telescope | 20580 | 2.2 | [Heavens-Above](https://www.heavens-above.com/SatInfo.aspx?satid=20580) |
| Envisat | 27386 | 3.7 | [Heavens-Above](https://www.heavens-above.com/SatInfo.aspx?satid=27386) |

All four come from one publisher, in one convention, read in December 2026. There is deliberately no fallback. Radar cross-section is sometimes suggested, but it measures radar reflectivity, not sunlight reflected toward the eye, and the public catalogs now give it only as small, medium or large, so any magnitude derived from it would look precise without being so.

### Words

| Word | Magnitude | Compared with |
|---|---|---|
| very bright | −2 or brighter | Brighter than Sirius (−1.47), the brightest star |
| bright | −2 to 0 | Like the brightest stars, Vega (+0.03) and brighter |
| easy to see | 0 to 2 | Like Polaris (+1.98), visible even from a city |
| faint | 2 to 4 | Visible from a city only just: an inner-city sky shows stars to about magnitude 4 |
| binoculars | fainter than 4 | Lost in a city sky without binoculars, although a dark site shows stars to magnitude 6 or fainter |

Each word covers the magnitudes up to and including its upper limit. The star magnitudes are from [Wikipedia's apparent magnitude table](https://en.wikipedia.org/wiki/Apparent_magnitude), and the city limit of about 4 is Bortle class 9 on the [Bortle dark-sky scale](https://en.wikipedia.org/wiki/Bortle_scale) (Bortle, *Sky & Telescope*, February 2001).

### Where it appears

- `khonsu tonight` prints a `brightness:` line for each window, for example `very bright, magnitude −3.8 at its highest (estimate)`, or `unknown (no published standard magnitude for this object)`.
- `khonsu passes` adds the same phrase to a pass when its highest point is sunlit, in a dark sky (the Sun at or below −6°) and at least 10° up, or above `--min-elevation` when that is higher. The brightest point is searched under the same conditions.
- JSON (`tonight`, `passes` and the matching `/api/v1` routes) adds an optional `brightness` object to each pass. It is additive in schema 1.0 and absent when brightness is unknown. See [the schema](schema-v1.json).
- Calendar descriptions add a `Brightness:` line.
- The web app shows the word on the hero and on visible pass rows, and the magnitude, the word *estimate* and an explanation in the pass detail.

### Check

A test rebuilds the geometry of seven points on three ISS passes over Greenwich on 29 and 30 December 2026 from the direction and distance [Heavens-Above published](https://www.heavens-above.com/passdetails.aspx?lat=51.4769&lng=0&loc=Greenwich&alt=0&tz=UCT&satid=25544&mjd=61403.2698706854&type=V), then compares magnitudes. Each point agrees within 0.6 magnitudes, and the root-mean-square difference is 0.29 magnitudes, against 0.65 for the diffuse sphere. For example, at 06:28:36 UTC on 29 December the ISS was 15° up in the southwest, 1211 km away; Heavens-Above gives −1.6 and Khonsu −1.7. Heavens-Above publishes altitudes to whole degrees, which limits the check, and it does not document its own phase model.

## Limits

- **Brightness:** the estimate treats the satellite as a sphere. Tumbling, flares (glints from flat panels), solar panel orientation and atmospheric extinction are not modelled, so a satellite can look a magnitude or more brighter or fainter than estimated, and a low one fainter. Only the objects in the table have an estimate.
- **Local conditions:** weather, terrain, buildings and light pollution are not considered.
- **Shadow model:** Earth's shadow is a cylinder with no penumbra, so the moment a satellite fades can differ by a few seconds.
- **Sun model:** this is the Astronomical Almanac low-precision formula with no refraction, which is accurate well beyond what the criteria need.
- **Resolution:** visible times resolve to five seconds and dark-period edges to one minute. A pass shorter than 30 seconds can be missed.
- **Element age:** SGP4 accuracy falls with distance from the element epoch. A `distant_epoch` warning appears beyond three days.

## Passes above an elevation mask

`khonsu passes --min-elevation 20` (and `min_elevation=20` on `/api/v1/passes`) treats 20° as the horizon: each pass rises when the satellite climbs above it and sets when it drops back, and passes that never reach it are left out. The default, 0, keeps the earlier behaviour. The record's `minimum_elevation_deg` reports the mask. Unlike `tonight`, this does not consider the Sun or Earth's shadow.

## Checks

Tests compare 24 hours of ISS passes at Greenwich against [Skyfield](https://rhodesmill.org/skyfield/) with the DE421 ephemeris. Rise, peak and set times agree within 2 seconds, peak elevation within 0.1°, and rise and set azimuth within 0.5°. Peak azimuth is checked within 1° for passes below 80°, because it changes quickly near the zenith. Sun elevation agrees within 0.25°. At most 2% of sunlit samples may differ, allowing for the shadow boundary.
