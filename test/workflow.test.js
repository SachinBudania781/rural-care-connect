import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { answerFromRecords } from '../server/brief.js';
import { createStore, today } from '../server/store.js';
import { checkPassword, setPassword } from '../server/passwords.js';

const testPassword = 'Test-fixture-password-42';

async function fixture(t) {
  const { app, db, store } = createApp({
    databasePath: ':memory:', seedSampleData: true, brief: (input) => answerFromRecords(input, async () => null),
  });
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
  assert.ok(!(await patient('/patients/RC-1001')).results.some((row) => row.id === order.id));
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 7.3, day: '2020-01-01' }, 400);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 7.3, day: futureDay() }, 400);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 7.3, day: today() }, 204);
  await lab('/lab-orders/' + order.id + '/result', 'POST', { value: 9.1, day: today() }, 409);
  const result = (await patient('/patients/RC-1001')).results.find((row) => row.id === order.id);
  assert.equal(result.result_value, 7.3);
  assert.equal(result.result_unit, '%');
  assert.deepEqual((await doctor('/patients/RC-1001')).pendingLabOrders, []);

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
    day: '2020-01-01', observations: 'This date is before assignment.',
  }, 400);
  await anm('/followups/' + task.id + '/visit', 'POST', {
    day: today(), observations: 'Shared the home reading log.', glucose: 136, glucoseType: 'Fasting', systolic: 124, diastolic: 81,
  }, 204);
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
  await doctor('/appointments/' + booked.id, 'PATCH', { status: 'no-show' }, 400);
  await family('/appointments/' + booked.id, 'PATCH', { status: 'cancelled' }, 204);
  await patient('/appointments', 'POST', booking, 201);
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

test('ANM setup codes are scoped, single-use and let a newly registered patient sign in', async (t) => {
  const { actor, store } = await fixture(t);
  const anm = actor();
  const doctor = actor();
  const patient = actor();
  await Promise.all([login(anm, 'anm'), login(doctor, 'doctor')]);
  await anm('/patients/RC-1003/login-code', 'POST', undefined, 404);
  await anm('/patients/RC-1001/login-code', 'POST', undefined, 409);
  await doctor('/patients/RC-1002/login-code', 'POST', undefined, 403);
  const registered = await anm('/patients', 'POST', { name: 'Leela Sharma', age: 60, clinicId: 'kalyanpur-phc' }, 201);
  const first = await anm('/patients/' + registered.id + '/login-code', 'POST', undefined, 201);
  const { code, expiresAt } = await anm('/patients/' + registered.id + '/login-code', 'POST', undefined, 201);
  assert.ok(!store.get('SELECT * FROM account_setup').token_hash.includes(code.replaceAll('-', '')));
  assert.ok(Date.parse(expiresAt) > Date.now());
  const body = { code, role: 'patient', password: testPassword };
  await patient('/account-setup', 'POST', { ...body, code: first.code }, 404);
  await patient('/account-setup', 'POST', { ...body, role: 'family', name: 'Not the patient' }, 404);
  const claimed = await patient('/account-setup', 'POST', body, 201);
  await patient('/account-setup', 'POST', body, 404);
  await loginForPatient(patient, claimed.account);
  assert.deepEqual((await patient('/workspace')).patients.map(({ id }) => id), [registered.id]);
  assert.equal((await patient('/patients/' + registered.id)).patient.has_account, 1);
  await patient('/patients/RC-1001', 'GET', undefined, 404);
});

const loginForPatient = (actor, account) => actor('/session', 'POST', { account, password: testPassword, portal: 'patient' });

test('family invitations are revocable and an account can book for multiple authorized patients', async (t) => {
  const { actor, store } = await fixture(t);
  const patient = actor();
  const secondPatient = actor();
  const guest = actor();
  await login(patient, 'patient');
  const cancelled = await patient('/patients/RC-1001/family-invitations', 'POST', undefined, 201);
  await patient('/patients/RC-1001/family-invitations', 'DELETE', undefined, 204);
  const body = { role: 'family', name: 'Asha Sharma', password: testPassword };
  await guest('/account-setup', 'POST', { ...body, code: cancelled.code }, 404);
  const expired = await patient('/patients/RC-1001/family-invitations', 'POST', undefined, 201);
  store.run("UPDATE account_setup SET expires_at = ? WHERE account_role = 'family'", Date.now() - 10);
  await guest('/account-setup', 'POST', { ...body, code: expired.code }, 404);
  const { code } = await patient('/patients/RC-1001/family-invitations', 'POST', undefined, 201);
  const { account } = await guest('/account-setup', 'POST', { ...body, code }, 201);
  await loginForPatient(guest, account);
  await guest('/patients/RC-1001', 'GET', undefined, 403);
  await guest('/patients/RC-1001/family-invitations', 'POST', undefined, 403);
  store.run("INSERT INTO account (id, name, role) VALUES ('second-patient', 'Mohan Lal', 'patient')");
  store.run("UPDATE patient SET account_id = 'second-patient' WHERE id = 'RC-1002'");
  await setPassword(store, 'second-patient', testPassword);
  await loginForPatient(secondPatient, 'second-patient');
  await secondPatient('/patients/RC-1002/family', 'PUT', { account }, 204);
  const view = await guest('/workspace');
  assert.deepEqual(view.patients.map(({ id }) => id).sort(), ['RC-1001', 'RC-1002']);
  await guest('/appointments', 'POST', {
    patientId: 'RC-1002', facilityId: 'kalyanpur-phc', reason: 'Routine follow-up', day: futureDay(), time: '11:00',
  }, 201);
  await patient('/patients/RC-1001/family/' + account, 'DELETE', undefined, 204);
  assert.deepEqual((await guest('/workspace')).patients.map(({ id }) => id), ['RC-1002']);
});

test('patient records, bookings and credentials survive reopening the SQLite database', async (t) => {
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
    await setPassword(first, 'patient', testPassword);
    first.run("UPDATE appointment SET status = 'cancelled' WHERE id = 'appt-1'");
  } finally {
    first.db.close();
  }
  const reopened = createStore(filename, true);
  try {
    assert.equal(reopened.get("SELECT status FROM appointment WHERE id = 'appt-1'").status, 'cancelled');
    assert.equal(reopened.get("SELECT name FROM patient WHERE id = 'RC-1001'").name, 'Shanti Devi');
    assert.equal(await checkPassword(testPassword, reopened.get("SELECT salt, hash FROM credential WHERE account_id = 'patient'")), true);
  } finally {
    reopened.db.close();
  }
});
