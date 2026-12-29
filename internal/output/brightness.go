package output

import (
	"context"
	"fmt"
	"math"
	"strings"

	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
)

// BrightnessUnknown is said instead of guessing when Khonsu has no sourced
// standard magnitude for an object.
const BrightnessUnknown = "unknown (no published standard magnitude for this object)"

// AddPassBrightness estimates brightness for geometric passes at the points a
// person could see: sunlit, in a dark sky (the Sun at or below the default -6°)
// and at least as high as the default viewing minimum of 10°, or the mask when
// that is higher.
func AddPassBrightness(ctx context.Context, prop *orbit.Propagator, obs orbit.Observer, id string, passes []orbit.Pass, minElevationDeg float64) error {
	defaults := orbit.DefaultVisibility()
	return orbit.AddPassBrightness(ctx, prop, obs, id, passes, math.Max(minElevationDeg, defaults.MinElevationDeg), defaults.MaxSunElevationDeg)
}

// FormatMagnitude writes a magnitude to one decimal with a true minus sign,
// for example "−2.1" or "0.4".
func FormatMagnitude(m float64) string {
	text := fmt.Sprintf("%.1f", m)
	if text == "-0.0" {
		text = "0.0"
	}
	return strings.Replace(text, "-", "−", 1)
}

// BrightnessPhrase describes an estimate for people, for example
// "bright, magnitude −0.6 at its highest (estimate)".
func BrightnessPhrase(b *orbit.Brightness) string {
	if b == nil {
		return BrightnessUnknown
	}
	return fmt.Sprintf("%s, magnitude %s at its highest (estimate)", orbit.BrightnessLabel(roundTo(b.Magnitude, 0.1)), FormatMagnitude(b.Magnitude))
}
