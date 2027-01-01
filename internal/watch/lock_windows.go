//go:build windows

package watch

import (
	"os"

	"golang.org/x/sys/windows"
)

// stateLock is a held LockFileEx byte-range lock on the sidecar lock file.
type stateLock struct {
	f  *os.File
	ol windows.Overlapped
}

// lockFile locks one byte, waiting while another process holds the lock:
// without LOCKFILE_FAIL_IMMEDIATELY, LockFileEx blocks until it is granted.
// Closing the handle releases the lock if the holder exits, so a crashed
// watcher never leaves a stale lock behind.
func lockFile(path string) (*stateLock, error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	l := &stateLock{f: f}
	if err := windows.LockFileEx(windows.Handle(f.Fd()), windows.LOCKFILE_EXCLUSIVE_LOCK, 0, 1, 0, &l.ol); err != nil {
		f.Close()
		return nil, err
	}
	return l, nil
}

func (l *stateLock) Unlock() error {
	err := windows.UnlockFileEx(windows.Handle(l.f.Fd()), 0, 1, 0, &l.ol)
	l.f.Close()
	return err
}
