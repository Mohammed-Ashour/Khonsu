//go:build linux || darwin || freebsd || netbsd || openbsd || dragonfly

package watch

import (
	"context"
	"errors"
	"os"
	"syscall"
	"time"
)

// stateLock is a held flock on the sidecar lock file. android and ios build
// with the linux and darwin tags, so they are covered here too.
type stateLock struct{ f *os.File }

// lockFile takes an exclusive flock, retrying while another process holds it
// and giving up with ctx's error when ctx ends, so a watcher queued behind a
// long check still stops on cancellation or shutdown. The kernel releases the
// lock when the holder exits, so a crashed watcher never leaves a stale lock
// behind.
func lockFile(ctx context.Context, path string) (*stateLock, error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	for {
		if err := ctx.Err(); err != nil {
			f.Close()
			return nil, err
		}
		err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB)
		if err == nil {
			return &stateLock{f: f}, nil
		}
		if !errors.Is(err, syscall.EWOULDBLOCK) && !errors.Is(err, syscall.EAGAIN) {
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
	err := syscall.Flock(int(l.f.Fd()), syscall.LOCK_UN)
	l.f.Close()
	return err
}
