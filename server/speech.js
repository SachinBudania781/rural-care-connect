import { createHash } from 'node:crypto';
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';
import { doseSlots, labLevel } from '../shared/clinical.js';

/*
 * Spoken summaries for patients, voiced by Amazon Polly (neural voice "Kajal", Hindi or Indian English).
 * The server writes every sentence from the patient's own record using fixed templates, so the
 * endpoint cannot be used to voice arbitrary text and medical wording is never machine-translated.
 */

export const voices = { hi: 'hi-IN', en: 'en-IN' };

const testNames = {
  hi: { 'HbA1c': 'एच बी ए वन सी', 'Fasting glucose': 'खाली पेट शुगर', 'Random glucose': 'रैंडम शुगर', 'Post-meal glucose': 'खाने के बाद की शुगर',
    'Hemoglobin': 'हीमोग्लोबिन', 'Serum creatinine': 'सीरम क्रिएटिनिन', 'Total cholesterol': 'कुल कोलेस्ट्रॉल', 'TSH': 'टी एस एच' },
  en: { 'HbA1c': 'H B A 1 C', 'TSH': 'T S H' },
};
const unitNames = {
  hi: { '%': 'प्रतिशत', 'mg/dL': 'मिलीग्राम प्रति डेसीलीटर', 'g/dL': 'ग्राम प्रति डेसीलीटर', 'mIU/L': 'मिली यूनिट प्रति लीटर' },
  en: { '%': 'percent', 'mg/dL': 'milligrams per decilitre', 'g/dL': 'grams per decilitre', 'mIU/L': 'milli units per litre' },
};
const flagWords = {
  hi: { normal: 'यह सामान्य सीमा में है।', borderline: 'यह सामान्य सीमा से थोड़ा बाहर है।', abnormal: 'यह सामान्य सीमा से बाहर है।', critical: 'इस पर तुरंत ध्यान देने की ज़रूरत है।' },
  en: { normal: 'This is in the usual range.', borderline: 'This is slightly outside the usual range.', abnormal: 'This is outside the usual range.', critical: 'This needs attention soon.' },
};
const instructionWords = {
  'after food': 'खाने के बाद', 'before breakfast': 'नाश्ते से पहले', 'morning': 'सुबह', 'at bedtime': 'सोने से पहले',
  'after lunch': 'दोपहर के खाने के बाद', 'same time each day': 'रोज़ एक ही समय पर',
  'empty stomach, 30 minutes before breakfast': 'खाली पेट, नाश्ते से तीस मिनट पहले',
  'after food, not with the iron tablet': 'खाने के बाद, आयरन की गोली के साथ नहीं',
};
const slotWords = { hi: { morning: 'सुबह', afternoon: 'दोपहर', night: 'रात' }, en: { morning: 'Morning', afternoon: 'Afternoon', night: 'Night' } };

const spokenDate = (day, lang) => new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })
  .format(new Date(day.length === 10 ? day + 'T12:00:00+05:30' : day));
const spokenDose = (dose, lang) => lang === 'hi'
  ? dose.replace(/\bmcg\b/g, 'माइक्रोग्राम').replace(/\bmg\b/g, 'मिलीग्राम').replace(/(\d)\s*g\b/g, '$1 ग्राम').replace(/\btablets?\b/g, 'गोली')
  : dose.replace(/\bmcg\b/g, 'micrograms').replace(/\bmg\b/g, 'milligrams').replace(/(\d)\s*g\b/g, '$1 grams');
const spokenInstruction = (text, lang) => !text ? '' : lang === 'hi' ? instructionWords[text.trim().toLowerCase()] ?? text : text;

function medicinesScript({ patient, medications, doses, today }, lang) {
  const first = patient.name.split(' ')[0];
  const taken = new Set(doses.filter((d) => d.day === today).map((d) => `${d.medication_id}|${d.slot}`));
  const active = medications.filter((m) => m.status === 'active' && m.start_day <= today && m.end_day >= today);
  const lines = [lang === 'hi' ? `नमस्ते ${first} जी। आज की आपकी दवाइयाँ।` : `Hello ${first}. Here are your medicines for today.`];
  if (!active.length) lines.push(lang === 'hi' ? 'आज कोई दवा निर्धारित नहीं है।' : 'No medicines are scheduled today.');
  for (const slot of ['morning', 'afternoon', 'night']) {
    const due = active.filter((m) => doseSlots[m.frequency].includes(slot));
    if (!due.length) continue;
    const items = due.map((m) => {
      const how = spokenInstruction(m.instructions, lang);
      const done = taken.has(`${m.id}|${slot}`) ? (lang === 'hi' ? ', यह ले ली गई है' : ', already taken') : '';
      return `${m.name} ${spokenDose(m.dose, lang)}${how ? ', ' + how : ''}${done}`;
    });
    lines.push(`${slotWords[lang][slot]}: ${items.join('। ')}।`);
  }
  lines.push(lang === 'hi' ? 'दवा लेने के बाद ऐप में निशान लगाना न भूलें।' : 'Remember to tick each dose in the app after you take it.');
  return lines.join(' ');
}

function resultsScript({ patient, results }, lang) {
  const first = patient.name.split(' ')[0];
  const latest = new Map();
  for (const row of [...results].sort((a, b) => b.result_day.localeCompare(a.result_day))) if (!latest.has(row.test)) latest.set(row.test, row);
  const lines = [lang === 'hi' ? `नमस्ते ${first} जी। आपकी हाल की जाँच के नतीजे।` : `Hello ${first}. Here are your latest test results.`];
  if (!latest.size) lines.push(lang === 'hi' ? 'अभी कोई नतीजा उपलब्ध नहीं है।' : 'No results are available yet.');
  for (const row of [...latest.values()].slice(0, 4)) {
    const name = testNames[lang][row.test] ?? row.test;
    const unit = unitNames[lang][row.result_unit] ?? row.result_unit;
    const level = labLevel(row.test, row.result_value);
    lines.push(lang === 'hi'
      ? `${spokenDate(row.result_day, lang)} को आपकी ${name} ${row.result_value} ${unit} आई। ${level ? flagWords.hi[level] : ''}`
      : `On ${spokenDate(row.result_day, lang)}, your ${name} was ${row.result_value} ${unit}. ${level ? flagWords.en[level] : ''}`);
  }
  lines.push(lang === 'hi' ? 'इन नतीजों के बारे में अपने डॉक्टर या ए एन एम दीदी से बात करें।' : 'Please talk to your doctor or ANM about what these results mean for you.');
  return lines.join(' ');
}

function appointmentScript({ patient, appointment }, lang) {
  const first = patient.name.split(' ')[0];
  if (!appointment) return lang === 'hi' ? `नमस्ते ${first} जी। अभी आपकी कोई मुलाकात तय नहीं है। ऐप से नई मुलाकात बुक कर सकते हैं।`
    : `Hello ${first}. You have no upcoming appointment. You can book one in the app.`;
  const when = appointment.walk_in ? '' : (lang === 'hi' ? ` ${appointment.time} बजे` : ` at ${appointment.time}`);
  const queue = appointment.queue_position != null
    ? (lang === 'hi' ? ` आप कतार में ${appointment.queue_position} नंबर पर हैं।` : ` You are number ${appointment.queue_position} in the queue.`) : '';
  return lang === 'hi'
    ? `नमस्ते ${first} जी। आपकी अगली मुलाकात ${spokenDate(appointment.day, lang)} को${when} ${appointment.facility} में है।${queue} अपनी दवाइयों की पर्ची और जाँच रिपोर्ट साथ लाएँ।`
    : `Hello ${first}. Your next appointment is on ${spokenDate(appointment.day, lang)}${when} at ${appointment.facility}.${queue} Please bring your medicines and reports.`;
}

export const topics = { medicines: medicinesScript, results: resultsScript, appointment: appointmentScript };

export function speechScript(topic, record, lang) {
  return topics[topic](record, lang).replace(/\s+/g, ' ').trim().slice(0, 2800);
}

let client;
const cache = new Map();
export async function synthesize(text, lang) {
  const key = createHash('sha256').update(lang + '\n' + text).digest('hex');
  if (cache.has(key)) return cache.get(key);
  client ??= new PollyClient({ region: process.env.POLLY_REGION || process.env.AWS_REGION || 'us-east-1', maxAttempts: 2 });
  const result = await client.send(new SynthesizeSpeechCommand({
    Text: text, TextType: 'text', OutputFormat: 'mp3', Engine: 'neural', VoiceId: 'Kajal', LanguageCode: voices[lang],
  }), { abortSignal: AbortSignal.timeout(10_000) });
  const audio = Buffer.from(await result.AudioStream.transformToByteArray());
  if (cache.size >= 200) cache.delete(cache.keys().next().value);
  cache.set(key, audio);
  return audio;
}
