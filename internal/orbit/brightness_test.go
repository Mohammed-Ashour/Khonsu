package orbit

import (
	"context"
	"math"
	"testing"
	"time"

	"github.com/Mohammed-Ashour/go-satellite-v2/pkg/satellite"
)

func TestPhaseFactor(t *testing.T) {
	for _, tc := range []struct{ phase, want float64 }{
		{0, 2},     // fully lit: twice the half-lit reference
		{60, 1.5},  // three quarters lit
		{90, 1},    // the reference: half lit
		{120, 0.5}, // a quarter lit
		{180, 0},   // the lit side faces away
		{-10, 2},   // clamped
		{200, 0},   // clamped
	} {
		if got := PhaseFactor(tc.phase); math.Abs(got-tc.want) > 1e-12 {
			t.Errorf("PhaseFactor(%v) = %v, want %v", tc.phase, got, tc.want)
		}
	}
}

func TestApparentMagnitudeScalesWithRangeAndPhase(t *testing.T) {
	near := func(name string, got, want float64) {
		t.Helper()
		if math.Abs(got-want) > 1e-9 {
			t.Errorf("%s = %.6f, want %.6f", name, got, want)
		}
	}
	magnitude := func(standard, rangeKm, phase float64) float64 {
		t.Helper()
		m, ok := ApparentMagnitude(standard, rangeKm, phase)
		if !ok {
			t.Fatalf("ApparentMagnitude(%v, %v, %v) is not estimable", standard, rangeKm, phase)
		}
		return m
	}
	// At the reference geometry the estimate is the standard magnitude itself.
	near("reference", magnitude(-1.8, 1000, 90), -1.8)
	// Ten times farther is 100 times fainter: 5 magnitudes.
	near("10x range", magnitude(-1.8, 10000, 90), 3.2)
	// Half the range is 4 times brighter: 5·log10(0.5) ≈ −1.505.
	near("half range", magnitude(0, 500, 90), 5*math.Log10(0.5))
	// Fully lit is twice the light of half lit: 2.5·log10(2) ≈ 0.753 brighter.
	near("full phase", magnitude(0, 1000, 0), -2.5*math.Log10(2))
	near("quarter lit", magnitude(0, 1000, 120), 2.5*math.Log10(2))
	for _, bad := range [][3]float64{{0, 0, 90}, {0, -5, 90}, {0, 1000, 179}, {math.NaN(), 1000, 90}, {0, math.Inf(1), 90}} {
		if _, ok := ApparentMagnitude(bad[0], bad[1], bad[2]); ok {
			t.Errorf("ApparentMagnitude(%v) should not be estimable", bad)
		}
	}
}

func TestBrightnessLabelThresholds(t *testing.T) {
	for _, tc := range []struct {
		magnitude float64
		want      string
	}{
		{-4, "very bright"}, {-2, "very bright"}, {-1.99, "bright"}, {0, "bright"},
		{0.01, "easy to see"}, {2, "easy to see"}, {2.01, "faint"}, {4, "faint"},
		{4.01, "binoculars"}, {7, "binoculars"},
	} {
		if got := BrightnessLabel(tc.magnitude); got != tc.want {
			t.Errorf("BrightnessLabel(%v) = %q, want %q", tc.magnitude, got, tc.want)
		}
	}
}

func TestRangeAndPhase(t *testing.T) {
	observer := satellite.Vector3{X: 6378}
	// Sun straight behind the observer: fully lit, phase 0.
	if r, phase := RangeAndPhase(satellite.Vector3{X: 7378}, observer, satellite.Vector3{X: -astronomicalUnitKm}); math.Abs(r-1000) > 1e-9 || phase > 1e-6 {
		t.Errorf("behind: range %v phase %v", r, phase)
	}
	// Sun square to the line of sight: half lit, phase 90°.
	if r, phase := RangeAndPhase(satellite.Vector3{X: 6378, Y: 1000}, observer, satellite.Vector3{X: astronomicalUnitKm}); math.Abs(r-1000) > 1e-9 || math.Abs(phase-90) > 1e-3 {
		t.Errorf("side: range %v phase %v, want 1000 km and 90°", r, phase)
	}
	// Sun beyond the satellite: the lit side faces away, phase 180°.
	if _, phase := RangeAndPhase(satellite.Vector3{X: 7378}, observer, satellite.Vector3{X: astronomicalUnitKm}); math.Abs(phase-180) > 1e-6 {
		t.Errorf("beyond: phase %v, want 180", phase)
	}
}

// lookToTEME rebuilds a satellite position from a published direction and range.
func lookToTEME(obs Observer, t time.Time, azimuthDeg, elevationDeg, rangeKm float64) satellite.Vector3 {
	gmst := satellite.GSTimeFromDate(t.Year(), int(t.Month()), t.Day(), t.Hour(), t.Minute(), t.Second())
	lat, theta := obs.Lat*math.Pi/180, gmst+obs.Lon*math.Pi/180
	sinLat, cosLat, sinTheta, cosTheta := math.Sin(lat), math.Cos(lat), math.Sin(theta), math.Cos(theta)
	az, el := azimuthDeg*math.Pi/180, elevationDeg*math.Pi/180
	south := -rangeKm * math.Cos(el) * math.Cos(az)
	east := rangeKm * math.Cos(el) * math.Sin(az)
	up := rangeKm * math.Sin(el)
	o := observerTEME(obs, t)
	return satellite.Vector3{
		X: o.X + south*sinLat*cosTheta - east*sinTheta + up*cosLat*cosTheta,
		Y: o.Y + south*sinLat*sinTheta + east*cosTheta + up*cosLat*sinTheta,
		Z: o.Z - south*cosLat + up*sinLat,
	}
}

// heavensAboveISS are points of three ISS passes over Greenwich (51.4769° N,
// 0° E) published by Heavens-Above on 29 December 2026, with its intrinsic
// magnitude of −1.8 (1000 km, 50% illuminated):
// https://www.heavens-above.com/passdetails.aspx?lat=51.4769&lng=0&loc=Greenwich&alt=0&tz=UCT&satid=25544&mjd=61403.2698706854&type=V
// and the passes at mjd=61403.2048102423 and mjd=61404.2371683233. Altitudes
// are published to whole degrees, which limits the reconstructed geometry.
var heavensAboveISS = []struct {
	at                                   string
	elevationDeg, azimuthDeg, rangeKm, m float64
}{
	{"2026-12-29T06:27:50Z", 14, 236, 1257, -1.7},
	{"2026-12-29T06:28:36Z", 15, 220, 1211, -1.6},
	{"2026-12-29T06:30:37Z", 10, 182, 1481, -0.8},
	{"2026-12-29T04:54:55Z", 16, 126, 1197, -0.9},
	{"2026-12-29T04:55:39Z", 10, 123, 1486, -0.3},
	{"2026-12-30T05:41:31Z", 18, 186, 1082, -1.6},
	{"2026-12-30T05:43:01Z", 10, 163, 1483, -0.6},
}

// diffuseSphereFactor is the Lambertian sphere, normalised to 1 at 90°. It is
// kept here only to show why Khonsu does not use it.
func diffuseSphereFactor(phaseDeg float64) float64 {
	phi := phaseDeg * math.Pi / 180
	return math.Sin(phi) + (math.Pi-phi)*math.Cos(phi)
}

func TestISSMagnitudeMatchesHeavensAbove(t *testing.T) {
	obs := Observer{Lat: 51.4769}
	standard, ok := LookupStandardMagnitude("25544")
	if !ok || standard.Magnitude != -1.8 {
		t.Fatalf("ISS standard magnitude = %+v, %v", standard, ok)
	}
	var squares, diffuseSquares float64
	for _, point := range heavensAboveISS {
		at := parseUTC(t, point.at)
		position := lookToTEME(obs, at, point.azimuthDeg, point.elevationDeg, point.rangeKm)
		rangeKm, phase := RangeAndPhase(position, observerTEME(obs, at), SunPositionKm(at))
		got, ok := ApparentMagnitude(standard.Magnitude, rangeKm, phase)
		if !ok {
			t.Fatalf("%s: not estimable at phase %.1f°", point.at, phase)
		}
		// Each point within 0.6 magnitudes: the model is a sphere, the ISS is not.
		if diff := got - point.m; math.Abs(diff) > 0.6 {
			t.Errorf("%s: phase %.1f°, estimate %.2f, Heavens-Above %.1f", point.at, phase, got, point.m)
		}
		squares += (got - point.m) * (got - point.m)
		diffuse := standard.Magnitude + 5*math.Log10(rangeKm/1000) - 2.5*math.Log10(diffuseSphereFactor(phase))
		diffuseSquares += (diffuse - point.m) * (diffuse - point.m)
	}
	n := float64(len(heavensAboveISS))
	rms, diffuseRMS := math.Sqrt(squares/n), math.Sqrt(diffuseSquares/n)
	if rms > 0.35 {
		t.Errorf("RMS difference from Heavens-Above = %.2f magnitudes, want at most 0.35", rms)
	}
	if rms >= diffuseRMS {
		t.Errorf("lit-fraction RMS %.2f should beat the diffuse sphere's %.2f", rms, diffuseRMS)
	}
	t.Logf("RMS difference from Heavens-Above: lit fraction %.2f, diffuse sphere %.2f", rms, diffuseRMS)
}

func TestUnknownSatelliteHasNoBrightness(t *testing.T) {
	if _, ok := LookupStandardMagnitude("99999"); ok {
		t.Fatal("an uncurated object must have no standard magnitude")
	}
	passes := []VisiblePass{{}}
	if err := AddVisibleBrightness(context.Background(), nil, greenwich, "99999", passes); err != nil || passes[0].Brightness != nil {
		t.Fatalf("unknown object got brightness %+v, %v", passes[0].Brightness, err)
	}
}

func TestCuratedMagnitudesAreSourced(t *testing.T) {
	for id, value := range standardMagnitudes {
		if value.Source == "" || value.SourceURL == "" {
			t.Errorf("%s has no source", id)
		}
	}
}

func TestAddVisibleBrightnessForISS(t *testing.T) {
	prop := issPropagator(t)
	start := parseUTC(t, "2026-10-24T05:01:11Z")
	passes, err := PlanVisiblePasses(context.Background(), prop, greenwich, start, 24*time.Hour, DefaultVisibility())
	if err != nil {
		t.Fatal(err)
	}
	if len(passes) == 0 {
		t.Fatal("expected visible ISS passes")
	}
	if err := AddVisibleBrightness(context.Background(), prop, greenwich, "25544", passes); err != nil {
		t.Fatal(err)
	}
	for _, pass := range passes {
		b := pass.Brightness
		if b == nil {
			t.Fatalf("visible pass at %s has no brightness", pass.Peak.Time)
		}
		if !b.At.Equal(pass.Peak.Time) {
			t.Errorf("estimate at %s, want the highest point %s", b.At, pass.Peak.Time)
		}
		if b.BrightestMagnitude > b.Magnitude {
			t.Errorf("brightest %.2f is fainter than the highest point's %.2f", b.BrightestMagnitude, b.Magnitude)
		}
		if b.BrightestAt.Before(pass.Start.Time) || b.BrightestAt.After(pass.End.Time) {
			t.Errorf("brightest point %s is outside the window", b.BrightestAt)
		}
		// A sunlit ISS in a dark sky above 10° is between about −4 and +1.
		if b.Magnitude < -4.5 || b.Magnitude > 1.5 || b.RangeKm < 400 || b.RangeKm > 2000 {
			t.Errorf("implausible estimate %+v", b)
		}
	}
}

func TestAddPassBrightnessSkipsDaylightAndShadow(t *testing.T) {
	prop := issPropagator(t)
	start := parseUTC(t, "2026-10-24T05:01:11Z")
	passes, err := PlanPassesElements(prop, greenwich, start, 24*time.Hour, time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	if err := AddPassBrightness(context.Background(), prop, greenwich, "25544", passes, 0, -6); err != nil {
		t.Fatal(err)
	}
	with := 0
	for _, pass := range passes {
		dark := SunElevationDeg(greenwich.Lat, greenwich.Lon, pass.MaxTime) <= -6
		state, err := prop.At(pass.MaxTime)
		if err != nil {
			t.Fatal(err)
		}
		lit := !InEarthShadow(state.PositionTEMEKm, SunPositionKm(state.Time))
		if (pass.Brightness != nil) != (dark && lit) {
			t.Errorf("pass at %s: dark %v lit %v, brightness %+v", pass.MaxTime, dark, lit, pass.Brightness)
		}
		if pass.Brightness != nil {
			with++
		}
	}
	if with == 0 || with == len(passes) {
		t.Errorf("%d of %d passes have brightness; expected some but not all", with, len(passes))
	}
}
