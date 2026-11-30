import express from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { clinicDay, clinicTimes, createStore, currentClinicTime, newId, shiftDay, stamp, testTypes, today } from './store.js';
import { answerFromRecords, defaultBriefQuestion } from './brief.js';
import { speechScript, synthesize, topics, voices } from './speech.js';
import { checkPassword, normalizeAccount, passwordCredential, validPassword } from './passwords.js';
import { doseSlots, homeVisitFlags, labLevel, tests } from '../shared/clinical.js';

const cookieName = 'rural_care_session';
const portalRoles = new Map([
  ['patient', ['patient', 'family']], ['anm', ['anm']], ['doctor', ['doctor']], ['lab', ['lab']],
]);
const sessionTime = 8 * 60 * 60 * 1000;
const hash = (text) => createHash('sha256').update(text).digest('hex');
const sessionHash = (token) => hash('password-session:' + token);
const loginWindow = 15 * 60 * 1000;
const activationWindow = 24 * 60 * 60 * 1000;
const staffRoles = new Set(['doctor', 'anm', 'lab']);
const adherenceValues = ['regular', 'missed', 'stopped'];

/* Browser security policy. Scripts, styles, fonts and API calls may only come from this site. */
const contentPolicy = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self'", "media-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  "manifest-src 'self'", "worker-src 'none'",
].join('; ');

function requireValue(condition, message, status = 400) {
  if (condition) return;
  throw Object.assign(new Error(message), { status });
}

function text(value, label, length = 1600, optional = false) {
  const clean = typeof value === 'string' ? value.trim() : '';
  requireValue((optional || clean) && clean.length <= length, `Enter ${label} (up to ${length} characters).`);
  return clean;
}

function date(value, label) {
  requireValue(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), `Choose a valid ${label}.`);
  const parsed = new Date(`${value}T00:00:00.000Z`);
  requireValue(Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value, `Choose a valid ${label}.`);
  return value;
}

function number(value, label, min, max, { optional = false, integer = false } = {}) {
  if (optional && (value === '' || value == null)) return null;
  const parsed = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  requireValue(Number.isFinite(parsed) && parsed >= min && parsed <= max && (!integer || Number.isInteger(parsed)), `Enter a valid ${label}.`);
  return parsed;
}

function allow(user, ...roles) {
  requireValue(roles.includes(user.role), 'Your role cannot perform this action.', 403);
}

const withLab = (row) => ({ ...row, flag: labLevel(row.test, row.result_value), range: tests[row.test]?.range ?? '' });
function withVisit(row) {
  if (!row.submitted_at) return { ...row, flag: null, danger_signs: [] };
  const { level, signs } = homeVisitFlags({ glucose: row.glucose, glucoseType: row.glucose_type, systolic: row.systolic, diastolic: row.diastolic });
  return { ...row, flag: level, danger_signs: signs };
}

export function createApp({
  databasePath = './data/rural-care.sqlite',
  seedSampleData = false,
  secureCookie = false,
  trustProxy = false,
  staticDir = 'dist',
  brief = answerFromRecords,
  speak = synthesize,
  speechDailyLimit = Number(process.env.SPEECH_DAILY_LIMIT ?? 60),
  warmBriefs = false,
} = {}) {
  const store = createStore(databasePath, seedSampleData);
  const { db, get, all, run, transaction } = store;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': contentPolicy + (secureCookie ? '; upgrade-insecure-requests' : ''),
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Permitted-Cross-Domain-Policies': 'none',
    });
    if (secureCookie) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const portal = req.get('X-CareBrief-Portal');
    requireValue(portal === undefined || portalRoles.has(portal), 'Choose a valid app.');
    /* State-changing requests need the app header. Other sites cannot send it without a CORS
       preflight, and this API never answers one, so forged cross-site requests are refused. */
    const changesState = !['GET', 'HEAD'].includes(req.method);
    requireValue(!changesState || (portal !== undefined && req.get('sec-fetch-site') !== 'cross-site'), 'Cross-site request blocked.', 403);
    req.portal = portal;
    next();
  });
  app.use('/api', express.json({ limit: '32kb', strict: true }));

  const accountInfo = `SELECT a.id, a.name, a.role, a.facility_id, a.village,
    f.name AS facility, f.block FROM account a LEFT JOIN facility f ON a.facility_id = f.id`;
  const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: secureCookie, path: '/' };
  const sessionCookie = (req) => req.portal ? `${cookieName}_${req.portal}` : cookieName;
  const tokenFrom = (req) => req.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${sessionCookie(req)}=([a-f0-9]{64})(?:;|$)`))?.[1];
  function sessionAccount(req) {
    const token = tokenFrom(req);
    const user = token && get(`${accountInfo} JOIN session s ON a.id = s.account_id
      WHERE s.token_hash = ? AND s.expires_at > ?`, sessionHash(token), Date.now());
    return user && (!req.portal || portalRoles.get(req.portal).includes(user.role)) ? user : null;
  }
  const patientScope = {
    anm: ['p.village = ? AND p.block = ?', (user) => [user.village, user.block]],
    doctor: [`(p.clinic_id = ? OR EXISTS (
      SELECT 1 FROM appointment a WHERE a.patient_id = p.id AND a.facility_id = ?
      AND a.status NOT IN ('cancelled', 'no-show')
    ) OR EXISTS (SELECT 1 FROM followup f WHERE f.patient_id = p.id AND f.doctor_id = ?))`,
    (user) => [user.facility_id, user.facility_id, user.id]],
    patient: ['p.account_id = ?', (user) => [user.id]],
    family: ['EXISTS (SELECT 1 FROM family_access fa WHERE fa.patient_id = p.id AND fa.account_id = ?)', (user) => [user.id]],
  };

  function patientsFor(user, id) {
    const scope = patientScope[user.role];
    if (!scope) return [];
    const [where, params] = scope;
    return all(`SELECT p.id, p.name, p.age, p.sex, p.village, p.block, p.clinic_id, p.condition,
      p.account_id IS NOT NULL AS has_account,
      f.name AS clinic FROM patient p JOIN facility f ON f.id = p.clinic_id
      WHERE ${where} ${id ? 'AND p.id = ?' : ''} ORDER BY p.name`, ...params(user), ...(id ? [id] : []));
  }

  function patientFor(user, id) {
    requireValue(typeof id === 'string' && id.length > 0, 'Choose a patient.', 400);
    const patient = patientsFor(user, id)[0];
    requireValue(patient, 'This patient record is unavailable to you.', 404);
    return patient;
  }

  /* Record of staff access to each patient record. Patients can read their own log. */
  function logAccess(patientId, user, action, dedupeMinutes = 0) {
    if (!staffRoles.has(user.role)) return;
    if (dedupeMinutes && get('SELECT 1 FROM access_log WHERE patient_id = ? AND actor_id = ? AND action = ? AND at > ?',
      patientId, user.id, action, new Date(Date.now() - dedupeMinutes * 60_000).toISOString())) return;
    run('INSERT INTO access_log (patient_id, actor_id, action, at) VALUES (?, ?, ?, ?)', patientId, user.id, action, stamp());
  }

  function clinic(id, block) {
    const facility = get("SELECT * FROM facility WHERE id = ? AND type IN ('PHC', 'CHC')", id ?? '');
    requireValue(facility && (!block || block === facility.block), 'Choose a clinic in this block.');
    return facility;
  }

  const appointmentSelect = `SELECT a.*, p.name AS patient_name, f.name AS facility,
      u.role AS booking_role, CASE WHEN a.status = 'checked-in' THEN 1 + (
        SELECT COUNT(*) FROM appointment q WHERE q.facility_id = a.facility_id AND q.day = a.day
        AND (q.status = 'in-progress' OR (q.status = 'checked-in' AND
          (q.checked_at < a.checked_at OR (q.checked_at = a.checked_at AND q.id < a.id))))
      ) END AS queue_position FROM appointment a JOIN patient p ON a.patient_id = p.id
      JOIN facility f ON f.id = a.facility_id JOIN account u ON a.booked_by = u.id`;
  const labSelect = `SELECT l.id, l.patient_id, l.test, l.ordered_at, l.reason, l.result_value,
      l.result_unit, l.result_day, l.result_note, l.published_at, l.sample_id, l.collected_at,
      l.critical_confirmed, l.acknowledged_at, f.name AS facility, p.name AS patient_name, p.age AS patient_age,
      p.sex AS patient_sex, d.name AS doctor_name, t.name AS technician_name
      FROM lab_order l JOIN facility f ON l.facility_id = f.id JOIN patient p ON l.patient_id = p.id
      JOIN account d ON l.doctor_id = d.id LEFT JOIN account t ON l.technician_id = t.id`;
  const followupSelect = `SELECT f.*, p.name AS patient_name, p.village, p.condition, d.name AS doctor_name,
      a.name AS anm_name FROM followup f JOIN patient p ON f.patient_id = p.id
      JOIN account d ON f.doctor_id = d.id JOIN account a ON f.anm_id = a.id`;
  const medicationSelect = `SELECT m.*, a.name AS prescriber_name FROM medication m JOIN account a ON m.prescriber_id = a.id`;

  app.get('/api/session', (req, res) => {
    res.json({ user: sessionAccount(req) });
  });

  app.post('/api/session', async (req, res) => {
    const id = normalizeAccount(req.body?.account);
    const { password, portal } = req.body ?? {};
    const roles = portalRoles.get(portal);
    requireValue(roles && (!req.portal || req.portal === portal) && /^[a-z0-9-]{1,60}$/.test(id)
      && typeof password === 'string' && password.length > 0 && password.length <= 128, 'Enter your account ID and password.');
    const now = Date.now();
    const ipKey = hash('ip:' + req.ip);
    const accountKey = hash('account:' + req.ip + ':' + id);
    transaction(() => {
      run('DELETE FROM login_attempt WHERE expires_at <= ?', now);
      for (const [key, max] of [[ipKey, 30], [accountKey, 8]]) {
        const existing = get('SELECT attempts FROM login_attempt WHERE attempt_key = ?', key);
        requireValue(!existing || existing.attempts < max, 'Too many sign-in attempts. Wait 15 minutes and try again.', 429);
        run(`INSERT INTO login_attempt VALUES (?, 1, ?)
          ON CONFLICT(attempt_key) DO UPDATE SET attempts = attempts + 1`, key, now + loginWindow);
      }
    });
    const credential = get('SELECT salt, hash FROM credential WHERE account_id = ?', id);
    const verified = await checkPassword(password, credential);
    const user = verified ? get(`${accountInfo} WHERE a.id = ?`, id) : null;
    requireValue(user && roles.includes(user.role), 'That account ID and password do not match this workspace.', 401);
    const currentCredential = get('SELECT hash FROM credential WHERE account_id = ?', id);
    requireValue(currentCredential?.hash === credential.hash, 'That account ID and password do not match this workspace.', 401);
    const token = randomBytes(32).toString('hex');
    const previous = tokenFrom(req);
    transaction(() => {
      run('DELETE FROM session WHERE expires_at < ?', Date.now());
      if (previous) run('DELETE FROM session WHERE token_hash = ?', sessionHash(previous));
      run('INSERT INTO session VALUES (?, ?, ?)', sessionHash(token), id, Date.now() + sessionTime);
      run('DELETE FROM login_attempt WHERE attempt_key = ?', accountKey);
      run('UPDATE login_attempt SET attempts = attempts - 1 WHERE attempt_key = ?', ipKey);
    });
    res.cookie(sessionCookie(req), token, { ...cookieOptions, maxAge: sessionTime }).json({ user });
  });

  app.post('/api/account-setup', async (req, res) => {
    requireValue(!req.portal || req.portal === 'patient', 'Set up your account in CareBrief Patient.', 403);
    const body = req.body ?? {};
    const code = typeof body.code === 'string' ? body.code.replace(/[\s-]/g, '').toUpperCase() : '';
    requireValue(/^[0-9A-F]{24}$/.test(code), 'Enter the complete setup code.');
    requireValue(validPassword(body.password), 'Use a password that is 12 to 128 characters long.');
    const codeHash = hash('account-setup:' + code);
    const setup = get(`SELECT s.patient_id, s.account_role, p.name, p.account_id FROM account_setup s
      JOIN patient p ON s.patient_id = p.id WHERE s.token_hash = ? AND s.expires_at > ?`, codeHash, Date.now());
    requireValue(setup && (body.role == null || body.role === setup.account_role) && (setup.account_role === 'family' || !setup.account_id),
      'That setup code is no longer valid. Ask for a new code.', 404);
    const isPatient = setup.account_role === 'patient';
    const name = isPatient ? setup.name : text(body.name, 'your full name', 90);
    const id = isPatient ? setup.patient_id.toLowerCase() : 'fam-' + newId().slice(0, 12).replace('-', '');
    const credential = await passwordCredential(body.password);
    transaction(() => {
      const claimed = run('DELETE FROM account_setup WHERE token_hash = ? AND expires_at > ?', codeHash, Date.now());
      requireValue(claimed.changes === 1, 'That setup code is no longer valid. Ask for a new code.', 404);
      run('INSERT INTO account (id, name, role) VALUES (?, ?, ?)', id, name, setup.account_role);
      run('INSERT INTO credential VALUES (?, ?, ?)', id, credential.salt, credential.hash);
      if (isPatient) {
        const linked = run('UPDATE patient SET account_id = ? WHERE id = ? AND account_id IS NULL', id, setup.patient_id);
        requireValue(linked.changes === 1, 'This patient already has a sign-in account.', 409);
      } else {
        run('INSERT INTO family_access VALUES (?, ?)', setup.patient_id, id);
      }
    });
    res.status(201).json({ account: id });
  });

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.use('/api', (req, _res, next) => {
    req.user = sessionAccount(req);
    requireValue(req.user, 'Sign in to continue.', 401);
    next();
  });

  app.delete('/api/session', (req, res) => {
    run('DELETE FROM session WHERE token_hash = ?', sessionHash(tokenFrom(req)));
    res.clearCookie(sessionCookie(req), cookieOptions).sendStatus(204);
  });

  app.get('/api/workspace', (req, res) => {
    const user = req.user;
    const day = today();
    const patients = patientsFor(user);
    if (user.role === 'lab') {
      const labs = all(`${labSelect} WHERE l.facility_id = ? ORDER BY l.published_at IS NOT NULL, l.ordered_at DESC`, user.facility_id).map(withLab);
      return res.json({ user, day, labs, testUnits: testTypes, tests });
    }
    const blocks = user.block ? [user.block] : [...new Set(patients.map((patient) => patient.block))];
    const facilities = blocks.length ? all(`SELECT id, name, type, block FROM facility
      WHERE block IN (${blocks.map(() => '?').join(', ')}) AND type IN ('PHC', 'CHC') ORDER BY type DESC, name`, ...blocks) : [];
    const appointments = user.role === 'doctor'
      ? all(`${appointmentSelect} WHERE a.facility_id = ? AND a.day = ?
          ORDER BY CASE WHEN a.status = 'in-progress' THEN 0 WHEN a.status = 'checked-in' THEN 1 ELSE 2 END,
          a.checked_at, a.time, a.id`, user.facility_id, day)
      : patients.flatMap((p) => all(`${appointmentSelect} WHERE a.patient_id = ? AND a.day >= date(?, ?)
          ORDER BY a.day, a.time`, p.id, day, user.role === 'anm' ? '+0 days' : '-30 days'));
    const followups = user.role === 'doctor'
      ? all(`${followupSelect} WHERE f.doctor_id = ? ORDER BY f.due_day, f.assigned_at`, user.id).map(withVisit)
      : user.role === 'anm'
        ? all(`${followupSelect} WHERE f.anm_id = ? ORDER BY f.due_day, f.assigned_at`, user.id).map(withVisit)
        : patients.flatMap((p) => all(`SELECT id, patient_id, due_day, status, visit_window FROM followup WHERE patient_id = ?
            ORDER BY due_day DESC`, p.id));
    const workers = user.role === 'doctor'
      ? all(`SELECT a.id, a.name, a.village FROM account a JOIN facility f ON a.facility_id = f.id
          WHERE f.block = ? AND a.role = 'anm' ORDER BY a.name`, user.block)
      : [];
    if (user.role === 'family') {
      return res.json({
        user, day, facilities, followups, workers,
        patients: patients.map(({ condition: _c, age: _a, sex: _s, has_account: _h, ...patient }) => patient),
        appointments: appointments.map(({ reason: _reason, ...appointment }) => appointment),
      });
    }
    const inbox = user.role === 'doctor'
      ? all(`${labSelect} WHERE l.published_at IS NOT NULL AND l.acknowledged_at IS NULL AND d.facility_id = ?
          ORDER BY l.published_at DESC`, user.facility_id).map(withLab)
      : undefined;
    return res.json({ user, day, patients, facilities, appointments, followups, workers, inbox });
  });

  app.get('/api/slots', (req, res) => {
    allow(req.user, 'doctor', 'anm', 'patient', 'family');
    const patient = patientFor(req.user, req.query.patientId);
    const facility = clinic(req.query.facilityId, patient.block);
    const day = date(req.query.day, 'appointment date');
    const taken = new Set(all(`SELECT time FROM appointment WHERE facility_id = ? AND day = ?
      AND walk_in = 0 AND status NOT IN ('cancelled', 'no-show')`, facility.id, day).map((row) => row.time));
    const currentDay = today();
    const timeNow = currentClinicTime();
    res.json({ slots: clinicTimes.filter((time) => !taken.has(time) &&
      (day > currentDay || (day === currentDay && time >= timeNow))) });
  });

  app.post('/api/patients', (req, res) => {
    allow(req.user, 'anm');
    const body = req.body ?? {};
    const facility = clinic(body.clinicId, req.user.block);
    const name = text(body.name, 'the name', 90);
    const age = number(body.age, 'age', 0, 125, { integer: true });
    const sex = body.sex ?? '';
    requireValue(['F', 'M', 'O', ''].includes(sex), 'Choose a valid sex.');
    const condition = text(body.condition, 'the main health concern', 120, true);
    const id = 'RC-' + newId().replaceAll('-', '').slice(0, 12).toUpperCase();
    run(`INSERT INTO patient (id, name, age, village, block, clinic_id, created_at, sex, condition)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, name, age, req.user.village, req.user.block, facility.id, stamp(), sex, condition);
    logAccess(id, req.user, 'Registered patient');
    res.status(201).json({ id, name });
  });

  app.get('/api/patients/:id', (req, res) => {
    const patient = patientFor(req.user, req.params.id);
    const role = req.user.role;
    allow(req.user, 'doctor', 'patient', 'anm');
    const visits = role === 'doctor' || role === 'patient'
      ? all('SELECT * FROM encounter WHERE patient_id = ? ORDER BY recorded_at DESC', patient.id)
      : [];
    const results = all(`${labSelect} WHERE l.patient_id = ? AND l.published_at IS NOT NULL ORDER BY l.result_day DESC`, patient.id).map(withLab);
    const pendingLabOrders = role === 'doctor'
      ? all(`${labSelect} WHERE l.patient_id = ? AND l.published_at IS NULL ORDER BY l.ordered_at DESC`, patient.id)
      : [];
    const homeVisits = role === 'doctor'
      ? all(`${followupSelect} WHERE f.patient_id = ? AND f.submitted_at IS NOT NULL ORDER BY f.visited_day DESC`, patient.id).map(withVisit)
      : [];
    const family = role === 'patient'
      ? all(`SELECT a.id, a.name FROM family_access f JOIN account a ON f.account_id = a.id WHERE f.patient_id = ?`, patient.id)
      : [];
    const medications = all(`${medicationSelect} WHERE m.patient_id = ? ORDER BY m.status = 'active' DESC, m.end_day >= ? DESC, m.created_at DESC`,
      patient.id, today());
    const doses = role === 'anm' ? [] : all(`SELECT d.medication_id, d.day, d.slot, d.taken_at FROM medication_dose d
      JOIN medication m ON d.medication_id = m.id WHERE m.patient_id = ? AND d.day >= ?`, patient.id, shiftDay(today(), -14));
    const access = role === 'patient'
      ? all(`SELECT l.id, l.action, l.at, a.name, a.role, f.name AS facility FROM access_log l JOIN account a ON l.actor_id = a.id
          LEFT JOIN facility f ON a.facility_id = f.id WHERE l.patient_id = ? ORDER BY l.at DESC LIMIT 60`, patient.id)
      : [];
    logAccess(patient.id, req.user, 'Viewed record', 30);
    res.json({ patient, visits, results, homeVisits, family, pendingLabOrders, medications, doses, access });
  });

  function issueSetupCode(req, res, role) {
    allow(req.user, role === 'patient' ? 'anm' : 'patient');
    const patient = patientFor(req.user, req.params.id);
    requireValue(role !== 'patient' || !patient.has_account, 'This patient already has a sign-in account.', 409);
    const raw = randomBytes(12).toString('hex').toUpperCase();
    const expires = Date.now() + activationWindow;
    transaction(() => {
      run('DELETE FROM account_setup WHERE expires_at <= ?', Date.now());
      run(`INSERT INTO account_setup VALUES (?, ?, ?, ?, ?) ON CONFLICT(patient_id, account_role)
        DO UPDATE SET token_hash = excluded.token_hash, issued_by = excluded.issued_by, expires_at = excluded.expires_at`,
      hash('account-setup:' + raw), patient.id, role, req.user.id, expires);
    });
    res.status(201).json({ code: raw.match(/.{4}/g).join('-'), expiresAt: new Date(expires).toISOString() });
  }

  app.post('/api/patients/:id/login-code', (req, res) => issueSetupCode(req, res, 'patient'));
  app.post('/api/patients/:id/family-invitations', (req, res) => issueSetupCode(req, res, 'family'));

  app.delete('/api/patients/:id/family-invitations', (req, res) => {
    allow(req.user, 'patient');
    const patient = patientFor(req.user, req.params.id);
    run("DELETE FROM account_setup WHERE patient_id = ? AND account_role = 'family'", patient.id);
    res.sendStatus(204);
  });

  app.put('/api/patients/:id/family', (req, res) => {
    allow(req.user, 'patient');
    const patient = patientFor(req.user, req.params.id);
    const account = text(req.body?.account, 'the family account ID', 60).toLowerCase();
    requireValue(get("SELECT id FROM account WHERE id = ? AND role = 'family'", account), 'Family account not found.', 404);
    run('INSERT OR IGNORE INTO family_access VALUES (?, ?)', patient.id, account);
    res.sendStatus(204);
  });

  app.delete('/api/patients/:id/family/:account', (req, res) => {
    allow(req.user, 'patient');
    const patient = patientFor(req.user, req.params.id);
    run('DELETE FROM family_access WHERE patient_id = ? AND account_id = ?', patient.id, req.params.account);
    res.sendStatus(204);
  });

  app.post('/api/appointments', (req, res) => {
    allow(req.user, 'anm', 'patient', 'family', 'doctor');
    const body = req.body ?? {};
    const patient = patientFor(req.user, body.patientId);
    const facility = clinic(body.facilityId, patient.block);
    const walkIn = body.walkIn === true;
    const day = walkIn ? today() : date(body.day, 'appointment date');
    const timeNow = currentClinicTime();
    const time = walkIn ? timeNow : body.time;
    requireValue(walkIn ? ['doctor', 'anm'].includes(req.user.role)
      : clinicTimes.includes(time) && (day > today() || (day === today() && time >= timeNow)),
      'Choose a valid available slot or use staff walk-in check-in.');
    if (req.user.role === 'doctor') requireValue(facility.id === req.user.facility_id, 'Choose your assigned clinic.');
    const reason = text(body.reason, 'a visit reason', 150);
    const id = newId();
    const createdAt = stamp();
    run('INSERT INTO appointment VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, patient.id, facility.id, req.user.id, day, time, reason, walkIn ? 'checked-in' : 'booked',
      Number(walkIn), createdAt, walkIn ? createdAt : null);
    res.status(201).json(get(`${appointmentSelect} WHERE a.id = ?`, id));
  });

  app.patch('/api/appointments/:id', (req, res) => {
    const appointment = get('SELECT * FROM appointment WHERE id = ?', req.params.id);
    requireValue(appointment, 'Appointment not found.', 404);
    patientFor(req.user, appointment.patient_id);
    const status = req.body?.status;
    const transitions = {
      booked: ['checked-in', 'cancelled', 'no-show'],
      'checked-in': ['in-progress', 'cancelled'],
      'in-progress': ['checked-in'],
    };
    requireValue(transitions[appointment.status]?.includes(status), 'That appointment status has changed.', 409);
    if (req.user.role === 'doctor') {
      requireValue(appointment.facility_id === req.user.facility_id, 'This visit is at a different clinic.', 403);
    } else if (status === 'checked-in') {
      allow(req.user, 'anm');
    } else {
      allow(req.user, 'anm', 'patient', 'family');
      requireValue(status === 'cancelled' && (req.user.role === 'anm' || appointment.status === 'booked'),
        'Only clinic staff can update a checked-in visit.', 403);
    }
    if (['checked-in', 'in-progress'].includes(status)) requireValue(appointment.day === today(), 'Check-in is for today’s visits.');
    if (status === 'no-show') requireValue(appointment.day <= today(), 'A future appointment cannot be marked as missed.');
    const changed = run('UPDATE appointment SET status = ?, checked_at = ? WHERE id = ? AND status = ?',
      status, status === 'checked-in' ? (appointment.checked_at ?? stamp()) : appointment.checked_at,
      appointment.id, appointment.status);
    requireValue(changed.changes === 1, 'That appointment status has changed.', 409);
    res.sendStatus(204);
  });

  app.post('/api/patients/:id/encounters', (req, res) => {
    allow(req.user, 'doctor');
    const patient = patientFor(req.user, req.params.id);
    const body = req.body ?? {};
    const symptoms = text(body.symptoms, 'the visit observations');
    const assessment = text(body.assessment, 'the assessment', 1600, true);
    const plan = text(body.plan, 'the next steps');
    const appointmentId = body.appointmentId ?? null;
    const id = newId();
    transaction(() => {
      if (appointmentId) {
        const changed = run(`UPDATE appointment SET status = 'completed' WHERE id = ? AND patient_id = ?
          AND facility_id = ? AND day = ? AND status IN ('checked-in', 'in-progress')`,
        appointmentId, patient.id, req.user.facility_id, today());
        requireValue(changed.changes === 1, 'Check in the patient before completing this appointment.', 409);
      }
      run('INSERT INTO encounter VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        id, patient.id, req.user.id, appointmentId, symptoms, assessment, plan, stamp());
      logAccess(patient.id, req.user, 'Added clinic note');
    });
    res.status(201).json({ id });
  });

  app.post('/api/patients/:id/medications', (req, res) => {
    allow(req.user, 'doctor');
    const patient = patientFor(req.user, req.params.id);
    const body = req.body ?? {};
    const name = text(body.name, 'the medicine name', 80);
    const dose = text(body.dose, 'the dose', 40);
    requireValue(Object.hasOwn(doseSlots, body.frequency), 'Choose how often to take the medicine.');
    const days = number(body.days, 'number of days', 1, 365, { integer: true });
    const instructions = text(body.instructions, 'the instructions', 200, true);
    const start = today();
    const id = newId();
    transaction(() => {
      requireValue(!get(`SELECT id FROM medication WHERE patient_id = ? AND lower(name) = lower(?) AND status = 'active' AND end_day >= ?`,
        patient.id, name, start), 'This medicine is already active for the patient. Stop it before changing the dose.', 409);
      run(`INSERT INTO medication (id, patient_id, prescriber_id, name, dose, frequency, instructions, start_day, end_day, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, patient.id, req.user.id, name, dose, body.frequency, instructions,
      start, shiftDay(start, days - 1), stamp());
      logAccess(patient.id, req.user, 'Prescribed medicine');
    });
    res.status(201).json({ id });
  });

  app.post('/api/medications/:id/stop', (req, res) => {
    allow(req.user, 'doctor');
    const medication = get('SELECT * FROM medication WHERE id = ?', req.params.id);
    requireValue(medication, 'Medicine not found.', 404);
    patientFor(req.user, medication.patient_id);
    const changed = run("UPDATE medication SET status = 'stopped', stopped_at = ? WHERE id = ? AND status = 'active'", stamp(), medication.id);
    requireValue(changed.changes === 1, 'This medicine is already stopped.', 409);
    logAccess(medication.patient_id, req.user, 'Stopped medicine');
    res.sendStatus(204);
  });

  app.post('/api/medications/:id/doses', (req, res) => {
    allow(req.user, 'patient');
    const medication = get('SELECT * FROM medication WHERE id = ?', req.params.id);
    requireValue(medication, 'Medicine not found.', 404);
    patientFor(req.user, medication.patient_id);
    const body = req.body ?? {};
    const day = date(body.day, 'dose date');
    const current = today();
    requireValue(day <= current && day >= shiftDay(current, -2), 'You can update doses for today and the two days before.');
    requireValue(doseSlots[medication.frequency].includes(body.slot), 'Choose a dose time for this medicine.');
    const stoppedDay = medication.stopped_at ? clinicDay(medication.stopped_at) : null;
    requireValue(day >= medication.start_day && day <= medication.end_day && (!stoppedDay || day < stoppedDay),
      'This medicine was not prescribed for that day.', 409);
    if (body.taken === true) {
      run('INSERT OR IGNORE INTO medication_dose VALUES (?, ?, ?, ?)', medication.id, day, body.slot, stamp());
    } else {
      run('DELETE FROM medication_dose WHERE medication_id = ? AND day = ? AND slot = ?', medication.id, day, body.slot);
    }
    res.sendStatus(204);
  });

  app.post('/api/patients/:id/lab-orders', (req, res) => {
    allow(req.user, 'doctor');
    const patient = patientFor(req.user, req.params.id);
    const body = req.body ?? {};
    requireValue(Object.hasOwn(testTypes, body.test), 'Choose a test.');
    const facility = get(`SELECT f.id FROM facility f JOIN account a ON a.facility_id = f.id
      WHERE f.id = ? AND a.role = 'lab' AND f.block = ?`, body.facilityId ?? '', req.user.block);
    requireValue(facility, 'Choose a lab in your block.');
    const reason = text(body.reason, 'the order note', 250, true);
    const id = newId();
    transaction(() => {
      requireValue(!get(`SELECT id FROM lab_order WHERE patient_id = ? AND facility_id = ? AND test = ?
        AND published_at IS NULL`, patient.id, facility.id, body.test),
      'This patient already has a pending order for that test at this lab.', 409);
      run(`INSERT INTO lab_order (id, patient_id, doctor_id, facility_id, test, ordered_at, reason)
        VALUES (?, ?, ?, ?, ?, ?, ?)`, id, patient.id, req.user.id, facility.id, body.test, stamp(), reason);
    });
    res.status(201).json({ id });
  });

  app.get('/api/labs', (req, res) => {
    allow(req.user, 'doctor');
    res.json({ tests: testTypes, ranges: tests, labs: all(`SELECT DISTINCT f.id, f.name, f.type FROM facility f
      JOIN account a ON f.id = a.facility_id WHERE a.role = 'lab' AND f.block = ? ORDER BY f.type, f.name`, req.user.block) });
  });

  app.post('/api/lab-orders/:id/collect', (req, res) => {
    allow(req.user, 'lab');
    const order = get('SELECT l.*, f.type FROM lab_order l JOIN facility f ON l.facility_id = f.id WHERE l.id = ? AND l.facility_id = ?',
      req.params.id, req.user.facility_id);
    requireValue(order, 'Test order not found at your lab.', 404);
    const sampleId = transaction(() => {
      requireValue(!order.collected_at, 'The sample is already recorded for this order.', 409);
      const prefix = `${order.type}-${today().slice(2).replaceAll('-', '')}-`;
      const used = all('SELECT sample_id FROM lab_order WHERE sample_id LIKE ?', prefix + '%')
        .map((row) => Number(row.sample_id.slice(prefix.length))).filter(Number.isInteger);
      const value = prefix + String(Math.max(0, ...used) + 1).padStart(3, '0');
      const changed = run(`UPDATE lab_order SET sample_id = ?, collected_at = ?, collected_by = ?
        WHERE id = ? AND collected_at IS NULL`, value, stamp(), req.user.id, order.id);
      requireValue(changed.changes === 1, 'The sample is already recorded for this order.', 409);
      logAccess(order.patient_id, req.user, 'Recorded lab sample');
      return value;
    });
    res.status(201).json({ sampleId });
  });

  app.post('/api/lab-orders/:id/result', (req, res) => {
    allow(req.user, 'lab');
    const order = get('SELECT * FROM lab_order WHERE id = ? AND facility_id = ?', req.params.id, req.user.facility_id);
    requireValue(order, 'Test order not found at your lab.', 404);
    requireValue(order.collected_at, 'Record the sample before publishing a result.', 409);
    const body = req.body ?? {};
    const result = number(body.value, 'result', 0, tests[order.test]?.max ?? 10000);
    const day = date(body.day, 'result date');
    const note = text(body.note, 'the result comments', 1200, true);
    requireValue(day >= clinicDay(order.ordered_at) && day <= today(),
      'Choose a result date between the order date and today.');
    const critical = labLevel(order.test, result) === 'critical';
    requireValue(!critical || body.criticalConfirmed === true,
      'This is a critical value. Confirm that you re-checked it and informed the clinician.', 422);
    const changed = run(`UPDATE lab_order SET result_value = ?, result_unit = ?, result_day = ?,
      result_note = ?, published_at = ?, technician_id = ?, critical_confirmed = ? WHERE id = ? AND published_at IS NULL`,
    result, testTypes[order.test], day, note, stamp(), req.user.id, Number(critical), order.id);
    requireValue(changed.changes === 1, 'This result has already been published.', 409);
    logAccess(order.patient_id, req.user, 'Published lab result');
    res.sendStatus(204);
  });

  app.post('/api/lab-orders/:id/acknowledge', (req, res) => {
    allow(req.user, 'doctor');
    const order = get(`SELECT l.* FROM lab_order l JOIN account d ON l.doctor_id = d.id
      WHERE l.id = ? AND d.facility_id = ? AND l.published_at IS NOT NULL`, req.params.id, req.user.facility_id);
    requireValue(order, 'Result not found for your clinic.', 404);
    patientFor(req.user, order.patient_id);
    const changed = run('UPDATE lab_order SET acknowledged_at = ?, acknowledged_by = ? WHERE id = ? AND acknowledged_at IS NULL',
      stamp(), req.user.id, order.id);
    requireValue(changed.changes === 1, 'This result is already marked as reviewed.', 409);
    logAccess(order.patient_id, req.user, 'Reviewed lab result');
    res.sendStatus(204);
  });

  app.post('/api/patients/:id/followups', (req, res) => {
    allow(req.user, 'doctor');
    const patient = patientFor(req.user, req.params.id);
    const body = req.body ?? {};
    const worker = get(`SELECT a.id FROM account a JOIN facility f ON a.facility_id = f.id
      WHERE a.id = ? AND a.role = 'anm' AND a.village = ? AND f.block = ?`,
    body.anmId ?? '', patient.village, req.user.block);
    requireValue(worker, 'Choose an ANM from the patient’s area.');
    const day = date(body.day, 'follow-up date');
    requireValue(day >= today(), 'Choose today or a future date.');
    const instructions = text(body.instructions, 'the visit instructions');
    const priority = body.priority ?? 'routine';
    const cadence = body.cadence ?? 'once';
    requireValue(['routine', 'priority'].includes(priority), 'Choose a follow-up priority.');
    requireValue(['once', 'daily', 'twice-daily'].includes(cadence), 'Choose a follow-up frequency.');
    const days = cadence === 'once' ? 1 : number(body.days, 'number of days', 1, 14, { integer: true });
    const windows = cadence === 'twice-daily' ? ['morning', 'afternoon'] : ['any-time'];
    const ids = transaction(() => {
      const assigned = [];
      for (let offset = 0; offset < days; offset += 1) {
        const due = shiftDay(day, offset);
        for (const window of windows) {
          const id = newId();
          run(`INSERT INTO followup (id, patient_id, doctor_id, anm_id, due_day, instructions, status, assigned_at, priority, visit_window)
            VALUES (?, ?, ?, ?, ?, ?, 'due', ?, ?, ?)`,
          id, patient.id, req.user.id, worker.id, due, instructions, stamp(), priority, window);
          assigned.push(id);
        }
      }
      return assigned;
    });
    res.status(201).json({ id: ids[0], ids });
  });

  app.post('/api/followups/:id/visit', (req, res) => {
    allow(req.user, 'anm');
    const body = req.body ?? {};
    const observations = text(body.observations, 'the visit observations');
    const day = date(body.day, 'visit date');
    const task = get('SELECT patient_id, assigned_at, status FROM followup WHERE id = ? AND anm_id = ?', req.params.id, req.user.id);
    requireValue(task?.status === 'due', 'This visit is unavailable or already submitted.', 409);
    requireValue(day >= clinicDay(task.assigned_at) && day <= today(),
      'Choose a visit date between the assigned date and today.');
    const glucose = number(body.glucose, 'glucose reading', 0, 2000, { optional: true });
    const glucoseType = glucose == null ? null : body.glucoseType;
    requireValue(glucose == null || ['Fasting', 'Random', 'Post-meal'].includes(glucoseType), 'Choose the glucose reading type.');
    const systolic = number(body.systolic, 'systolic reading', 40, 300, { optional: true, integer: true });
    const diastolic = number(body.diastolic, 'diastolic reading', 20, 200, { optional: true, integer: true });
    requireValue((systolic == null) === (diastolic == null), 'Enter both blood pressure readings or leave both blank.');
    requireValue(systolic == null || systolic > diastolic, 'The systolic reading should be higher than the diastolic reading.');
    const adherence = body.adherence || null;
    requireValue(adherence == null || adherenceValues.includes(adherence), 'Choose how the patient is taking medicines.');
    const changed = run(`UPDATE followup SET status = 'submitted', visited_day = ?, observations = ?, glucose = ?,
      glucose_type = ?, systolic = ?, diastolic = ?, submitted_at = ?, adherence = ? WHERE id = ? AND anm_id = ? AND status = 'due'`,
    day, observations, glucose, glucoseType, systolic, diastolic, stamp(), adherence, req.params.id, req.user.id);
    requireValue(changed.changes === 1, 'This visit is unavailable or already submitted.', 409);
    logAccess(task.patient_id, req.user, 'Recorded home visit');
    const { level, signs } = homeVisitFlags({ glucose, glucoseType, systolic, diastolic });
    res.json({ flag: level, dangerSigns: signs });
  });

  app.post('/api/followups/:id/review', (req, res) => {
    allow(req.user, 'doctor');
    const response = text(req.body?.response, 'the follow-up instructions');
    const changed = run(`UPDATE followup SET status = 'reviewed', response = ?, reviewed_at = ?
      WHERE id = ? AND doctor_id = ? AND status = 'submitted'`, response, stamp(), req.params.id, req.user.id);
    requireValue(changed.changes === 1, 'This visit is unavailable or already reviewed.', 409);
    res.sendStatus(204);
  });

  app.post('/api/followups/:id/complete', (req, res) => {
    allow(req.user, 'anm');
    const changed = run(`UPDATE followup SET status = 'completed', completed_at = ?
      WHERE id = ? AND anm_id = ? AND status = 'reviewed'`, stamp(), req.params.id, req.user.id);
    requireValue(changed.changes === 1, 'There is no clinician response to acknowledge.', 409);
    res.sendStatus(204);
  });

  app.post('/api/followups/:id/cancel', (req, res) => {
    allow(req.user, 'doctor');
    const changed = run("UPDATE followup SET status = 'cancelled' WHERE id = ? AND doctor_id = ? AND status = 'due'",
      req.params.id, req.user.id);
    requireValue(changed.changes === 1, 'Only a scheduled visit can be cancelled.', 409);
    res.sendStatus(204);
  });

  app.post('/api/patients/:id/brief', async (req, res) => {
    allow(req.user, 'doctor');
    const patient = patientFor(req.user, req.params.id);
    const question = text(req.body?.question, 'a question about the patient record', 380);
    const visits = all('SELECT * FROM encounter WHERE patient_id = ? ORDER BY recorded_at DESC', patient.id);
    const results = all(`${labSelect} WHERE l.patient_id = ? AND l.published_at IS NOT NULL ORDER BY l.result_day DESC`, patient.id);
    const homeVisits = all(`${followupSelect} WHERE f.patient_id = ? AND f.submitted_at IS NOT NULL
      ORDER BY f.visited_day DESC`, patient.id);
    const medications = all(`${medicationSelect} WHERE m.patient_id = ? ORDER BY m.created_at DESC`, patient.id);
    logAccess(patient.id, req.user, 'Asked the record brief', 30);
    res.json(await brief({ question, visits, results, homeVisits, medications }));
  });

  /* Spoken summary of the patient's own medicines, results or next appointment (Amazon Polly). */
  const speechUse = new Map();
  app.get('/api/patients/:id/speech', async (req, res) => {
    allow(req.user, 'patient');
    const patient = patientFor(req.user, req.params.id);
    const { topic } = req.query;
    const lang = req.query.lang ?? 'hi';
    requireValue(typeof topic === 'string' && Object.hasOwn(topics, topic) && typeof lang === 'string' && Object.hasOwn(voices, lang), 'Choose what to listen to.');
    const day = today();
    const used = speechUse.get(req.user.id);
    const count = used?.day === day ? used.count : 0;
    requireValue(count < speechDailyLimit, 'You have reached today’s listening limit. Please try again tomorrow.', 429);
    speechUse.set(req.user.id, { day, count: count + 1 });
    const record = {
      patient, today: day,
      medications: all('SELECT * FROM medication WHERE patient_id = ?', patient.id),
      doses: all(`SELECT d.* FROM medication_dose d JOIN medication m ON d.medication_id = m.id WHERE m.patient_id = ? AND d.day = ?`, patient.id, day),
      results: all(`${labSelect} WHERE l.patient_id = ? AND l.published_at IS NOT NULL`, patient.id),
      appointment: get(`${appointmentSelect} WHERE a.patient_id = ? AND a.day >= ? AND a.status IN ('booked', 'checked-in', 'in-progress')
        ORDER BY a.day, a.time LIMIT 1`, patient.id, day),
    };
    const text = speechScript(topic, record, lang);
    let audio;
    try {
      audio = await speak(text, lang);
    } catch (error) {
      console.warn('Voice unavailable:', error.name);
      throw Object.assign(new Error('The voice service is unavailable right now. You can read the text below.'), { status: 503, text });
    }
    res.json({ text, lang, audio: Buffer.from(audio).toString('base64') });
  });

  /* Prepare the default brief in the background for today's OPD patients and pending home reviews,
     so the doctor sees it immediately. Runs one patient at a time to keep the server responsive. */
  async function prepareBriefs() {
    const ids = all(`SELECT DISTINCT patient_id FROM (
      SELECT patient_id FROM appointment WHERE day = ? AND status NOT IN ('cancelled', 'no-show')
      UNION ALL SELECT patient_id FROM followup WHERE status = 'submitted')`, today()).map((row) => row.patient_id);
    for (const id of ids) {
      try {
        await brief({
          question: defaultBriefQuestion,
          visits: all('SELECT * FROM encounter WHERE patient_id = ? ORDER BY recorded_at DESC', id),
          results: all(`${labSelect} WHERE l.patient_id = ? AND l.published_at IS NOT NULL ORDER BY l.result_day DESC`, id),
          homeVisits: all(`${followupSelect} WHERE f.patient_id = ? AND f.submitted_at IS NOT NULL ORDER BY f.visited_day DESC`, id),
          medications: all(`${medicationSelect} WHERE m.patient_id = ? ORDER BY m.created_at DESC`, id),
        });
      } catch (error) {
        console.warn('Brief preparation skipped:', error.name);
      }
    }
  }
  if (warmBriefs) {
    setTimeout(prepareBriefs, 15_000).unref();
    setInterval(prepareBriefs, 30 * 60 * 1000).unref();
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'This endpoint does not exist.' }));
  const frontend = resolve(staticDir);
  if (existsSync(resolve(frontend, 'index.html'))) {
    app.use('/assets', express.static(resolve(frontend, 'assets'), { index: false, immutable: true, maxAge: '365d', fallthrough: false }));
    app.use(express.static(frontend, { index: false, maxAge: '1h' }));
    app.get(/.*/, (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(resolve(frontend, 'index.html')));
  }
  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
      return res.status(error.status ?? 400).json({ error: 'The request could not be read.' });
    }
    if (error.message?.includes('UNIQUE constraint failed: appointment.')) {
      return res.status(409).json({ error: 'That slot is taken or the patient already has an active booking that day.' });
    }
    if (error.message?.includes('UNIQUE constraint failed: followup.')) {
      return res.status(409).json({ error: 'A home visit is already assigned for one of those dates and visit windows.' });
    }
    const status = (error.status >= 400 && error.status <= 499) || error.status === 503 ? error.status : 500;
    if (status === 500) console.error(error);
    return res.status(status).json({ error: status === 500 ? 'Unable to complete the request.' : error.message, ...(error.text && { text: error.text }) });
  });
  return { app, db, store };
}
