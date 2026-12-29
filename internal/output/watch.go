package output

import (
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
)

// WatchAlertKind is the envelope kind of a khonsu watch alert.
const WatchAlertKind = "watch_alert"

// WatchAlertRecord announces one upcoming viewing window. It leaves out the
// observer's coordinates, because alerts are often sent to other services.
type WatchAlertRecord struct {
	Name                   string            `json:"name"`
	CatalogID              string            `json:"catalog_id"`
	Summary                string            `json:"summary"`
	AlertAt                time.Time         `json:"alert_at"`
	LeadSeconds            float64           `json:"lead_seconds"`
	StartsInSeconds        float64           `json:"starts_in_seconds"`
	MinimumElevationDeg    float64           `json:"minimum_elevation_deg"`
	MaximumSunElevationDeg float64           `json:"maximum_sun_elevation_deg"`
	Pass                   VisiblePassRecord `json:"pass"`
}

// WatchAlertV1 builds the transport record. starts_in_seconds is zero when the
// window has already begun.
func WatchAlertV1(name, id, summary string, at time.Time, lead time.Duration, criteria orbit.Visibility, pass orbit.VisiblePass) WatchAlertRecord {
	startsIn := pass.Start.Time.Sub(at).Round(time.Second)
	if startsIn < 0 {
		startsIn = 0
	}
	point := func(p orbit.LookPoint) LookPointRecord {
		return LookPointRecord{p.Time.UTC(), p.AzimuthDeg, p.ElevationDeg}
	}
	return WatchAlertRecord{
		Name: name, CatalogID: id, Summary: summary,
		AlertAt:     at.UTC().Truncate(time.Second),
		LeadSeconds: lead.Seconds(), StartsInSeconds: startsIn.Seconds(),
		MinimumElevationDeg: criteria.MinElevationDeg, MaximumSunElevationDeg: criteria.MaxSunElevationDeg,
		Pass: VisiblePassRecord{point(pass.Start), point(pass.Peak), point(pass.End), pass.EndsInShadow},
	}
}
