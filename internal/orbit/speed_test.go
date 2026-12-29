package orbit

import (
	"math"
	"testing"
	"time"
)

// TestEccentricSpeedIsVectorMagnitude checks issue #27: on a Molniya orbit the
// reported speed follows the propagated velocity (and vis-viva), not the
// circular-orbit estimate sqrt(mu/r) that the upstream ECIToLLA returns.
func TestEccentricSpeedIsVectorMagnitude(t *testing.T) {
	const mu = 398600.4418 // km^3/s^2
	record := loadExplainFixtures(t)["MOLNIYA 1-29"]
	prop, err := New(record)
	if err != nil {
		t.Fatal(err)
	}
	period := time.Duration(float64(24*time.Hour) / record.MeanMotionRevDay)
	a := math.Cbrt(mu * math.Pow(period.Seconds()/(2*math.Pi), 2))
	maxGap := 0.0
	for i := 0; i < 24; i++ {
		at := record.Epoch.Add(time.Duration(i) * period / 24)
		state, err := prop.At(at)
		if err != nil {
			t.Fatal(err)
		}
		v := state.VelocityTEMEKmS
		if want := math.Sqrt(v.X*v.X + v.Y*v.Y + v.Z*v.Z); math.Abs(state.SpeedKmS-want) > 1e-9 {
			t.Fatalf("speed %.6f is not the velocity magnitude %.6f", state.SpeedKmS, want)
		}
		p := state.PositionTEMEKm
		r := math.Sqrt(p.X*p.X + p.Y*p.Y + p.Z*p.Z)
		visViva := math.Sqrt(mu * (2/r - 1/a))
		if math.Abs(state.SpeedKmS-visViva)/visViva > 0.01 {
			t.Errorf("at %s speed %.4f km/s, vis-viva %.4f km/s", at, state.SpeedKmS, visViva)
		}
		maxGap = math.Max(maxGap, math.Abs(state.SpeedKmS-math.Sqrt(mu/r)))
	}
	if maxGap < 1 {
		t.Fatalf("speed never differed from the circular estimate by 1 km/s (max %.3f)", maxGap)
	}
}
