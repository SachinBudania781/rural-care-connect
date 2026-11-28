import assert from 'node:assert/strict';
import test from 'node:test';
import { bloodPressureLevel, homeVisitFlags, labLevel } from '../shared/clinical.js';

test('lab flags follow adult reference thresholds', () => {
  assert.equal(labLevel('HbA1c', 5.4), 'normal');
  assert.equal(labLevel('HbA1c', 6.0), 'borderline');
  assert.equal(labLevel('HbA1c', 7.8), 'abnormal');
  assert.equal(labLevel('HbA1c', 10.4), 'critical');
  assert.equal(labLevel('Fasting glucose', 92), 'normal');
  assert.equal(labLevel('Fasting glucose', 110), 'borderline');
  assert.equal(labLevel('Fasting glucose', 130), 'abnormal');
  assert.equal(labLevel('Fasting glucose', 50), 'critical');
  assert.equal(labLevel('Random glucose', 420), 'critical');
  assert.equal(labLevel('Hemoglobin', 12.5), 'normal');
  assert.equal(labLevel('Hemoglobin', 11.4), 'borderline');
  assert.equal(labLevel('Hemoglobin', 9.5), 'abnormal');
  assert.equal(labLevel('Hemoglobin', 7.6), 'critical');
  assert.equal(labLevel('Total cholesterol', 214), 'borderline');
  assert.equal(labLevel('TSH', 6.8), 'borderline');
  assert.equal(labLevel('Unknown test', 1), null);
  assert.equal(labLevel('HbA1c', null), null);
});

test('home visit danger signs flag crisis blood pressure and low sugar', () => {
  assert.equal(bloodPressureLevel(118, 76), 'normal');
  assert.equal(bloodPressureLevel(134, 82), 'borderline');
  assert.equal(bloodPressureLevel(152, 94), 'abnormal');
  assert.equal(bloodPressureLevel(186, 118), 'critical');
  assert.equal(bloodPressureLevel(85, 55), 'abnormal');
  const crisis = homeVisitFlags({ systolic: 186, diastolic: 118, glucose: 264, glucoseType: 'Random' });
  assert.equal(crisis.level, 'critical');
  assert.equal(crisis.signs.length, 2);
  const low = homeVisitFlags({ glucose: 62, glucoseType: 'Fasting' });
  assert.equal(low.level, 'abnormal');
  assert.match(low.signs[0], /Low blood sugar/);
  assert.deepEqual(homeVisitFlags({}), { level: 'normal', signs: [] });
});
