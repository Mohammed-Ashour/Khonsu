package output

import (
	"fmt"
	"strings"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/ical"
	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
)

// ICSProdID identifies calendars Khonsu writes.
const ICSProdID = "-//Khonsu//Pass calendar 1.0//EN"

// ICSAlarmLead is how long before an event its reminder fires.
const ICSAlarmLead = 10 * time.Minute

// SightingCaveat is the honest limit on every calendar event.
const SightingCaveat = "Brightness, weather and obstructions may prevent a sighting."

// uidBucket groups estimates of the same pass. Times shift by seconds when the
// elements are refreshed; rounding the peak keeps the UID, so re-importing a
// calendar updates an event instead of duplicating it. Passes of one satellite
// over one place are at least about 85 minutes apart, so two never share a bucket.
const uidBucket = 30 * time.Minute

// Calendars never include the observer's coordinates: they are often synced or
// shared, and the times and directions are only meaningful to the person who asked.

// TonightCalendar turns viewing windows into calendar events with a reminder.
func TonightCalendar(name, id string, passes []orbit.VisiblePass, generated time.Time) ical.Calendar {
	short := ShortName(name, id)
	c := ical.Calendar{ProdID: ICSProdID, Name: fmt.Sprintf("Khonsu: %s viewing windows", short)}
	for _, p := range passes {
		summary := fmt.Sprintf("%s visible · look %s", short, orbit.CompassPoint(p.Start.AzimuthDeg))
		last := "Ends"
		if p.EndsInShadow {
			last = "Fades"
		}
		highest := fmt.Sprintf("Highest: %s, %.0f° up", orbit.CompassPoint(p.Peak.AzimuthDeg), p.Peak.ElevationDeg)
		if offset := p.Peak.Time.Sub(p.Start.Time).Round(time.Second); offset > 0 {
			highest += fmt.Sprintf(", %s later", shortDuration(offset))
		} else {
			highest += ", as it appears"
		}
		description := strings.Join([]string{
			identity(name, id),
			fmt.Sprintf("Appears: %s, %.0f° up", orbit.CompassPoint(p.Start.AzimuthDeg), p.Start.ElevationDeg),
			highest,
			fmt.Sprintf("%s: %s, %.0f° up, %s after it appears", last, orbit.CompassPoint(p.End.AzimuthDeg), p.End.ElevationDeg, shortDuration(p.End.Time.Sub(p.Start.Time))),
			"Brightness: " + BrightnessPhrase(p.Brightness),
			SightingCaveat + " Times and directions are estimates from orbital elements.",
		}, "\n")
		c.Events = append(c.Events, event(id, "visible", p.Peak.Time, p.Start.Time, p.End.Time, summary, description, generated))
	}
	return c
}

// PassesCalendar turns geometric passes into calendar events with a reminder.
// They are labelled as passes, not sightings.
func PassesCalendar(name, id string, passes []orbit.Pass, generated time.Time) ical.Calendar {
	short := ShortName(name, id)
	c := ical.Calendar{ProdID: ICSProdID, Name: fmt.Sprintf("Khonsu: %s passes", short)}
	for _, p := range passes {
		summary := fmt.Sprintf("%s pass · look %s, up to %.0f°", short, orbit.CompassPoint(p.StartAzimuthDeg), p.MaxElevationDeg)
		rises, since := fmt.Sprintf("Rises: %s", orbit.CompassPoint(p.StartAzimuthDeg)), "after it rises"
		if p.StartClipped {
			rises = fmt.Sprintf("Already above the horizon when the window starts, in the %s", orbit.CompassPoint(p.StartAzimuthDeg))
			since = "after the window starts"
		}
		sets := fmt.Sprintf("Sets: %s, %s %s", orbit.CompassPoint(p.EndAzimuthDeg), shortDuration(p.End.Sub(p.Start)), since)
		if p.EndClipped {
			sets = fmt.Sprintf("Still above the horizon when the window ends, in the %s", orbit.CompassPoint(p.EndAzimuthDeg))
		}
		highest := fmt.Sprintf("Highest: %s, %.0f° up", orbit.CompassPoint(p.MaxAzimuthDeg), p.MaxElevationDeg)
		if offset := p.MaxTime.Sub(p.Start).Round(time.Second); offset > 0 {
			highest += fmt.Sprintf(", %s %s", shortDuration(offset), since)
		}
		lines := []string{identity(name, id), rises, highest, sets}
		if p.Brightness != nil {
			lines = append(lines, "Brightness if the sky is clear: "+BrightnessPhrase(p.Brightness))
		}
		description := strings.Join(append(lines,
			"This is a pass above the horizon, not a viewing window: the satellite may be in Earth's shadow or the sky too bright. khonsu tonight lists viewing windows. "+SightingCaveat,
		), "\n")
		c.Events = append(c.Events, event(id, "pass", p.MaxTime, p.Start, p.End, summary, description, generated))
	}
	return c
}

func event(id, kind string, peak, start, end time.Time, summary, description string, generated time.Time) ical.Event {
	return ical.Event{
		UID:         EventUID(id, kind, peak),
		Stamp:       generated.UTC().Truncate(time.Second),
		Start:       start.UTC(),
		End:         end.UTC(),
		Summary:     summary,
		Description: description,
		Alarm:       &ical.Alarm{Before: ICSAlarmLead, Description: summary},
	}
}

// EventUID is the calendar UID of one pass: the catalog ID, the highest point
// rounded to 30 minutes (halfway rounds up) and the kind, "visible" or "pass",
// for example 25544-20261024T0530Z-visible@khonsu. The web app's ics.js builds
// the same UID, so a window added from both is one event; the shared cases are
// in docs/fixtures/calendar-uids.json.
func EventUID(id, kind string, peak time.Time) string {
	return fmt.Sprintf("%s-%s-%s@khonsu", id, peak.UTC().Round(uidBucket).Format("20060102T1504Z"), kind)
}

func identity(name, id string) string {
	if name == "" || name == id {
		return "NORAD " + id
	}
	return fmt.Sprintf("%s, NORAD %s", name, id)
}

// ShortName drops a parenthesised suffix, so "ISS (ZARYA)" reads as "ISS".
// Without a name it falls back to the catalog ID.
func ShortName(name, id string) string {
	name = strings.TrimSpace(name)
	if i := strings.Index(name, " ("); i > 0 && strings.HasSuffix(name, ")") {
		name = strings.TrimSpace(name[:i])
	}
	if name == "" {
		return "NORAD " + id
	}
	return name
}

// ICSFilename names a downloaded calendar, for example
// khonsu-25544-tonight-20261024.ics. It contains only safe characters.
func ICSFilename(id, kind string, start time.Time) string {
	return fmt.Sprintf("khonsu-%s-%s-%s.ics", id, kind, start.UTC().Format("20060102"))
}

func shortDuration(d time.Duration) string {
	d = d.Round(time.Second)
	if d < 0 {
		d = 0
	}
	minutes, seconds := int(d/time.Minute), int(d%time.Minute/time.Second)
	if minutes == 0 {
		return fmt.Sprintf("%ds", seconds)
	}
	return fmt.Sprintf("%dm %02ds", minutes, seconds)
}
