package output

import (
	"bytes"
	"encoding/json"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
)

var updateGolden = flag.Bool("update", false, "rewrite golden files")

func at(s string) time.Time {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		panic(err)
	}
	return t
}

func checkGolden(t *testing.T, name string, got []byte) {
	t.Helper()
	path := filepath.Join("testdata", name)
	if *updateGolden {
		if err := os.MkdirAll("testdata", 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, got, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want) {
		t.Fatalf("%s differs (run go test -update):\n%s", path, got)
	}
}

func TestTonightCalendarGolden(t *testing.T) {
	passes := []orbit.VisiblePass{
		{
			Start:        orbit.LookPoint{Time: at("2026-10-24T05:20:40Z"), AzimuthDeg: 225, ElevationDeg: 12.4},
			Peak:         orbit.LookPoint{Time: at("2026-10-24T05:24:46Z"), AzimuthDeg: 1.6, ElevationDeg: 85.5},
			End:          orbit.LookPoint{Time: at("2026-10-24T05:27:10Z"), AzimuthDeg: 92, ElevationDeg: 31},
			EndsInShadow: true,
			Brightness:   &orbit.Brightness{Magnitude: -3.14, BrightestMagnitude: -3.3},
		},
		{
			Start: orbit.LookPoint{Time: at("2026-10-24T06:58:00Z"), AzimuthDeg: 280, ElevationDeg: 10},
			Peak:  orbit.LookPoint{Time: at("2026-10-24T07:01:31Z"), AzimuthDeg: 201.7, ElevationDeg: 52.6},
			End:   orbit.LookPoint{Time: at("2026-10-24T07:05:00Z"), AzimuthDeg: 125, ElevationDeg: 10},
		},
	}
	got, err := TonightCalendar("ISS (ZARYA)", "25544", passes, at("2026-10-24T05:01:11Z")).Bytes()
	if err != nil {
		t.Fatal(err)
	}
	checkGolden(t, "tonight.ics", got)
	text := string(got)
	for _, want := range []string{"SUMMARY:ISS visible · look SW", "Appears: SW\\, 12° up", "Highest: N\\, 86° up", "Fades: E", "Ends: SE", "Brightness\\, weather and obstructions may prevent a sighting.", "TRIGGER:-PT10M", "UID:25544-20261024T0530Z-visible@khonsu", "Brightness: very bright\\, magnitude −3.1 at its highest (estimate)", "Brightness: " + BrightnessUnknown} {
		if !strings.Contains(strings.ReplaceAll(text, "\r\n ", ""), want) {
			t.Errorf("calendar lacks %q", want)
		}
	}
}

func TestPassesCalendarGoldenAndClipping(t *testing.T) {
	passes := []orbit.Pass{
		{Start: at("2026-10-24T05:01:11Z"), End: at("2026-10-24T05:06:00Z"), MaxTime: at("2026-10-24T05:01:11Z"), MaxElevationDeg: 20, StartClipped: true, StartAzimuthDeg: 100, MaxAzimuthDeg: 100, EndAzimuthDeg: 150},
		{Start: at("2026-10-24T06:56:04Z"), End: at("2026-10-24T07:06:58Z"), MaxTime: at("2026-10-24T07:01:31Z"), MaxElevationDeg: 52.562, StartAzimuthDeg: 283.3, MaxAzimuthDeg: 201.7, EndAzimuthDeg: 120, Brightness: &orbit.Brightness{Magnitude: 0.44}},
		{Start: at("2026-10-25T04:59:00Z"), End: at("2026-10-25T05:01:11Z"), MaxTime: at("2026-10-25T05:01:11Z"), MaxElevationDeg: 8, EndClipped: true, StartAzimuthDeg: 266, MaxAzimuthDeg: 300, EndAzimuthDeg: 300},
	}
	got, err := PassesCalendar("ISS (ZARYA)", "25544", passes, at("2026-10-24T05:01:11Z")).Bytes()
	if err != nil {
		t.Fatal(err)
	}
	checkGolden(t, "passes.ics", got)
	unfolded := strings.ReplaceAll(string(got), "\r\n ", "")
	for _, want := range []string{"Already above the horizon when the window starts", "Still above the horizon when the window ends", "not a viewing window", "SUMMARY:ISS pass · look WNW\\, up to 53°", "Brightness if the sky is clear: easy to see\\, magnitude 0.4 at its highest (estimate)"} {
		if !strings.Contains(unfolded, want) {
			t.Errorf("calendar lacks %q", want)
		}
	}
}

func TestCalendarUIDsSurviveSmallTimeShifts(t *testing.T) {
	pass := func(shift time.Duration) orbit.VisiblePass {
		return orbit.VisiblePass{
			Start: orbit.LookPoint{Time: at("2026-10-24T05:20:40Z").Add(shift)},
			Peak:  orbit.LookPoint{Time: at("2026-10-24T05:24:46Z").Add(shift)},
			End:   orbit.LookPoint{Time: at("2026-10-24T05:27:10Z").Add(shift)},
		}
	}
	base := TonightCalendar("ISS", "25544", []orbit.VisiblePass{pass(0)}, time.Time{}).Events[0].UID
	for _, shift := range []time.Duration{-20 * time.Second, 20 * time.Second} {
		if got := TonightCalendar("ISS", "25544", []orbit.VisiblePass{pass(shift)}, time.Time{}).Events[0].UID; got != base {
			t.Errorf("shift %s changed UID %s to %s", shift, base, got)
		}
	}
	if next := TonightCalendar("ISS", "25544", []orbit.VisiblePass{pass(95 * time.Minute)}, time.Time{}).Events[0].UID; next == base {
		t.Error("the next orbit reused a UID")
	}
	if passUID := PassesCalendar("ISS", "25544", []orbit.Pass{{Start: at("2026-10-24T05:19:15Z"), End: at("2026-10-24T05:30:17Z"), MaxTime: at("2026-10-24T05:24:46Z")}}, time.Time{}).Events[0].UID; passUID == base {
		t.Error("a geometric pass shares a UID with a viewing window")
	}
}

func TestShortNameAndFilename(t *testing.T) {
	for in, want := range map[string]string{"ISS (ZARYA)": "ISS", "NOAA 19": "NOAA 19", "": "NORAD 25544", "(X)": "(X)"} {
		if got := ShortName(in, "25544"); got != want {
			t.Errorf("ShortName(%q) = %q, want %q", in, got, want)
		}
	}
	if got := ICSFilename("25544", "tonight", at("2026-10-24T23:30:00-02:00")); got != "khonsu-25544-tonight-20261025.ics" {
		t.Errorf("filename = %s", got)
	}
}

// The web app reads the same cases in ics.test.js, so both build one UID per pass.
func TestEventUIDMatchesSharedFixture(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "docs", "fixtures", "calendar-uids.json"))
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Cases []struct {
			CatalogID string    `json:"catalog_id"`
			Kind      string    `json:"kind"`
			HighestAt time.Time `json:"highest_at"`
			UID       string    `json:"uid"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(raw, &fixture); err != nil {
		t.Fatal(err)
	}
	if len(fixture.Cases) == 0 {
		t.Fatal("no cases")
	}
	for _, tc := range fixture.Cases {
		if got := EventUID(tc.CatalogID, tc.Kind, tc.HighestAt); got != tc.UID {
			t.Errorf("EventUID(%s, %s, %s) = %s, want %s", tc.CatalogID, tc.Kind, tc.HighestAt.Format(time.RFC3339Nano), got, tc.UID)
		}
	}
	// The encoders use the same function.
	window := orbit.VisiblePass{Start: orbit.LookPoint{Time: at("2026-10-24T05:20:40Z")}, Peak: orbit.LookPoint{Time: at("2026-10-24T05:24:46Z")}, End: orbit.LookPoint{Time: at("2026-10-24T05:27:10Z")}}
	if got := TonightCalendar("ISS", "25544", []orbit.VisiblePass{window}, time.Time{}).Events[0].UID; got != fixture.Cases[0].UID {
		t.Errorf("TonightCalendar UID = %s, want %s", got, fixture.Cases[0].UID)
	}
}

func TestEmptyCalendarIsValid(t *testing.T) {
	got, err := TonightCalendar("ISS", "25544", nil, time.Time{}).Bytes()
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(got, []byte("BEGIN:VCALENDAR\r\n")) || !bytes.HasSuffix(got, []byte("END:VCALENDAR\r\n")) || bytes.Contains(got, []byte("VEVENT")) {
		t.Fatalf("empty calendar = %q", got)
	}
}
