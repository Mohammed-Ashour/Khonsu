// Brightness estimates for viewing windows, in words. The server sends a `brightness` object
// only for the few satellites with a published standard magnitude (docs/visibility.md);
// for every other one these helpers say "unknown" rather than guess.

// The server's labels, in order from brightest. They follow the thresholds in
// docs/visibility.md: −2, 0, 2 and 4.
const LABELS = ['very bright', 'bright', 'easy to see', 'faint', 'binoculars'];

export function brightnessLabel(magnitude) {
  if (magnitude <= -2) return LABELS[0];
  if (magnitude <= 0) return LABELS[1];
  if (magnitude <= 2) return LABELS[2];
  if (magnitude <= 4) return LABELS[3];
  return LABELS[4];
}

const known = (brightness) => Boolean(brightness) && Number.isFinite(brightness.magnitude);

// One word for a row or the hero: "Very bright", "Bright", "Easy to see", "Faint",
// "Binoculars". Empty when brightness is unknown, so nothing is shown.
export function brightnessWord(brightness) {
  if (!known(brightness)) return '';
  const label = LABELS.includes(brightness.label) ? brightness.label : brightnessLabel(brightness.magnitude);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// A magnitude with a true minus sign and one decimal: "−3.8", "0.4".
export function formatMagnitude(magnitude) {
  const text = (Math.round(magnitude * 10) / 10).toFixed(1);
  return text === '-0.0' ? '0.0' : text.replace('-', '−');
}

// The detail line: "Very bright · magnitude −3.8 at its highest · estimate".
export function brightnessDetail(brightness) {
  if (!known(brightness)) return 'Brightness unknown';
  return `${brightnessWord(brightness)} · magnitude ${formatMagnitude(brightness.magnitude)} at its highest · estimate`;
}

// What the estimate means, for the pass detail and screen readers.
export function brightnessExplanation(brightness) {
  if (!known(brightness)) {
    return 'Khonsu has no published size or reflectivity for this satellite, so it does not guess how bright it will look.';
  }
  return 'Lower magnitudes are brighter: the brightest stars are near 0, and a city sky shows stars to about 4. '
    + 'The estimate scales the satellite’s published brightness by its distance and how much of its sunlit side faces you. '
    + 'It cannot predict flares, tumbling or how the solar panels are turned, so it may look brighter or fainter.';
}

// The same sentence the Go calendar writes, so calendar notes read alike.
export function brightnessSentence(brightness) {
  if (!known(brightness)) return 'Brightness: unknown (no published standard magnitude for this object).';
  return `Brightness: ${brightnessWord(brightness).toLowerCase()}, magnitude ${formatMagnitude(brightness.magnitude)} at its highest (estimate).`;
}
