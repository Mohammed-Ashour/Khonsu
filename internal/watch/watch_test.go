package watch

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/catalog"
	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
	"github.com/Mohammed-Ashour/khonsu/internal/output"
)

// The ISS fixture has one viewing window from Greenwich on 2026-10-24:
// it appears about 05:22:46Z, peaks at 05:24:46Z and ends about 05:28:06Z.
var greenwich = orbit.Observer{Lat: 51.48, Lon: 0}

func fixtureLoader(t *testing.T) Loader {
	t.Helper()
	records, err := catalog.ReadElements("../../examples/tui-demo/iss.tle")
	if err != nil {
		t.Fatal(err)
	}
	return func(_ context.Context, id string) (Target, error) {
		if id != records[0].CatalogID {
			return Target{}, errors.New("unknown satellite")
		}
		epoch, _ := records[0].Time()
		return Target{Record: records[0], Provenance: output.Provenance{Source: "file", SourceFormat: records[0].SourceFormat, ElementEpoch: epoch, CacheStatus: "none"}}, nil
	}
}

func utc(s string) time.Time {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		panic(err)
	}
	return t
}

type fakeClock struct {
	mu     sync.Mutex
	now    time.Time
	sleeps []time.Duration
	stopAt time.Time
	cancel context.CancelFunc
}

func (c *fakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *fakeClock) Sleep(ctx context.Context, d time.Duration) error {
	c.mu.Lock()
	c.sleeps = append(c.sleeps, d)
	c.now = c.now.Add(d)
	stop := !c.stopAt.IsZero() && c.now.After(c.stopAt)
	c.mu.Unlock()
	if stop && c.cancel != nil {
		c.cancel()
	}
	return ctx.Err()
}

func (c *fakeClock) set(t time.Time) {
	c.mu.Lock()
	c.now = t
	c.mu.Unlock()
}

// recorder is a fake HTTP endpoint that can fail its first requests.
type recorder struct {
	mu       sync.Mutex
	failures int
	requests []*http.Request
	bodies   [][]byte
}

func (r *recorder) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	body, _ := io.ReadAll(req.Body)
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.failures > 0 {
		r.failures--
		http.Error(w, "down", http.StatusInternalServerError)
		return
	}
	r.requests = append(r.requests, req)
	r.bodies = append(r.bodies, body)
}

func (r *recorder) count() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.requests)
}

type harness struct {
	watcher          *Watcher
	clock            *fakeClock
	stdout           *bytes.Buffer
	ntfy, webhook    *recorder
	statePath        string
	ntfyURL, hookURL string
}

func newHarness(t *testing.T, start time.Time) *harness {
	t.Helper()
	h := &harness{clock: &fakeClock{now: start}, stdout: &bytes.Buffer{}, ntfy: &recorder{}, webhook: &recorder{}}
	ntfyServer := httptest.NewServer(h.ntfy)
	hookServer := httptest.NewServer(h.webhook)
	t.Cleanup(ntfyServer.Close)
	t.Cleanup(hookServer.Close)
	h.ntfyURL, h.hookURL = ntfyServer.URL+"/khonsu-test", hookServer.URL+"/hook"
	h.statePath = filepath.Join(t.TempDir(), "watch", "alerts.json")
	h.watcher = h.newWatcher(t)
	return h
}

// newWatcher builds a watcher on the same state file, as a restart would.
func (h *harness) newWatcher(t *testing.T) *Watcher {
	t.Helper()
	state, err := LoadState(h.statePath)
	if err != nil {
		t.Fatal(err)
	}
	return &Watcher{
		IDs: []string{"25544"}, Observer: greenwich, Criteria: orbit.DefaultVisibility(), Lead: 10 * time.Minute,
		Load:  fixtureLoader(t),
		Sinks: []Sink{JSONSink{W: h.stdout}, NtfySink{URL: h.ntfyURL, Location: time.UTC}, WebhookSink{URL: h.hookURL}},
		State: state, Clock: h.clock,
	}
}

func TestCheckWaitsUntilTheLeadTime(t *testing.T) {
	h := newHarness(t, utc("2026-10-24T05:01:11Z"))
	result, err := h.watcher.Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if result.Sent != 0 || h.stdout.Len() != 0 || h.ntfy.count() != 0 {
		t.Fatalf("sent an alert 20 minutes early: %+v", result)
	}
	// The window appears about 05:22:46Z, so its alert is due about 05:12:46Z.
	if want := utc("2026-10-24T05:12:46Z"); result.Next.Sub(want).Abs() > 10*time.Second {
		t.Fatalf("next check %s, want about %s", result.Next, want)
	}
}

func TestCheckSendsToEverySinkOnceAcrossRestarts(t *testing.T) {
	h := newHarness(t, utc("2026-10-24T05:14:00Z"))
	result, err := h.watcher.Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if result.Sent != 3 {
		t.Fatalf("sent %d alerts, want one per sink", result.Sent)
	}

	// JSON sink: one compact v1 envelope on one line.
	line := strings.TrimSuffix(h.stdout.String(), "\n")
	if strings.Contains(line, "\n") {
		t.Fatalf("JSON alert spans lines: %q", line)
	}
	var doc struct {
		SchemaVersion string                  `json:"schema_version"`
		Kind          string                  `json:"kind"`
		Data          output.WatchAlertRecord `json:"data"`
		Provenance    map[string]any          `json:"provenance"`
		Warnings      []any                   `json:"warnings"`
	}
	if err := json.Unmarshal([]byte(line), &doc); err != nil {
		t.Fatal(err)
	}
	if doc.SchemaVersion != "1.0" || doc.Kind != "watch_alert" || doc.Data.CatalogID != "25544" || doc.Data.LeadSeconds != 600 || doc.Warnings == nil {
		t.Fatalf("envelope = %+v", doc)
	}
	if doc.Data.StartsInSeconds < 500 || doc.Data.StartsInSeconds > 560 || !strings.HasPrefix(doc.Data.Summary, "ISS visible · look ") {
		t.Fatalf("alert data = %+v", doc.Data)
	}
	if strings.Contains(line, "51.48") || strings.Contains(line, "observer") {
		t.Fatal("alert carries the observer's location")
	}

	// ntfy: plain-text body, encoded title and a tag.
	req := h.ntfy.requests[0]
	title, err := new(mime.WordDecoder).DecodeHeader(req.Header.Get("Title"))
	if err != nil || !strings.HasPrefix(title, "ISS visible in 9 min · look ") {
		t.Fatalf("ntfy title = %q (%v)", title, err)
	}
	if req.Method != http.MethodPost || req.URL.Path != "/khonsu-test" || req.Header.Get("Tags") != "artificial_satellite" {
		t.Fatalf("ntfy request = %s %s %v", req.Method, req.URL.Path, req.Header)
	}
	if body := string(h.ntfy.bodies[0]); !strings.Contains(body, "appears 05:22 UTC") || !strings.Contains(body, output.SightingCaveat) {
		t.Fatalf("ntfy body = %q", body)
	}

	// Webhook: the same envelope as JSON.
	if got := h.webhook.requests[0].Header.Get("Content-Type"); got != "application/json" {
		t.Fatalf("webhook Content-Type = %q", got)
	}
	var hook map[string]any
	if err := json.Unmarshal(h.webhook.bodies[0], &hook); err != nil || hook["kind"] != "watch_alert" {
		t.Fatalf("webhook body = %s (%v)", h.webhook.bodies[0], err)
	}

	// Later checks, including from a restarted watcher, send nothing new.
	h.clock.set(utc("2026-10-24T05:20:00Z"))
	if result, err := h.watcher.Check(context.Background()); err != nil || result.Sent != 0 {
		t.Fatalf("repeat check = %+v, %v", result, err)
	}
	restarted := h.newWatcher(t)
	h.clock.set(utc("2026-10-24T05:23:00Z"))
	if result, err := restarted.Check(context.Background()); err != nil || result.Sent != 0 {
		t.Fatalf("restarted check = %+v, %v", result, err)
	}
	if h.ntfy.count() != 1 || h.webhook.count() != 1 {
		t.Fatalf("deliveries ntfy=%d webhook=%d", h.ntfy.count(), h.webhook.count())
	}
}

func TestFailedSinkIsRetriedAlone(t *testing.T) {
	h := newHarness(t, utc("2026-10-24T05:14:00Z"))
	h.webhook.failures = 1
	result, err := h.watcher.Check(context.Background())
	if err == nil || result.Sent != 2 || result.Failed != 1 {
		t.Fatalf("first check = %+v, %v", result, err)
	}
	if want := utc("2026-10-24T05:15:00Z"); !result.Next.Equal(want) {
		t.Fatalf("retry at %s, want %s", result.Next, want)
	}
	h.clock.set(utc("2026-10-24T05:15:00Z"))
	result, err = h.watcher.Check(context.Background())
	if err != nil || result.Sent != 1 {
		t.Fatalf("retry = %+v, %v", result, err)
	}
	if h.ntfy.count() != 1 || h.webhook.count() != 1 || strings.Count(h.stdout.String(), "\n") != 1 {
		t.Fatalf("deliveries ntfy=%d webhook=%d stdout=%q", h.ntfy.count(), h.webhook.count(), h.stdout.String())
	}
}

func TestNoAlertAfterTheWindowEnds(t *testing.T) {
	h := newHarness(t, utc("2026-10-24T05:29:00Z"))
	if result, err := h.watcher.Check(context.Background()); err != nil || result.Sent != 0 {
		t.Fatalf("check after the window = %+v, %v", result, err)
	}
}

func TestRunAlertsOnceWithoutATightLoop(t *testing.T) {
	h := newHarness(t, utc("2026-10-24T04:00:00Z"))
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	h.clock.stopAt, h.clock.cancel = utc("2026-10-24T08:00:00Z"), cancel
	if err := h.watcher.Run(ctx); err != nil {
		t.Fatal(err)
	}
	if h.ntfy.count() != 1 || h.webhook.count() != 1 || strings.Count(h.stdout.String(), "\n") != 1 {
		t.Fatalf("deliveries ntfy=%d webhook=%d stdout=%q", h.ntfy.count(), h.webhook.count(), h.stdout.String())
	}
	if len(h.clock.sleeps) > 20 {
		t.Fatalf("%d wakes in four hours", len(h.clock.sleeps))
	}
	for _, d := range h.clock.sleeps {
		if d < minSleep || d > DefaultRecheck {
			t.Fatalf("slept %s", d)
		}
	}
}

func TestRunBacksOffWhenElementsFail(t *testing.T) {
	h := newHarness(t, utc("2026-10-24T04:00:00Z"))
	calls := 0
	h.watcher.Load = func(context.Context, string) (Target, error) {
		calls++
		return Target{}, errors.New("provider unavailable")
	}
	var log bytes.Buffer
	h.watcher.Log = &log
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	h.clock.stopAt, h.clock.cancel = utc("2026-10-24T07:00:00Z"), cancel
	if err := h.watcher.Run(ctx); err != nil {
		t.Fatal(err)
	}
	want := []time.Duration{time.Minute, 2 * time.Minute, 4 * time.Minute, 8 * time.Minute, 16 * time.Minute, 30 * time.Minute}
	for i, d := range want {
		if i >= len(h.clock.sleeps) || h.clock.sleeps[i].Round(time.Second) != d {
			t.Fatalf("sleeps = %v, want to start with %v", h.clock.sleeps, want)
		}
	}
	if calls > 12 || !strings.Contains(log.String(), "provider unavailable") {
		t.Fatalf("calls=%d log=%q", calls, log.String())
	}
}

func TestStateToleratesShiftedEstimatesAndPrunes(t *testing.T) {
	s, err := LoadState(filepath.Join(t.TempDir(), "alerts.json"))
	if err != nil {
		t.Fatal(err)
	}
	peak := utc("2026-10-24T05:24:46Z")
	key := ObserverKey(51.48, 0)
	s.Mark("25544", key, peak, "ntfy", peak)
	for shift, want := range map[time.Duration]bool{45 * time.Second: true, -3 * time.Minute: true, 95 * time.Minute: false} {
		if got := s.Sent("25544", key, peak.Add(shift), "ntfy"); got != want {
			t.Errorf("shift %s: sent=%t, want %t", shift, got, want)
		}
	}
	if s.Sent("25544", key, peak, "webhook") || s.Sent("25545", key, peak, "ntfy") || s.Sent("25544", ObserverKey(40.7, -74), peak, "ntfy") {
		t.Error("state matched another sink, satellite or place")
	}
	s.Prune(peak.Add(49 * time.Hour))
	if len(s.Entries) != 0 {
		t.Fatalf("prune kept %v", s.Entries)
	}
	if ObserverKey(-0.001, 0) != ObserverKey(0.001, 0) {
		t.Error("observer key differs across the equator rounding")
	}
}

func TestDamagedStateIsReplaced(t *testing.T) {
	path := filepath.Join(t.TempDir(), "alerts.json")
	s, _ := LoadState(path)
	s.Mark("25544", "x", utc("2026-10-24T05:24:46Z"), "ntfy", utc("2026-10-24T05:14:00Z"))
	if err := s.Save(); err != nil {
		t.Fatal(err)
	}
	if loaded, err := LoadState(path); err != nil || len(loaded.Entries) != 1 {
		t.Fatalf("round trip = %+v, %v", loaded, err)
	}
	if err := writeFile(path, "{not json"); err != nil {
		t.Fatal(err)
	}
	loaded, err := LoadState(path)
	if err == nil || loaded == nil || len(loaded.Entries) != 0 {
		t.Fatalf("damaged state = %+v, %v", loaded, err)
	}
}

func TestNtfyURL(t *testing.T) {
	for in, want := range map[string]string{
		"my-topic":                     "https://ntfy.sh/my-topic",
		"https://ntfy.example.org/sky": "https://ntfy.example.org/sky",
	} {
		if got, err := NtfyURL(in); err != nil || got != want {
			t.Errorf("NtfyURL(%q) = %q, %v", in, got, err)
		}
	}
	for _, bad := range []string{"", "ftp://x/y", "not a topic", "/relative"} {
		if _, err := NtfyURL(bad); err == nil {
			t.Errorf("NtfyURL(%q) accepted", bad)
		}
	}
}

func TestTextSinkAndTitles(t *testing.T) {
	pass := orbit.VisiblePass{
		Start: orbit.LookPoint{Time: utc("2026-10-24T05:22:46Z"), AzimuthDeg: 225, ElevationDeg: 12},
		Peak:  orbit.LookPoint{Time: utc("2026-10-24T05:24:46Z"), AzimuthDeg: 180, ElevationDeg: 45},
		End:   orbit.LookPoint{Time: utc("2026-10-24T05:28:06Z"), AzimuthDeg: 90, ElevationDeg: 15}, EndsInShadow: true,
	}
	a := Alert{CatalogID: "25544", Name: "ISS (ZARYA)", Pass: pass, At: utc("2026-10-24T05:12:46Z")}
	var out bytes.Buffer
	if err := (TextSink{W: &out, Location: time.UTC}).Send(context.Background(), a); err != nil {
		t.Fatal(err)
	}
	want := "ISS visible in 10 min · look SW\n  ISS (ZARYA) appears 05:22 UTC in the SW at 12°, is highest at 05:24 UTC, 45° in the S, and fades at 05:28 UTC in the E. " + output.SightingCaveat + "\n"
	if out.String() != want {
		t.Fatalf("text alert:\n%q\nwant\n%q", out.String(), want)
	}
	a.At = utc("2026-10-24T05:23:00Z")
	if got := a.Title(); got != "ISS visible now · look SW" {
		t.Fatalf("title = %q", got)
	}
	a.At = utc("2026-10-24T05:22:30Z")
	if got := a.Title(); got != "ISS visible in under a minute · look SW" {
		t.Fatalf("title = %q", got)
	}
}
