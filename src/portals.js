import { FlaskConical, HeartPulse, MapPinHouse, Stethoscope } from 'lucide-react';

export const portals = {
  patient: {
    name: 'GaonPulse Care', audience: 'Patient and family', href: '/', icon: HeartPulse,
    identifier: 'Patient or family account ID',
    description: 'Book a clinic visit, check your results, and keep track of follow-ups.',
    resetHelp: 'Ask your ANM or clinic to help reset your password.',
  },
  anm: {
    name: 'GaonPulse Field', audience: 'ANM', href: '/anm', icon: MapPinHouse,
    identifier: 'ANM account ID',
    description: 'Book visits for patients and send home-visit observations to the doctor.',
    resetHelp: 'Contact your facility administrator to reset your password.',
  },
  doctor: {
    name: 'GaonPulse Clinic', audience: 'Doctor', href: '/doctor', icon: Stethoscope,
    identifier: 'Doctor account ID',
    description: 'Manage your OPD queue, review records, and respond to ANM home visits.',
    resetHelp: 'Contact your facility administrator to reset your password.',
  },
  lab: {
    name: 'GaonPulse Lab', audience: 'Lab staff', href: '/lab', icon: FlaskConical,
    identifier: 'Lab account ID',
    description: 'Open test orders and publish results directly to the patient record.',
    resetHelp: 'Contact your facility administrator to reset your password.',
  },
};

export const portalForRole = (role) => role === 'family' ? 'patient' : role;

export function currentPortal() {
  const segment = window.location.pathname.split('/')[1];
  return Object.hasOwn(portals, segment) ? segment : 'patient';
}
