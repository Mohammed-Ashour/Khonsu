//go:build linux || darwin || freebsd || netbsd || openbsd || dragonfly

package watch

import (
	"os"
	"syscall"
)

// stateLock is a held flock on the sidecar lock file. android and ios build
// with the linux and darwin tags, so they are covered here too.
type stateLock struct{ f *os.File }

// lockFile takes an exclusive flock, waiting while another process holds it.
// The kernel releases the lock when the holder exits, so a crashed watcher
// never leaves a stale lock behind.
func lockFile(path string) (*stateLock, error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, err
	}
	if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX); err != nil {
		f.Close()
		return nil, err
	}
	return &stateLock{f: f}, nil
}

func (l *stateLock) Unlock() error {
	err := syscall.Flock(int(l.f.Fd()), syscall.LOCK_UN)
	l.f.Close()
	return err
}
