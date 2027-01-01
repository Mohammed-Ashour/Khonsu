package watch

import (
	"fmt"
	"os"
	"path/filepath"
)

// lockState takes the interprocess lock that serialises watchers sharing one
// state file, waiting while another watcher holds it, and returns the held
// lock. Overlapping watchers — two cron invocations, or a daemon plus a
// --once run — then cannot deliver the same alert or overwrite each other's
// saved entries: the waiter reloads the state under the lock and sees what
// the holder saved.
//
// The lock lives in a sidecar file, path+".lock", because State.Save replaces
// the state file by renaming a temporary file over it: a lock on the state
// file's own inode would not exclude a watcher that opens the renamed file.
// The sidecar file stays in place after Unlock; deleting it would let a new
// watcher lock a fresh inode while another still waits on the old one.
func lockState(path string) (*stateLock, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, fmt.Errorf("create watch state directory: %w", err)
	}
	l, err := lockFile(path + ".lock")
	if err != nil {
		return nil, fmt.Errorf("lock watch state %s: %w", path, err)
	}
	return l, nil
}
