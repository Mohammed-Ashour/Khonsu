package watch

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
)

func TestStateLockRoundTrip(t *testing.T) {
	// The parent directory does not exist yet; locking creates it.
	path := filepath.Join(t.TempDir(), "watch", "alerts.json")
	l, err := lockState(context.Background(), path)
	if err != nil {
		t.Fatal(err)
	}
	if err := l.Unlock(); err != nil {
		t.Fatal(err)
	}
	// The sidecar file stays in place, and the next watcher can lock again.
	if _, err := os.Stat(path + ".lock"); err != nil {
		t.Fatalf("sidecar lock file not kept after unlock: %v", err)
	}
	l2, err := lockState(context.Background(), path)
	if err != nil {
		t.Fatalf("re-lock after unlock: %v", err)
	}
	if err := l2.Unlock(); err != nil {
		t.Fatal(err)
	}
}

func TestAbsorbMergesWithoutDuplicates(t *testing.T) {
	peak := utc("2026-10-24T05:24:46Z")
	s := &State{Version: stateVersion}
	s.Mark("25544", "obs", peak, "ntfy", peak)

	// The same entry as a reload from disk returns it must not duplicate:
	// round-trip through JSON, and put the same instant in another zone.
	b, err := json.Marshal(s)
	if err != nil {
		t.Fatal(err)
	}
	var loaded State
	if err := json.Unmarshal(b, &loaded); err != nil {
		t.Fatal(err)
	}
	loaded.Entries[0].Peak = loaded.Entries[0].Peak.In(time.FixedZone("CEST", 2*60*60))
	loaded.Entries[0].SentAt = loaded.Entries[0].SentAt.In(time.FixedZone("CEST", 2*60*60))
	s.absorb(loaded.Entries)
	if len(s.Entries) != 1 {
		t.Fatalf("absorb duplicated a reloaded entry: %+v", s.Entries)
	}

	// A genuinely different pass is added, and re-absorbing grows nothing.
	other := Entry{CatalogID: "25544", Observer: "obs", Peak: peak.Add(2 * time.Hour), Sink: "ntfy", SentAt: peak}
	s.absorb([]Entry{other})
	s.absorb([]Entry{other, loaded.Entries[0]})
	if len(s.Entries) != 2 {
		t.Fatalf("absorb kept %d entries, want 2: %+v", len(s.Entries), s.Entries)
	}
}

// appendSink records each delivery as one line in a file, so a helper process
// can report what it sent to the test that spawned it.
type appendSink struct{ path string }

func (appendSink) Name() string { return "append" }

func (s appendSink) Send(_ context.Context, a Alert) error {
	f, err := os.OpenFile(s.path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = fmt.Fprintln(f, a.CatalogID)
	return err
}

type helperExit struct {
	i   int
	err error
}

// TestConcurrentWatchersDeliverOnce runs two watcher processes against one
// state file, as two overlapping cron invocations would. Each loads the state
// before either checks, so without the interprocess lock both would deliver
// the same alert and overwrite each other's saved entries. With the lock the
// second watcher waits, reloads under the lock, sees the first's entry and
// delivers nothing.
func TestConcurrentWatchersDeliverOnce(t *testing.T) {
	if os.Getenv("KH_WATCH_LOCK_HELPER") == "1" {
		runLockedWatchHelper(t)
		return
	}
	dir := t.TempDir()
	statePath := filepath.Join(dir, "alerts.json")
	deliveriesPath := filepath.Join(dir, "deliveries.txt")
	goPath := filepath.Join(dir, "go")
	readyPaths := []string{filepath.Join(dir, "ready-0"), filepath.Join(dir, "ready-1")}

	var cmds []*exec.Cmd
	var outs []*bytes.Buffer
	for i := range readyPaths {
		cmd := exec.Command(os.Args[0], "-test.run=^TestConcurrentWatchersDeliverOnce$")
		cmd.Env = append(os.Environ(),
			"KH_WATCH_LOCK_HELPER=1",
			"KH_WATCH_LOCK_STATE="+statePath,
			"KH_WATCH_LOCK_DELIVERIES="+deliveriesPath,
			"KH_WATCH_LOCK_READY="+readyPaths[i],
			"KH_WATCH_LOCK_GO="+goPath,
		)
		out := &bytes.Buffer{}
		cmd.Stdout, cmd.Stderr = out, out
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
		cmds = append(cmds, cmd)
		outs = append(outs, out)
	}
	// Release any helper still waiting, and leave no orphans on failure.
	defer func() {
		os.WriteFile(goPath, []byte("go"), 0o600)
		for _, cmd := range cmds {
			_ = cmd.Process.Kill()
		}
	}()

	exits := make(chan helperExit, len(cmds))
	for i, cmd := range cmds {
		go func(i int, cmd *exec.Cmd) { exits <- helperExit{i, cmd.Wait()} }(i, cmd)
	}
	// Both helpers load the state and report ready before either may check.
	for _, ready := range readyPaths {
		waitForFile(t, ready, exits, outs)
	}
	if err := os.WriteFile(goPath, []byte("go"), 0o600); err != nil {
		t.Fatal(err)
	}
	for range cmds {
		e := <-exits
		if e.err != nil {
			t.Fatalf("helper %d: %v\n%s", e.i, e.err, outs[e.i])
		}
	}

	b, err := os.ReadFile(deliveriesPath)
	if errors.Is(err, os.ErrNotExist) {
		t.Fatal("no watcher delivered the due alert")
	}
	if err != nil {
		t.Fatal(err)
	}
	if lines := strings.Count(string(b), "\n"); lines != 1 {
		t.Fatalf("deliveries = %q, want exactly one alert across both watchers", b)
	}
	state, err := LoadState(statePath)
	if err != nil {
		t.Fatal(err)
	}
	if len(state.Entries) != 1 || state.Entries[0].CatalogID != "25544" || state.Entries[0].Sink != "append" {
		t.Fatalf("state entries = %+v, want the one delivered alert", state.Entries)
	}
}

// runLockedWatchHelper is the child half of TestConcurrentWatchersDeliverOnce:
// load the state, wait until both helpers are ready, then check once.
func runLockedWatchHelper(t *testing.T) {
	state, err := LoadState(os.Getenv("KH_WATCH_LOCK_STATE"))
	if err != nil {
		t.Fatal(err)
	}
	w := &Watcher{
		IDs: []string{"25544"}, Observer: greenwich, Criteria: orbit.DefaultVisibility(), Lead: 10 * time.Minute,
		Load:  fixtureLoader(t),
		Sinks: []Sink{appendSink{os.Getenv("KH_WATCH_LOCK_DELIVERIES")}},
		State: state, Clock: &fakeClock{now: utc("2026-10-24T05:14:00Z")},
	}
	if err := os.WriteFile(os.Getenv("KH_WATCH_LOCK_READY"), []byte("ready"), 0o600); err != nil {
		t.Fatal(err)
	}
	waitForFile(t, os.Getenv("KH_WATCH_LOCK_GO"), nil, nil)
	if _, err := w.Check(context.Background()); err != nil {
		t.Fatal(err)
	}
}

// waitForFile polls for path, failing when a helper exits first (if exits is
// given) or after a deadline.
func waitForFile(t *testing.T, path string, exits chan helperExit, outs []*bytes.Buffer) {
	t.Helper()
	deadline := time.Now().Add(30 * time.Second)
	for {
		if _, err := os.Stat(path); err == nil {
			return
		}
		if exits != nil {
			select {
			case e := <-exits:
				t.Fatalf("helper %d exited early: %v\n%s", e.i, e.err, outs[e.i])
			default:
			}
		}
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", path)
		}
		time.Sleep(5 * time.Millisecond)
	}
}
