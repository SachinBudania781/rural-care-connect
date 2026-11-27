import assert from 'node:assert/strict';
import test from 'node:test';
import { answerFromRecords, parseBedrockAnswer } from '../server/brief.js';

const record = {
  visits: [{ id: 'visit-3', recorded_at: '2026-11-26T10:00:00.000Z', symptoms: 'Reported fatigue.', plan: 'Follow up with clinic.' }],
  results: [{ id: 'lab-2', test: 'HbA1c', result_day: '2026-11-24', result_value: 7.8, result_unit: '%' }],
  homeVisits: [{ id: 'home-4', visited_day: '2026-11-25', observations: 'Collected a home reading.', systolic: 124, diastolic: 81 }],
};

test('record search returns matching dated sources and identifies a missing result', async () => {
  const result = await answerFromRecords({ ...record, question: 'HbA1c' }, async () => null);
  assert.equal(result.mode, 'source-search');
  assert.deepEqual(result.sources.map(({ id }) => id), ['lab-lab-2']);
  const bp = await answerFromRecords({ ...record, question: 'BP' }, async () => null);
  assert.deepEqual(bp.sources.map(({ id }) => id), ['home-home-4']);
  const absent = await answerFromRecords({ ...record, question: 'Creatinine' }, async () => {
    assert.fail('No model call should be made without matching records');
  });
  assert.equal(absent.missing, 'No matching records for this question.');
});

test('model replies are limited to citations from the retrieved patient record', async () => {
  const brief = await answerFromRecords({ ...record, question: 'Summarize history' }, async (_question, sources) =>
    parseBedrockAnswer(JSON.stringify({ claims: [
      { text: 'The recorded HbA1c was 7.8%.', sourceIds: ['lab-lab-2', 'lab-lab-2'] },
      { text: 'Unsupported result.', sourceIds: ['other-patient'] },
      { text: 'Uncited claim.', sourceIds: [] },
    ] }), sources));
  assert.deepEqual(brief.claims, [{ text: 'The recorded HbA1c was 7.8%.', sourceIds: ['lab-lab-2'] }]);
  assert.equal(parseBedrockAnswer('not JSON', brief.sources), null);
  assert.equal(parseBedrockAnswer('null', brief.sources), null);
});
