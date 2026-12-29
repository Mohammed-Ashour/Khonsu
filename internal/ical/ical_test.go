package ical

import (
	"bytes"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

var update = flag.Bool("update", false, "rewrite golden files")

func TestFoldKeepsLinesWithin75OctetsAndUnfoldsExactly(t *testing.T) {
	for name, line := range map[string]string{
		"short":            "SUMMARY:ISS visible",
		"exactly 75":       strings.Repeat("a", 75),
		"76 ascii":         strings.Repeat("b", 76),
		"long ascii":       "DESCRIPTION:" + strings.Repeat("0123456789", 30),
		"multibyte at cut": "SUMMARY:" + strings.Repeat("x", 66) + "°°°°°" + strings.Repeat("·", 40),
		"four-byte runes":  "DESCRIPTION:" + strings.Repeat("🛰", 50),
	} {
		t.Run(name, func(t *testing.T) {
			folded := Fold(line)
			for i, physical := range strings.Split(folded, "\r\n") {
				if len(physical) > 75 {
					t.Fatalf("line %d has %d octets", i, len(physical))
				}
				if i > 0 && !strings.HasPrefix(physical, " ") {
					t.Fatalf("continuation line %d does not start with a space", i)
				}
				if !utf8.ValidString(physical) {
					t.Fatalf("line %d splits a UTF-8 sequence: %q", i, physical)
				}
			}
			if unfolded := strings.ReplaceAll(folded, "\r\n ", ""); unfolded != line {
				t.Fatalf("unfolding changed the line:\n%q\n%q", unfolded, line)
			}
			if len(line) <= 75 && folded != line {
				t.Fatalf("short line was folded: %q", folded)
			}
		})
	}
}

func TestEscape(t *testing.T) {
	for in, want := range map[string]string{
		`plain text`:                `plain text`,
		`a,b;c\d`:                   `a\,b\;c\\d`,
		"one\ntwo\r\nthree\rfour":   `one\ntwo\nthree\nfour`,
		"tab\tkept, bell\x07 gone":  "tab\tkept\\, bell gone",
		"ISS visible · look SW 45°": "ISS visible · look SW 45°",
		"bad \xff byte":             "bad � byte",
	} {
		if got := Escape(in); got != want {
			t.Errorf("Escape(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestFormatDuration(t *testing.T) {
	for d, want := range map[time.Duration]string{
		0:                            "PT0S",
		10 * time.Minute:             "PT10M",
		90 * time.Minute:             "PT1H30M",
		25*time.Hour + 5*time.Second: "P1DT1H5S",
		48 * time.Hour:               "P2D",
		-10 * time.Minute:            "PT10M",
		1500 * time.Millisecond:      "PT2S",
	} {
		if got := FormatDuration(d); got != want {
			t.Errorf("FormatDuration(%s) = %s, want %s", d, got, want)
		}
	}
}

func TestEncodeRejectsIncompleteCalendars(t *testing.T) {
	start := time.Date(2026, 10, 24, 5, 19, 15, 0, time.UTC)
	for name, c := range map[string]Calendar{
		"no prodid":  {Events: []Event{{UID: "a", Start: start, End: start}}},
		"no uid":     {ProdID: "p", Events: []Event{{Start: start, End: start}}},
		"no start":   {ProdID: "p", Events: []Event{{UID: "a"}}},
		"end before": {ProdID: "p", Events: []Event{{UID: "a", Start: start, End: start.Add(-time.Second)}}},
	} {
		if _, err := c.Bytes(); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestEncodeGolden(t *testing.T) {
	plus2 := time.FixedZone("+02", 2*60*60)
	c := Calendar{
		ProdID: "-//Khonsu//Test//EN",
		Name:   "Khonsu: ISS (ZARYA), passes",
		Events: []Event{
			{
				UID:         "25544-20261024T0520Z-visible@khonsu",
				Stamp:       time.Date(2026, 10, 24, 5, 1, 11, 0, time.UTC),
				Start:       time.Date(2026, 10, 24, 7, 19, 15, 0, plus2), // written as UTC
				End:         time.Date(2026, 10, 24, 5, 30, 17, 0, time.UTC),
				Summary:     "ISS visible · look W",
				Description: "Appears: W, 10° up\nHighest: N, 85° up; then fades\nBrightness, weather and obstructions may prevent a sighting. This line is long enough to need folding.",
				Categories:  []string{"Khonsu", "Satellite pass"},
				Alarm:       &Alarm{Before: 10 * time.Minute},
			},
			{
				UID:     "25544-20261024T0700Z-visible@khonsu",
				Start:   time.Date(2026, 10, 24, 6, 56, 4, 0, time.UTC),
				End:     time.Date(2026, 10, 24, 7, 6, 58, 0, time.UTC),
				Summary: "No alarm, no description",
			},
		},
	}
	got, err := c.Bytes()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join("testdata", "golden.ics")
	if *update {
		if err := os.WriteFile(path, got, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want) {
		t.Fatalf("calendar differs from %s (run go test -update):\n%s", path, got)
	}
	if bytes.Contains(bytes.ReplaceAll(got, []byte("\r\n"), nil), []byte("\n")) {
		t.Fatal("found a bare LF")
	}
	if !bytes.HasSuffix(got, []byte("END:VCALENDAR\r\n")) {
		t.Fatal("calendar does not end with CRLF")
	}
}
