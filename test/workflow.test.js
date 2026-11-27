import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server/app.js';
import { today } from '../server/store.js';
import { setPassword } from '../server/passwords.js';

const testPassword = 'Test-fixture-password-42';

async function fixture(t) {
  const { app, db, store } = createApp({ databasePath: ':memory:', seedSampleData: true });
  for (const id of ['anm', 'doctor', 'lab', 'patient', 'family']) await setPassword(store, id, testPassword);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await once(server, 'close');
    db.close();
  });
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  function actor() {
    let cookie;
    return async (path, method = 'GET', body, expected = 200) => {
      const headers = { ...(cookie && { cookie }), ...(body !== undefined && { 'content-type': 'application/json' }) };
      const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const payload = response.status === 204 ? null : await response.json();
      assert.equal(response.status, expected, JSON.stringify(payload));
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      return payload;
    };
  }
  return { actor, db, store };
}

const login = (actor, account) => actor('/session', 'POST', { account, password: testPassword, portal: account === 'family' ? 'patient' : account });

const futureDay = () => new Date(Date.now() + 86_400_000 * 2).toISOString().slice(0, 10);

test('ANM booking, OPD note, lab result, home review and cited history use one record', async (t) => {
  const { actor } = await fixture(t);
  const anm = actor();
  const doctor = actor();
  const lab = actor();
  const patient = actor();
  await Promise.all([
    login(anm, 'anm'),
    login(doctor, 'doctor'),
    login(lab, 'lab'),
    login(patient, 'patient'),
  ]);
  const booking = await anm('/appointments', 'POST', {
    patientId: 'RC-1001', facilityId: 'kalyanpur-phc', reason: 'Routine follow-up', walkIn: true,
  }, 201);
  const patientHome = await patient('/workspace');
  assert.equal(patientHome.appointments[0].queue_position, 1);
  assert.equal(patientHome.appointments[0].booking_role, 'anm');
  assert.ok((await doctor('/workspace')).appointments.find((row) => row.id === booking.id));
  await doctor('/appointments/' + booking.id, 'PATCH', { status: 'in-progress' }, 204);
  const encounter = await doctor('/patients/RC-1001/encounters', 'POST', {
    appointmentId: booking.id, symptoms: 'Reported morning fatigue.', plan: 'Review the home readings at follow-up.',
  }, 201);
  await doctor('/patients/RC-1001/encounters', 'POST', {
    appointmentId: booking.id, symptoms: 'Duplicate visit.', plan: 'Duplicate.',
  }, 409);

  const order = await doctor('/patients/RC-1001/lab-orders', 'POST', { facilityId: 'kalyanpur-chc', test: 'HbA1c' }, 201);
  assert.ok((await lab('/workspace')).labs.some((row) => row.id === order.id && !row.published_at));
  assert.ok(!(await patient('/patients/RC-1001')).results.some((row) => row.id === order.id));
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 7.3, day: today() }, 204);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 9.1, day: today() }, 409);
  const result = (await patient('/patients/RC-1001')).results.find((row) => row.id === order.id);
  assert.equal(result.result_value, 7.3);
  assert.equal(result.result_unit, '%');

  const task = await doctor('/patients/RC-1001/followups', 'POST', {
    anmId: 'anm', instructions: 'Collect the home log.', day: today(), priority: 'priority', cadence: 'twice-daily', days: 2,
  }, 201);
  assert.equal(task.ids.length, 4);
  await doctor('/patients/RC-1001/followups', 'POST', {
    anmId: 'anm', instructions: 'Duplicate request', day: today(), priority: 'priority', cadence: 'twice-daily', days: 3,
  }, 409);
  assert.equal((await anm('/workspace')).followups.filter((row) => row.patient_id === 'RC-1001').length, 5);
  const due = (await anm('/workspace')).followups.filter((row) => task.ids.includes(row.id));
  assert.deepEqual(new Set(due.map((row) => row.visit_window)), new Set(['morning', 'afternoon']));
  assert.ok(due.every((row) => row.priority === 'priority'));
  await anm('/followups/' + task.id + '/complete', 'POST', undefined, 409);
  await anm('/followups/' + task.id + '/visit', 'POST', {
    day: today(), observations: 'Shared the home reading log.', glucose: 136, glucoseType: 'Fasting', systolic: 124, diastolic: 81,
  }, 204);
  const brief = await doctor('/patients/RC-1001/brief', 'POST', { question: 'Which symptoms, HbA1c and home glucose readings were documented?' });
  assert.equal(brief.mode, 'source-search');
  assert.ok(brief.sources.some((source) => source.id === 'visit-' + encounter.id && source.excerpt.includes('fatigue')));
  assert.ok(brief.sources.some((source) => source.id === 'lab-' + order.id && source.excerpt.includes('7.3 %')));
  assert.ok(brief.sources.some((source) => source.id === 'home-' + task.id && source.excerpt.includes('136 mg/dL')));
  await doctor('/followups/' + task.id + '/review', 'POST', { response: 'Check when the patient can attend their next appointment.' }, 204);
  await anm('/followups/' + task.id + '/complete', 'POST', undefined, 204);
  assert.equal((await doctor('/workspace')).followups.find((row) => row.id === task.id).status, 'completed');
});

test('family delegation and staff scopes hold at the API and slot conflicts are atomic', async (t) => {
  const { actor } = await fixture(t);
  const family = actor();
  const patient = actor();
  const doctor = actor();
  const anm = actor();
  const lab = actor();
  await family('/workspace', 'GET', undefined, 401);
  await Promise.all([
    login(family, 'family'),
    login(patient, 'patient'),
    login(doctor, 'doctor'),
    login(anm, 'anm'),
    login(lab, 'lab'),
  ]);
  await family('/patients/RC-1001', 'GET', undefined, 403);
  await lab('/patients/RC-1001', 'GET', undefined, 404);
  await doctor('/patients/RC-1003/brief', 'POST', { question: 'Find all records.' }, 404);
  await anm('/patients/RC-1003', 'GET', undefined, 404);
  await patient('/patients/RC-1001/brief', 'POST', { question: 'Summarize.' }, 403);
  const day = futureDay();
  const booking = { patientId: 'RC-1001', facilityId: 'kalyanpur-phc', reason: 'Follow-up', day, time: '09:20' };
  const booked = await family('/appointments', 'POST', booking, 201);
  const familyView = await family('/workspace');
  assert.equal(familyView.appointments[0].reason, undefined);
  assert.equal(familyView.patients[0].condition, undefined);
  await patient('/appointments', 'POST', booking, 409);
  await anm('/appointments', 'POST', { ...booking, patientId: 'RC-1002' }, 409);
  await family('/appointments/' + booked.id, 'PATCH', { status: 'checked-in' }, 403);
  await patient('/patients/RC-1001/family/family', 'DELETE', undefined, 204);
  assert.deepEqual((await family('/workspace')).patients, []);
  await family('/appointments', 'POST', { ...booking, time: '11:00' }, 404);
  await patient('/patients/RC-1001/family', 'PUT', { account: 'family' }, 204);
  assert.equal((await family('/workspace')).patients[0].id, 'RC-1001');
});

test('password sign-in verifies portal, rejects previous shortcuts, and revokes sessions after reset', async (t) => {
  const { actor, store } = await fixture(t);
  const guest = actor();
  const doctor = actor();
  await guest('/session/demo', 'POST', { account: 'doctor' }, 401);
  await guest('/session', 'POST', { account: 'doctor', password: 'wrong-password', portal: 'doctor' }, 401);
  await guest('/session', 'POST', { account: 'doctor', password: testPassword, portal: 'lab' }, 401);
  assert.equal((await guest('/session')).user, null);
  await login(doctor, 'doctor');
  assert.equal((await doctor('/workspace')).user.role, 'doctor');
  const updated = 'Replacement-fixture-pass-98';
  await setPassword(store, 'doctor', updated);
  await doctor('/workspace', 'GET', undefined, 401);
  await guest('/session', 'POST', { account: 'doctor', password: testPassword, portal: 'doctor' }, 401);
  await guest('/session', 'POST', { account: 'doctor', password: updated, portal: 'doctor' });
  await guest('/session', 'DELETE', undefined, 204);
  await guest('/workspace', 'GET', undefined, 401);
});
