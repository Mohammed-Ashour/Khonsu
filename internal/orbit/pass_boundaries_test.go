package orbit

import (
	"testing"
	"time"
)

// TestPassWindowBoundaries covers the window shapes from issue #23 against the
// Skyfield reference passes: a pass already up at the start, one still up at the
// end, a window with no pass, and a low pass found with a coarse step.
func TestPassWindowBoundaries(t *testing.T) {
	const tolerance = 2 * time.Second
	prop := issPropagator(t)
	near := func(t *testing.T, name string, got time.Time, want string) {
		t.Helper()
		if diff := got.Sub(parseUTC(t, want)).Abs(); diff > tolerance {
			t.Errorf("%s = %s, want %s", name, got.Format(time.RFC3339), want)
		}
	}

	t.Run("already risen", func(t *testing.T) {
		start := parseUTC(t, "2026-10-24T05:24:00Z")
		passes, err := PlanPassesElements(prop, greenwich, start, 30*time.Minute, time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		if len(passes) != 1 {
			t.Fatalf("got %d passes, want 1", len(passes))
		}
		p := passes[0]
		if !p.StartClipped || p.EndClipped || !p.Start.Equal(start) {
			t.Fatalf("clipping = start %t (%s), end %t", p.StartClipped, p.Start, p.EndClipped)
		}
		near(t, "set", p.End, "2026-10-24T05:30:17Z")
		near(t, "peak", p.MaxTime, "2026-10-24T05:24:46Z")
	})

	t.Run("end clipped", func(t *testing.T) {
		start := parseUTC(t, "2026-10-24T05:01:11Z")
		end := parseUTC(t, "2026-10-24T05:22:00Z")
		passes, err := PlanPassesElements(prop, greenwich, start, end.Sub(start), time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		if len(passes) != 1 {
			t.Fatalf("got %d passes, want 1", len(passes))
		}
		p := passes[0]
		if p.StartClipped || !p.EndClipped || !p.End.Equal(end) {
			t.Fatalf("clipping = start %t, end %t (%s)", p.StartClipped, p.EndClipped, p.End)
		}
		near(t, "rise", p.Start, "2026-10-24T05:19:15Z")
		// The true peak lies after the window, so the highest point inside it is near the end.
		if !p.MaxTime.After(p.Start) || p.MaxTime.After(end) {
			t.Fatalf("peak %s outside the clipped pass", p.MaxTime)
		}
	})

	t.Run("no pass", func(t *testing.T) {
		start := parseUTC(t, "2026-10-24T05:31:00Z")
		passes, err := PlanPassesElements(prop, greenwich, start, 84*time.Minute, time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		if len(passes) != 0 {
			t.Fatalf("got %d passes, want none: %+v", len(passes), passes)
		}
	})

	t.Run("low pass with coarse step", func(t *testing.T) {
		start := parseUTC(t, "2026-10-24T08:20:00Z")
		passes, err := PlanPassesElements(prop, greenwich, start, 40*time.Minute, 5*time.Minute)
		if err != nil {
			t.Fatal(err)
		}
		if len(passes) != 1 {
			t.Fatalf("got %d passes, want 1", len(passes))
		}
		p := passes[0]
		near(t, "rise", p.Start, "2026-10-24T08:33:02Z")
		near(t, "peak", p.MaxTime, "2026-10-24T08:37:47Z")
		near(t, "set", p.End, "2026-10-24T08:42:31Z")
		if p.MaxElevationDeg < 14.6 || p.MaxElevationDeg > 14.9 {
			t.Fatalf("peak elevation = %.3f, want about 14.745", p.MaxElevationDeg)
		}
	})
}
