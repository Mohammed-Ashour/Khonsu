package watch

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"time"
)

const (
	// DedupTolerance is how far apart two estimates of the same pass's peak may
	// be. Refreshed elements move pass times by seconds, rarely by minutes,
	// while passes of one satellite over one place are more than an hour apart.
	DedupTolerance = 10 * time.Minute
	// stateRetention keeps entries long enough to cover any lead and pass.
	stateRetention = 48 * time.Hour
	stateVersion   = 1
)

// Entry records that one sink delivered an alert for one pass.
type Entry struct {
	CatalogID string    `json:"catalog_id"`
	Observer  string    `json:"observer"`
	Peak      time.Time `json:"peak"`
	Sink      string    `json:"sink"`
	SentAt    time.Time `json:"sent_at"`
}

// State is the small file that stops repeated alerts across runs and restarts.
type State struct {
	path    string
	Version int     `json:"version"`
	Entries []Entry `json:"entries"`
}

// LoadState reads path. A missing file is an empty state. A damaged file is
// replaced rather than blocking alerts, and its error is returned as a warning.
func LoadState(path string) (*State, error) {
	s := &State{path: path, Version: stateVersion}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return s, fmt.Errorf("read watch state: %w", err)
	}
	var loaded State
	if err := json.Unmarshal(b, &loaded); err != nil || loaded.Version != stateVersion {
		return s, fmt.Errorf("watch state %s is unreadable and will be replaced", path)
	}
	s.Entries = loaded.Entries
	return s, nil
}

// Sent reports whether sink already delivered an alert for this pass.
func (s *State) Sent(id, observer string, peak time.Time, sink string) bool {
	for _, e := range s.Entries {
		if e.CatalogID == id && e.Observer == observer && e.Sink == sink && e.Peak.Sub(peak).Abs() <= DedupTolerance {
			return true
		}
	}
	return false
}

// Mark records a delivered alert.
func (s *State) Mark(id, observer string, peak time.Time, sink string, at time.Time) {
	s.Entries = append(s.Entries, Entry{CatalogID: id, Observer: observer, Peak: peak.UTC(), Sink: sink, SentAt: at.UTC()})
}

// absorb records entries loaded from the state file that are not already
// present. Check reloads the file under the interprocess lock so entries
// another watcher saved count as sent, and absorb keeps this watcher's own
// marks alongside them instead of replacing either side.
func (s *State) absorb(entries []Entry) {
	seen := make(map[entryKey]struct{}, len(s.Entries)+len(entries))
	for _, e := range s.Entries {
		seen[keyOf(e)] = struct{}{}
	}
	for _, e := range entries {
		k := keyOf(e)
		if _, ok := seen[k]; ok {
			continue
		}
		seen[k] = struct{}{}
		s.Entries = append(s.Entries, e)
	}
}

// entryKey identifies an entry by its fields. Times are formatted rather than
// compared as time.Time, so zone or monotonic differences cannot split one
// entry into two.
type entryKey struct{ id, observer, sink, peak, sentAt string }

func keyOf(e Entry) entryKey {
	return entryKey{e.CatalogID, e.Observer, e.Sink, e.Peak.UTC().Format(time.RFC3339Nano), e.SentAt.UTC().Format(time.RFC3339Nano)}
}

// Prune drops entries for passes long over.
func (s *State) Prune(now time.Time) {
	kept := s.Entries[:0]
	for _, e := range s.Entries {
		if now.Sub(e.Peak) < stateRetention {
			kept = append(kept, e)
		}
	}
	s.Entries = kept
}

// Save replaces the state file atomically, readable only by the user.
func (s *State) Save() error {
	if s.path == "" {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(s.path), 0o700); err != nil {
		return err
	}
	b, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(s.path), ".alerts-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(append(b, '\n')); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), s.path)
}

// ObserverKey identifies a place in the state file without storing its
// coordinates. Rounding to about 1 km keeps the key stable for one place.
func ObserverKey(lat, lon float64) string {
	// Adding zero turns -0 into 0, so both sides of the equator's rounding agree.
	sum := sha256.Sum256([]byte(fmt.Sprintf("%.2f,%.2f", math.Round(lat*100)/100+0, math.Round(lon*100)/100+0)))
	return hex.EncodeToString(sum[:6])
}
