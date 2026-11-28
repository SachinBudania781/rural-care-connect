import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { tests } from '../shared/clinical.js';
import { seedDemo } from './seed.js';

export const testTypes = Object.fromEntries(Object.entries(tests).map(([name, info]) => [name, info.unit]));

export const clinicTimes = ['09:00', '09:20', '09:40', '10:00', '10:20', '10:40', '11:00', '11:20', '11:40', '12:00', '14:00', '14:20', '14:40', '15:00'];
const clinicCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});
export const clinicDay = (time) => clinicCalendar.format(new Date(time));
export const today = () => clinicDay(Date.now());
export const shiftDay = (day, offset) => new Date(Date.parse(day + 'T00:00:00.000Z') + offset * 86_400_000).toISOString().slice(0, 10);
export const currentClinicTime = () => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit',
}).format(new Date());
export const stamp = () => new Date().toISOString();
export const newId = () => randomUUID();

/* Clinical tables that a demo reset clears. Accounts, credentials and facilities stay. */
export const clinicalTables = ['access_log', 'medication_dose', 'medication', 'encounter', 'lab_order', 'followup',
  'appointment', 'account_setup', 'family_access', 'patient'];

export function createStore(path, seedSampleData) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA secure_delete = ON;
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
    CREATE TABLE IF NOT EXISTS medication (
      id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient(id), prescriber_id TEXT NOT NULL REFERENCES account(id),
      name TEXT NOT NULL, dose TEXT NOT NULL, frequency TEXT NOT NULL CHECK (frequency IN ('OD', 'BD', 'TDS', 'HS')),
      instructions TEXT NOT NULL DEFAULT '', start_day TEXT NOT NULL, end_day TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped')), created_at TEXT NOT NULL, stopped_at TEXT
    );
    CREATE TABLE IF NOT EXISTS medication_dose (
      medication_id TEXT NOT NULL REFERENCES medication(id), day TEXT NOT NULL, slot TEXT NOT NULL,
      taken_at TEXT NOT NULL, PRIMARY KEY (medication_id, day, slot)
    );
    CREATE TABLE IF NOT EXISTS access_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id TEXT NOT NULL REFERENCES patient(id),
      actor_id TEXT NOT NULL REFERENCES account(id), action TEXT NOT NULL, at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS appointments_by_clinic ON appointment(facility_id, day, time);
    CREATE INDEX IF NOT EXISTS encounters_by_patient ON encounter(patient_id, recorded_at);
    CREATE INDEX IF NOT EXISTS labs_by_patient ON lab_order(patient_id, ordered_at);
    CREATE INDEX IF NOT EXISTS labs_by_doctor ON lab_order(doctor_id, published_at);
    CREATE INDEX IF NOT EXISTS followups_by_worker ON followup(anm_id, status, due_day);
    CREATE INDEX IF NOT EXISTS followups_by_doctor ON followup(doctor_id, status, due_day);
    CREATE INDEX IF NOT EXISTS medications_by_patient ON medication(patient_id, status);
    CREATE INDEX IF NOT EXISTS access_by_patient ON access_log(patient_id, at);
    CREATE UNIQUE INDEX IF NOT EXISTS active_home_slot ON followup(patient_id, doctor_id, anm_id, due_day, visit_window)
      WHERE status IN ('due', 'submitted', 'reviewed');
  `);
  /* Columns added after the first release. Older database files gain them on start. */
  const addColumn = (table, column, definition) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  };
  addColumn('patient', 'sex', "TEXT NOT NULL DEFAULT ''");
  addColumn('lab_order', 'sample_id', 'TEXT');
  addColumn('lab_order', 'collected_at', 'TEXT');
  addColumn('lab_order', 'collected_by', 'TEXT REFERENCES account(id)');
  addColumn('lab_order', 'critical_confirmed', 'INTEGER NOT NULL DEFAULT 0');
  addColumn('lab_order', 'acknowledged_at', 'TEXT');
  addColumn('lab_order', 'acknowledged_by', 'TEXT REFERENCES account(id)');
  addColumn('followup', 'adherence', 'TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS lab_sample_id ON lab_order(sample_id) WHERE sample_id IS NOT NULL');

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
  if (seedSampleData) transaction(() => seedDemo(store));
  return store;
}
