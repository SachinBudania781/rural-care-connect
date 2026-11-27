import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export const testTypes = {
  'HbA1c': '%',
  'Fasting glucose': 'mg/dL',
  'Random glucose': 'mg/dL',
  'Hemoglobin': 'g/dL',
};

export const clinicTimes = ['09:00', '09:20', '09:40', '10:00', '10:20', '10:40', '11:00', '11:20', '11:40', '12:00', '14:00', '14:20', '14:40', '15:00'];
const clinicCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});
export const clinicDay = (time) => clinicCalendar.format(new Date(time));
export const today = () => clinicDay(Date.now());
export const currentClinicTime = () => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit',
}).format(new Date());
export const stamp = () => new Date().toISOString();
export const newId = () => randomUUID();

export function createStore(path, seedSampleData) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS facility (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, block TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS account (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL,
      facility_id TEXT REFERENCES facility(id), village TEXT
    );
    CREATE TABLE IF NOT EXISTS session (
      token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES account(id), expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS credential (
      account_id TEXT PRIMARY KEY REFERENCES account(id), salt TEXT NOT NULL, hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS login_attempt (
      attempt_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS patient (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, age INTEGER NOT NULL, village TEXT NOT NULL,
      block TEXT NOT NULL, clinic_id TEXT NOT NULL REFERENCES facility(id),
      account_id TEXT UNIQUE REFERENCES account(id), condition TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS family_access (
      patient_id TEXT NOT NULL REFERENCES patient(id), account_id TEXT NOT NULL REFERENCES account(id),
      PRIMARY KEY (patient_id, account_id)
    );
    CREATE TABLE IF NOT EXISTS account_setup (
      token_hash TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id),
      account_role TEXT NOT NULL CHECK (account_role IN ('patient', 'family')),
      issued_by TEXT NOT NULL REFERENCES account(id), expires_at INTEGER NOT NULL,
      UNIQUE (patient_id, account_role)
    );
    CREATE TABLE IF NOT EXISTS appointment (
      id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id), facility_id TEXT NOT NULL REFERENCES facility(id),
      booked_by TEXT NOT NULL REFERENCES account(id), day TEXT NOT NULL, time TEXT NOT NULL,
      reason TEXT NOT NULL, status TEXT NOT NULL, walk_in INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
      checked_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS active_slot ON appointment(facility_id, day, time)
      WHERE walk_in = 0 AND status NOT IN ('cancelled','no-show');
    CREATE UNIQUE INDEX IF NOT EXISTS active_patient_booking ON appointment(patient_id, day)
      WHERE status NOT IN ('cancelled','no-show','completed');
    CREATE TABLE IF NOT EXISTS encounter (
      id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id), clinician_id TEXT NOT NULL REFERENCES account(id),
      appointment_id TEXT UNIQUE REFERENCES appointment(id), symptoms TEXT NOT NULL, assessment TEXT NOT NULL,
      plan TEXT NOT NULL, recorded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS lab_order (
      id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id), doctor_id TEXT NOT NULL REFERENCES account(id),
      facility_id TEXT NOT NULL REFERENCES facility(id), test TEXT NOT NULL, ordered_at TEXT NOT NULL, reason TEXT NOT NULL,
      result_value REAL, result_unit TEXT, result_day TEXT, result_note TEXT, published_at TEXT,
      technician_id TEXT REFERENCES account(id)
    );
    CREATE TABLE IF NOT EXISTS followup (
      id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id),
      doctor_id TEXT NOT NULL REFERENCES account(id), anm_id TEXT NOT NULL REFERENCES account(id),
      due_day TEXT NOT NULL, instructions TEXT NOT NULL, status TEXT NOT NULL, assigned_at TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'routine', visit_window TEXT NOT NULL DEFAULT 'any-time',
      visited_day TEXT, observations TEXT, glucose REAL, glucose_type TEXT, systolic INTEGER, diastolic INTEGER,
      submitted_at TEXT, response TEXT, reviewed_at TEXT, completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS appointments_by_clinic ON appointment(facility_id, day, time);
    CREATE INDEX IF NOT EXISTS encounters_by_patient ON encounter(patient_id, recorded_at);
    CREATE INDEX IF NOT EXISTS labs_by_patient ON lab_order(patient_id, ordered_at);
    CREATE INDEX IF NOT EXISTS followups_by_worker ON followup(anm_id, status, due_day);
    CREATE INDEX IF NOT EXISTS followups_by_doctor ON followup(doctor_id, status, due_day);
    CREATE UNIQUE INDEX IF NOT EXISTS active_home_slot ON followup(patient_id, doctor_id, anm_id, due_day, visit_window)
      WHERE status IN ('due', 'submitted', 'reviewed');
  `);
  const get = (sql, ...params) => db.prepare(sql).get(...params);
  const all = (sql, ...params) => db.prepare(sql).all(...params);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = work();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const store = { db, get, all, run, transaction };
  if (seedSampleData) transaction(() => seed(store));
  return store;
}

function seed({ get, run }) {
  if (get('SELECT id FROM facility WHERE id = ?', 'kalyanpur-phc')) return;
  const block = 'Kalyanpur Block';
  for (const row of [
    ['rampur-sub-centre', 'Rampur Sub-centre', 'Sub-centre'],
    ['kalyanpur-phc', 'Kalyanpur PHC', 'PHC'],
    ['kalyanpur-chc', 'Kalyanpur CHC', 'CHC'],
  ]) {
    run('INSERT INTO facility VALUES (?, ?, ?, ?)', ...row, block);
  }
  for (const row of [
    ['doctor', 'Dr. Neha Sharma', 'doctor', 'kalyanpur-phc', null],
    ['doctor-chc', 'Dr. Imran Khan', 'doctor', 'kalyanpur-chc', null],
    ['anm', 'Sunita Devi', 'anm', 'rampur-sub-centre', 'Rampur'],
    ['lab', 'Ravi Kumar', 'lab', 'kalyanpur-chc', null],
    ['patient', 'Shanti Devi', 'patient', null, null],
    ['family', 'Asha Devi', 'family', null, null],
  ]) {
    run('INSERT INTO account VALUES (?, ?, ?, ?, ?)', ...row);
  }
  const seedDate = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
  const day = (days) => seedDate(days).slice(0, 10);
  run('INSERT INTO patient VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', 'RC-1001', 'Shanti Devi', 67, 'Rampur', block, 'kalyanpur-phc', 'patient', 'Type 2 diabetes', seedDate(60));
  run('INSERT INTO patient VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', 'RC-1002', 'Mohan Lal', 58, 'Rampur', block, 'kalyanpur-phc', null, 'Blood pressure follow-up', seedDate(30));
  run('INSERT INTO patient VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', 'RC-1003', 'Kamla Bai', 64, 'Sonpur', block, 'kalyanpur-chc', null, '', seedDate(20));
  run('INSERT INTO family_access VALUES (?, ?)', 'RC-1001', 'family');
  run('INSERT INTO encounter VALUES (?, ?, ?, ?, ?, ?, ?, ?)', 'visit-1', 'RC-1001', 'doctor', null, 'Reported occasional fatigue in the afternoon.', 'Scheduled diabetes review.', 'Bring the glucose log to the next visit.', seedDate(28));
  run('INSERT INTO encounter VALUES (?, ?, ?, ?, ?, ?, ?, ?)', 'visit-2', 'RC-1001', 'doctor', null, 'Reported that fatigue was less frequent. No new symptoms recorded.', 'Reviewed the home readings.', 'Review the next lab result and arrange a home follow-up if needed.', seedDate(14));
  run('INSERT INTO lab_order VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', 'lab-1', 'RC-1001', 'doctor', 'kalyanpur-chc', 'HbA1c', seedDate(46), 'Routine follow-up', 8.2, '%', day(44), '', seedDate(44), 'lab');
  run('INSERT INTO lab_order VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', 'lab-2', 'RC-1001', 'doctor', 'kalyanpur-chc', 'HbA1c', seedDate(25), 'Repeat measurement', 7.8, '%', day(22), '', seedDate(22), 'lab');
  run('INSERT INTO lab_order (id, patient_id, doctor_id, facility_id, test, ordered_at, reason) VALUES (?, ?, ?, ?, ?, ?, ?)',
    'lab-3', 'RC-1002', 'doctor', 'kalyanpur-chc', 'Fasting glucose', seedDate(1), 'Routine test order');
  run(`INSERT INTO followup (id, patient_id, doctor_id, anm_id, due_day, instructions, status, assigned_at,
    visited_day, observations, glucose, glucose_type, submitted_at, response, reviewed_at, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  'home-1', 'RC-1001', 'doctor', 'anm', day(7), 'Record symptoms and the reading in the patient’s log.',
  seedDate(9), day(7), 'Brought out her glucose log and reported no new symptoms that day.', 142, 'Fasting',
  seedDate(7), 'Please bring the log to the next clinic visit.', seedDate(6), seedDate(6));
  run(`INSERT INTO followup (id, patient_id, doctor_id, anm_id, due_day, instructions, status, assigned_at, priority)
    VALUES (?, ?, ?, ?, ?, ?, 'due', ?, ?)`,
  'home-2', 'RC-1002', 'doctor', 'anm', today(), 'Record the symptoms the patient reports and take the requested blood pressure reading.', seedDate(2), 'priority');
  run('INSERT INTO appointment VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)', 'appt-1', 'RC-1002', 'kalyanpur-phc', 'anm', today(), '09:40', 'Routine follow-up', 'booked', 0, stamp());
}
