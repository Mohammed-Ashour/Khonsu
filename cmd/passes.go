package cmd

import (
	"context"
	"fmt"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
	"github.com/Mohammed-Ashour/khonsu/internal/output"
	"github.com/urfave/cli/v3"
)

func init() { RootCmd.Commands = append(RootCmd.Commands, newPassesCommand()) }
func newPassesCommand() *cli.Command {
	flags := append(sourceFlags(), machineFlags("ics")...)
	flags = append(flags, &cli.StringFlag{Name: "time", Usage: "Window start in RFC3339 (default: now)"}, &cli.FloatFlag{Name: "lat", Usage: "Observer latitude in degrees (default: saved settings)"}, &cli.FloatFlag{Name: "lon", Usage: "Observer longitude in degrees (default: saved settings)"}, &cli.FloatFlag{Name: "alt", Usage: "Observer altitude in km"}, &cli.DurationFlag{Name: "duration", Value: 24 * time.Hour, Usage: "Forecast duration, up to 720h"}, &cli.DurationFlag{Name: "step", Value: time.Minute, Usage: "Sampling interval, at least 1s"}, &cli.FloatFlag{Name: "min-elevation", Value: 0, Usage: "Elevation mask in degrees: passes rise and set at this height, and lower passes are left out"})
	return &cli.Command{Name: "passes", Usage: "Estimate passes above the observer's horizon", ArgsUsage: "[NORAD-ID]", Flags: flags, Action: planPasses}
}
func planPasses(ctx context.Context, c *cli.Command) error {
	if err := checkFormat(c, "ics"); err != nil {
		return commandError(c, err)
	}
	instant, err := evaluationTime(c, false)
	if err != nil {
		return commandError(c, err)
	}
	obs, err := savedObserver(c)
	if err != nil {
		return commandError(c, err)
	}
	record, p, warnings, err := loadElement(ctx, c)
	if err != nil {
		return commandError(c, err)
	}
	duration, step, minElevation := c.Duration("duration"), c.Duration("step"), c.Float("min-elevation")
	if err := orbit.ValidateMinElevation(minElevation); err != nil {
		return commandError(c, err)
	}
	sat, err := orbit.New(record)
	if err != nil {
		return commandError(c, err)
	}
	passes, err := orbit.PlanPassesAboveContext(ctx, sat, obs, instant, duration, step, minElevation)
	if err != nil {
		return commandError(c, err)
	}
	if err := output.AddPassBrightness(ctx, sat, obs, record.CatalogID, passes, minElevation); err != nil {
		return commandError(c, err)
	}
	result := output.PassPlanV1(record.CatalogID, obs, instant, duration, step, minElevation, passes)
	warnings = append(warnings, output.Warning{Code: "sampled_passes", Message: "Pass events are estimates, and a pass shorter than the sampling step can be missed. Use khonsu tonight for naked-eye visibility."})
	switch c.String("format") {
	case "json":
		return emitResult(c, "passes", result, p, warnings)
	case "ics":
		printWarnings(c, warnings)
		return writeCalendar(c, output.PassesCalendar(record.Name, record.CatalogID, passes, time.Now()))
	}
	printWarnings(c, warnings)
	fmt.Fprintf(c.Writer, "Pass estimates for %s (%s), %s through %s\n", record.Name, record.CatalogID, result.WindowStart.Format(time.RFC3339), result.WindowEnd.Format(time.RFC3339))
	if minElevation > 0 {
		fmt.Fprintf(c.Writer, "Rise and set are where it crosses %g° elevation.\n", minElevation)
	}
	for i, pass := range result.Passes {
		line := fmt.Sprintf("%s to %s | %s to %s | max %.2f° %s at %s | clipped start=%t end=%t", pass.Start.Format(time.RFC3339), pass.End.Format(time.RFC3339), orbit.CompassPoint(pass.StartAzimuthDeg), orbit.CompassPoint(pass.EndAzimuthDeg), pass.MaximumElevationDeg, orbit.CompassPoint(pass.MaximumAzimuthDeg), pass.MaximumAt.Format(time.RFC3339), pass.StartClipped, pass.EndClipped)
		if b := passes[i].Brightness; b != nil {
			line += " | " + output.BrightnessPhrase(b)
		}
		fmt.Fprintln(c.Writer, line)
	}
	if len(passes) == 0 {
		if minElevation > 0 {
			fmt.Fprintf(c.Writer, "No passes above %g° in this window.\n", minElevation)
		} else {
			fmt.Fprintln(c.Writer, "No passes above the horizon in this window.")
		}
	}
	return nil
}
