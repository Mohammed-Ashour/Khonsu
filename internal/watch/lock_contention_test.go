//go:build linux || darwin || freebsd || netbsd || openbsd || dragonfly || windows

package watch

import (
	"bytes"
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"github.com/Mohammed-Ashour/khonsu/internal/orbit"
)

// These tests hold the state lock in the test process itself and run a Check
// in a goroutine that must queue behind it: a second, independent open of the
// lock file conflicts with the held lock on flock and LockFileEx platforms.
// The fallback lock (lock_other.go) fails fast instead of waiting, so these
// tests do not build there. Each test first confirms the check is actually
// blocked, and skips on any platform where one process does not contend its
// own locks.

// checkOutcome is what a goroutine Check reports back.
type checkOutcome struct {
	result Result
	err    error
}

// holdLock takes the state lock for path and returns a release function,
// registered as a cleanup so a failing test never leaves the lock held.
func holdLock(t *testing.T, path string) (release func()) {
	t.Helper()
	held, err := lockState(context.Background(), path)
	if err != nil {
		t.Fatal(err)
	}
	released := false
	release = func() {
		if !released {
			released = true
			_ = held.Unlock()
		}
	}
	t.Cleanup(release)
	return release
}

// startBlockedCheck starts w.Check in a goroutine while this process holds
// the lock, gives it time to reach the lock wait, and skips the test when the
// check did not block (a platform where one process does not contend its own
// locks).
func startBlockedCheck(t *testing.T, w *Watcher, ctx context.Context) <-chan checkOutcome {
	t.Helper()
	done := make(chan checkOutcome, 1)
	go func() {
		result, err := w.Check(ctx)
		done <- checkOutcome{result, err}
	}()
	time.Sleep(200 * time.Millisecond)
	select {
	case got := <-done:
		t.Skipf("check did not wait for the held lock on this platform (returned %+v, %v)", got.result, got.err)
	default:
	}
	return done
}

// TestCheckStopsWaitingForLockOnCancellation holds the state lock and starts
// a Check that must queue behind it. Cancelling the check's context must end
// the wait promptly with the context error; a blocking lock call would hang
// until the holder released the lock.
func TestCheckStopsWaitingForLockOnCancellation(t *testing.T) {
	path := filepath.Join(t.TempDir(), "alerts.json")
	release := holdLock(t, path)
	defer release()

	state, err := LoadState(path)
	if err != nil {
		t.Fatal(err)
	}
	w := &Watcher{State: state, Clock: RealClock{}}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := startBlockedCheck(t, w, ctx)
	// The holder keeps the lock until the test ends, so only cancellation
	// can free the check.
	cancel()
	select {
	case got := <-done:
		if !errors.Is(got.err, context.Canceled) {
			t.Fatalf("Check error = %v, want context.Canceled", got.err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("Check was still waiting for the lock 5s after cancellation")
	}
}

// lockedCheckWatcher builds a watcher on the fixture satellite whose Check
// must queue behind the lock this process holds on path.
func lockedCheckWatcher(t *testing.T, path string, clock *fakeClock, out *bytes.Buffer) *Watcher {
	t.Helper()
	state, err := LoadState(path)
	if err != nil {
		t.Fatal(err)
	}
	return &Watcher{
		IDs: []string{"25544"}, Observer: greenwich, Criteria: orbit.DefaultVisibility(), Lead: 10 * time.Minute,
		Load:  fixtureLoader(t),
		Sinks: []Sink{JSONSink{W: out}},
		State: state, Clock: clock,
	}
}

// TestCheckReadsClockAfterLockWait advances the fake clock while a Check
// waits for the held state lock. The check must judge eligibility against the
// time it acquires the lock: an alert that became due during the wait is
// delivered, where a clock read before the wait would miss it.
func TestCheckReadsClockAfterLockWait(t *testing.T) {
	path := filepath.Join(t.TempDir(), "alerts.json")
	release := holdLock(t, path)
	// 05:01:11Z is before the fixture window's alert time (~05:12:46Z);
	// 05:14:00Z is inside the lead time, so the alert is due then.
	clock := &fakeClock{now: utc("2026-10-24T05:01:11Z")}
	var out bytes.Buffer
	w := lockedCheckWatcher(t, path, clock, &out)
	done := startBlockedCheck(t, w, context.Background())
	clock.set(utc("2026-10-24T05:14:00Z"))
	release()
	select {
	case got := <-done:
		if got.err != nil {
			t.Fatal(got.err)
		}
		if got.result.Sent != 1 {
			t.Fatalf("Sent = %d, want 1: the check judged the window against a clock read before the wait", got.result.Sent)
		}
		if out.Len() == 0 {
			t.Fatal("no alert was written")
		}
	case <-time.After(10 * time.Second):
		t.Fatal("Check did not finish after the lock was released")
	}
}

// TestCheckSkipsWindowThatEndedDuringLockWait is the mirror image: the clock
// starts inside the lead time and moves past the window's end while the check
// waits. The check must not deliver an alert for a window that already ended.
func TestCheckSkipsWindowThatEndedDuringLockWait(t *testing.T) {
	path := filepath.Join(t.TempDir(), "alerts.json")
	release := holdLock(t, path)
	// The fixture window ends about 05:28:06Z; 05:29:00Z is past it.
	clock := &fakeClock{now: utc("2026-10-24T05:14:00Z")}
	var out bytes.Buffer
	w := lockedCheckWatcher(t, path, clock, &out)
	done := startBlockedCheck(t, w, context.Background())
	clock.set(utc("2026-10-24T05:29:00Z"))
	release()
	select {
	case got := <-done:
		if got.err != nil {
			t.Fatal(got.err)
		}
		if got.result.Sent != 0 || out.Len() != 0 {
			t.Fatalf("Sent = %d, output %q: the check alerted on a window that ended during the wait", got.result.Sent, out.String())
		}
	case <-time.After(10 * time.Second):
		t.Fatal("Check did not finish after the lock was released")
	}
}
