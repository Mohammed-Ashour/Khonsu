package watch

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

// lockPollInterval is how long a watcher waits between attempts to take the
// interprocess lock while another watcher holds it. It bounds how promptly a
// cancelled wait ends and how soon a waiter notices the holder finished.
const lockPollInterval = 50 * time.Millisecond

// lockState takes the interprocess lock that serialises watchers sharing one
// state file, waiting while another watcher holds it, and returns the held
// lock. Overlapping watchers — two cron invocations, or a daemon plus a
// --once run — then cannot deliver the same alert or overwrite each other's
// saved entries: the waiter reloads the state under the lock and sees what
// the holder saved. The wait ends early with ctx's error when ctx is
// cancelled, so a watcher queued behind a long check still stops on shutdown.
//
// The lock lives in a sidecar file, path+".lock", because State.Save replaces
// the state file by renaming a temporary file over it: a lock on the state
// file's own inode would not exclude a watcher that opens the renamed file.
// The sidecar file stays in place after Unlock; deleting it would let a new
// watcher lock a fresh inode while another still waits on the old one.
func lockState(ctx context.Context, path string) (*stateLock, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, fmt.Errorf("create watch state directory: %w", err)
	}
	l, err := lockFile(ctx, path+".lock")
	if err != nil {
		return nil, fmt.Errorf("lock watch state %s: %w", path, err)
	}
	return l, nil
}
