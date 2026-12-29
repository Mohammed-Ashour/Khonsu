package cmd

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestWebSettingsReadTheSavedObserver(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", dir)
	if s, err := savedAppSettings(); err != nil || s.Observer != nil {
		t.Fatalf("unset = %+v, %v", s, err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "khonsu"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "khonsu", "tui.yaml"), []byte("observer:\n  lat: 49.6\n  lon: 6.1\n  alt: 0.3\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	s, err := savedAppSettings()
	if err != nil || s.Observer == nil || s.Observer.Lat != 49.6 || s.Observer.Lon != 6.1 || s.Observer.Alt != 0.3 {
		t.Fatalf("saved = %+v, %v", s, err)
	}
}

func TestPassesUsesSavedObserverLikeTonight(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", dir)
	args := []string{"--file", tonightFixture, "--time", "2026-10-24T05:01:11Z", "--format", "json"}
	if _, _, err := runPasses(t, args...); err == nil || !strings.Contains(err.Error(), "no observer location") {
		t.Fatalf("unset observer error = %v", err)
	}
	if _, _, err := runPasses(t, append(args, "--lon", "0")...); err == nil || !strings.Contains(err.Error(), "both --lat and --lon") {
		t.Fatalf("partial observer error = %v", err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "khonsu"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "khonsu", "tui.yaml"), []byte("observer:\n  lat: 51.48\n  lon: 0\n  alt: 0\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	saved, _, err := runPasses(t, args...)
	if err != nil {
		t.Fatal(err)
	}
	explicit, _, err := runPasses(t, append(args, "--lat", "51.48", "--lon", "0")...)
	if err != nil {
		t.Fatal(err)
	}
	if saved != explicit || !strings.Contains(saved, `"latitude_deg": 51.48`) {
		t.Fatalf("saved observer result differs from explicit flags:\n%s\n%s", saved, explicit)
	}
	// Flags still win over the saved place.
	other, _, err := runPasses(t, append(args, "--lat", "-33.9", "--lon", "151.2")...)
	if err != nil || !strings.Contains(other, `"latitude_deg": -33.9`) {
		t.Fatalf("explicit flags = %v\n%s", err, other)
	}
}
