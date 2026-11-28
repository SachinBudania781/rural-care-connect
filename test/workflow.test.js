import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { answerFromRecords } from '../server/brief.js';
import { clinicalTables, createStore, shiftDay, today } from '../server/store.js';
import { seedClinical, DEMO } from '../server/seed.js';
import { checkPassword, setPassword } from '../server/passwords.js';

const testPassword = 'Test-fixture-password-42';
const portalFor = { anm: 'anm', doctor: 'doctor', lab: 'lab', patient: 'patient', family: 'patient' };

async function fixture(t) {
  const { app, db, store } = createApp({
    databasePath: ':memory:', seedSampleData: true, brief: (input) => answerFromRecords(input, async () => null),
    speak: async (text, lang) => Buffer.from(`${lang}:${text.length}`), speechDailyLimit: 5,
  });
  for (const id of Object.values(DEMO)) await setPassword(store, id, testPassword);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await once(server, 'close');
    db.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const base = origin + '/api';
  function actor(portal) {
    let cookie;
    return async (path, method = 'GET', body, expected = 200) => {
      const headers = {
        ...(portal && { 'x-gaonpulse-portal': portal }),
        ...(cookie && { cookie }), ...(body !== undefined && { 'content-type': 'application/json' }),
      };
      const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const payload = response.status === 204 ? null : await response.json();
      assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(payload)}`);
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      return payload;
    };
  }
  return { actor, db, store, origin, base };
}

const signedIn = async (actorFor, role, account = DEMO[role]) => {
  const portal = portalFor[role];
  const act = actorFor(portal);
  await act('/session', 'POST', { account, password: testPassword, portal });
  return act;
};

const futureDay = () => shiftDay(today(), 2);

test('ANM booking, OPD note, lab sample and result, home review and cited history use one record', async (t) => {
  const { actor } = await fixture(t);
  const [anm, doctor, lab, patient] = await Promise.all(['anm', 'doctor', 'lab', 'patient'].map((role) => signedIn(actor, role)));
  const queueBefore = (await doctor('/workspace')).appointments.filter((row) => ['checked-in', 'in-progress'].includes(row.status)).length;
  const booking = await anm('/appointments', 'POST', {
    patientId: 'RC-1001', facilityId: 'kalyanpur-phc', reason: 'Routine follow-up', walkIn: true,
  }, 201);
  const mine = (await patient('/workspace')).appointments.find((row) => row.id === booking.id);
  assert.equal(mine.queue_position, queueBefore + 1);
  assert.equal(mine.booking_role, 'anm');
  assert.ok((await doctor('/workspace')).appointments.find((row) => row.id === booking.id));
  await patient('/appointments/' + booking.id, 'PATCH', { status: 'cancelled' }, 403);
  await doctor('/appointments/' + booking.id, 'PATCH', { status: 'in-progress' }, 204);
  const encounter = await doctor('/patients/RC-1001/encounters', 'POST', {
    appointmentId: booking.id, symptoms: 'Reported morning fatigue.', plan: 'Review the home readings at follow-up.',
  }, 201);
  await doctor('/patients/RC-1001/encounters', 'POST', {
    appointmentId: booking.id, symptoms: 'Duplicate visit.', plan: 'Duplicate.',
  }, 409);

  const order = await doctor('/patients/RC-1001/lab-orders', 'POST', { facilityId: 'kalyanpur-chc', test: 'HbA1c' }, 201);
  await doctor('/patients/RC-1001/lab-orders', 'POST', { facilityId: 'kalyanpur-chc', test: 'HbA1c' }, 409);
  assert.ok((await lab('/workspace')).labs.some((row) => row.id === order.id && !row.published_at));
  assert.equal((await doctor('/patients/RC-1001')).pendingLabOrders[0].id, order.id);
  assert.deepEqual((await patient('/patients/RC-1001')).pendingLabOrders, []);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 7.3, day: today() }, 409);
  const { sampleId } = await lab('/lab-orders/' + order.id + '/collect', 'POST', undefined, 201);
  assert.match(sampleId, /^CHC-\d{6}-\d{3}$/);
  await lab('/lab-orders/' + order.id + '/collect', 'POST', undefined, 409);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 7.3, day: '2020-01-01' }, 400);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 7.3, day: futureDay() }, 400);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 7.3, day: today() }, 204);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 9.1, day: today() }, 409);
  const result = (await patient('/patients/RC-1001')).results.find((row) => row.id === order.id);
  assert.equal(result.result_value, 7.3);
  assert.equal(result.result_unit, '%');
  assert.equal(result.flag, 'abnormal');
  assert.deepEqual((await doctor('/patients/RC-1001')).pendingLabOrders, []);
  assert.ok((await doctor('/workspace')).inbox.some((row) => row.id === order.id));
  await doctor('/lab-orders/' + order.id + '/acknowledge', 'POST', undefined, 204);
  await doctor('/lab-orders/' + order.id + '/acknowledge', 'POST', undefined, 409);
  assert.ok(!(await doctor('/workspace')).inbox.some((row) => row.id === order.id));

  const before = (await anm('/workspace')).followups.filter((row) => row.patient_id === 'RC-1001').length;
  const task = await doctor('/patients/RC-1001/followups', 'POST', {
    anmId: DEMO.anm, instructions: 'Collect the home log.', day: today(), priority: 'priority', cadence: 'twice-daily', days: 2,
  }, 201);
  assert.equal(task.ids.length, 4);
  await doctor('/patients/RC-1001/followups', 'POST', {
    anmId: DEMO.anm, instructions: 'Duplicate request', day: today(), priority: 'priority', cadence: 'twice-daily', days: 3,
  }, 409);
  assert.equal((await anm('/workspace')).followups.filter((row) => row.patient_id === 'RC-1001').length, before + 4);
  const due = (await anm('/workspace')).followups.filter((row) => task.ids.includes(row.id));
  assert.deepEqual(new Set(due.map((row) => row.visit_window)), new Set(['morning', 'afternoon']));
  assert.ok(due.every((row) => row.priority === 'priority'));
  await anm('/followups/' + task.id + '/complete', 'POST', undefined, 409);
  await anm('/followups/' + task.id + '/visit', 'POST', {
    day: '2020-01-01', observations: 'This date is before assignment.',
  }, 400);
  const flagged = await anm('/followups/' + task.id + '/visit', 'POST', {
    day: today(), observations: 'Shared the home reading log.', glucose: 136, glucoseType: 'Fasting', systolic: 124, diastolic: 81, adherence: 'regular',
  });
  assert.equal(flagged.flag, 'abnormal');
  assert.ok(flagged.dangerSigns.some((sign) => sign.includes('blood sugar')));
  const brief = await doctor('/patients/RC-1001/brief', 'POST', { question: 'Which symptoms, HbA1c and home glucose readings were documented?' });
  assert.equal(brief.mode, 'source-search');
  assert.ok(brief.sources.some((source) => source.id === 'visit-' + encounter.id && source.excerpt.includes('fatigue')));
  assert.ok(brief.sources.some((source) => source.id === 'lab-' + order.id && source.excerpt.includes('7.3 %')));
  assert.ok(brief.sources.some((source) => source.id === 'home-' + task.id && source.excerpt.includes('136 mg/dL')));
  await doctor('/followups/' + task.id + '/review', 'POST', { response: 'Check when the patient can attend their next appointment.' }, 204);
  await doctor('/followups/' + task.id + '/cancel', 'POST', undefined, 409);
  await anm('/followups/' + task.ids[1] + '/cancel', 'POST', undefined, 403);
  await doctor('/followups/' + task.ids[1] + '/cancel', 'POST', undefined, 204);
  await anm('/followups/' + task.ids[1] + '/visit', 'POST', {
    day: today(), observations: 'This scheduled visit was cancelled.',
  }, 409);
  await anm('/followups/' + task.id + '/complete', 'POST', undefined, 204);
  assert.equal((await doctor('/workspace')).followups.find((row) => row.id === task.id).status, 'completed');

  const access = (await patient('/patients/RC-1001')).access;
  for (const action of ['Viewed record', 'Added clinic note', 'Published lab result', 'Recorded home visit', 'Asked the record brief']) {
    assert.ok(access.some((row) => row.action === action), action);
  }
});

test('critical lab values need confirmation and appear first for the clinic', async (t) => {
  const { actor } = await fixture(t);
  const [doctor, lab] = await Promise.all([signedIn(actor, 'doctor'), signedIn(actor, 'lab')]);
  const order = await doctor('/patients/RC-1002/lab-orders', 'POST', { facilityId: 'kalyanpur-chc', test: 'Hemoglobin' }, 201);
  await lab('/lab-orders/' + order.id + '/collect', 'POST', undefined, 201);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 6.9, day: today() }, 422);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 6.9, day: today(), criticalConfirmed: true }, 204);
  const row = (await doctor('/workspace')).inbox.find((item) => item.id === order.id);
  assert.equal(row.flag, 'critical');
  assert.equal(row.critical_confirmed, 1);
  await lab('/lab-orders/' + order.id + '/acknowledge', 'POST', undefined, 403);
});

test('prescriptions reach the patient, doses are self-reported and staff cannot log doses', async (t) => {
  const { actor } = await fixture(t);
  const [doctor, patient, anm, family] = await Promise.all(['doctor', 'patient', 'anm', 'family'].map((role) => signedIn(actor, role)));
  const med = await doctor('/patients/RC-1001/medications', 'POST', {
    name: 'Atorvastatin', dose: '10 mg', frequency: 'HS', days: 30, instructions: 'At bedtime',
  }, 201);
  await doctor('/patients/RC-1001/medications', 'POST', { name: 'atorvastatin', dose: '20 mg', frequency: 'HS', days: 30 }, 409);
  await doctor('/patients/RC-1001/medications', 'POST', { name: 'Bad', dose: '1', frequency: 'QID', days: 3 }, 400);
  const view = await patient('/patients/RC-1001');
  assert.ok(view.medications.some((row) => row.id === med.id && row.prescriber_name === 'Dr. Neha Sharma'));
  await patient('/medications/' + med.id + '/doses', 'POST', { day: today(), slot: 'morning', taken: true }, 400);
  await patient('/medications/' + med.id + '/doses', 'POST', { day: shiftDay(today(), -5), slot: 'night', taken: true }, 400);
  await patient('/medications/' + med.id + '/doses', 'POST', { day: today(), slot: 'night', taken: true }, 204);
  assert.ok((await doctor('/patients/RC-1001')).doses.some((row) => row.medication_id === med.id && row.day === today()));
  await patient('/medications/' + med.id + '/doses', 'POST', { day: today(), slot: 'night', taken: false }, 204);
  assert.ok(!(await patient('/patients/RC-1001')).doses.some((row) => row.medication_id === med.id));
  await anm('/medications/' + med.id + '/doses', 'POST', { day: today(), slot: 'night', taken: true }, 403);
  await family('/medications/' + med.id + '/doses', 'POST', { day: today(), slot: 'night', taken: true }, 403);
  assert.ok((await anm('/patients/RC-1001')).medications.some((row) => row.id === med.id));
  await doctor('/medications/' + med.id + '/stop', 'POST', undefined, 204);
  await doctor('/medications/' + med.id + '/stop', 'POST', undefined, 409);
  await patient('/medications/' + med.id + '/doses', 'POST', { day: today(), slot: 'night', taken: true }, 409);
});

test('family delegation and staff scopes hold at the API and slot conflicts are atomic', async (t) => {
  const { actor } = await fixture(t);
  const anonymousFamily = actor('patient');
  await anonymousFamily('/workspace', 'GET', undefined, 401);
  const [family, patient, doctor, anm, lab] = await Promise.all(['family', 'patient', 'doctor', 'anm', 'lab'].map((role) => signedIn(actor, role)));
  await family('/patients/RC-1001', 'GET', undefined, 403);
  await lab('/patients/RC-1001', 'GET', undefined, 404);
  await doctor('/patients/RC-1003/brief', 'POST', { question: 'Find all records.' }, 404);
  await anm('/patients/RC-1003', 'GET', undefined, 404);
  await anm('/patients/RC-1012', 'GET', undefined, 404);
  await patient('/patients/RC-1001/brief', 'POST', { question: 'Summarize.' }, 403);
  await patient('/patients/RC-1002', 'GET', undefined, 404);
  assert.deepEqual((await patient('/patients/RC-1001')).access.length > 0, true);
  assert.deepEqual((await doctor('/patients/RC-1001')).access, []);
  const day = futureDay();
  const booking = { patientId: 'RC-1001', facilityId: 'kalyanpur-phc', reason: 'Follow-up', day, time: '09:20' };
  const booked = await family('/appointments', 'POST', booking, 201);
  const familyView = await family('/workspace');
  assert.ok(familyView.appointments.every((row) => row.reason === undefined));
  assert.equal(familyView.patients[0].condition, undefined);
  assert.equal(familyView.patients[0].sex, undefined);
  await patient('/appointments', 'POST', booking, 409);
  await anm('/appointments', 'POST', { ...booking, patientId: 'RC-1002' }, 409);
  await family('/appointments/' + booked.id, 'PATCH', { status: 'checked-in' }, 403);
  await doctor('/appointments/' + booked.id, 'PATCH', { status: 'no-show' }, 400);
  await family('/appointments/' + booked.id, 'PATCH', { status: 'cancelled' }, 204);
  await patient('/appointments', 'POST', booking, 201);
  await patient('/patients/RC-1001/family/' + DEMO.family, 'DELETE', undefined, 204);
  assert.deepEqual((await family('/workspace')).patients, []);
  await family('/appointments', 'POST', { ...booking, time: '11:00' }, 404);
  await patient('/patients/RC-1001/family', 'PUT', { account: DEMO.family }, 204);
  assert.equal((await family('/workspace')).patients[0].id, 'RC-1001');
});

test('password sign-in verifies portal, rejects previous shortcuts, and revokes sessions after reset', async (t) => {
  const { actor, store } = await fixture(t);
  const guest = actor('doctor');
  const labGuest = actor('lab');
  await guest('/session/demo', 'POST', { account: DEMO.doctor }, 401);
  await guest('/session', 'POST', { account: DEMO.doctor, password: 'wrong-password', portal: 'doctor' }, 401);
  await labGuest('/session', 'POST', { account: DEMO.doctor, password: testPassword, portal: 'lab' }, 401);
  await guest('/session', 'POST', { account: 'aws-demo-dr-4821', password: testPassword, portal: 'doctor' }, 401);
  await guest('/session', 'POST', { account: 'staff-dr-priya-2290', password: testPassword, portal: 'doctor' }, 401);
  assert.equal((await guest('/session')).user, null);
  const doctor = await signedIn(actor, 'doctor');
  assert.equal((await doctor('/workspace')).user.role, 'doctor');
  const updated = 'Replacement-fixture-pass-98';
  await setPassword(store, DEMO.doctor, updated);
  await doctor('/workspace', 'GET', undefined, 401);
  await guest('/session', 'POST', { account: DEMO.doctor, password: testPassword, portal: 'doctor' }, 401);
  await guest('/session', 'POST', { account: DEMO.doctor, password: updated, portal: 'doctor' });
  await guest('/session', 'DELETE', undefined, 204);
  await guest('/workspace', 'GET', undefined, 401);
});

test('forged cross-site requests are refused and every response carries the security headers', async (t) => {
  const { base, origin } = await fixture(t);
  const noHeader = await fetch(base + '/session', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ account: DEMO.doctor, password: testPassword, portal: 'doctor' }) });
  assert.equal(noHeader.status, 403);
  const crossSite = await fetch(base + '/session', { method: 'POST', headers: {
    'content-type': 'application/json', 'x-gaonpulse-portal': 'doctor', 'sec-fetch-site': 'cross-site',
  }, body: JSON.stringify({ account: DEMO.doctor, password: testPassword, portal: 'doctor' }) });
  assert.equal(crossSite.status, 403);
  const badJson = await fetch(base + '/session', { method: 'POST', headers: { 'content-type': 'application/json', 'x-gaonpulse-portal': 'doctor' }, body: '{oops' });
  assert.equal(badJson.status, 400);
  assert.deepEqual(await badJson.json(), { error: 'The request could not be read.' });
  const health = await fetch(origin + '/api/health');
  const policy = health.headers.get('content-security-policy');
  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
  assert.equal(health.headers.get('x-frame-options'), 'DENY');
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.equal(health.headers.get('x-powered-by'), null);
});

test('login attempts are rate limited per account and per address', async (t) => {
  const { actor } = await fixture(t);
  const guest = actor('doctor');
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await guest('/session', 'POST', { account: DEMO.doctor, password: 'not-the-password-' + attempt, portal: 'doctor' }, 401);
  }
  await guest('/session', 'POST', { account: DEMO.doctor, password: testPassword, portal: 'doctor' }, 429);
});

test('ANM setup codes are scoped, single-use and let a newly registered patient sign in', async (t) => {
  const { actor, store } = await fixture(t);
  const [anm, doctor] = await Promise.all([signedIn(actor, 'anm'), signedIn(actor, 'doctor')]);
  const patient = actor('patient');
  await anm('/patients/RC-1003/login-code', 'POST', undefined, 404);
  await anm('/patients/RC-1001/login-code', 'POST', undefined, 409);
  await doctor('/patients/RC-1002/login-code', 'POST', undefined, 403);
  await anm('/patients', 'POST', { name: 'Bad Sex', age: 30, sex: 'X', clinicId: 'kalyanpur-phc' }, 400);
  const registered = await anm('/patients', 'POST', { name: 'Leela Sharma', age: 60, sex: 'F', condition: 'Knee pain', clinicId: 'kalyanpur-phc' }, 201);
  const first = await anm('/patients/' + registered.id + '/login-code', 'POST', undefined, 201);
  const { code, expiresAt } = await anm('/patients/' + registered.id + '/login-code', 'POST', undefined, 201);
  assert.ok(!store.get('SELECT * FROM account_setup').token_hash.includes(code.replaceAll('-', '')));
  assert.ok(Date.parse(expiresAt) > Date.now());
  const body = { code, role: 'patient', password: testPassword };
  await patient('/account-setup', 'POST', { ...body, code: first.code }, 404);
  await patient('/account-setup', 'POST', { ...body, role: 'family', name: 'Not the patient' }, 404);
  const claimed = await patient('/account-setup', 'POST', body, 201);
  await patient('/account-setup', 'POST', body, 404);
  await patient('/session', 'POST', { account: claimed.account, password: testPassword, portal: 'patient' });
  const view = await patient('/workspace');
  assert.deepEqual(view.patients.map(({ id }) => id), [registered.id]);
  assert.equal(view.patients[0].condition, 'Knee pain');
  assert.equal((await patient('/patients/' + registered.id)).patient.has_account, 1);
  await patient('/patients/RC-1001', 'GET', undefined, 404);
});

test('family invitations are revocable and an account can book for multiple authorized patients', async (t) => {
  const { actor, store } = await fixture(t);
  const patient = await signedIn(actor, 'patient');
  const guest = actor('patient');
  const secondPatient = actor('patient');
  const cancelled = await patient('/patients/RC-1001/family-invitations', 'POST', undefined, 201);
  await patient('/patients/RC-1001/family-invitations', 'DELETE', undefined, 204);
  const body = { role: 'family', name: 'Asha Sharma', password: testPassword };
  await guest('/account-setup', 'POST', { ...body, code: cancelled.code }, 404);
  const expired = await patient('/patients/RC-1001/family-invitations', 'POST', undefined, 201);
  store.run("UPDATE account_setup SET expires_at = ? WHERE account_role = 'family'", Date.now() - 10);
  await guest('/account-setup', 'POST', { ...body, code: expired.code }, 404);
  const { code } = await patient('/patients/RC-1001/family-invitations', 'POST', undefined, 201);
  const { account } = await guest('/account-setup', 'POST', { ...body, code }, 201);
  await guest('/session', 'POST', { account, password: testPassword, portal: 'patient' });
  await guest('/patients/RC-1001', 'GET', undefined, 403);
  await guest('/patients/RC-1001/family-invitations', 'POST', undefined, 403);
  store.run("INSERT INTO account (id, name, role) VALUES ('second-patient', 'Mohan Lal', 'patient')");
  store.run("UPDATE patient SET account_id = 'second-patient' WHERE id = 'RC-1002'");
  await setPassword(store, 'second-patient', testPassword);
  await secondPatient('/session', 'POST', { account: 'second-patient', password: testPassword, portal: 'patient' });
  await secondPatient('/patients/RC-1002/family', 'PUT', { account }, 204);
  const view = await guest('/workspace');
  assert.deepEqual(view.patients.map(({ id }) => id).sort(), ['RC-1001', 'RC-1002']);
  await guest('/appointments', 'POST', {
    patientId: 'RC-1002', facilityId: 'kalyanpur-phc', reason: 'Routine follow-up', day: futureDay(), time: '11:00',
  }, 201);
  await patient('/patients/RC-1001/family/' + account, 'DELETE', undefined, 204);
  assert.deepEqual((await guest('/workspace')).patients.map(({ id }) => id), ['RC-1002']);
});

test('patient records, bookings and credentials survive reopening, and a demo reset keeps accounts', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'rural-care-store-'));
  const filename = join(directory, 'test.sqlite');
  t.after(async () => {
    for (const file of [filename, filename + '-wal', filename + '-shm']) {
      await unlink(file).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    }
    await rmdir(directory);
  });
  const first = createStore(filename, true);
  try {
    await setPassword(first, DEMO.patient, testPassword);
    first.run("UPDATE appointment SET status = 'cancelled' WHERE id = 'appt-1'");
  } finally {
    first.db.close();
  }
  const reopened = createStore(filename, true);
  try {
    assert.equal(reopened.get("SELECT status FROM appointment WHERE id = 'appt-1'").status, 'cancelled');
    assert.equal(reopened.get("SELECT name FROM patient WHERE id = 'RC-1001'").name, 'Shanti Devi');
    assert.equal(reopened.get('SELECT COUNT(*) AS n FROM patient').n, 24);
    assert.equal(await checkPassword(testPassword, reopened.get('SELECT salt, hash FROM credential WHERE account_id = ?', DEMO.patient)), true);
    reopened.transaction(() => {
      for (const table of clinicalTables) reopened.run(`DELETE FROM ${table}`);
      seedClinical(reopened);
    });
    assert.equal(reopened.get("SELECT status FROM appointment WHERE id = 'appt-1'").status, 'booked');
    assert.equal(reopened.get("SELECT account_id FROM patient WHERE id = 'RC-1001'").account_id, DEMO.patient);
    assert.equal(await checkPassword(testPassword, reopened.get('SELECT salt, hash FROM credential WHERE account_id = ?', DEMO.patient)), true);
  } finally {
    reopened.db.close();
  }
});

test('patients can listen to their own medicines, results and appointment in Hindi or English', async (t) => {
  const { actor } = await fixture(t);
  const [patient, doctor, family] = await Promise.all(['patient', 'doctor', 'family'].map((role) => signedIn(actor, role)));
  const medicines = await patient('/patients/RC-1001/speech?topic=medicines&lang=hi');
  assert.match(medicines.text, /नमस्ते Shanti जी/);
  assert.match(medicines.text, /Metformin 500 मिलीग्राम, खाने के बाद/);
  assert.equal(Buffer.from(medicines.audio, 'base64').toString(), `hi:${medicines.text.length}`);
  const results = await patient('/patients/RC-1001/speech?topic=results&lang=en');
  assert.match(results.text, /your H B A 1 C was 7.8 percent\. This is outside the usual range\./);
  const appointment = await patient('/patients/RC-1001/speech?topic=appointment&lang=hi');
  assert.match(appointment.text, /Kalyanpur PHC में है/);
  await patient('/patients/RC-1001/speech?topic=anything&lang=hi', 'GET', undefined, 400);
  await patient('/patients/RC-1001/speech?topic=results&lang=fr', 'GET', undefined, 400);
  await patient('/patients/RC-1002/speech?topic=results&lang=hi', 'GET', undefined, 404);
  await doctor('/patients/RC-1001/speech?topic=results&lang=hi', 'GET', undefined, 403);
  await family('/patients/RC-1001/speech?topic=results&lang=hi', 'GET', undefined, 403);
  await patient('/patients/RC-1001/speech?topic=results&lang=hi');
  await patient('/patients/RC-1001/speech?topic=medicines&lang=en');
  await patient('/patients/RC-1001/speech?topic=medicines&lang=en', 'GET', undefined, 429);
});
