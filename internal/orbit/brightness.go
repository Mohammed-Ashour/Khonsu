package orbit

import (
	"context"
	"math"
	"time"

	"github.com/Mohammed-Ashour/go-satellite-v2/pkg/satellite"
)

// Brightness estimates follow the standard-magnitude model used by
// Heavens-Above and the visual satellite observing community:
//
//	m = m_std + 5·log10(range / 1000 km) − 2.5·log10(1 + cos φ)
//
// m_std is the object's standard (intrinsic) magnitude at 1000 km and 50%
// illuminated, that is a phase angle of 90°. φ is the phase angle at the
// satellite between the Sun and the observer. The last term scales by the lit
// fraction of a sphere's disc, (1 + cos φ)/2, relative to the half-lit
// reference, as Mallama (2021) does for Starlink. Against Heavens-Above's
// published ISS magnitudes it fits better than a diffuse (Lambertian) sphere,
// which is too faint at large phase angles. Atmospheric extinction, tumbling,
// flares and solar panel orientation are not modelled. docs/visibility.md
// lists the sources.

// StandardRangeKm is the range at which a standard magnitude is defined.
const StandardRangeKm = 1000.0

// StandardMagnitude is a curated intrinsic magnitude and where it comes from.
type StandardMagnitude struct {
	Magnitude float64
	// Source names the publication, and SourceURL links to it.
	Source    string
	SourceURL string
}

// standardMagnitudes holds only objects with a published value in the same
// convention (1000 km, 50% illuminated). Everything else is "brightness
// unknown": a guess would look as precise as a sourced value.
var standardMagnitudes = map[string]StandardMagnitude{
	"25544": {-1.8, "Heavens-Above, ISS", "https://www.heavens-above.com/SatInfo.aspx?satid=25544"},
	"48274": {0.0, "Heavens-Above, CSS (Tianhe-1)", "https://www.heavens-above.com/SatInfo.aspx?satid=48274"},
	"20580": {2.2, "Heavens-Above, HST", "https://www.heavens-above.com/SatInfo.aspx?satid=20580"},
	"27386": {3.7, "Heavens-Above, Envisat", "https://www.heavens-above.com/SatInfo.aspx?satid=27386"},
}

// LookupStandardMagnitude returns the curated standard magnitude for a NORAD
// catalog number, or false when Khonsu has no sourced value.
func LookupStandardMagnitude(catalogID string) (StandardMagnitude, bool) {
	value, ok := standardMagnitudes[catalogID]
	return value, ok
}

// minPhaseFactor stops the estimate near a phase angle of 180°, where the lit
// side faces away from the observer and the model tends to zero light.
const minPhaseFactor = 0.01

// PhaseFactor is the lit fraction of a sphere's disc normalised to 1 at a phase
// angle of 90° (half lit): 1 + cos φ. It is 2 at full phase (0°) and 0 at 180°.
func PhaseFactor(phaseDeg float64) float64 {
	return 1 + math.Cos(math.Max(0, math.Min(180, phaseDeg))*math.Pi/180)
}

// ApparentMagnitude scales a standard magnitude to a range and phase angle. It
// returns false when the geometry is outside what the model can estimate: a
// non-positive range, or a phase angle so close to 180° that almost none of
// the lit side faces the observer.
func ApparentMagnitude(standard, rangeKm, phaseDeg float64) (float64, bool) {
	if !finite(standard) || !finite(rangeKm) || !finite(phaseDeg) || rangeKm <= 0 {
		return 0, false
	}
	factor := PhaseFactor(phaseDeg)
	if factor < minPhaseFactor {
		return 0, false
	}
	return standard + 5*math.Log10(rangeKm/StandardRangeKm) - 2.5*math.Log10(factor), true
}

// BrightnessLabel describes a magnitude for people. The thresholds compare it
// with familiar stars and city skies; docs/visibility.md gives the sources.
func BrightnessLabel(magnitude float64) string {
	switch {
	case magnitude <= -2:
		return "very bright"
	case magnitude <= 0:
		return "bright"
	case magnitude <= 2:
		return "easy to see"
	case magnitude <= 4:
		return "faint"
	default:
		return "binoculars"
	}
}

// Brightness is an estimated apparent magnitude for one pass.
type Brightness struct {
	Standard StandardMagnitude
	// At, Magnitude, RangeKm and PhaseDeg describe the pass's highest visible point.
	At        time.Time
	Magnitude float64
	RangeKm   float64
	PhaseDeg  float64
	// BrightestAt and BrightestMagnitude are the brightest sampled point in the
	// same stretch, which is often lower in the sky but closer to full phase.
	BrightestAt        time.Time
	BrightestMagnitude float64
}

// Label is the people-facing word for the magnitude at the highest point.
func (b Brightness) Label() string { return BrightnessLabel(b.Magnitude) }

// observerTEME places the observer on the WGS-84 ellipsoid in the TEME frame
// at the given sidereal angle, as lookAngles does.
func observerTEME(obs Observer, t time.Time) satellite.Vector3 {
	gmst := satellite.GSTimeFromDate(t.Year(), int(t.Month()), t.Day(), t.Hour(), t.Minute(), t.Second())
	lat, theta := obs.Lat*math.Pi/180, gmst+obs.Lon*math.Pi/180
	sinLat, cosLat := math.Sin(lat), math.Cos(lat)
	c := 1 / math.Sqrt(1-wgs84EccentricitySquared*sinLat*sinLat)
	radial := (earthRadiusKm*c + obs.Alt) * cosLat
	axial := (earthRadiusKm*c*(1-wgs84EccentricitySquared) + obs.Alt) * sinLat
	return satellite.Vector3{X: radial * math.Cos(theta), Y: radial * math.Sin(theta), Z: axial}
}

// RangeAndPhase returns the observer-to-satellite distance in km and the phase
// angle in degrees: the angle at the satellite between the Sun and the observer.
func RangeAndPhase(position, observer, sun satellite.Vector3) (rangeKm, phaseDeg float64) {
	toObserver := satellite.Vector3{X: observer.X - position.X, Y: observer.Y - position.Y, Z: observer.Z - position.Z}
	toSun := satellite.Vector3{X: sun.X - position.X, Y: sun.Y - position.Y, Z: sun.Z - position.Z}
	rangeKm = math.Sqrt(toObserver.X*toObserver.X + toObserver.Y*toObserver.Y + toObserver.Z*toObserver.Z)
	sunKm := math.Sqrt(toSun.X*toSun.X + toSun.Y*toSun.Y + toSun.Z*toSun.Z)
	if rangeKm == 0 || sunKm == 0 {
		return rangeKm, 0
	}
	cosine := (toObserver.X*toSun.X + toObserver.Y*toSun.Y + toObserver.Z*toSun.Z) / (rangeKm * sunKm)
	return rangeKm, math.Acos(math.Max(-1, math.Min(1, cosine))) * 180 / math.Pi
}

// magnitudeAt estimates the magnitude at t. It returns false when the
// satellite is in Earth's shadow or the geometry is outside the model.
func magnitudeAt(prop *Propagator, obs Observer, standard float64, t time.Time) (magnitude, rangeKm, phaseDeg float64, ok bool, err error) {
	state, err := prop.At(t)
	if err != nil {
		return 0, 0, 0, false, err
	}
	sun := SunPositionKm(state.Time)
	if InEarthShadow(state.PositionTEMEKm, sun) {
		return 0, 0, 0, false, nil
	}
	rangeKm, phaseDeg = RangeAndPhase(state.PositionTEMEKm, observerTEME(obs, state.Time), sun)
	magnitude, ok = ApparentMagnitude(standard, rangeKm, phaseDeg)
	return magnitude, rangeKm, phaseDeg, ok, nil
}

const brightnessStep = 10 * time.Second

// estimateBrightness evaluates the highest point and samples [start, end] for
// the brightest one. include filters samples, for example to dark skies.
func estimateBrightness(ctx context.Context, prop *Propagator, obs Observer, standard StandardMagnitude, peak, start, end time.Time, include func(time.Time) bool) (*Brightness, error) {
	magnitude, rangeKm, phaseDeg, ok, err := magnitudeAt(prop, obs, standard.Magnitude, peak)
	if err != nil || !ok {
		return nil, err
	}
	b := &Brightness{Standard: standard, At: peak.UTC().Truncate(time.Second), Magnitude: magnitude, RangeKm: rangeKm, PhaseDeg: phaseDeg, BrightestAt: peak.UTC().Truncate(time.Second), BrightestMagnitude: magnitude}
	for t := start; !t.After(end); t = t.Add(brightnessStep) {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if include != nil && !include(t) {
			continue
		}
		m, _, _, ok, err := magnitudeAt(prop, obs, standard.Magnitude, t)
		if err != nil {
			return nil, err
		}
		if ok && m < b.BrightestMagnitude {
			b.BrightestAt, b.BrightestMagnitude = t.UTC().Truncate(time.Second), m
		}
	}
	return b, nil
}

// AddVisibleBrightness estimates brightness for each viewing window of a
// satellite with a curated standard magnitude. Without one it leaves the
// passes unchanged: brightness unknown.
func AddVisibleBrightness(ctx context.Context, prop *Propagator, obs Observer, catalogID string, passes []VisiblePass) error {
	standard, ok := LookupStandardMagnitude(catalogID)
	if !ok {
		return nil
	}
	for i := range passes {
		p := &passes[i]
		b, err := estimateBrightness(ctx, prop, obs, standard, p.Peak.Time, p.Start.Time, p.End.Time, nil)
		if err != nil {
			return err
		}
		p.Brightness = b
	}
	return nil
}

// AddPassBrightness estimates brightness for geometric passes. A pass gets an
// estimate only when its highest point is sunlit, above minElevationDeg and in
// a sky at least as dark as maxSunElevationDeg; otherwise there is nothing to
// see there. The brightest point is searched under the same conditions.
func AddPassBrightness(ctx context.Context, prop *Propagator, obs Observer, catalogID string, passes []Pass, minElevationDeg, maxSunElevationDeg float64) error {
	standard, ok := LookupStandardMagnitude(catalogID)
	if !ok {
		return nil
	}
	dark := func(t time.Time) bool { return SunElevationDeg(obs.Lat, obs.Lon, t) <= maxSunElevationDeg }
	for i := range passes {
		p := &passes[i]
		if p.MaxElevationDeg < minElevationDeg || !dark(p.MaxTime) {
			continue
		}
		include := func(t time.Time) bool {
			if !dark(t) {
				return false
			}
			state, err := prop.At(t)
			if err != nil {
				return false
			}
			elevation, _ := lookAngles(state, obs)
			return elevation >= minElevationDeg
		}
		b, err := estimateBrightness(ctx, prop, obs, standard, p.MaxTime, p.Start, p.End, include)
		if err != nil {
			return err
		}
		p.Brightness = b
	}
	return nil
}
