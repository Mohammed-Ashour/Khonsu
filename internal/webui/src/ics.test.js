import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildIcs, downloadIcs, escapeText, eventDescription, eventFromWindow, eventSummary, eventUid, foldLine, icsFileName, icsTime } from './ics.js';

const window = {
  start: { at: '2026-12-29T19:14:05Z', azimuth_deg: 225, elevation_deg: 10 },
  peak: { at: '2026-12-29T19:17:30Z', azimuth_deg: 180, elevation_deg: 47.4 },
  end: { at: '2026-12-29T19:20:10Z', azimuth_deg: 95, elevation_deg: 12 },
};
const event = eventFromWindow(window, { norad: '25544', name: 'ISS' });
const NOW = Date.parse('2026-12-28T10:00:00Z');

// Unfolds content lines as a calendar reader would (RFC 5545 3.1).
const unfold = (text) => text.replace(/\r\n /g, '');
const property = (text, name) => unfold(text).split('\r\n').filter((line) => line.startsWith(`${name}:`)).map((line) => line.slice(name.length + 1));

test('calendar times are UTC with a Z suffix and no separators', () => {
  assert.equal(icsTime(Date.parse('2026-12-29T19:14:05.900Z')), '20261229T191405Z');
  assert.equal(icsTime('2026-01-02T03:04:05+02:00'), '20260102T010405Z');
});

test('text values escape backslashes, semicolons, commas and newlines', () => {
  assert.equal(escapeText('a\\b;c,d\ne\r\nf'), 'a\\\\b\\;c\\,d\\ne\\nf');
  assert.equal(escapeText(undefined), '');
});

test('long lines fold at 75 octets without splitting a character', () => {
  const ascii = `DESCRIPTION:${'x'.repeat(200)}`;
  const folded = foldLine(ascii);
  const lines = folded.split('\r\n');
  assert.ok(lines.length > 2);
  for (const line of lines) assert.ok(new TextEncoder().encode(line).length <= 75);
  assert.ok(lines.slice(1).every((line) => line.startsWith(' ')));
  assert.equal(folded.replace(/\r\n /g, ''), ascii);

  const wide = `SUMMARY:${'°·é'.repeat(40)}`;
  const parts = foldLine(wide).split('\r\n');
  for (const line of parts) {
    assert.ok(new TextEncoder().encode(line).length <= 75);
    assert.ok(!line.includes('�'));
  }
  assert.equal(parts.join('\r\n').replace(/\r\n /g, ''), wide);
  assert.equal(foldLine('SHORT:1'), 'SHORT:1');
});

test('the UID is the Go encoder\'s: catalog ID, highest point to 30 minutes, kind', () => {
  assert.equal(eventUid('25544', event.peak.at), '25544-20261229T1930Z-visible@khonsu');
  assert.equal(eventUid('25544', event.peak.at), eventUid(25544, window.peak.at));
  // A refresh that moves the pass by seconds keeps the UID; the next orbit does not.
  assert.equal(eventUid('25544', event.peak.at + 20000), eventUid('25544', event.peak.at - 20000));
  assert.notEqual(eventUid('25544', event.peak.at), eventUid('25544', event.peak.at + 95 * 60000));
  assert.notEqual(eventUid('25544', event.peak.at), eventUid('20580', event.peak.at));
  assert.equal(eventUid('25544', event.peak.at, 'pass'), '25544-20261229T1930Z-pass@khonsu');
});

// The Go tests read the same file (internal/output TestEventUIDMatchesSharedFixture).
test('the UID matches the shared fixture the Go encoder is tested against', () => {
  const fixture = JSON.parse(readFileSync(new URL('../../../docs/fixtures/calendar-uids.json', import.meta.url), 'utf8'));
  assert.ok(fixture.cases.length > 0);
  for (const { catalog_id: norad, kind, highest_at: highestAt, uid } of fixture.cases) {
    assert.equal(eventUid(norad, highestAt, kind), uid, `${norad} ${kind} ${highestAt}`);
    assert.equal(eventUid(norad, Date.parse(highestAt), kind), uid);
  }
});

test('the summary names the satellite and the direction to look', () => {
  assert.equal(eventSummary(event), 'ISS visible · look SW');
  assert.equal(eventSummary({ ...event, startAzimuth: 359 }), 'ISS visible · look N');
});

test('the description says when it appears, peaks and fades, with the caveat', () => {
  const text = eventDescription(event, (time) => new Date(time).toISOString().slice(11, 16));
  assert.match(text, /^Appears 19:14 in the southwest\./);
  assert.match(text, /Highest 47° in the south at 19:17\./);
  assert.match(text, /Fades 19:20 in the east\./);
  assert.match(text, /Brightness, weather and obstructions may prevent a sighting/);
  assert.match(text, /Brightness: unknown \(no published standard magnitude for this object\)\./);
});

test('the description carries the brightness estimate when the server sent one', () => {
  const bright = eventFromWindow({ ...window, brightness: { magnitude: -3.84, label: 'very bright' } }, { norad: '25544', name: 'ISS' });
  const text = eventDescription(bright, (time) => new Date(time).toISOString().slice(11, 16));
  assert.match(text, /\nBrightness: very bright, magnitude −3\.8 at its highest \(estimate\)\.\n/);
});

test('a calendar file has one event with an alarm 10 minutes before, in CRLF lines', () => {
  const ics = buildIcs(event, { now: NOW });
  assert.ok(ics.endsWith('\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'every line ends in CRLF');
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75);
  const lines = unfold(ics).split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines.at(-2), 'END:VCALENDAR');
  assert.deepEqual(property(ics, 'VERSION'), ['2.0']);
  assert.deepEqual(property(ics, 'PRODID'), ['-//Khonsu//Khonsu web app//EN']);
  assert.deepEqual(property(ics, 'UID'), ['25544-20261229T1930Z-visible@khonsu']);
  assert.deepEqual(property(ics, 'DTSTAMP'), ['20261228T100000Z']);
  assert.deepEqual(property(ics, 'DTSTART'), ['20261229T191405Z']);
  assert.deepEqual(property(ics, 'DTEND'), ['20261229T192010Z']);
  assert.deepEqual(property(ics, 'SUMMARY'), ['ISS visible · look SW']);
  assert.deepEqual(property(ics, 'TRIGGER'), ['-PT10M']);
  assert.equal(lines.filter((line) => line === 'BEGIN:VEVENT').length, 1);
  assert.ok(lines.indexOf('BEGIN:VALARM') > lines.indexOf('BEGIN:VEVENT') && lines.indexOf('END:VALARM') < lines.indexOf('END:VEVENT'));
  assert.ok(lines.includes('ACTION:DISPLAY'));
  const [description] = property(ics, 'DESCRIPTION');
  assert.match(description, /Appears 19:14 UTC in the southwest\.\\nHighest 47° in the south at 19:17 UTC\.\\nFades 19:20 UTC in the east\.\\nBrightness: unknown \(no published standard magnitude for this object\)\.\\nBrightness\\, weather and obstructions may prevent a sighting\./);
});

test('the calendar file says nothing about where the observer is', () => {
  const ics = unfold(buildIcs(event, { now: NOW }));
  assert.ok(!/GEO:|LOCATION:|49\.6|6\.1/.test(ics));
});

test('names with commas and semicolons stay valid text', () => {
  const ics = buildIcs({ ...event, name: 'SAT; A, B' }, { now: NOW });
  assert.deepEqual(property(ics, 'SUMMARY'), ['SAT\\; A\\, B visible · look SW']);
});

test('an event shorter than a minute still ends after it starts', () => {
  const ics = buildIcs({ ...event, end: event.start }, { now: NOW });
  assert.deepEqual(property(ics, 'DTEND'), ['20261229T191505Z']);
});

test('the file name carries the satellite and time, not the place', () => {
  assert.equal(icsFileName({ ...event, name: 'ISS (ZARYA)' }), 'khonsu-iss-zarya-20261229-1914.ics');
  assert.equal(icsFileName({ ...event, name: 'Ørsted ✦' }), 'khonsu-rsted-20261229-1914.ics');
  assert.equal(icsFileName({ ...event, name: '***' }), 'khonsu-satellite-20261229-1914.ics');
});

test('the download goes through a blob link that is clicked and removed', async () => {
  const clicks = [];
  const appended = [];
  const doc = {
    createElement: () => ({ click() { clicks.push(this.href); }, remove() { this.removed = true; } }),
    body: { append: (node) => appended.push(node) },
  };
  const created = [];
  const realCreate = URL.createObjectURL;
  const realRevoke = URL.revokeObjectURL;
  const revoked = [];
  URL.createObjectURL = (blob) => { created.push(blob); return 'blob:test'; };
  URL.revokeObjectURL = (url) => revoked.push(url);
  try {
    downloadIcs(event, { now: NOW }, doc);
    assert.deepEqual(clicks, ['blob:test']);
    assert.equal(appended[0].download, 'khonsu-iss-20261229-1914.ics');
    assert.ok(appended[0].removed);
    assert.equal(created[0].type, 'text/calendar;charset=utf-8');
    assert.match(await created[0].text(), /^BEGIN:VCALENDAR\r\n/);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    assert.deepEqual(revoked, ['blob:test']);
  } finally {
    URL.createObjectURL = realCreate;
    URL.revokeObjectURL = realRevoke;
  }
});
