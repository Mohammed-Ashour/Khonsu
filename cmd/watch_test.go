package cmd

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"sync"
	"testing"

	"github.com/urfave/cli/v3"
)

func runWatchCommand(t *testing.T, args ...string) (stdout, stderr string, err error) {
	t.Helper()
	var out, errOut bytes.Buffer
	command := newWatchCommand()
	command.Writer, command.ErrWriter = &out, &errOut
	command.ExitErrHandler = func(context.Context, *cli.Command, error) {}
	err = command.Run(context.Background(), append([]string{"watch"}, args...))
	return out.String(), errOut.String(), err
}

func TestWatchOnceAlertsOnceThenStaysQuiet(t *testing.T) {
	var mu sync.Mutex
	var hooks [][]byte
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		hooks = append(hooks, body)
		mu.Unlock()
	}))
	defer server.Close()
	cache := t.TempDir()
	args := []string{"--once", "--file", tonightFixture, "--lat", "51.48", "--lon", "0", "--cache-dir", cache, "--webhook", server.URL, "--utc"}

	// 20 minutes before the window: nothing is due, and cron gets a quiet success.
	stdout, stderr, err := runWatchCommand(t, append(args, "--time", "2026-10-24T05:01:11Z")...)
	if err != nil || stdout != "" || stderr != "" {
		t.Fatalf("early check = %v, stdout %q, stderr %q", err, stdout, stderr)
	}
	// Within the lead time: one alert on stdout and one webhook POST.
	stdout, _, err = runWatchCommand(t, append(args, "--time", "2026-10-24T05:14:00Z")...)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(stdout, "ISS visible in 9 min · look ") || !strings.Contains(stdout, "may prevent a sighting") {
		t.Fatalf("stdout = %q", stdout)
	}
	// The next cron run remembers it.
	stdout, _, err = runWatchCommand(t, append(args, "--time", "2026-10-24T05:19:00Z")...)
	if err != nil || stdout != "" {
		t.Fatalf("repeat check = %v, %q", err, stdout)
	}
	mu.Lock()
	defer mu.Unlock()
	if len(hooks) != 1 {
		t.Fatalf("got %d webhook posts", len(hooks))
	}
	var doc map[string]any
	if err := json.Unmarshal(hooks[0], &doc); err != nil || doc["kind"] != "watch_alert" || doc["schema_version"] != "1.0" {
		t.Fatalf("webhook payload = %s", hooks[0])
	}
}

func TestWatchOnceJSONLines(t *testing.T) {
	stdout, _, err := runWatchCommand(t, "--once", "--format", "json", "--file", tonightFixture, "--lat", "51.48", "--lon", "0", "--cache-dir", t.TempDir(), "--time", "2026-10-24T05:20:00Z")
	if err != nil {
		t.Fatal(err)
	}
	lines := strings.Split(strings.TrimSuffix(stdout, "\n"), "\n")
	if len(lines) != 1 {
		t.Fatalf("got %d lines: %q", len(lines), stdout)
	}
	var doc struct {
		Kind string `json:"kind"`
		Data struct {
			CatalogID string `json:"catalog_id"`
		} `json:"data"`
	}
	if err := json.Unmarshal([]byte(lines[0]), &doc); err != nil || doc.Kind != "watch_alert" || doc.Data.CatalogID != "25544" {
		t.Fatalf("line = %s (%v)", lines[0], err)
	}
}

func TestWatchOnceFailsWhenASinkFails(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "down", http.StatusServiceUnavailable)
	}))
	defer server.Close()
	cache := t.TempDir()
	args := []string{"--once", "--file", tonightFixture, "--lat", "51.48", "--lon", "0", "--cache-dir", cache, "--ntfy", server.URL + "/topic", "--time", "2026-10-24T05:14:00Z"}
	stdout, _, err := runWatchCommand(t, args...)
	if err == nil || !strings.Contains(err.Error(), "503") {
		t.Fatalf("err = %v", err)
	}
	if !strings.Contains(stdout, "ISS visible") {
		t.Fatalf("stdout alert should still be delivered: %q", stdout)
	}
	// The retry sends only to the failed destination, so stdout stays quiet.
	stdout, _, err = runWatchCommand(t, args...)
	if err == nil || stdout != "" {
		t.Fatalf("retry = %v, %q", err, stdout)
	}
}

func TestWatchRejectsBadInput(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	base := []string{"--once", "--file", tonightFixture, "--cache-dir", t.TempDir()}
	for name, args := range map[string][]string{
		"no observer":       base,
		"one coordinate":    append(base, "--lat", "51"),
		"zero lead":         append(base, "--lat", "51", "--lon", "0", "--lead", "0s"),
		"long lead":         append(base, "--lat", "51", "--lon", "0", "--lead", "13h"),
		"bad webhook":       append(base, "--lat", "51", "--lon", "0", "--webhook", "ftp://example.test/x"),
		"bad ntfy":          append(base, "--lat", "51", "--lon", "0", "--ntfy", "not a topic"),
		"bad id":            append(base, "--lat", "51", "--lon", "0", "abc"),
		"id not in file":    append(base, "--lat", "51", "--lon", "0", "99999"),
		"time without once": {"--file", tonightFixture, "--lat", "51", "--lon", "0", "--time", "2026-10-24T05:14:00Z", "--cache-dir", t.TempDir()},
	} {
		t.Run(name, func(t *testing.T) {
			stdout, _, err := runWatchCommand(t, args...)
			if err == nil || stdout != "" {
				t.Fatalf("err = %v, stdout %q", err, stdout)
			}
		})
	}
}

func TestWatchJSONErrorsGoToStderr(t *testing.T) {
	t.Setenv("XDG_CONFIG_HOME", t.TempDir())
	stdout, stderr, err := runWatchCommand(t, "--once", "--format", "json", "--file", tonightFixture, "--cache-dir", t.TempDir())
	if err == nil || stdout != "" || !strings.Contains(stderr, `"kind":"error"`) {
		t.Fatalf("err = %v, stdout %q, stderr %q", err, stdout, stderr)
	}
}

// The schema check in CI validates docs/fixtures, so the fixture must match
// what watch actually emits.
func TestWatchAlertMatchesDocumentedFixture(t *testing.T) {
	stdout, _, err := runWatchCommand(t, "--once", "--format", "json", "--file", tonightFixture, "--lat", "51.48", "--lon", "0", "--cache-dir", t.TempDir(), "--time", "2026-10-24T05:14:00Z")
	if err != nil {
		t.Fatal(err)
	}
	fixture, err := os.ReadFile("../docs/fixtures/watch-alert-v1.json")
	if err != nil {
		t.Fatal(err)
	}
	var got, want any
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(fixture, &want); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(roundFloats(got), roundFloats(want)) {
		t.Fatalf("watch output differs from the fixture:\n%s", stdout)
	}
}

// roundFloats keeps the comparison independent of the last bits of floating point.
func roundFloats(v any) any {
	switch x := v.(type) {
	case map[string]any:
		for k, e := range x {
			x[k] = roundFloats(e)
		}
	case []any:
		for i, e := range x {
			x[i] = roundFloats(e)
		}
	case float64:
		return math.Round(x*1e6) / 1e6
	}
	return v
}
