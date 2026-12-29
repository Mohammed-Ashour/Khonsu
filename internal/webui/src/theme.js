// Red night mode: a token override (data-theme="night" on <html>) that keeps dark-adapted eyes
// dark-adapted. The choice is kept in khonsu.theme; the after-dusk offer is made once.
export const THEME_KEY = 'khonsu.theme';
export const NIGHT_OFFER_KEY = 'khonsu.nightOffered';

export function readTheme(storage) {
  return storage.getItem(THEME_KEY) === 'night' ? 'night' : 'default';
}

export function applyTheme(theme, root = globalThis.document?.documentElement) {
  if (!root) return;
  if (theme === 'night') root.dataset.theme = 'night';
  else delete root.dataset.theme;
}

export function saveTheme(storage, theme) {
  if (theme === 'night') storage.setItem(THEME_KEY, 'night');
  else storage.removeItem(THEME_KEY);
}

// Offer night mode when the observer's sky is dark now, it is not on, and it was never offered.
export function shouldOfferNight({ darkStart, darkEnd, now, theme, offered }) {
  if (theme === 'night' || offered || !darkStart) return false;
  const start = Date.parse(darkStart);
  const end = darkEnd ? Date.parse(darkEnd) : Infinity;
  return now >= start && now < end;
}
