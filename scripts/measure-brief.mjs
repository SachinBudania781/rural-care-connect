// Measures the record brief on the live server: latency, citations and number grounding for every patient.
// Run inside the app container: docker cp scripts/measure-brief.mjs app:/tmp/ && docker exec app node /tmp/measure-brief.mjs
import { DatabaseSync } from 'node:sqlite';
import { answerFromRecords, askModels, defaultBriefQuestion } from '/app/server/brief.js';
import { synthesize } from '/app/server/speech.js';

const db = new DatabaseSync('/data/rural-care.sqlite', { readOnly: true });
const all = (sql, ...args) => db.prepare(sql).all(...args);
const patients = all('SELECT id, name FROM patient ORDER BY id');
const labSelect = `SELECT l.* FROM lab_order l`;
const out = { started: new Date().toISOString(), patients: [], cacheMs: [], polly: [] };

const dateLike = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\s+[A-Z][a-z]+\s+\d{4}\b|\b[A-Z][a-z]+\s+\d{1,2},?\s+\d{4}\b/g;
function grounding(claim, sources) {
  const cited = sources.filter((s) => claim.sourceIds.includes(s.id));
  const haystack = cited.map((s) => `${s.label} ${s.day} ${s.excerpt}`).join(' ');
  const numbers = (claim.text.replace(dateLike, ' ').match(/\d+(?:\.\d+)?/g) ?? []);
  const grounded = numbers.filter((n) => new RegExp(`(^|[^0-9.])${n.replace('.', '\\.')}([^0-9]|$)`).test(haystack));
  return { numbers: numbers.length, grounded: grounded.length };
}

for (const p of patients) {
  const input = {
    question: defaultBriefQuestion,
    visits: all('SELECT * FROM encounter WHERE patient_id = ? ORDER BY recorded_at DESC', p.id),
    results: all(`${labSelect} WHERE l.patient_id = ? AND l.published_at IS NOT NULL ORDER BY l.result_day DESC`, p.id),
    homeVisits: all('SELECT * FROM followup WHERE patient_id = ? AND submitted_at IS NOT NULL ORDER BY visited_day DESC', p.id),
    medications: all('SELECT * FROM medication WHERE patient_id = ? ORDER BY created_at DESC', p.id),
  };
  let sourcesSeen = [];
  const t0 = performance.now();
  const answer = await answerFromRecords(input, async (q, sources) => { sourcesSeen = sources; return askModels(q, sources); });
  const ms = performance.now() - t0;
  const row = { id: p.id, records: input.visits.length + input.results.length + input.homeVisits.length + input.medications.length,
    sources: sourcesSeen.length, mode: answer.mode, model: answer.model ?? null, ms: Math.round(ms), claims: answer.claims.length,
    numbers: 0, grounded: 0, claimsFullyGrounded: 0, citationsValid: 0, citations: 0, missing: answer.missing ?? '', text: answer.claims };
  const ids = new Set(sourcesSeen.map((s) => s.id));
  for (const claim of answer.claims) {
    const g = grounding(claim, answer.sources ?? sourcesSeen);
    row.numbers += g.numbers; row.grounded += g.grounded;
    if (g.numbers === g.grounded) row.claimsFullyGrounded += 1;
    row.citations += claim.sourceIds.length;
    row.citationsValid += claim.sourceIds.filter((id) => ids.has(id)).length;
  }
  if (sourcesSeen.length) {
    const t1 = performance.now();
    await askModels(defaultBriefQuestion, sourcesSeen);
    out.cacheMs.push(performance.now() - t1);
  }
  out.patients.push(row);
  console.error(p.id, row.mode, row.ms, row.claims);
}

const hindi = 'शांति देवी, आज सुबह आपको मेटफॉर्मिन 500 मिलीग्राम लेनी है। शाम को खाने के बाद मेटफॉर्मिन की दूसरी गोली लें।';
for (let i = 0; i < 5; i++) {
  const t = performance.now();
  try { const audio = await synthesize(hindi + ' '.repeat(i), 'hi'); out.polly.push({ ms: Math.round(performance.now() - t), bytes: audio?.length ?? 0 }); }
  catch (error) { out.polly.push({ error: error.name }); }
}
out.finished = new Date().toISOString();
console.log(JSON.stringify(out));
