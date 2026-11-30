import { FlaskConical, HeartPulse, MapPinHouse, Stethoscope } from 'lucide-react';

export const portals = {
  patient: {
    name: 'CareBrief Patient', audience: 'Patient and family', href: '/', icon: HeartPulse,
    identifier: 'Patient or family account ID',
    description: 'Book clinic visits, keep up with your medicines and results, and see who opened your record.',
    resetHelp: 'Ask your ANM or clinic to help reset your password.',
  },
  anm: {
    name: 'CareBrief Field', audience: 'ANM', href: '/anm', icon: MapPinHouse,
    identifier: 'ANM account ID',
    description: 'Plan the day’s home visits, catch danger signs early, and book clinic visits for your village.',
    resetHelp: 'Contact your facility administrator to reset your password.',
  },
  doctor: {
    name: 'CareBrief Clinic', audience: 'Doctor', href: '/doctor', icon: Stethoscope,
    identifier: 'Doctor account ID',
    description: 'Run the OPD queue, see urgent results first, prescribe, and reply to ANM home visits.',
    resetHelp: 'Contact your facility administrator to reset your password.',
  },
  lab: {
    name: 'CareBrief Lab', audience: 'Lab staff', href: '/lab', icon: FlaskConical,
    identifier: 'Lab account ID',
    description: 'Track samples, flag critical values, and publish results straight to the patient record.',
    resetHelp: 'Contact your facility administrator to reset your password.',
  },
};

export const portalForRole = (role) => role === 'family' ? 'patient' : role;

export function currentPortal() {
  const segment = window.location.pathname.split('/')[1];
  return Object.hasOwn(portals, segment) ? segment : 'patient';
}
