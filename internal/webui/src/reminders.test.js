import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReminders, LEAD_MS, REMINDER_KEY, reminderId, reminderText } from './reminders.js';

// A fake clock: timers run only when the test moves time forward.
function fakeClock(start = Date.parse('2026-12-29T18:00:00Z')) {
  let time = start;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => time,
    setTimeout(callback, delay) {
      const id = nextId++;
      timers.set(id, { at: time + delay, callback, delay });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    pending: () => timers.size,
    delays: () => [...timers.values()].map((timer) => timer.delay),
    advance(ms) {
      const target = time + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        time = due[1].at;
        due[1].callback();
      }
      time = target;
    },
    // Moves time without running timers, as a throttled background tab does.
    jump(ms) { time += ms; },
  };
}

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key), data };
}

function setup(initial) {
  const clock = fakeClock();
  const storage = memoryStorage(initial);
  const fired = [];
  let changes = 0;
  const reminders = createReminders({ storage, clock, notify: (item, late) => fired.push([item.name, late, clock.now()]), onChange: () => { changes += 1; } });
  return { clock, storage, fired, reminders, changes: () => changes };
}

const HOUR = 3600000;

test('a reminder fires ten minutes before the window opens', () => {
  const { clock, fired, reminders, storage } = setup();
  const start = clock.now() + HOUR;
  const item = reminders.add({ norad: '25544', name: 'ISS', start, look: 'southwest' });
  assert.equal(item.id, reminderId('25544', start));
  assert.ok(reminders.has(item.id));
  assert.deepEqual(clock.delays(), [HOUR - LEAD_MS]);
  clock.advance(HOUR - LEAD_MS - 1);
  assert.equal(fired.length, 0);
  clock.advance(1);
  assert.deepEqual(fired, [['ISS', 0, start - LEAD_MS]]);
  assert.equal(reminders.has(item.id), false);
  assert.equal(storage.getItem(REMINDER_KEY), null, 'a fired reminder is forgotten');
});

test('cancelling stops the timer and removes the saved reminder', () => {
  const { clock, fired, reminders, storage } = setup();
  const item = reminders.add({ norad: '25544', name: 'ISS', start: clock.now() + HOUR });
  assert.ok(storage.getItem(REMINDER_KEY));
  reminders.cancel(item.id);
  assert.equal(clock.pending(), 0);
  assert.equal(storage.getItem(REMINDER_KEY), null);
  clock.advance(2 * HOUR);
  assert.deepEqual(fired, []);
});

test('reminders are saved without the observer location', () => {
  const { clock, reminders, storage } = setup();
  reminders.add({ norad: '25544', name: 'ISS', start: clock.now() + HOUR, look: 'west' });
  const saved = JSON.parse(storage.getItem(REMINDER_KEY));
  assert.deepEqual(Object.keys(saved[0]).sort(), ['id', 'look', 'name', 'norad', 'start']);
});

test('restoring reschedules future reminders and drops past or broken ones', () => {
  const now = Date.parse('2026-12-29T18:00:00Z');
  const saved = [
    { id: 'a', norad: '25544', name: 'ISS', start: now + 2 * HOUR, look: 'south' },
    { id: 'b', norad: '20580', name: 'HST', start: now - 1 },
    { id: 'c', name: 42 },
    { id: 'd', norad: '1', name: 'Soon', start: now + 5 * 60000 },
  ];
  const { clock, fired, reminders, storage } = setup({ [REMINDER_KEY]: JSON.stringify(saved) });
  reminders.restore();
  // Inside its last ten minutes, a reminder fires at once rather than being lost.
  assert.deepEqual(fired, [['Soon', 5 * 60000, now]]);
  assert.deepEqual(reminders.list().map((item) => item.id), ['a']);
  assert.deepEqual(JSON.parse(storage.getItem(REMINDER_KEY)).map((item) => item.id), ['a']);
  clock.advance(2 * HOUR);
  assert.deepEqual(fired.map(([name]) => name), ['Soon', 'ISS']);
});

test('corrupt saved data is ignored', () => {
  const { reminders, storage } = setup({ [REMINDER_KEY]: '{not json' });
  reminders.restore();
  assert.deepEqual(reminders.list(), []);
  assert.equal(storage.getItem(REMINDER_KEY), null);
  const other = setup({ [REMINDER_KEY]: '{"a":1}' });
  other.reminders.restore();
  assert.deepEqual(other.reminders.list(), []);
});

test('a window that has already opened cannot get a reminder', () => {
  const { clock, reminders } = setup();
  assert.equal(reminders.add({ norad: '1', name: 'X', start: clock.now() }), null);
  assert.deepEqual(reminders.list(), []);
});

test('a throttled timer is caught up by check, and a missed window is dropped', () => {
  const { clock, fired, reminders } = setup();
  reminders.add({ norad: '1', name: 'Due', start: clock.now() + 20 * 60000 });
  reminders.add({ norad: '2', name: 'Missed', start: clock.now() + 15 * 60000 });
  clock.jump(16 * 60000);
  reminders.check();
  assert.deepEqual(fired.map(([name]) => name), ['Due']);
  assert.deepEqual(reminders.list(), []);
});

test('waits longer than a timer allows are split into several timers', () => {
  const { clock, fired, reminders } = setup();
  const start = clock.now() + 30 * 24 * HOUR;
  reminders.add({ norad: '1', name: 'Far', start });
  assert.deepEqual(clock.delays(), [2 ** 31 - 1]);
  clock.advance(2 ** 31 - 1);
  assert.equal(fired.length, 0);
  assert.equal(clock.pending(), 1);
  clock.advance(start - LEAD_MS - clock.now());
  assert.deepEqual(fired.map(([name]) => name), ['Far']);
});

test('adding the same window twice keeps one reminder', () => {
  const { clock, reminders } = setup();
  const start = clock.now() + HOUR;
  reminders.add({ norad: '1', name: 'X', start });
  reminders.add({ norad: '1', name: 'X', start });
  assert.equal(reminders.list().length, 1);
  assert.equal(clock.pending(), 1);
});

test('changes are reported so the buttons can repaint', () => {
  const { clock, reminders, changes } = setup();
  const item = reminders.add({ norad: '1', name: 'X', start: clock.now() + HOUR });
  reminders.cancel(item.id);
  assert.equal(changes(), 2);
});

test('the reminder text names the satellite, the time left and the direction', () => {
  assert.deepEqual(reminderText({ name: 'ISS', look: 'southwest' }, 10), {
    title: 'ISS is visible in 10 min',
    body: 'Look southwest. Brightness, weather and obstructions may prevent a sighting.',
  });
  assert.equal(reminderText({ name: 'ISS', look: '' }, 0).title, 'ISS is visible now');
});
