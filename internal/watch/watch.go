// Package watch alerts before viewing windows. It reuses the tonight planner
// (orbit.PlanVisiblePasses), so an alert and khonsu tonight always agree.
package watch

import (
	"context"
	"errors"
	"fmt"
	"io"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/elements"
	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
	"github.com/Mohammed-Ashour/khonsu/internal/output"
)

const (
	// planHorizon is how far past the lead time each check looks for windows.
	planHorizon = 24 * time.Hour
	// DefaultRecheck is the longest a long-running watcher sleeps. Each wake
	// asks the catalog store for elements, which only reaches the provider
	// when its cache has expired, and recomputes the windows.
	DefaultRecheck = 30 * time.Minute
	// minSleep stops a tight loop even if the clock or plan misbehaves.
	minSleep = 30 * time.Second
	// sinkRetry is how soon a failed delivery is tried again.
	sinkRetry = time.Minute
	// maxBackoff caps the wait after element retrieval keeps failing.
	maxBackoff = 30 * time.Minute
)

// Target is a satellite's elements and where they came from.
type Target struct {
	Record     elements.Record
	Provenance output.Provenance
	Warnings   []output.Warning
}

// Loader returns current elements for a catalog ID. The CLI passes the shared
// catalog store, which honours the cache TTL and provider backoff.
type Loader func(ctx context.Context, id string) (Target, error)

// Clock is the time source; tests replace it.
type Clock interface {
	Now() time.Time
	// Sleep waits for d or until ctx ends, returning ctx.Err() in that case.
	Sleep(ctx context.Context, d time.Duration) error
}

// RealClock uses the system clock.
type RealClock struct{}

func (RealClock) Now() time.Time { return time.Now() }

func (RealClock) Sleep(ctx context.Context, d time.Duration) error {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

// Alert is one viewing window that is about to start.
type Alert struct {
	CatalogID  string
	Name       string
	Pass       orbit.VisiblePass
	Lead       time.Duration
	Criteria   orbit.Visibility
	At         time.Time
	Provenance output.Provenance
	Warnings   []output.Warning
}

// Summary is the short line, matching the calendar: "ISS visible · look SW".
func (a Alert) Summary() string {
	return fmt.Sprintf("%s visible · look %s", output.ShortName(a.Name, a.CatalogID), orbit.CompassPoint(a.Pass.Start.AzimuthDeg))
}

// Title says when, for notifications: "ISS visible in 10 min · look SW".
func (a Alert) Title() string {
	short := output.ShortName(a.Name, a.CatalogID)
	direction := orbit.CompassPoint(a.Pass.Start.AzimuthDeg)
	until := a.Pass.Start.Time.Sub(a.At)
	switch {
	case until <= 0:
		return fmt.Sprintf("%s visible now · look %s", short, direction)
	case until < time.Minute:
		return fmt.Sprintf("%s visible in under a minute · look %s", short, direction)
	default:
		return fmt.Sprintf("%s visible in %d min · look %s", short, int(until.Round(time.Minute)/time.Minute), direction)
	}
}

// Body gives the path and the caveat, with times in loc.
func (a Alert) Body(loc *time.Location) string {
	if loc == nil {
		loc = time.Local
	}
	clock := func(t time.Time) string { return t.In(loc).Format("15:04 MST") }
	last := "ends"
	if a.Pass.EndsInShadow {
		last = "fades"
	}
	p := a.Pass
	return fmt.Sprintf("%s appears %s in the %s at %.0f°, is highest at %s, %.0f° in the %s, and %s at %s in the %s. %s",
		a.Name, clock(p.Start.Time), orbit.CompassPoint(p.Start.AzimuthDeg), p.Start.ElevationDeg,
		clock(p.Peak.Time), p.Peak.ElevationDeg, orbit.CompassPoint(p.Peak.AzimuthDeg),
		last, clock(p.End.Time), orbit.CompassPoint(p.End.AzimuthDeg), output.SightingCaveat)
}

// Watcher checks satellites and sends alerts.
type Watcher struct {
	IDs      []string
	Observer orbit.Observer
	Criteria orbit.Visibility
	Lead     time.Duration
	Load     Loader
	Sinks    []Sink
	State    *State
	Clock    Clock
	// Log receives status lines and warnings. It may be nil.
	Log     io.Writer
	Recheck time.Duration
}

// Result summarises one check.
type Result struct {
	Sent   int
	Failed int
	// Next is the earliest moment another alert could become due.
	Next time.Time
}

// Check looks for windows due within the lead time and delivers them once per
// sink. Element and sink failures are joined in the error after every
// satellite and sink has been tried. The state file's interprocess lock is
// held across the whole check, so overlapping watchers that share the file
// cannot deliver the same alert or lose each other's entries; waiting for the
// lock stops with ctx's error when ctx ends.
func (w *Watcher) Check(ctx context.Context) (Result, error) {
	recheck := w.Recheck
	if recheck <= 0 {
		recheck = DefaultRecheck
	}
	observer := ObserverKey(w.Observer.Lat, w.Observer.Lon)
	var failures []error
	if w.State.path != "" {
		// Serialise check-deliver-save across processes: a second watcher
		// waits here until the first finishes, then reloads below and sees
		// what the first saved. The kernel releases the lock if the holder
		// exits, so a crashed watcher never blocks the next one, and the
		// wait stops when ctx ends, so shutdown is not stuck behind it.
		lock, err := lockState(ctx, w.State.path)
		if err != nil {
			return Result{}, err
		}
		defer func() { _ = lock.Unlock() }()
		// Reload under the lock: another watcher may have saved entries
		// after this one loaded the file, and those count as sent. absorb
		// keeps this watcher's own marks alongside them.
		loaded, err := LoadState(w.State.path)
		if err != nil {
			failures = append(failures, err)
		}
		w.State.absorb(loaded.Entries)
	}
	// Read the clock only after any wait for the lock and the state reload: a
	// watcher that queued behind another check must judge the windows against
	// the time it actually runs, not the stale moment it started waiting.
	now := w.Clock.Now().UTC()
	result := Result{Next: now.Add(recheck)}
	for _, id := range w.IDs {
		target, err := w.Load(ctx, id)
		if err != nil {
			failures = append(failures, fmt.Errorf("%s: %w", id, err))
			continue
		}
		prop, err := orbit.New(target.Record)
		if err != nil {
			failures = append(failures, fmt.Errorf("%s: %w", id, err))
			continue
		}
		passes, err := orbit.PlanVisiblePasses(ctx, prop, w.Observer, now, w.Lead+planHorizon, w.Criteria)
		if err != nil {
			failures = append(failures, fmt.Errorf("%s: %w", id, err))
			continue
		}
		for _, pass := range passes {
			alertAt := pass.Start.Time.Add(-w.Lead)
			if now.Before(alertAt) {
				if alertAt.Before(result.Next) {
					result.Next = alertAt
				}
				continue
			}
			if !now.Before(pass.End.Time) {
				continue
			}
			alert := Alert{CatalogID: target.Record.CatalogID, Name: target.Record.Name, Pass: pass, Lead: w.Lead, Criteria: w.Criteria, At: now, Provenance: target.Provenance, Warnings: target.Warnings}
			for _, sink := range w.Sinks {
				if w.State.Sent(alert.CatalogID, observer, pass.Peak.Time, sink.Name()) {
					continue
				}
				sendCtx, cancel := context.WithTimeout(ctx, sinkTimeout)
				err := sink.Send(sendCtx, alert)
				cancel()
				if err != nil {
					result.Failed++
					failures = append(failures, fmt.Errorf("%s alert for %s: %w", sink.Name(), alert.CatalogID, err))
					if retry := now.Add(sinkRetry); retry.Before(result.Next) {
						result.Next = retry
					}
					continue
				}
				result.Sent++
				w.State.Mark(alert.CatalogID, observer, pass.Peak.Time, sink.Name(), now)
			}
		}
	}
	w.State.Prune(now)
	if err := w.State.Save(); err != nil {
		failures = append(failures, fmt.Errorf("save watch state: %w", err))
	}
	return result, errors.Join(failures...)
}

// Run checks until ctx ends, sleeping until the next alert is due or the
// recheck interval passes. Failures are logged and retried with backoff, so a
// provider outage or a broken webhook never stops the watcher.
func (w *Watcher) Run(ctx context.Context) error {
	backoff := time.Duration(0)
	for {
		result, err := w.Check(ctx)
		if ctx.Err() != nil {
			return nil
		}
		next := result.Next
		if err != nil {
			w.logf("warning: %v", err)
			if result.Sent == 0 && result.Failed == 0 {
				// Nothing was delivered or attempted: back off before asking again.
				backoff = min(max(2*backoff, time.Minute), maxBackoff)
				next = w.Clock.Now().Add(backoff)
			}
		} else {
			backoff = 0
		}
		wait := next.Sub(w.Clock.Now())
		if wait < minSleep {
			wait = minSleep
		}
		if err := w.Clock.Sleep(ctx, wait); err != nil {
			return nil
		}
	}
}

func (w *Watcher) logf(format string, args ...any) {
	if w.Log != nil {
		fmt.Fprintf(w.Log, format+"\n", args...)
	}
}
