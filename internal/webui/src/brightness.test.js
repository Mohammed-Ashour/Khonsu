import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brightnessDetail, brightnessExplanation, brightnessLabel, brightnessSentence, brightnessWord, formatMagnitude } from './brightness.js';

test('labels follow the documented thresholds, each including its upper limit', () => {
  const cases = [[-4, 'very bright'], [-2, 'very bright'], [-1.99, 'bright'], [0, 'bright'], [0.01, 'easy to see'], [2, 'easy to see'], [2.01, 'faint'], [4, 'faint'], [4.01, 'binoculars']];
  for (const [magnitude, label] of cases) assert.equal(brightnessLabel(magnitude), label, String(magnitude));
});

test('one word for rows and the hero, and nothing when brightness is unknown', () => {
  assert.equal(brightnessWord({ magnitude: -3.8, label: 'very bright' }), 'Very bright');
  assert.equal(brightnessWord({ magnitude: 1.2, label: 'easy to see' }), 'Easy to see');
  // A label the app does not know falls back to the magnitude.
  assert.equal(brightnessWord({ magnitude: 3, label: 'dazzling' }), 'Faint');
  assert.equal(brightnessWord(null), '');
  assert.equal(brightnessWord(undefined), '');
  assert.equal(brightnessWord({ label: 'bright' }), '');
});

test('magnitudes use a true minus sign and one decimal', () => {
  assert.equal(formatMagnitude(-3.84), '−3.8');
  assert.equal(formatMagnitude(0.44), '0.4');
  assert.equal(formatMagnitude(-0.04), '0.0');
  assert.equal(formatMagnitude(2), '2.0');
});

test('the detail says it is an estimate, or that brightness is unknown', () => {
  assert.equal(brightnessDetail({ magnitude: -1.2, label: 'bright' }), 'Bright · magnitude −1.2 at its highest · estimate');
  assert.equal(brightnessDetail(null), 'Brightness unknown');
  assert.match(brightnessExplanation({ magnitude: -1.2 }), /flares, tumbling/);
  assert.match(brightnessExplanation(null), /does not guess/);
});

test('the calendar sentence matches the Go encoder', () => {
  assert.equal(brightnessSentence({ magnitude: -3.14, label: 'very bright' }), 'Brightness: very bright, magnitude −3.1 at its highest (estimate).');
  assert.equal(brightnessSentence(null), 'Brightness: unknown (no published standard magnitude for this object).');
});
