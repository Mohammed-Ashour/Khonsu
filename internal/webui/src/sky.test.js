import assert from 'node:assert/strict';
import { test } from 'node:test';
import { skyPoint, skySummary } from './sky.js';

test('the sky plot has a text alternative for the whole path', () => {
  const points = [
    { at: 'a', azimuth_deg: 250, elevation_deg: -1 },
    { at: '06:36', azimuth_deg: 248, elevation_deg: 0.5 },
    { at: '06:41', azimuth_deg: 220, elevation_deg: 19.4 },
    { at: '06:46', azimuth_deg: 160, elevation_deg: 0.2 },
  ];
  assert.equal(skySummary(points, (at) => at), 'Rises in the west at 06:36, highest 19° in the southwest at 06:41, and sets in the south at 06:46.');
  assert.equal(skySummary([{ at: 'x', azimuth_deg: 0, elevation_deg: -3 }]), 'The path stays below your horizon.');
});

test('the zenith is the centre and north is up', () => {
  assert.deepEqual(skyPoint(0, 90), [110, 110]);
  const [x, y] = skyPoint(0, 0);
  assert.equal(Math.round(x), 110);
  assert.ok(y < 110);
});
