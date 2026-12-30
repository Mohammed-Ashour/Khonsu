package cmd

import (
	"bytes"
	"context"
	"strings"
	"testing"

	"github.com/urfave/cli/v3"
)

func runPasses(t *testing.T, args ...string) (stdout, stderr string, err error) {
	t.Helper()
	var out, errOut bytes.Buffer
	command := newPassesCommand()
	command.Writer, command.ErrWriter = &out, &errOut
	command.ExitErrHandler = func(context.Context, *cli.Command, error) {}
	err = command.Run(context.Background(), append([]string{"passes"}, args...))
	return out.String(), errOut.String(), err
}

func checkCalendar(t *testing.T, stdout string, events int) {
	t.Helper()
	if !strings.HasPrefix(stdout, "BEGIN:VCALENDAR\r\n") || !strings.HasSuffix(stdout, "END:VCALENDAR\r\n") {
		t.Fatalf("not a calendar:\n%s", stdout)
	}
	if strings.Contains(strings.ReplaceAll(stdout, "\r\n", ""), "\n") {
		t.Fatal("calendar has bare LF line endings")
	}
	if got := strings.Count(stdout, "BEGIN:VEVENT\r\n"); got != events {
		t.Fatalf("got %d events, want %d", got, events)
	}
	if got := strings.Count(stdout, "TRIGGER:-PT10M\r\n"); got != events {
		t.Fatalf("got %d alarms, want %d", got, events)
	}
	// The observer's coordinates stay out of calendar files.
	for _, private := range []string{"51.48", "51.4800"} {
		if strings.Contains(stdout, private) {
			t.Fatalf("calendar contains the observer latitude %s", private)
		}
	}
}

func TestTonightICS(t *testing.T) {
	stdout, stderr, err := runTonight(t, "--file", tonightFixture, "--time", "2026-10-24T05:01:11Z", "--lat", "51.48", "--lon", "0", "--format", "ics")
	if err != nil {
		t.Fatal(err)
	}
	checkCalendar(t, stdout, 1)
	unfolded := strings.ReplaceAll(stdout, "\r\n ", "")
	for _, want := range []string{"SUMMARY:ISS visible · look ", "DTSTART:20261024T05", "Appears: ", "Highest: ", "prevent a sighting", "UID:25544-20261024T0530Z-visible@khonsu"} {
		if !strings.Contains(unfolded, want) {
			t.Errorf("calendar lacks %q:\n%s", want, stdout)
		}
	}
	if !strings.Contains(stderr, "geometric estimate") {
		t.Errorf("warnings should stay on stderr, got %q", stderr)
	}
}

func TestPassesICS(t *testing.T) {
	stdout, _, err := runPasses(t, "--file", tonightFixture, "--time", "2026-10-24T05:01:11Z", "--lat", "51.48", "--lon", "0", "--format", "ics")
	if err != nil {
		t.Fatal(err)
	}
	checkCalendar(t, stdout, 6)
	if !strings.Contains(strings.ReplaceAll(stdout, "\r\n ", ""), "not a viewing window") {
		t.Error("geometric passes must not read as sightings")
	}
}

func TestICSIsRejectedWhereUnsupported(t *testing.T) {
	var out, errOut bytes.Buffer
	command := newPredictCommand()
	command.Writer, command.ErrWriter = &out, &errOut
	command.ExitErrHandler = func(context.Context, *cli.Command, error) {}
	err := command.Run(context.Background(), []string{"predict", "--file", tonightFixture, "--time", "2026-10-24T05:01:11Z", "--format", "ics"})
	if err == nil || out.Len() != 0 {
		t.Fatalf("predict --format ics = %v, stdout %q", err, out.String())
	}
}
