import { cloneElement, lazy, Suspense, useEffect, useId, useState } from 'react';
import { CalendarDays, ChevronRight, ClipboardList, FileText, FlaskConical, HeartPulse, House, LogOut, Pill, ShieldCheck, Stethoscope, UsersRound } from 'lucide-react';
import { Aurora } from './Glass3D';
import { currentPortal, portals } from './portals';
import { currentLocale, LanguagePicker, translate as t } from './i18n';
const TrendChart = lazy(() => import('./TrendChart'));

export const roles = {
  patient: { name: 'Patient', icon: HeartPulse, summary: 'Appointments, medicines, results and privacy', pages: [
    ['home', 'Home', House], ['booking', 'Appointments', CalendarDays], ['medicines', 'Medicines', Pill], ['records', 'Records', FileText], ['privacy', 'Privacy', ShieldCheck],
  ] },
  family: { name: 'Family', icon: UsersRound, summary: 'Book for a family member', pages: [
    ['home', 'Home', House], ['booking', 'Appointments', CalendarDays],
  ] },
  doctor: { name: 'Doctor', icon: Stethoscope, summary: 'OPD queue, results, patient history and home reviews', pages: [
    ['today', 'Today’s OPD', CalendarDays], ['results', 'Results', FlaskConical], ['reviews', 'Home reviews', ClipboardList], ['patients', 'Patients', UsersRound],
  ] },
  anm: { name: 'ANM', icon: House, summary: 'Home visits and assisted booking', pages: [
    ['visits', 'Home visits', House], ['booking', 'Appointments', CalendarDays], ['patients', 'Patients', UsersRound],
  ] },
  lab: { name: 'Lab', icon: FlaskConical, summary: 'Samples, test orders and published results', pages: [
    ['worklist', 'Worklist', ClipboardList], ['published', 'Published', FileText],
  ] },
};

/* Small counts shown beside navigation items so urgent work is visible from any page. */
export function navCounts(role, state) {
  if (!state) return {};
  if (role === 'doctor') return {
    results: state.inbox?.length ?? 0,
    reviews: state.followups.filter((item) => item.status === 'submitted').length,
  };
  if (role === 'anm') return { visits: state.followups.filter((item) => item.status === 'due' && item.due_day <= state.day).length };
  if (role === 'lab') return { worklist: state.labs.filter((item) => !item.published_at).length };
  return {};
}

export async function api(path, method = 'GET', body) {
  const config = { method, credentials: 'same-origin', headers: { 'X-GaonPulse-Portal': currentPortal() } };
  if (body !== undefined) {
    config.headers['Content-Type'] = 'application/json';
    config.body = JSON.stringify(body);
  }
  const response = await fetch('/api' + path, config);
  if (response.status === 204) return null;
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(t(result.error || 'The request could not be completed.')), { status: response.status, text: result.text });
  return result;
}

const calendars = new Map();
function calendar() {
  const locale = currentLocale();
  if (!calendars.has(locale)) calendars.set(locale, new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }));
  return calendars.get(locale);
}
const clinicCalendar = new Intl.DateTimeFormat('en-CA', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Kolkata' });
export const displayDate = (value) => value ? calendar().format(new Date(value.length === 10 ? value + 'T00:00:00+05:30' : value)) : '—';
export const clinicDay = (value) => clinicCalendar.format(new Date(value));
export const initials = (name) => name.split(' ').filter(Boolean).slice(0, 2).map((word) => word[0]).join('');
export const bookingLabels = { anm: 'Booked by ANM', patient: 'Self-booked', family: 'Booked by family', doctor: 'Booked by clinic' };
export const visitWindow = (visit) => t(({ morning: 'Morning', afternoon: 'Afternoon' })[visit.visit_window] ?? t('Any time'));
const statusLabels = {
  booked: 'Booked', 'checked-in': t('Checked in'), 'in-progress': t('In consultation'), completed: 'Completed',
  cancelled: 'Cancelled', 'no-show': t('Did not attend'), due: 'Due', overdue: 'Overdue', scheduled: 'Scheduled', submitted: 'Awaiting review',
  reviewed: 'Clinician replied', pending: 'Pending', published: 'Published', 'awaiting-sample': t('Awaiting sample'),
  'in-testing': t('In testing'), active: 'Active', stopped: 'Stopped', ended: 'Course ended',
};
export const activeBooking = (row) => ['booked', 'checked-in', 'in-progress'].includes(row.status);

export function useRemote(loader, dependencies) {
  const [state, setState] = useState({ value: null, error: '', loading: true });
  useEffect(() => {
    let active = true;
    let timer;
    let loadId = 0;
    async function load(initial) {
      const id = ++loadId;
      if (initial) setState({ value: null, error: '', loading: true });
      try {
        const value = await loader();
        if (active && id === loadId) setState({ value, error: '', loading: false });
      } catch (error) {
        if (active && id === loadId) setState((previous) => ({ ...previous, error: error.message, loading: false }));
      }
    }
    load(true);
    if (dependencies.includes('poll')) timer = setInterval(() => load(false), 20_000);
    return () => { active = false; clearInterval(timer); };
  }, dependencies);
  return state;
}

function Brand({ app, onClick }) {
  const Icon = app.icon;
  return <a className="brand" href={app.href} onClick={onClick}><span className="brand-mark"><Icon size={22} aria-hidden /></span><span>{app.name}</span></a>;
}

export function Panel({ id, title, description, action, children, className = '' }) {
  return <section id={id} className={`panel ${className}`}>
    {title && <div className="panel-heading">
      <div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}
    </div>}
    {children}
  </section>;
}

export function showMobileDetail(id) {
  if (!window.matchMedia('(max-width: 620px)').matches) return;
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
}

export function PageHeading({ title, description, action }) {
  return <div className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>;
}

export const Badge = ({ value }) => <span className={`badge badge-${value}`}>{t(statusLabels[value] || value)}</span>;
export const Priority = ({ visit }) => visit.priority === 'priority' ? <span className="badge badge-due">{t('Priority')}</span> : null;

const flagLabels = { normal: 'In range', borderline: 'Borderline', abnormal: 'Out of range', critical: 'Critical' };
const patientFlagLabels = { normal: 'In range', borderline: 'Slightly outside range', abnormal: 'Outside range', critical: 'Needs attention' };
export const flagRank = { critical: 0, abnormal: 1, borderline: 2, normal: 3 };
export function Flag({ level, patient = false }) {
  if (!level) return null;
  return <span className={`flag flag-${level}`}><i aria-hidden />{t((patient ? patientFlagLabels : flagLabels)[level])}</span>;
}

export function Stats({ items }) {
  return <div className="stats" role="list">{items.map(({ label, value, tone = '', icon: Icon }) => <div key={label} role="listitem" className={`stat ${tone}`}>
    {Icon && <span className="stat-icon"><Icon size={18} aria-hidden /></span>}
    <strong>{value}</strong><span>{label}</span>
  </div>)}</div>;
}
export const Hint = ({ children }) => <p className="muted">{children}</p>;
export const ErrorMessage = ({ children }) => children ? <p className="error" role="alert">{children}</p> : null;
export const Empty = ({ children }) => <p className="empty">{children}</p>;

export function Field({ label, children }) {
  const id = useId();
  return <label className="field"><span id={id}>{label}</span>{cloneElement(children, { 'aria-labelledby': id })}</label>;
}

export function SelectField({ label, children, ...props }) {
  return <Field label={label}><select {...props}>{children}</select></Field>;
}

export function ActionForm({ action, label, children, className = '', disabled = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy || disabled) return;
    const form = event.currentTarget;
    setBusy(true);
    setError('');
    try {
      await action(Object.fromEntries(new FormData(form)), form);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={submit} className={`form ${className}`}>
    {children}
    <ErrorMessage>{error}</ErrorMessage>
    <div><button className="button primary" disabled={busy || disabled}>{busy ? t('Saving…') : label}</button></div>
  </form>;
}

export function DataRow({ title, detail, icon: Icon, right, selected, onClick }) {
  const children = <>{Icon && <span className="small-icon"><Icon size={17} aria-hidden /></span>}
    <span className="row-text"><strong>{title}</strong>{detail && <span>{detail}</span>}</span>
    {right}{onClick && <ChevronRight className="row-chevron" size={17} aria-hidden />}</>;
  return onClick
    ? <button type="button" className={`data-row ${selected ? 'selected' : ''}`} onClick={onClick}>{children}</button>
    : <div className="data-row">{children}</div>;
}

export function BookingForm({ patient, facilities, day, assisted, onBooked }) {
  const [facilityId, setFacility] = useState(patient.clinic_id);
  const [chosenDay, setDay] = useState(day);
  const [entry, setEntry] = useState('appointment');
  const [revision, revise] = useState(0);
  const walkIn = entry === 'walk-in';
  const options = useRemote(() => {
    if (walkIn || !chosenDay) return Promise.resolve({ slots: [] });
    const search = new URLSearchParams({ patientId: patient.id, facilityId, day: chosenDay });
    return api('/slots?' + search);
  }, [patient.id, facilityId, chosenDay, entry, revision]);
  return <ActionForm label={walkIn ? t('Add to today’s queue') : t('Book appointment')} disabled={!walkIn && !options.value?.slots.length} action={async (body, form) => {
    try {
      await api('/appointments', 'POST', { ...body, walkIn, patientId: patient.id, day: chosenDay, facilityId });
    } catch (error) {
      if (error.status === 409) revise((value) => value + 1);
      throw error;
    }
    form.elements.reason.value = '';
    revise((value) => value + 1);
    await onBooked(walkIn ? t('Patient checked in.') : t('Appointment booked.'));
  }}>
    {assisted && <SelectField label={t('Visit type')} value={entry} onChange={(event) => setEntry(event.target.value)}>
      <option value="appointment">{t('Book an in-person appointment')}</option><option value="walk-in">{t('Check in a walk-in today')}</option>
    </SelectField>}
    <div className="form-grid">
      <SelectField label={t('Clinic')} value={facilityId} required onChange={(event) => setFacility(event.target.value)}>
        {facilities.map((facility) => <option key={facility.id} value={facility.id}>{facility.name}</option>)}
      </SelectField>
      {!walkIn && <Field label={t('Date')}><input type="date" value={chosenDay} min={day} required onChange={(event) => setDay(event.target.value)} /></Field>}
    </div>
    {!walkIn && <SelectField label={t('Available time')} name="time" key={facilityId + chosenDay + revision} defaultValue="" required>
      <option value="" disabled>{options.loading ? t('Finding available times…') : options.value?.slots.length ? t('Select a time') : t('Choose another date')}</option>
      {options.value?.slots.map((slot) => <option key={slot}>{slot}</option>)}
    </SelectField>}
    <ErrorMessage>{options.error}</ErrorMessage>
    <Field label={t('Reason for the visit')}><input name="reason" required maxLength={150} placeholder={t('e.g. Routine follow-up')} /></Field>
  </ActionForm>;
}

export function Appointments({ items, onChange, day, staff = false }) {
  if (!items.length) return <Empty>{t('No appointments to show.')}</Empty>;
  return <div className="row-list">{items.map((item) => <div key={item.id} className="data-row appointment-row">
    <span className="small-icon"><CalendarDays size={17} aria-hidden /></span>
    <div className="row-text">
      <strong>{staff ? item.patient_name + ' · ' + item.facility : item.facility}</strong>
      <span>{displayDate(item.day)} · {item.walk_in ? t('Walk-in') : item.time} · {t(bookingLabels[item.booking_role])}</span>
      {item.queue_position != null && <span>Queue position {item.queue_position}</span>}
    </div>
    <Badge value={item.status} />
    {onChange && item.status === 'booked' && item.day >= day && <div className="inline-actions">
      {staff && item.day === day && <button className="button small" onClick={() => onChange(item.id, 'checked-in')}>{t('Check in')}</button>}
      <button className="button quiet small" onClick={() => onChange(item.id, 'cancelled')}>{t('Cancel')}</button>
    </div>}
  </div>)}</div>;
}

export function Results({ results, patient = false }) {
  if (!results.length) return <Empty>{t('No published results yet.')}</Empty>;
  const groups = new Map();
  for (const result of results) {
    const label = result.test + ' · ' + result.result_unit;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(result);
  }
  return <div className="stack">{[...groups].map(([label, group]) => {
    const sorted = [...group].sort((a, b) => a.result_day.localeCompare(b.result_day));
    const latest = sorted.at(-1);
    const data = sorted.map((result) => ({ day: displayDate(result.result_day), value: result.result_value }));
    return <div className={`result-group tone-${latest.flag ?? 'none'}`} key={label}>
      <div className="result-top">
        <div><h3>{t(latest.test)}</h3>{latest.range && <p className="range">{t('Usual range: {range}', { range: latest.range })}</p>}</div>
        <div className="result-value"><strong>{latest.result_value} <small>{latest.result_unit}</small></strong><Flag level={latest.flag} patient={patient} /></div>
      </div>
      {data.length > 1 && <Suspense fallback={<p className="muted">{t('Loading trend…')}</p>}>
        <TrendChart data={data} label={label} unit={latest.result_unit} test={latest.test} />
      </Suspense>}
      {sorted.slice().reverse().map((result) => <details className="record" id={`lab-${result.id}`} key={result.id}>
        <summary><span>{displayDate(result.result_day)} · {result.result_value} {result.result_unit}</span><Flag level={result.flag} patient={patient} /></summary>
        <p>{result.facility}{result.sample_id && ' · Sample ' + result.sample_id}{result.result_note && ' · ' + result.result_note}</p>
      </details>)}
    </div>;
  })}</div>;
}

export function Shell({ portal, user, page, go, logout, counts = {}, children }) {
  const role = roles[user.role];
  const app = portals[portal];
  const RoleIcon = role.icon;
  const returnHome = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(role.pages[0][0]);
  };
  return <div className={`workspace portal-${portal}`}>
    <Aurora />
    <a className="skip-link" href="#main">{t('Skip to main content')}</a>
    <aside className="sidebar">
      <Brand app={app} onClick={returnHome} />
      <div className="profile"><span className="avatar">{initials(user.name)}</span><div><strong>{user.name}</strong><span>{user.facility || t('{role} workspace', { role: t(role.name) })}</span></div></div>
      <nav className="side-nav" aria-label={t('{role} navigation', { role: t(role.name) })}>
        {role.pages.map(([id, label, Icon]) => <button key={id} type="button" aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}>
          <Icon size={18} aria-hidden /><span>{t(label)}</span>
          {counts[id] > 0 && <b className="nav-count" aria-label={t('{n} need attention', { n: counts[id] })}>{counts[id]}</b>}
        </button>)}
      </nav>
      <LanguagePicker className="switch-desktop-lang" />
      <button className="button quiet switch-desktop" onClick={logout}><LogOut size={17} aria-hidden /> {t('Sign out')}</button>
    </aside>
    <div className="main-area">
      <header className="topbar">
        <Brand app={app} onClick={returnHome} />
        <div className="breadcrumb"><RoleIcon size={16} aria-hidden /> {t(role.name)} <span> / </span><strong>{t(role.pages.find(([id]) => id === page)?.[1] ?? '')}</strong></div>
        <div className="top-actions"><LanguagePicker className="switch-mobile-lang" /><button type="button" className="button quiet switch-mobile" onClick={logout} aria-label={t('Sign out')}><LogOut size={18} aria-hidden /></button></div>
      </header>
      <main id="main" className="content">{children}</main>
    </div>
  </div>;
}
