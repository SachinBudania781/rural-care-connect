/*
 * Fictional demo block for GaonPulse. Every person, record and reading here is invented.
 * Accounts are created without passwords; set them with server/provision.js or import-credentials.js.
 */

export const DEMO = {
  doctor: 'aws-demo-dr-4821',
  anm: 'aws-demo-anm-3307',
  lab: 'aws-demo-lab-5194',
  patient: 'aws-demo-pt-1001',
  family: 'aws-demo-fam-2026',
};

const BLOCK = 'Kalyanpur Block';
const PHC = 'kalyanpur-phc';
const CHC = 'kalyanpur-chc';
const DR = DEMO.doctor;
const DR2 = 'staff-dr-priya-2290';
const DR_CHC = 'staff-dr-imran-7745';
const ANM = DEMO.anm;
const ANM_SONPUR = 'staff-anm-rekha-6120';
const ANM_MADHOPUR = 'staff-anm-meena-8841';
const LAB = DEMO.lab;
const LAB2 = 'staff-lab-pooja-3368';

const facilities = [
  ['rampur-sub-centre', 'Rampur Sub-centre', 'Sub-centre'],
  ['sonpur-sub-centre', 'Sonpur Sub-centre', 'Sub-centre'],
  ['madhopur-sub-centre', 'Madhopur Sub-centre', 'Sub-centre'],
  [PHC, 'Kalyanpur PHC', 'PHC'],
  [CHC, 'Kalyanpur CHC', 'CHC'],
];

const accounts = [
  [DR, 'Dr. Neha Sharma', 'doctor', PHC, null],
  [DR2, 'Dr. Priya Verma', 'doctor', PHC, null],
  [DR_CHC, 'Dr. Imran Khan', 'doctor', CHC, null],
  [ANM, 'Sunita Devi', 'anm', 'rampur-sub-centre', 'Rampur'],
  [ANM_SONPUR, 'Rekha Kumari', 'anm', 'sonpur-sub-centre', 'Sonpur'],
  [ANM_MADHOPUR, 'Meena Yadav', 'anm', 'madhopur-sub-centre', 'Madhopur'],
  [LAB, 'Ravi Kumar', 'lab', CHC, null],
  [LAB2, 'Pooja Singh', 'lab', CHC, null],
  [DEMO.patient, 'Shanti Devi', 'patient', null, null],
  [DEMO.family, 'Asha Devi', 'family', null, null],
];

/* id, name, age, sex, village, clinic, condition, registered days ago */
const patients = [
  ['RC-1001', 'Shanti Devi', 67, 'F', 'Rampur', PHC, 'Type 2 diabetes', 400],
  ['RC-1002', 'Mohan Lal', 58, 'M', 'Rampur', PHC, 'Hypertension', 120],
  ['RC-1003', 'Kamla Bai', 64, 'F', 'Sonpur', CHC, '', 20],
  ['RC-1004', 'Geeta Kumari', 24, 'F', 'Rampur', PHC, 'Pregnancy, 28 weeks', 90],
  ['RC-1005', 'Ramesh Yadav', 49, 'M', 'Rampur', PHC, 'Type 2 diabetes, hypertension', 300],
  ['RC-1006', 'Savitri Bai', 72, 'F', 'Rampur', PHC, 'Hypertension', 500],
  ['RC-1007', 'Pooja Kumari', 19, 'F', 'Rampur', PHC, 'Anaemia', 15],
  ['RC-1008', 'Baldev Singh', 63, 'M', 'Rampur', PHC, 'Chronic cough follow-up', 60],
  ['RC-1009', 'Lakshmi Devi', 55, 'F', 'Rampur', PHC, 'Hypothyroidism', 200],
  ['RC-1010', 'Raju Prasad', 41, 'M', 'Rampur', PHC, '', 3],
  ['RC-1011', 'Kamlesh Kumar', 52, 'M', 'Rampur', PHC, 'Type 2 diabetes', 260],
  ['RC-1012', 'Sita Ram', 70, 'M', 'Sonpur', PHC, 'Hypertension', 350],
  ['RC-1013', 'Anita Devi', 31, 'F', 'Sonpur', PHC, 'Pregnancy, 20 weeks', 40],
  ['RC-1014', 'Mukesh Gupta', 45, 'M', 'Sonpur', CHC, 'Type 2 diabetes', 150],
  ['RC-1015', 'Phoolmati', 60, 'F', 'Sonpur', PHC, 'Anaemia', 80],
  ['RC-1016', 'Dinesh Kumar', 38, 'M', 'Sonpur', PHC, 'Hypertension', 70],
  ['RC-1017', 'Radha Devi', 50, 'F', 'Madhopur', PHC, 'Type 2 diabetes', 330],
  ['RC-1018', 'Harish Chandra', 66, 'M', 'Madhopur', PHC, 'Hypertension', 410],
  ['RC-1019', 'Sunaina', 27, 'F', 'Madhopur', PHC, 'Pregnancy, 34 weeks', 160],
  ['RC-1020', 'Om Prakash', 58, 'M', 'Madhopur', CHC, 'Kidney function follow-up', 210],
  ['RC-1021', 'Kusum Lata', 44, 'F', 'Madhopur', PHC, 'Hypothyroidism', 95],
  ['RC-1022', 'Bhola Nath', 75, 'M', 'Madhopur', PHC, 'Hypertension', 600],
  ['RC-1023', 'Rani Devi', 35, 'F', 'Madhopur', PHC, '', 10],
  ['RC-1024', 'Vijay Pal', 47, 'M', 'Madhopur', PHC, 'Type 2 diabetes', 45],
];

const istDay = (ms) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(ms));

export function seedDemo(store) {
  const { get, run } = store;
  if (get('SELECT id FROM facility WHERE id = ?', PHC)) return;
  for (const row of facilities) run('INSERT INTO facility VALUES (?, ?, ?, ?)', ...row, BLOCK);
  for (const row of accounts) run('INSERT INTO account VALUES (?, ?, ?, ?, ?)', ...row);
  seedClinical(store);
}

/* Clinical records relative to the current day, so the demo always looks current. */
export function seedClinical({ run }) {
  const now = Date.now();
  const today = istDay(now);
  const day = (offset) => istDay(Date.parse(today + 'T12:00:00+05:30') + offset * 86_400_000);
  const at = (offset, time = '10:00') => {
    const value = Date.parse(`${day(offset)}T${time}:00+05:30`);
    return new Date(Math.min(value, now - 60_000)).toISOString();
  };
  const sample = (offset, n) => `CHC-${day(offset).slice(2).replaceAll('-', '')}-${String(n).padStart(3, '0')}`;

  for (const [id, name, age, sex, village, clinic, condition, registered] of patients) {
    run(`INSERT INTO patient (id, name, age, village, block, clinic_id, account_id, condition, created_at, sex)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, name, age, village, BLOCK, clinic,
    id === 'RC-1001' ? DEMO.patient : null, condition, at(-registered, '11:00'), sex);
  }
  run('INSERT INTO family_access VALUES (?, ?)', 'RC-1001', DEMO.family);

  /* Appointments: past visits, today's OPD queue at the PHC and upcoming bookings. */
  const appointments = [
    ['appt-1', 'RC-1002', PHC, ANM, 0, '09:40', 'Blood pressure review', 'booked', 0, null],
    ['appt-2', 'RC-1017', PHC, ANM_MADHOPUR, 0, '09:00', 'Diabetes review', 'completed', 0, '08:52'],
    ['appt-3', 'RC-1005', PHC, ANM, 0, '09:05', 'Headache and high sugar at home', 'checked-in', 1, '09:05'],
    ['appt-4', 'RC-1006', PHC, ANM, 0, '09:20', 'Ankle swelling review', 'checked-in', 0, '09:14'],
    ['appt-5', 'RC-1011', PHC, ANM, 0, '10:00', 'Diabetes review', 'booked', 0, null],
    ['appt-6', 'RC-1009', PHC, DR, 0, '10:40', 'Thyroid result review', 'booked', 0, null],
    ['appt-7', 'RC-1012', PHC, ANM_SONPUR, 0, '11:00', 'Dizziness review', 'booked', 0, null],
    ['appt-8', 'RC-1018', PHC, ANM_MADHOPUR, 0, '14:00', 'Blood pressure review', 'booked', 0, null],
    ['appt-10', 'RC-1001', PHC, DEMO.family, 5, '10:20', 'Diabetes review', 'booked', 0, null],
    ['appt-11', 'RC-1001', PHC, DEMO.patient, -14, '10:00', 'Diabetes review', 'completed', 0, '09:51'],
    ['appt-12', 'RC-1001', PHC, ANM, -28, '09:40', 'Tiredness and sugar review', 'completed', 0, '09:32'],
    ['appt-13', 'RC-1004', PHC, ANM, 7, '09:00', 'Antenatal check-up', 'booked', 0, null],
    ['appt-14', 'RC-1019', PHC, ANM_MADHOPUR, 3, '09:20', 'Antenatal check-up', 'booked', 0, null],
  ];
  for (const [id, patient, facility, by, offset, time, reason, status, walkIn, checked] of appointments) {
    run('INSERT INTO appointment VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', id, patient, facility, by, day(offset), time,
      reason, status, walkIn, at(Math.min(offset, 0) - (offset < 0 ? 2 : 1), '18:00'), checked ? at(offset, checked) : null);
  }

  const encounters = [
    ['visit-1', 'RC-1001', DR, 'appt-12', -28, '09:55', 'Reported occasional fatigue in the afternoon. No chest pain or breathlessness.',
      'Type 2 diabetes with sugars above target on the current dose.', 'Added glimepiride 1 mg before breakfast. Bring the glucose log to the next visit.'],
    ['visit-2', 'RC-1001', DR, 'appt-11', -14, '10:12', 'Fatigue less frequent. No new symptoms. Feet examined and sensation is normal.',
      'Improving control. HbA1c trending down.', 'Continue current medicines. Repeat HbA1c in three months. ANM to check a fasting reading at home.'],
    ['visit-3', 'RC-1002', DR, null, -21, '11:05', 'Occasional morning headache. No vision changes.',
      'Blood pressure above target, 152/96 in clinic.', 'Started amlodipine 5 mg once daily. Reduce salt. Recheck blood pressure at home in one week.'],
    ['visit-4', 'RC-1005', DR, null, -30, '10:30', 'Increased thirst and passing urine at night for two weeks.',
      'Diabetes and hypertension, both above target.', 'Metformin increased to 1 g twice daily. Telmisartan 40 mg once daily. HbA1c ordered.'],
    ['visit-5', 'RC-1006', DR, null, -18, '09:45', 'Mild ankle swelling in the evening. Walks slowly but independently.',
      'Hypertension on treatment.', 'Continue telmisartan. Serum creatinine ordered.'],
    ['visit-6', 'RC-1007', DR2, null, -10, '12:10', 'Tiredness and dizziness on standing. Pale conjunctiva.',
      'Likely iron deficiency anaemia.', 'Iron and folic acid tablet daily after lunch. Hemoglobin ordered. Diet advice on green leafy vegetables and jaggery.'],
    ['visit-7', 'RC-1004', DR, null, -12, '10:20', 'Antenatal visit at 26 weeks. Fetal movements present. No bleeding or headache.',
      'Pregnancy progressing normally. Blood pressure 112/74.', 'Continue iron and calcium tablets. Hemoglobin ordered. ANM home visit in two weeks.'],
    ['visit-8', 'RC-1009', DR, null, -40, '11:30', 'Weight gain and feeling cold. Dry skin.',
      'Hypothyroidism on treatment.', 'Continue levothyroxine 50 mcg. Repeat TSH in six weeks.'],
    ['visit-9', 'RC-1011', DR, null, -35, '10:50', 'Routine diabetes review. Missed medicines on some days.',
      'Adherence concerns.', 'Explained medicine timing with meals. Fasting glucose ordered.'],
    ['visit-10', 'RC-1017', DR, 'appt-2', 0, '09:12', 'Routine diabetes review. Feels well, walking daily.',
      'Stable control.', 'Continue metformin. Next review in one month.'],
    ['visit-11', 'RC-1012', DR, null, -25, '11:40', 'Dizziness when getting up quickly.',
      'Possible drop in blood pressure on standing. Hypertension on treatment.', 'ANM to record blood pressure at home. Review in clinic.'],
    ['visit-12', 'RC-1008', DR, null, -16, '12:00', 'Cough with white sputum for three weeks. No fever or weight loss.',
      'Chronic cough in a long-term smoker.', 'Advised to stop smoking. Sputum test at the CHC. Review in two weeks.'],
    ['visit-13', 'RC-1013', DR2, null, -20, '10:05', 'Antenatal visit at 20 weeks. Mild nausea.', 'Normal pregnancy.', 'Continue iron and folic acid. Hemoglobin test at the next visit.'],
    ['visit-14', 'RC-1018', DR, null, -45, '09:30', 'Routine blood pressure review.', 'Blood pressure 146/92.', 'Continue amlodipine. Cholesterol test ordered.'],
  ];
  for (const [id, patient, doctor, appointment, offset, time, symptoms, assessment, plan] of encounters) {
    run('INSERT INTO encounter VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, patient, doctor, appointment, symptoms, assessment, plan, at(offset, time));
  }

  /* id, patient, doctor, test, ordered, reason, value, result day, note, collected day (null = no sample yet), acknowledged */
  const labs = [
    ['lab-1', 'RC-1001', DR, 'HbA1c', -92, 'Diabetes review', 8.6, -90, '', -92, true],
    ['lab-2', 'RC-1001', DR, 'HbA1c', -46, 'Routine follow-up', 8.2, -44, '', -46, true],
    ['lab-4', 'RC-1001', DR, 'Fasting glucose', -46, 'Routine follow-up', 168, -44, '', -46, true],
    ['lab-5', 'RC-1001', DR, 'Hemoglobin', -46, 'Tiredness', 11.4, -44, '', -46, true],
    ['lab-6', 'RC-1001', DR, 'HbA1c', -25, 'Repeat measurement', 7.8, -22, '', -25, true],
    ['lab-7', 'RC-1001', DR, 'Fasting glucose', -25, 'Repeat measurement', 142, -22, '', -25, true],
    ['lab-3', 'RC-1002', DR, 'Fasting glucose', -1, 'Routine test order', null, null, '', null, false],
    ['lab-8', 'RC-1005', DR, 'HbA1c', -3, 'Diabetes control', 10.4, -1, 'Value verified on repeat run.', -3, false],
    ['lab-9', 'RC-1005', DR, 'Fasting glucose', -3, 'Diabetes control', 238, -1, '', -3, false],
    ['lab-10', 'RC-1006', DR, 'Serum creatinine', -1, 'Ankle swelling on telmisartan', null, null, '', 0, false],
    ['lab-11', 'RC-1007', DR2, 'Hemoglobin', -2, 'Suspected anaemia', 7.6, 0, 'Severe anaemia range. Clinician informed by phone.', -2, false],
    ['lab-12', 'RC-1004', DR, 'Hemoglobin', -12, 'Antenatal screening', 10.6, -10, '', -12, true],
    ['lab-14', 'RC-1009', DR, 'TSH', -5, 'Thyroid follow-up', 6.8, -2, '', -5, false],
    ['lab-15', 'RC-1011', DR, 'Fasting glucose', -4, 'Diabetes review', 182, -2, '', -4, false],
    ['lab-16', 'RC-1024', DR, 'HbA1c', 0, 'New diabetes review', null, null, '', 0, false],
    ['lab-17', 'RC-1013', DR2, 'Hemoglobin', 0, 'Antenatal screening', null, null, '', null, false],
    ['lab-18', 'RC-1020', DR_CHC, 'Serum creatinine', -1, 'Kidney function follow-up', null, null, '', null, false],
    ['lab-19', 'RC-1020', DR_CHC, 'Serum creatinine', -30, 'Kidney function follow-up', 2.1, -28, '', -30, true],
    ['lab-20', 'RC-1017', DR, 'HbA1c', -20, 'Diabetes review', 6.9, -18, '', -20, true],
    ['lab-21', 'RC-1017', DR, 'Total cholesterol', -20, 'Cardiovascular risk', 214, -18, '', -20, true],
    ['lab-22', 'RC-1018', DR, 'Total cholesterol', -45, 'Cardiovascular risk', 248, -43, '', -45, true],
    ['lab-23', 'RC-1012', DR, 'Serum creatinine', -25, 'Hypertension review', 1.1, -23, '', -25, true],
  ];
  const units = { 'HbA1c': '%', 'Fasting glucose': 'mg/dL', 'Hemoglobin': 'g/dL', 'Serum creatinine': 'mg/dL', 'Total cholesterol': 'mg/dL', 'TSH': 'mIU/L' };
  labs.forEach(([id, patient, doctor, test, ordered, reason, value, resultDay, note, collected, acknowledged], index) => {
    const published = value != null;
    const critical = (test === 'HbA1c' && value >= 10) || (test === 'Hemoglobin' && value < 8);
    run(`INSERT INTO lab_order (id, patient_id, doctor_id, facility_id, test, ordered_at, reason, result_value, result_unit,
      result_day, result_note, published_at, technician_id, sample_id, collected_at, collected_by, critical_confirmed,
      acknowledged_at, acknowledged_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, patient, doctor, CHC, test, at(ordered, '10:30'), reason, value, published ? units[test] : null,
    published ? day(resultDay) : null, note, published ? at(resultDay, '15:20') : null, published ? (index % 3 ? LAB : LAB2) : null,
    collected == null ? null : sample(collected, index + 11), collected == null ? null : at(collected, '11:15'),
    collected == null ? null : (index % 3 ? LAB : LAB2), Number(critical),
    acknowledged ? at(resultDay + 1, '09:30') : null, acknowledged ? doctor : null);
  });

  /* Home follow-ups across the three villages. */
  const followups = [
    { id: 'home-1', patient: 'RC-1001', anm: ANM, due: -7, assigned: -9, status: 'completed', instructions: 'Record symptoms and a fasting reading in the patient’s log.',
      observations: 'Showed her glucose log. No new symptoms that day.', glucose: 142, glucoseType: 'Fasting', adherence: 'regular',
      response: 'Please bring the log to the next clinic visit.' },
    { id: 'home-2', patient: 'RC-1002', anm: ANM, due: 0, assigned: -2, status: 'due', priority: 'priority',
      instructions: 'Record the symptoms the patient reports and take a blood pressure reading. Check that amlodipine is taken daily.' },
    { id: 'home-3', patient: 'RC-1005', anm: ANM, due: 0, assigned: -3, status: 'submitted', priority: 'priority',
      instructions: 'Blood pressure and random sugar reading. Ask about headache and vision.',
      observations: 'Headache since morning and blurred vision. Took medicines yesterday but not today. Advised to come to the PHC now.',
      glucose: 264, glucoseType: 'Random', systolic: 186, diastolic: 118, adherence: 'missed' },
    { id: 'home-4', patient: 'RC-1006', anm: ANM, due: -1, assigned: -4, status: 'submitted',
      instructions: 'Check ankle swelling and record blood pressure.', observations: 'Ankle swelling slightly less. Walking around the house.',
      systolic: 152, diastolic: 94, adherence: 'regular' },
    { id: 'home-5', patient: 'RC-1008', anm: ANM, due: -3, assigned: -6, status: 'reviewed',
      instructions: 'Ask about cough, fever and smoking.', observations: 'Cough continues, less at night. Has cut down to four bidis a day.',
      adherence: 'regular', response: 'Good progress. Collect a sputum cup from the PHC and bring the sample to the CHC lab on Monday.' },
    { id: 'home-6', patient: 'RC-1004', anm: ANM, due: 2, assigned: -1, status: 'due',
      instructions: 'Antenatal home visit: ask about fetal movements, swelling, headache and bleeding. Record blood pressure. Check iron tablets.' },
    { id: 'home-7', patient: 'RC-1001', anm: ANM, due: 1, assigned: -1, status: 'due',
      instructions: 'Fasting sugar before breakfast. Ask about low sugar symptoms such as sweating or shaking.' },
    { id: 'home-8', patient: 'RC-1007', anm: ANM, due: -1, assigned: -2, status: 'due', priority: 'priority',
      instructions: 'Check that iron tablets are taken after meals. Ask about dizziness and breathlessness.' },
    { id: 'home-9', patient: 'RC-1012', anm: ANM_SONPUR, due: -2, assigned: -5, status: 'submitted',
      instructions: 'Record blood pressure sitting and after standing.', observations: 'Felt dizzy when standing up from the cot.',
      systolic: 96, diastolic: 62, adherence: 'regular' },
    { id: 'home-10', patient: 'RC-1013', anm: ANM_SONPUR, due: 3, assigned: -1, status: 'due', instructions: 'Antenatal home visit. Record blood pressure.' },
    { id: 'home-11', patient: 'RC-1017', anm: ANM_MADHOPUR, due: -10, assigned: -12, status: 'completed', instructions: 'Fasting sugar reading.',
      observations: 'Walking daily after dinner. No complaints.', glucose: 128, glucoseType: 'Fasting', adherence: 'regular', response: 'Thank you. Continue as planned.' },
    { id: 'home-12', patient: 'RC-1019', anm: ANM_MADHOPUR, due: 1, assigned: -1, status: 'due', priority: 'priority',
      instructions: 'Antenatal home visit at 34 weeks. Record blood pressure. Ask about headache, swelling and blurred vision.' },
    { id: 'home-13', patient: 'RC-1011', anm: ANM, due: -14, assigned: -16, status: 'completed', instructions: 'Fasting sugar and medicine check.',
      observations: 'Forgets the evening tablet when working late in the field.', glucose: 176, glucoseType: 'Fasting', adherence: 'missed',
      response: 'Keep the evening tablet with the dinner plate as a reminder. Clinic review booked.' },
  ];
  for (const f of followups) {
    const visited = ['submitted', 'reviewed', 'completed'].includes(f.status);
    const reviewed = ['reviewed', 'completed'].includes(f.status);
    run(`INSERT INTO followup (id, patient_id, doctor_id, anm_id, due_day, instructions, status, assigned_at, priority, visit_window,
      visited_day, observations, glucose, glucose_type, systolic, diastolic, submitted_at, response, reviewed_at, completed_at, adherence)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'any-time', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    f.id, f.patient, DR, f.anm, day(f.due), f.instructions, f.status, at(f.assigned, '16:00'), f.priority ?? 'routine',
    visited ? day(f.due) : null, f.observations ?? null, f.glucose ?? null, f.glucoseType ?? null, f.systolic ?? null, f.diastolic ?? null,
    visited ? at(f.due, '08:40') : null, f.response ?? null, reviewed ? at(f.due + 1, '10:00') : null,
    f.status === 'completed' ? at(f.due + 1, '17:00') : null, f.adherence ?? null);
  }

  /* id, patient, prescriber, name, dose, frequency, instructions, started days ago, days */
  const medicines = [
    ['med-1', 'RC-1001', DR, 'Metformin', '500 mg', 'BD', 'After food', -60, 180],
    ['med-2', 'RC-1001', DR, 'Glimepiride', '1 mg', 'OD', 'Before breakfast', -28, 90],
    ['med-3', 'RC-1002', DR, 'Amlodipine', '5 mg', 'OD', 'Same time each day', -21, 90],
    ['med-4', 'RC-1005', DR, 'Metformin', '1 g', 'BD', 'After food', -30, 90],
    ['med-5', 'RC-1005', DR, 'Telmisartan', '40 mg', 'OD', 'Morning', -30, 90],
    ['med-6', 'RC-1006', DR, 'Telmisartan', '40 mg', 'OD', 'Morning', -18, 90],
    ['med-7', 'RC-1007', DR2, 'Iron and folic acid', '1 tablet', 'OD', 'After lunch', -10, 90],
    ['med-8', 'RC-1004', DR, 'Iron and folic acid', '1 tablet', 'OD', 'After lunch', -12, 120],
    ['med-9', 'RC-1004', DR, 'Calcium', '500 mg', 'BD', 'After food, not with the iron tablet', -12, 120],
    ['med-10', 'RC-1009', DR, 'Levothyroxine', '50 mcg', 'OD', 'Empty stomach, 30 minutes before breakfast', -40, 180],
    ['med-11', 'RC-1011', DR, 'Metformin', '500 mg', 'BD', 'After food', -35, 90],
    ['med-12', 'RC-1017', DR, 'Metformin', '500 mg', 'BD', 'After food', -60, 180],
    ['med-13', 'RC-1018', DR, 'Amlodipine', '5 mg', 'OD', 'Morning', -45, 180],
  ];
  for (const [id, patient, prescriber, name, dose, frequency, instructions, start, days] of medicines) {
    run(`INSERT INTO medication (id, patient_id, prescriber_id, name, dose, frequency, instructions, start_day, end_day, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, patient, prescriber, name, dose, frequency, instructions,
    day(start), day(start + days - 1), at(start, '10:30'));
  }
  const missed = new Set(['med-1|-3|night', 'med-2|-5|morning', 'med-1|-5|night']);
  for (let offset = -6; offset <= -1; offset += 1) {
    for (const [med, slot] of [['med-1', 'morning'], ['med-1', 'night'], ['med-2', 'morning']]) {
      if (!missed.has(`${med}|${offset}|${slot}`)) {
        run('INSERT INTO medication_dose VALUES (?, ?, ?, ?)', med, day(offset), slot, at(offset, slot === 'morning' ? '08:30' : '21:00'));
      }
    }
  }

  for (const [patient, actor, action, offset, time] of [
    ['RC-1001', DR, 'Prescribed medicine', -28, '10:02'],
    ['RC-1001', LAB, 'Published lab result', -22, '15:20'],
    ['RC-1001', DR, 'Viewed record', -14, '10:05'],
    ['RC-1001', DR, 'Added clinic note', -14, '10:12'],
    ['RC-1001', ANM, 'Recorded home visit', -7, '08:40'],
    ['RC-1001', ANM, 'Viewed record', -1, '16:05'],
  ]) {
    run('INSERT INTO access_log (patient_id, actor_id, action, at) VALUES (?, ?, ?, ?)', patient, actor, action, at(offset, time));
  }
}
