// Calendar files (RFC 5545) for a viewing window, built in the browser. Nothing is sent
// anywhere: the file is handed to the user as a download. The observer's coordinates are
// deliberately left out, so a shared or synced calendar never learns where they live.
import { brightnessSentence } from './brightness.js';
import { compassWord } from './logic.js';

export const ICS_CAVEAT = 'Brightness, weather and obstructions may prevent a sighting.';
const PRODID = '-//Khonsu//Khonsu web app//EN';
const ALARM_MINUTES = 10;

// 20261229T191400Z: calendar times are always written in UTC, so no time zone table is needed.
export function icsTime(time) {
  const iso = new Date(time).toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
}

// TEXT values escape backslashes, semicolons, commas and newlines (RFC 5545 3.3.11).
export function escapeText(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

// Content lines longer than 75 octets are folded with CRLF and one space (RFC 5545 3.1).
// A fold never splits a UTF-8 sequence, so every line stays valid text.
export function foldLine(line) {
  const encoder = new TextEncoder();
  const parts = [];
  let current = '';
  let size = 0;
  let limit = 75;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > limit) {
      parts.push(current);
      current = '';
      size = 0;
      // Continuation lines start with a space, which counts toward their 75 octets.
      limit = 74;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

// Calendar UIDs group estimates of one pass: the highest point is rounded to 30 minutes, so
// a refresh that moves times by seconds keeps the UID. Passes of one satellite over one
// place are about 90 minutes apart, so two never share a bucket.
const UID_BUCKET_MS = 30 * 60 * 1000;

// The same UID the Go encoder writes (internal/output EventUID), for example
// 25544-20261024T0530Z-visible@khonsu, so the same window added from the CLI, the server's
// .ics and this page is one event, not two. Halfway times round up, as Go's time.Round
// does. docs/fixtures/calendar-uids.json holds the cases both sides test.
export function eventUid(norad, highestAt, kind = 'visible') {
  const rounded = Math.round(new Date(highestAt).getTime() / UID_BUCKET_MS) * UID_BUCKET_MS;
  return `${String(norad).replace(/[^0-9A-Za-z]/g, '')}-${icsTime(rounded).slice(0, 13)}Z-${kind}@khonsu`;
}

// The viewing window from a tonight answer: { start, peak, end } look points.
export function eventFromWindow(window, { norad, name }) {
  return {
    norad,
    name,
    start: Date.parse(window.start.at),
    end: Date.parse(window.end.at),
    startAzimuth: window.start.azimuth_deg,
    peak: { at: Date.parse(window.peak.at), elevation: window.peak.elevation_deg, azimuth: window.peak.azimuth_deg },
    endAzimuth: window.end.azimuth_deg,
    brightness: window.brightness ?? null,
  };
}

// The same eight directions as the hero's words, abbreviated: southwest is SW.
const SHORT = { north: 'N', northeast: 'NE', east: 'E', southeast: 'SE', south: 'S', southwest: 'SW', west: 'W', northwest: 'NW' };

export function eventSummary(event) {
  return `${event.name} visible · look ${SHORT[compassWord(event.startAzimuth)]}`;
}

// Appears, highest and fades in words, with the honest caveat.
export function eventDescription(event, formatTime) {
  return [
    `Appears ${formatTime(event.start)} in the ${compassWord(event.startAzimuth)}.`,
    `Highest ${Math.round(event.peak.elevation)}° in the ${compassWord(event.peak.azimuth)} at ${formatTime(event.peak.at)}.`,
    `Fades ${formatTime(event.end)} in the ${compassWord(event.endAzimuth)}.`,
    brightnessSentence(event.brightness),
    ICS_CAVEAT,
    'From Khonsu.',
  ].join('\n');
}

const utcClock = (time) => `${new Date(time).toISOString().slice(11, 16)} UTC`;

// One VEVENT in one VCALENDAR, with an alarm 10 minutes before the window opens.
export function buildIcs(event, { now = Date.now(), formatTime = utcClock } = {}) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${eventUid(event.norad, event.peak.at)}`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(event.start)}`,
    `DTEND:${icsTime(Math.max(event.end, event.start + 60000))}`,
    `SUMMARY:${escapeText(eventSummary(event))}`,
    `DESCRIPTION:${escapeText(eventDescription(event, formatTime))}`,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(`${event.name} visible in ${ALARM_MINUTES} min · look ${compassWord(event.startAzimuth)}`)}`,
    `TRIGGER:-PT${ALARM_MINUTES}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

// A file name without anything about the user: khonsu-iss-zarya-20261229-1914.ics
export function icsFileName(event) {
  const slug = String(event.name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'satellite';
  const stamp = icsTime(event.start);
  return `khonsu-${slug}-${stamp.slice(0, 8)}-${stamp.slice(9, 13)}.ics`;
}

// Hands the file over as a same-page download. A blob: link is a download, not a fetch or a
// frame, so the strict content policy (default-src 'self') does not need to change.
export function downloadIcs(event, options = {}, doc = globalThis.document) {
  const blob = new Blob([buildIcs(event, options)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = doc.createElement('a');
  link.href = url;
  link.download = icsFileName(event);
  link.hidden = true;
  doc.body.append(link);
  link.click();
  link.remove();
  // Revoked after the click has been handled, so the download has its data.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
