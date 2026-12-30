// "Remind me 10 min before": timers that run while this tab is open. Reminders are kept in
// localStorage (khonsu.reminders) so a reload restores them; past ones are dropped. They hold
// the satellite, its name, the window's start and a direction word, never the location.
export const REMINDER_KEY = 'khonsu.reminders';
export const LEAD_MS = 10 * 60000;
// Browsers run setTimeout delays above 2^31-1 ms at once, so long waits are split.
const MAX_DELAY = 2 ** 31 - 1;

export function reminderId(norad, start) {
  return `${norad}@${new Date(start).toISOString()}`;
}

function valid(item) {
  return item && typeof item.id === 'string' && typeof item.name === 'string' && Number.isFinite(item.start);
}

// clock: { now, setTimeout, clearTimeout }; notify(reminder, lateBy) fires when it is time.
export function createReminders({ storage, clock = globalThis, notify, onChange = () => {} }) {
  const now = () => clock.now?.() ?? Date.now();
  const items = new Map();
  const timers = new Map();

  function save() {
    if (items.size) storage.setItem(REMINDER_KEY, JSON.stringify([...items.values()]));
    else storage.removeItem(REMINDER_KEY);
  }

  function unschedule(id) {
    if (timers.has(id)) clock.clearTimeout(timers.get(id));
    timers.delete(id);
  }

  function fire(id) {
    const item = items.get(id);
    unschedule(id);
    if (!item) return;
    items.delete(id);
    save();
    notify(item, Math.max(0, now() - (item.start - LEAD_MS)));
    onChange();
  }

  function schedule(item) {
    unschedule(item.id);
    const delay = item.start - LEAD_MS - now();
    if (delay <= 0) {
      fire(item.id);
      return;
    }
    timers.set(item.id, clock.setTimeout(() => {
      if (item.start - LEAD_MS - now() > 0) schedule(item);
      else fire(item.id);
    }, Math.min(delay, MAX_DELAY)));
  }

  // Fires anything that came due while timers were throttled, for example in a hidden tab.
  function check() {
    for (const item of [...items.values()]) {
      if (item.start <= now()) {
        unschedule(item.id);
        items.delete(item.id);
        save();
        onChange();
      } else if (item.start - LEAD_MS <= now()) {
        fire(item.id);
      }
    }
  }

  return {
    // A reminder whose window has already opened is dropped; one inside the last ten minutes
    // fires straight away, since it is still worth looking.
    add({ norad, name, start, look = '' }) {
      if (start <= now()) return null;
      const item = { id: reminderId(norad, start), norad: String(norad), name: String(name), start, look: String(look) };
      items.set(item.id, item);
      save();
      schedule(item);
      onChange();
      return item;
    },
    cancel(id) {
      if (!items.has(id)) return;
      unschedule(id);
      items.delete(id);
      save();
      onChange();
    },
    has: (id) => items.has(id),
    get: (id) => items.get(id) ?? null,
    list: () => [...items.values()].sort((a, b) => a.start - b.start),
    check,
    // Reads saved reminders, drops past and malformed ones, and schedules the rest.
    restore() {
      let saved = [];
      try {
        saved = JSON.parse(storage.getItem(REMINDER_KEY) ?? '[]');
      } catch {
        saved = [];
      }
      for (const item of Array.isArray(saved) ? saved : []) {
        if (!valid(item) || item.start <= now()) continue;
        items.set(item.id, { id: item.id, norad: String(item.norad ?? ''), name: item.name, start: item.start, look: String(item.look ?? '') });
      }
      save();
      for (const item of [...items.values()]) schedule(item);
      onChange();
    },
  };
}

// The words shown when a reminder fires, in the notification and in the page.
export function reminderText(item, minutesLeft) {
  const when = minutesLeft <= 0 ? 'now' : `in ${minutesLeft} min`;
  return {
    title: `${item.name} is visible ${when}`,
    body: item.look ? `Look ${item.look}. Brightness, weather and obstructions may prevent a sighting.` : 'Brightness, weather and obstructions may prevent a sighting.',
  };
}
