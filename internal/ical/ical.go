// Package ical writes RFC 5545 iCalendar files.
//
// It covers what Khonsu needs to publish events: a VCALENDAR with VEVENTs,
// each with an optional display VALARM. Lines end in CRLF and are folded at
// 75 octets without splitting UTF-8 sequences, TEXT values are escaped, and
// all times are written in UTC.
package ical

import (
	"bytes"
	"fmt"
	"io"
	"strings"
	"time"
	"unicode/utf8"
)

// MediaType is the Content-Type for calendars written by this package.
const MediaType = "text/calendar; charset=utf-8"

// Calendar is a VCALENDAR object.
type Calendar struct {
	// ProdID identifies the product that created the calendar, for example
	// "-//Khonsu//Pass calendar//EN". It is required.
	ProdID string
	// Name is an optional display name, written as NAME (RFC 7986) and
	// X-WR-CALNAME for clients that predate it.
	Name   string
	Events []Event
}

// Event is a VEVENT. Start and End are written in UTC.
type Event struct {
	// UID must be globally unique and stable across exports of the same event,
	// so that re-importing updates the event instead of duplicating it.
	UID         string
	Stamp       time.Time
	Start       time.Time
	End         time.Time
	Summary     string
	Description string
	Categories  []string
	// Alarm, when set, adds a display alarm.
	Alarm *Alarm
}

// Alarm is a VALARM with ACTION:DISPLAY, triggered Before the event start.
type Alarm struct {
	Before      time.Duration
	Description string
}

// Encode writes c to w.
func (c Calendar) Encode(w io.Writer) error {
	if strings.TrimSpace(c.ProdID) == "" {
		return fmt.Errorf("ical: calendar needs a PRODID")
	}
	e := encoder{}
	e.line("BEGIN", "VCALENDAR")
	e.line("VERSION", "2.0")
	e.line("PRODID", Escape(c.ProdID))
	e.line("CALSCALE", "GREGORIAN")
	e.line("METHOD", "PUBLISH")
	if c.Name != "" {
		e.line("NAME", Escape(c.Name))
		e.line("X-WR-CALNAME", Escape(c.Name))
	}
	for i, ev := range c.Events {
		if strings.TrimSpace(ev.UID) == "" {
			return fmt.Errorf("ical: event %d needs a UID", i)
		}
		if ev.Start.IsZero() || ev.End.Before(ev.Start) {
			return fmt.Errorf("ical: event %s needs a start that does not follow its end", ev.UID)
		}
		e.line("BEGIN", "VEVENT")
		e.line("UID", Escape(ev.UID))
		stamp := ev.Stamp
		if stamp.IsZero() {
			stamp = ev.Start
		}
		e.line("DTSTAMP", FormatTime(stamp))
		e.line("DTSTART", FormatTime(ev.Start))
		e.line("DTEND", FormatTime(ev.End))
		e.line("SUMMARY", Escape(ev.Summary))
		if ev.Description != "" {
			e.line("DESCRIPTION", Escape(ev.Description))
		}
		if len(ev.Categories) > 0 {
			escaped := make([]string, len(ev.Categories))
			for j, c := range ev.Categories {
				escaped[j] = Escape(c)
			}
			e.line("CATEGORIES", strings.Join(escaped, ","))
		}
		e.line("TRANSP", "TRANSPARENT")
		if ev.Alarm != nil {
			e.line("BEGIN", "VALARM")
			e.line("ACTION", "DISPLAY")
			e.line("TRIGGER", "-"+FormatDuration(ev.Alarm.Before))
			description := ev.Alarm.Description
			if description == "" {
				description = ev.Summary
			}
			e.line("DESCRIPTION", Escape(description))
			e.line("END", "VALARM")
		}
		e.line("END", "VEVENT")
	}
	e.line("END", "VCALENDAR")
	_, err := w.Write(e.buf.Bytes())
	return err
}

// Bytes returns the encoded calendar.
func (c Calendar) Bytes() ([]byte, error) {
	var b bytes.Buffer
	err := c.Encode(&b)
	return b.Bytes(), err
}

type encoder struct{ buf bytes.Buffer }

func (e *encoder) line(name, value string) {
	e.buf.WriteString(Fold(name + ":" + value))
	e.buf.WriteString("\r\n")
}

// FormatTime writes t as a UTC DATE-TIME, for example 20261024T051915Z.
func FormatTime(t time.Time) string {
	return t.UTC().Format("20060102T150405Z")
}

// FormatDuration writes a non-negative duration as an RFC 5545 DURATION in
// whole seconds, for example PT10M or PT1H30M.
func FormatDuration(d time.Duration) string {
	if d < 0 {
		d = -d
	}
	d = d.Round(time.Second)
	if d == 0 {
		return "PT0S"
	}
	var b strings.Builder
	b.WriteString("P")
	if days := d / (24 * time.Hour); days > 0 {
		fmt.Fprintf(&b, "%dD", days)
		d -= days * 24 * time.Hour
	}
	if d > 0 {
		b.WriteString("T")
		if h := d / time.Hour; h > 0 {
			fmt.Fprintf(&b, "%dH", h)
			d -= h * time.Hour
		}
		if m := d / time.Minute; m > 0 {
			fmt.Fprintf(&b, "%dM", m)
			d -= m * time.Minute
		}
		if s := d / time.Second; s > 0 {
			fmt.Fprintf(&b, "%dS", s)
		}
	}
	return b.String()
}

// Escape encodes a TEXT value: backslash, semicolon and comma are escaped,
// line breaks become \n, and other control characters, which TEXT does not
// allow, are dropped.
func Escape(s string) string {
	var b strings.Builder
	s = strings.ReplaceAll(s, "\r\n", "\n")
	for _, r := range s {
		switch {
		case r == '\\':
			b.WriteString(`\\`)
		case r == ';':
			b.WriteString(`\;`)
		case r == ',':
			b.WriteString(`\,`)
		case r == '\n' || r == '\r':
			b.WriteString(`\n`)
		case r == '\t':
			b.WriteRune(r)
		case r < 0x20 || r == 0x7f:
			// Dropped: not permitted in TEXT.
		default:
			// Invalid UTF-8 arrives here as U+FFFD and is written as such.
			b.WriteRune(r)
		}
	}
	return b.String()
}

// Fold splits a content line so no physical line exceeds 75 octets, not
// counting the CRLF. Continuation lines start with one space. A UTF-8 sequence
// is never split.
func Fold(line string) string {
	const limit = 75
	if len(line) <= limit {
		return line
	}
	var b strings.Builder
	width := 0
	max := limit
	for _, r := range line {
		// Ranging turns invalid bytes into U+FFFD, which WriteRune writes as 3 bytes.
		n := utf8.RuneLen(r)
		if width+n > max {
			b.WriteString("\r\n ")
			width = 0
			max = limit - 1 // The leading space counts toward the line.
		}
		b.WriteRune(r)
		width += n
	}
	return b.String()
}
