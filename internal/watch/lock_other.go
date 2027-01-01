//go:build !linux && !darwin && !freebsd && !netbsd && !openbsd && !dragonfly && !windows

package watch

import (
	"context"
	"errors"
	"fmt"
	"os"
)

// stateLock is an exclusively created sidecar file, for platforms with
// neither flock nor LockFileEx. It does not wait: a second watcher exits with
// a clear message instead, so there is no wait here that cancellation could
// interrupt. A watcher that crashes while holding the lock leaves the file
// behind, and the error says to remove it once no watcher is running.
type stateLock struct {
	f    *os.File
	path string
}

func lockFile(ctx context.Context, path string) (*stateLock, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if errors.Is(err, os.ErrExist) {
		return nil, fmt.Errorf("another watcher holds %s; this platform cannot wait for the lock or cancel a wait, so if none is running, remove it", path)
	}
	if err != nil {
		return nil, err
	}
	return &stateLock{f: f, path: path}, nil
}

func (l *stateLock) Unlock() error {
	err := l.f.Close()
	if rmErr := os.Remove(l.path); err == nil {
		err = rmErr
	}
	return err
}
