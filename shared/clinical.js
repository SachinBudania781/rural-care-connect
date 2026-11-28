/*
 * Screening flags for lab results and home readings.
 * Thresholds follow common adult references: ADA for glucose and HbA1c, WHO for anaemia
 * (non-pregnant adult women), ACC/AHA for blood pressure and NCEP for cholesterol.
 * Flags help staff notice values that need attention. They are not diagnoses.
 */

export const levels = ['normal', 'borderline', 'abnormal', 'critical'];
const rank = (level) => levels.indexOf(level);
export const worst = (...items) => items.filter(Boolean).reduce((a, b) => (rank(b) > rank(a) ? b : a), 'normal');

export const tests = {
  'HbA1c': { unit: '%', range: 'Below 5.7 %', max: 25 },
  'Fasting glucose': { unit: 'mg/dL', range: '70 to 99 mg/dL', max: 2000 },
  'Random glucose': { unit: 'mg/dL', range: '70 to 139 mg/dL', max: 2000 },
  'Post-meal glucose': { unit: 'mg/dL', range: '70 to 139 mg/dL', max: 2000 },
  'Hemoglobin': { unit: 'g/dL', range: '12 g/dL or above', max: 30 },
  'Serum creatinine': { unit: 'mg/dL', range: '0.5 to 1.2 mg/dL', max: 40 },
  'Total cholesterol': { unit: 'mg/dL', range: 'Below 200 mg/dL', max: 1500 },
  'TSH': { unit: 'mIU/L', range: '0.4 to 4.5 mIU/L', max: 500 },
};

function glucose(value, normalTop, borderlineTop) {
  if (value < 54 || value >= 400) return 'critical';
  if (value < 70 || value >= borderlineTop) return 'abnormal';
  if (value >= normalTop) return 'borderline';
  return 'normal';
}

export function labLevel(test, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  switch (test) {
    case 'HbA1c': return value >= 10 ? 'critical' : value >= 6.5 ? 'abnormal' : value >= 5.7 ? 'borderline' : 'normal';
    case 'Fasting glucose': return glucose(value, 100, 126);
    case 'Random glucose':
    case 'Post-meal glucose': return glucose(value, 140, 200);
    case 'Hemoglobin': return value < 8 ? 'critical' : value < 11 ? 'abnormal' : value < 12 ? 'borderline' : 'normal';
    case 'Serum creatinine': return value >= 4 ? 'critical' : value > 1.2 || value < 0.5 ? 'abnormal' : 'normal';
    case 'Total cholesterol': return value >= 240 ? 'abnormal' : value >= 200 ? 'borderline' : 'normal';
    case 'TSH': return value > 10 || value < 0.1 ? 'abnormal' : value > 4.5 || value < 0.4 ? 'borderline' : 'normal';
    default: return null;
  }
}

export function bloodPressureLevel(systolic, diastolic) {
  if (systolic == null || diastolic == null) return null;
  if (systolic >= 180 || diastolic >= 120) return 'critical';
  if (systolic >= 140 || diastolic >= 90 || systolic < 90) return 'abnormal';
  if (systolic >= 130 || diastolic >= 80) return 'borderline';
  return 'normal';
}

export function homeGlucoseLevel(value, type) {
  if (value == null) return null;
  return type === 'Fasting' ? glucose(value, 100, 126) : glucose(value, 140, 200);
}

/* Danger signs a health worker should act on during a home visit. */
export function homeVisitFlags({ glucose: sugar, glucoseType, systolic, diastolic }) {
  const signs = [];
  const bp = bloodPressureLevel(systolic, diastolic);
  const sugarLevel = homeGlucoseLevel(sugar, glucoseType);
  if (bp === 'critical') signs.push('Blood pressure in the crisis range (180/120 or higher)');
  else if (bp === 'abnormal' && systolic < 90) signs.push('Low blood pressure (systolic below 90)');
  else if (bp === 'abnormal') signs.push('High blood pressure (140/90 or higher)');
  if (sugar != null && sugar < 70) signs.push('Low blood sugar (below 70 mg/dL)');
  else if (sugarLevel === 'critical') signs.push('Very high blood sugar (400 mg/dL or higher)');
  else if (sugarLevel === 'abnormal') signs.push('High blood sugar for this reading type');
  return { level: worst(bp, sugarLevel), signs };
}

export const doseSlots = { OD: ['morning'], BD: ['morning', 'night'], TDS: ['morning', 'afternoon', 'night'], HS: ['night'] };
export const frequencyLabels = { OD: 'Once a day', BD: 'Twice a day', TDS: 'Three times a day', HS: 'At bedtime' };
