package cmd

import (
	"fmt"

	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
	"github.com/Mohammed-Ashour/khonsu/pkg/tui"
	"github.com/urfave/cli/v3"
)

// savedObserver prefers --lat/--lon, then the observer saved by khonsu setup or
// the TUI. passes, tonight and watch share it. The all-zero default observer
// counts as unset, because it would otherwise give confident answers for the wrong place.
func savedObserver(c *cli.Command) (orbit.Observer, error) {
	if c.IsSet("lat") != c.IsSet("lon") {
		return orbit.Observer{}, fmt.Errorf("provide both --lat and --lon")
	}
	var obs orbit.Observer
	if c.IsSet("lat") {
		obs = orbit.Observer{Lat: c.Float("lat"), Lon: c.Float("lon"), Alt: c.Float("alt")}
	} else {
		saved, ok, err := tui.SavedObserver()
		if err != nil {
			return orbit.Observer{}, fmt.Errorf("read observer settings: %w", err)
		}
		if !ok {
			return orbit.Observer{}, fmt.Errorf("no observer location: use --lat and --lon, or save one with khonsu setup")
		}
		obs = saved
		if c.IsSet("alt") {
			obs.Alt = c.Float("alt")
		}
	}
	return obs, obs.Validate()
}
