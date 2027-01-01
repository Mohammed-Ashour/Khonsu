//go:build windows

package watch

import (
	"context"
	"errors"
	"os"
	"time"

	"golang.org/x/sys/windows"
)

// stateLock is a held LockFileEx byte-range lock on the sidecar lock file.
type stateLock struct {
	f  *os.File
	ol windows.Overlapped
}

// lockFile locks one byte, retrying while another process holds the lock and
// giving up with ctx's error when ctx ends, so a watcher queued behind a long
// check still stops on cancellation or shutdown. Closing the handle releases
// the lock if the holder exits, so a crashed watcher never leaves a stale
// lock behind.
func lockFile(ctx context.Context, path string) (*stateLock, error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	l := &stateLock{f: f}
	for {
		if err := ctx.Err(); err != nil {
			f.Close()
			return nil, err
		}
		l.ol = windows.Overlapped{}
		err := windows.LockFileEx(windows.Handle(f.Fd()), windows.LOCKFILE_EXCLUSIVE_LOCK|windows.LOCKFILE_FAIL_IMMEDIATELY, 0, 1, 0, &l.ol)
		if err == nil {
			return l, nil
		}
		if !errors.Is(err, windows.ERROR_LOCK_VIOLATION) {
			f.Close()
			return nil, err
		}
		// Another watcher holds the lock; try again shortly, but stop as
		// soon as the caller's context ends.
		timer := time.NewTimer(lockPollInterval)
		select {
		case <-ctx.Done():
			timer.Stop()
			f.Close()
			return nil, ctx.Err()
		case <-timer.C:
		}
	}
}

func (l *stateLock) Unlock() error {
	err := windows.UnlockFileEx(windows.Handle(l.f.Fd()), 0, 1, 0, &l.ol)
	l.f.Close()
	return err
}
