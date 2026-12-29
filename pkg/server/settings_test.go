package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/catalog"
	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
)

func savedSettings() (AppSettings, error) {
	utc := true
	return AppSettings{Observer: &orbit.Observer{Lat: 51.48, Lon: -0.01, Alt: 0.05}, UTC: &utc}, nil
}

func getSettings(t *testing.T, handler http.Handler) (int, http.Header, string) {
	t.Helper()
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, "/api/v1/settings", nil))
	return recorder.Code, recorder.Header(), recorder.Body.String()
}

func TestSettingsHandler(t *testing.T) {
	for _, tc := range []struct {
		name     string
		load     func() (AppSettings, error)
		loopback bool
		want     string
	}{
		{"loopback shares the observer", savedSettings, true, `{"observer":{"lat":51.48,"lon":-0.01,"alt":0.05},"utc":true}`},
		{"other address hides it", savedSettings, false, `{"observer":null,"utc":true}`},
		{"nothing saved", func() (AppSettings, error) { return AppSettings{}, nil }, true, `{"observer":null}`},
		{"unreadable settings", func() (AppSettings, error) { return AppSettings{}, errors.New("bad yaml") }, true, `{"observer":null}`},
		{"no settings source", nil, true, `{"observer":null}`},
		{"invalid observer", func() (AppSettings, error) {
			return AppSettings{Observer: &orbit.Observer{Lat: 95}}, nil
		}, true, `{"observer":null}`},
		{"named observer", func() (AppSettings, error) {
			return AppSettings{Observer: &orbit.Observer{Lat: 1, Lon: 2}, Name: "Home"}, nil
		}, true, `{"observer":{"lat":1,"lon":2,"alt":0,"name":"Home"}}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			status, header, body := getSettings(t, settingsHandler(tc.load, tc.loopback))
			if status != http.StatusOK || strings.TrimSpace(body) != tc.want {
				t.Fatalf("%d %s, want %s", status, body, tc.want)
			}
			if header.Get("Cache-Control") != "no-store" || header.Get("Content-Type") != "application/json" {
				t.Fatalf("headers = %v", header)
			}
		})
	}
}

func TestDefaultAppHandlerNeverSharesTheObserver(t *testing.T) {
	status, _, body := getSettings(t, appHandler(t))
	if status != http.StatusOK || strings.TrimSpace(body) != `{"observer":null}` {
		t.Fatalf("%d %s", status, body)
	}
}

// serveSettings starts the real app on addr and returns its settings response.
func serveSettings(t *testing.T, addr string) map[string]any {
	t.Helper()
	records, err := catalog.ReadElements("../../examples/tui-demo/iss.tle")
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	ready := make(chan string, 1)
	done := make(chan error, 1)
	go func() {
		done <- ServeApp(ctx, AppOptions{Addr: addr, UI: fstest.MapFS{"index.html": {Data: []byte("app")}}, Records: records, Settings: savedSettings, OnReady: func(url string) { ready <- url }})
	}()
	t.Cleanup(func() {
		cancel()
		<-done
	})
	var url string
	select {
	case url = <-ready:
	case err := <-done:
		t.Skipf("cannot listen on %s: %v", addr, err)
	case <-time.After(5 * time.Second):
		t.Fatal("server did not start")
	}
	resp, err := http.Get(url + "/api/v1/settings")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	var doc map[string]any
	if err := json.Unmarshal(body, &doc); err != nil {
		t.Fatalf("%v: %s", err, body)
	}
	return doc
}

func TestServeAppSharesObserverOnlyOnLoopback(t *testing.T) {
	loopback := serveSettings(t, "127.0.0.1:0")
	if observer, ok := loopback["observer"].(map[string]any); !ok || observer["lat"] != 51.48 {
		t.Fatalf("loopback settings = %v", loopback)
	}
	wildcard := serveSettings(t, "0.0.0.0:0")
	if wildcard["observer"] != nil {
		t.Fatalf("a server on every interface shared the observer: %v", wildcard)
	}
}
