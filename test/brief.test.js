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

test('without Bedrock the brief uses the local model, whose citations are restricted to retrieved records', async (t) => {
  const { createServer } = await import('node:http');
  const { askModels } = await import('../server/brief.js');
  let request;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      request = JSON.parse(body);
      const ids = request.response_format.json_schema.schema.properties.claims.items.properties.sourceIds.items.enum;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
        claims: [{ text: 'HbA1c was 7.8 %.', sourceIds: [ids[0]] }, { text: 'Invented.', sourceIds: ['lab-elsewhere'] }], missing: '',
      }) } }] }));
    });
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const saved = { url: process.env.LOCAL_MODEL_URL, label: process.env.LOCAL_MODEL_LABEL, bedrock: process.env.BEDROCK_MODEL_ID };
  t.after(() => {
    server.close();
    for (const [key, value] of [['LOCAL_MODEL_URL', saved.url], ['LOCAL_MODEL_LABEL', saved.label], ['BEDROCK_MODEL_ID', saved.bedrock]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  delete process.env.BEDROCK_MODEL_ID;
  process.env.LOCAL_MODEL_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.LOCAL_MODEL_LABEL = 'Qwen3 4B';
  const brief = await answerFromRecords({ ...record, question: 'Summarize history' }, askModels);
  assert.equal(brief.mode, 'local');
  assert.equal(brief.model, 'Qwen3 4B');
  assert.equal(brief.claims.length, 1);
  assert.equal(request.chat_template_kwargs.enable_thinking, false);
  assert.deepEqual(request.response_format.json_schema.schema.properties.claims.items.properties.sourceIds.items.enum,
    brief.sources.map((source) => source.id));
});
