package server

import (
	"encoding/json"
	"net/http"

	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
)

// AppSettings are the CLI and TUI settings the web app can use as defaults.
type AppSettings struct {
	// Observer is the saved location, or nil when none is saved.
	Observer *orbit.Observer
	// Name optionally labels the observer.
	Name string
	// UTC is the saved time-zone choice, or nil when there is none.
	UTC *bool
}

type observerJSON struct {
	Lat  float64 `json:"lat"`
	Lon  float64 `json:"lon"`
	Alt  float64 `json:"alt"`
	Name string  `json:"name,omitempty"`
}

type settingsJSON struct {
	Observer *observerJSON `json:"observer"`
	UTC      *bool         `json:"utc,omitempty"`
}

// settingsHandler serves /api/v1/settings. The saved observer is shared only
// when the server listens on loopback: on any other address, anyone who can
// reach the server could read where the user lives. The browser's own saved
// location still overrides this default.
func settingsHandler(load func() (AppSettings, error), loopback bool) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/settings" {
			http.NotFound(w, r)
			return
		}
		response := settingsJSON{}
		if load != nil {
			// An unreadable settings file is not the browser's problem: it keeps
			// its own location, so answer with no default.
			if saved, err := load(); err == nil {
				response.UTC = saved.UTC
				if loopback && saved.Observer != nil && saved.Observer.Validate() == nil {
					response.Observer = &observerJSON{saved.Observer.Lat, saved.Observer.Lon, saved.Observer.Alt, saved.Name}
				}
			}
		}
		body, err := json.Marshal(response)
		if err != nil {
			writeFailure(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(append(body, '\n'))
	})
}
