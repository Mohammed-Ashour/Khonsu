package cmd

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"slices"
	"strings"
	"syscall"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/catalog"
	"github.com/Mohammed-Ashour/khonsu/internal/elements"
	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
	"github.com/Mohammed-Ashour/khonsu/internal/output"
	"github.com/Mohammed-Ashour/khonsu/internal/watch"
	"github.com/urfave/cli/v3"
)

const maxWatchLead = 12 * time.Hour

func init() { RootCmd.Commands = append(RootCmd.Commands, newWatchCommand()) }

func newWatchCommand() *cli.Command {
	defaults := orbit.DefaultVisibility()
	flags := append(cacheFlags(), &cli.StringFlag{Name: "file", Usage: "Watch satellites from a local TLE or GP JSON file instead of fetching them"})
	flags = append(flags, machineFlags()...)
	flags = append(flags,
		&cli.FloatFlag{Name: "lat", Usage: "Observer latitude in degrees (default: saved settings)"},
		&cli.FloatFlag{Name: "lon", Usage: "Observer longitude in degrees (default: saved settings)"},
		&cli.FloatFlag{Name: "alt", Usage: "Observer altitude in km"},
		&cli.DurationFlag{Name: "lead", Aliases: []string{"before"}, Value: 10 * time.Minute, Usage: "Alert this long before each viewing window starts"},
		&cli.BoolFlag{Name: "once", Usage: "Check once and exit, for cron or a systemd timer"},
		&cli.StringFlag{Name: "ntfy", Usage: "Also post alerts to this ntfy topic URL, or a topic name on ntfy.sh"},
		&cli.StringFlag{Name: "webhook", Usage: "Also POST each alert as v1 JSON to this URL"},
		&cli.FloatFlag{Name: "min-elevation", Value: defaults.MinElevationDeg, Usage: "Lowest useful elevation in degrees"},
		&cli.FloatFlag{Name: "max-sun-elevation", Value: defaults.MaxSunElevationDeg, Usage: "Highest Sun elevation that counts as dark, in degrees"},
		&cli.BoolFlag{Name: "utc", Usage: "Write alert times in UTC instead of local time"},
		&cli.StringFlag{Name: "time", Usage: "With --once, check as of this RFC3339 time instead of now"},
	)
	return &cli.Command{
		Name:      "watch",
		Usage:     "Alert before viewing windows, on stdout, ntfy or a webhook",
		ArgsUsage: "[NORAD-ID...]",
		Description: "Watches the given satellites (default: the ISS) from your saved location or --lat/--lon, and alerts --lead before each viewing window, using the same estimates as khonsu tonight. " +
			"It runs until stopped, or checks once with --once. Each pass alerts once per destination, also across restarts; sent alerts are remembered in the cache directory. " +
			"Brightness, weather and obstructions are not considered.",
		Flags:  flags,
		Action: runWatch,
	}
}

func runWatch(ctx context.Context, c *cli.Command) error {
	if err := checkFormat(c); err != nil {
		return commandError(c, err)
	}
	w, err := newWatcher(ctx, c)
	if err != nil {
		return commandError(c, err)
	}
	if c.Bool("once") {
		if _, err := w.Check(ctx); err != nil {
			return commandError(c, err)
		}
		return nil
	}
	if c.IsSet("time") {
		return commandError(c, fmt.Errorf("--time only works with --once"))
	}
	ctx, stop := signal.NotifyContext(ctx, os.Interrupt, syscall.SIGTERM)
	defer stop()
	fmt.Fprintf(c.ErrWriter, "Watching %s; alerting %s before each viewing window. Press Ctrl+C to stop.\n", strings.Join(w.IDs, ", "), strings.TrimSuffix(c.Duration("lead").String(), "0s"))
	return w.Run(ctx)
}

func newWatcher(ctx context.Context, c *cli.Command) (*watch.Watcher, error) {
	lead := c.Duration("lead")
	if lead <= 0 || lead > maxWatchLead {
		return nil, fmt.Errorf("--lead must be greater than zero and at most %s", maxWatchLead)
	}
	obs, err := savedObserver(c)
	if err != nil {
		return nil, err
	}
	criteria := orbit.Visibility{MinElevationDeg: c.Float("min-elevation"), MaxSunElevationDeg: c.Float("max-sun-elevation")}
	if err := criteria.Validate(); err != nil {
		return nil, err
	}
	var clock watch.Clock = watch.RealClock{}
	if c.IsSet("time") {
		at, err := evaluationTime(c, false)
		if err != nil {
			return nil, err
		}
		clock = fixedClock{at}
	}
	ids, load, err := watchTargets(ctx, c)
	if err != nil {
		return nil, err
	}
	location := time.Local
	if c.Bool("utc") {
		location = time.UTC
	}
	sinks := []watch.Sink{watch.TextSink{W: c.Writer, Location: location}}
	if c.String("format") == "json" {
		sinks = []watch.Sink{watch.JSONSink{W: c.Writer}}
	}
	if value := c.String("ntfy"); value != "" {
		u, err := watch.NtfyURL(value)
		if err != nil {
			return nil, err
		}
		sinks = append(sinks, watch.NtfySink{URL: u, Location: location})
	}
	if value := c.String("webhook"); value != "" {
		u, err := watch.HTTPURL("webhook", value)
		if err != nil {
			return nil, err
		}
		sinks = append(sinks, watch.WebhookSink{URL: u})
	}
	cacheDir := c.String("cache-dir")
	if cacheDir == "" {
		if cacheDir, err = catalog.DefaultCacheDir(); err != nil {
			return nil, fmt.Errorf("find the cache directory for watch state: %w", err)
		}
	}
	state, err := watch.LoadState(filepath.Join(cacheDir, "watch", "alerts.json"))
	if err != nil {
		fmt.Fprintln(c.ErrWriter, "warning:", err)
	}
	return &watch.Watcher{IDs: ids, Observer: obs, Criteria: criteria, Lead: lead, Load: load, Sinks: sinks, State: state, Clock: clock, Log: c.ErrWriter}, nil
}

// watchTargets returns the IDs to watch and how to load them. Live IDs go
// through the shared catalog store, so its cache TTL limits provider requests.
func watchTargets(ctx context.Context, c *cli.Command) ([]string, watch.Loader, error) {
	var ids []string
	for _, arg := range c.Args().Slice() {
		if err := validateNoradID(arg); err != nil {
			return nil, nil, err
		}
		if id := strings.TrimLeft(strings.TrimSpace(arg), "0"); !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	if file := c.String("file"); file != "" {
		if file == "-" {
			return nil, nil, fmt.Errorf("watch reads --file from a path, not stdin")
		}
		records, err := catalog.ReadElements(file)
		if err != nil {
			return nil, nil, err
		}
		byID := map[string]elements.Record{}
		for _, r := range records {
			byID[r.CatalogID] = r
			if c.Args().Len() == 0 && !slices.Contains(ids, r.CatalogID) {
				ids = append(ids, r.CatalogID)
			}
		}
		for _, id := range ids {
			if _, ok := byID[id]; !ok {
				return nil, nil, fmt.Errorf("%s is not in %s", id, file)
			}
		}
		return ids, func(_ context.Context, id string) (watch.Target, error) {
			r := byID[id]
			epoch, err := r.Time()
			if err != nil {
				return watch.Target{}, err
			}
			return watch.Target{Record: r, Provenance: output.Provenance{Source: "file", SourceFormat: r.SourceFormat, ElementEpoch: epoch, CacheStatus: "none"}}, nil
		}, nil
	}
	if len(ids) == 0 {
		ids = []string{defaultTonightID}
	}
	store := commandStore(c)
	return ids, func(ctx context.Context, id string) (watch.Target, error) {
		record, meta, err := store.FetchElementByNorad(ctx, id)
		if err != nil {
			return watch.Target{}, err
		}
		epoch, err := record.Time()
		if err != nil {
			return watch.Target{}, err
		}
		fetched := meta.FetchedAt.UTC()
		p := output.Provenance{Source: "celestrak", SourceFormat: record.SourceFormat, ElementEpoch: epoch, FetchedAt: &fetched, CacheStatus: "fetched"}
		var warnings []output.Warning
		if meta.FromCache {
			p.CacheStatus = "fresh"
		}
		if meta.Stale {
			p.CacheStatus = "stale"
			warnings = append(warnings, output.Warning{Code: "stale_elements", Message: meta.Warning})
		}
		return watch.Target{Record: record, Provenance: p, Warnings: warnings}, nil
	}, nil
}

// fixedClock serves --time for --once.
type fixedClock struct{ at time.Time }

func (f fixedClock) Now() time.Time { return f.at }

func (f fixedClock) Sleep(ctx context.Context, _ time.Duration) error { return ctx.Err() }
