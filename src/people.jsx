import { useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import {
  AlertTriangle, AudioLines, CalendarDays, Square, Volume2, CheckCircle2, ClipboardList, Clock3, FileText, FlaskConical, HeartPulse, House,
  MapPinned, Pill, Search, ShieldCheck, Stethoscope, Sun, Sunrise, Moon, UserRound, UsersRound,
} from 'lucide-react';
import {
  ActionForm, activeBooking, api, Appointments, Badge, BookingForm, clinicDay, DataRow, displayDate,
  Empty, ErrorMessage, Field, Flag, Hint, initials, PageHeading, Panel, Priority, Results, SelectField, showMobileDetail, Stats, useRemote, visitWindow,
} from './shared';
import { useTilt } from './Glass3D';
import { currentLocale, translate as t, useLanguage } from './i18n';

import { doseSlots, frequencyLabels, homeVisitFlags } from '../shared/clinical.js';

export const displayTime = (value) => value ? new Intl.DateTimeFormat(currentLocale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(value)) : '—';
const shift = (day, offset) => new Date(Date.parse(day + 'T00:00:00Z') + offset * 86_400_000).toISOString().slice(0, 10);
const slotInfo = { morning: ['Morning', Sunrise], afternoon: ['Afternoon', Sun], night: ['Night', Moon] };
const adherenceLabels = { regular: 'Taking medicines regularly', missed: 'Missed some doses', stopped: 'Stopped taking medicines' };
const sexLabels = { F: 'Female', M: 'Male', O: 'Other' };

export function medicineActive(med, day) {
  const stoppedDay = med.stopped_at ? clinicDay(med.stopped_at) : null;
  return day >= med.start_day && day <= med.end_day && (!stoppedDay || day < stoppedDay);
}

/* Share of expected doses marked as taken over the last `days` days, excluding today. */
export function adherence(medications, doses, today, days = 7) {
  const taken = new Set(doses.map((d) => `${d.medication_id}|${d.day}|${d.slot}`));
  let expected = 0;
  let done = 0;
  for (let offset = 1; offset <= days; offset += 1) {
    const day = shift(today, -offset);
    for (const med of medications) {
      if (!medicineActive(med, day)) continue;
      for (const slot of doseSlots[med.frequency]) {
        expected += 1;
        if (taken.has(`${med.id}|${day}|${slot}`)) done += 1;
      }
    }
  }
  return expected ? Math.round((done / expected) * 100) : null;
}

export function VisitNotes({ visits }) {
  if (!visits.length) return <Empty>{t('No clinic notes yet.')}</Empty>;
  return <div className="stack compact">{visits.map((visit) => <details key={visit.id} id={'visit-' + visit.id} className="record">
    <summary>{displayDate(visit.recorded_at)} · Clinic note</summary>
    <dl className="record-fields">
      <div><dt>{t('Symptoms and observations')}</dt><dd>{visit.symptoms}</dd></div>
      {visit.assessment && <div><dt>{t('Assessment')}</dt><dd>{visit.assessment}</dd></div>}
      <div><dt>{t('Next steps')}</dt><dd>{visit.plan}</dd></div>
    </dl>
  </details>)}</div>;
}

function SetupCode({ endpoint, title, description, revoke = false }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  async function change(method) {
    setBusy(true);
    setError('');
    setCopied(false);
    setNotice('');
    try {
      const result = await api(endpoint, method);
      setCode(result?.code ?? '');
      if (method === 'DELETE') setNotice(t('The invitation code can no longer be used.'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setError(t('Select and copy the code shown below.'));
    }
  }
  return <div className="setup-code">
    <p className="muted">{description}</p>
    <ErrorMessage>{error}</ErrorMessage>
    {notice && <p className="muted" role="status">{notice}</p>}
    {code && <div className="code-strip"><output aria-label={t('Setup code')}>{code}</output><button type="button" className="button small" onClick={copy}>
      {copied ? t('Copied') : t('Copy code')}
    </button></div>}
    <div className="inline-actions">
      <button type="button" className="button quiet" onClick={() => change('POST')} disabled={busy}>{code ? t('Replace code') : title}</button>
      {revoke && <button type="button" className="button quiet" onClick={() => change('DELETE')} disabled={busy}>{t('Cancel outstanding invitation')}</button>}
    </div>
  </div>;
}

function HealthCard({ patient }) {
  const tilt = useTilt(12);
  const qr = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData('CAREBRIEF:' + patient.id);
    code.make();
    const size = code.getModuleCount();
    let path = '';
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) if (code.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
    }
    return { size, path };
  }, [patient.id]);
  return <div className="health-card-wrap" ref={tilt}>
    <article className="health-card" aria-label={t('Health card for {name}', { name: patient.name })}>
      <div className="health-card-top"><span className="health-card-mark"><HeartPulse size={16} aria-hidden /></span>{t('CareBrief health card')}</div>
      <div className="health-card-body">
        <div className="health-card-who">
          <strong>{patient.name}</strong>
          <span className="health-card-id">{patient.id}</span>
          <dl>
            <div><dt>{t('Age')}</dt><dd>{patient.age}{patient.sex ? ', ' + t(sexLabels[patient.sex]) : ''}</dd></div>
            <div><dt>{t('Village')}</dt><dd>{patient.village}</dd></div>
            <div><dt>{t('Clinic')}</dt><dd>{patient.clinic}</dd></div>
            {patient.condition && <div><dt>{t('Care for')}</dt><dd>{patient.condition}</dd></div>}
          </dl>
        </div>
        <svg className="health-card-qr" viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} role="img" aria-label={t('QR code for patient ID {id}', { id: patient.id })}>
          <rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} rx="2" fill="#fff" />
          <path d={qr.path} fill="#101626" />
        </svg>
      </div>
      <p className="health-card-foot">{t('Show this card at the clinic desk so staff can find your record quickly.')}</p>
    </article>
  </div>;
}

const voiceTopics = { medicines: ['Medicines', Pill], results: ['Results', FileText], appointment: ['Next visit', CalendarDays] };

/* Spoken summaries from Amazon Polly. Hindi by default; English voice when the app is in English. */
function VoiceBar({ patientId, topics = ['medicines', 'results', 'appointment'] }) {
  const { lang } = useLanguage();
  const [voice, setVoice] = useState('hi');
  const [state, setState] = useState({ topic: null, status: 'idle', text: '', error: '' });
  const audio = useRef(null);
  function stop() {
    if (audio.current) {
      audio.current.pause();
      URL.revokeObjectURL(audio.current.src);
      audio.current = null;
    }
    setState((previous) => ({ ...previous, status: 'idle' }));
  }
  useEffect(() => stop, []);
  async function play(topic) {
    stop();
    setState({ topic, status: 'loading', text: '', error: '' });
    let result;
    try {
      result = await api(`/patients/${patientId}/speech?topic=${topic}&lang=${voice}`);
    } catch (error) {
      setState({ topic, status: 'idle', text: error.text ?? '', error: error.message });
      return;
    }
    try {
      const bytes = Uint8Array.from(atob(result.audio), (c) => c.charCodeAt(0));
      const player = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' })));
      audio.current = player;
      player.onended = () => stop();
      setState({ topic, status: 'playing', text: result.text, error: '' });
      await player.play();
    } catch {
      stop();
      setState({ topic, status: 'idle', text: result.text, error: t('Audio could not play on this device. You can read the text below.') });
    }
  }
  return <section className="voice-bar" aria-label={t('Listen')}>
    <div className="voice-head">
      <span className="voice-icon"><AudioLines size={20} aria-hidden /></span>
      <div><strong>{voice === 'hi' ? t('Listen in Hindi') : t('Listen in English')}</strong><span>{t('Hear your health information read aloud.')}</span></div>
      {lang === 'en' && <div className="segmented" role="group" aria-label={t('Voice language')}>
        <button type="button" aria-pressed={voice === 'hi'} onClick={() => setVoice('hi')} lang="hi">हिन्दी</button>
        <button type="button" aria-pressed={voice === 'en'} onClick={() => setVoice('en')}>English</button>
      </div>}
    </div>
    <div className="voice-actions">{topics.map((topic) => {
      const [label, Icon] = voiceTopics[topic];
      const active = state.topic === topic && state.status !== 'idle';
      return <button key={topic} type="button" className={`voice-chip ${active ? 'active' : ''}`} disabled={state.status === 'loading'}
        aria-label={t('Listen') + ': ' + t(label)}
        onClick={() => (active && state.status === 'playing' ? stop() : play(topic))}>
        {active && state.status === 'playing' ? <Square size={15} aria-hidden /> : active ? <span className="spinner" aria-hidden /> : <Volume2 size={16} aria-hidden />}
        <Icon size={15} aria-hidden />{t(label)}
      </button>;
    })}</div>
    <ErrorMessage>{state.error}</ErrorMessage>
    {state.text && <details className="voice-text"><summary>{t('Show what is said')}</summary><p lang={voice}>{state.text}</p></details>}
  </section>;
}

function DoseButton({ med, day, slot, taken, onToggle }) {
  return <button type="button" className={`dose ${taken ? 'taken' : ''}`} aria-pressed={taken} onClick={() => onToggle(med, day, slot, !taken)}>
    <span className="dose-check">{taken ? <CheckCircle2 size={20} aria-hidden /> : <span className="dose-ring" aria-hidden />}</span>
    <span className="dose-text"><strong>{med.name} {med.dose}</strong><span>{med.instructions || t(frequencyLabels[med.frequency])}</span></span>
  </button>;
}

function MedicineSchedule({ medications, doses, day, onToggle, compact = false }) {
  const taken = new Set(doses.map((d) => `${d.medication_id}|${d.day}|${d.slot}`));
  const active = medications.filter((med) => medicineActive(med, day));
  if (!active.length) return <Empty>{t('No medicines are scheduled for this day.')}</Empty>;
  return <div className={`schedule ${compact ? 'compact' : ''}`}>{['morning', 'afternoon', 'night'].map((slot) => {
    const due = active.filter((med) => doseSlots[med.frequency].includes(slot));
    if (!due.length) return null;
    const [slotLabel, Icon] = slotInfo[slot];
    const label = t(slotLabel);
    return <section key={slot} className="schedule-slot">
      <h3><Icon size={17} aria-hidden />{label}<span>{t('{a} of {b} taken', { a: due.filter((med) => taken.has(`${med.id}|${day}|${slot}`)).length, b: due.length })}</span></h3>
      <div className="dose-list">{due.map((med) => <DoseButton key={med.id} med={med} day={day} slot={slot}
        taken={taken.has(`${med.id}|${day}|${slot}`)} onToggle={onToggle} />)}</div>
    </section>;
  })}</div>;
}

function AccessLog({ items }) {
  const icons = { doctor: Stethoscope, anm: House, lab: FlaskConical };
  if (!items.length) return <Empty>{t('No one from the care team has opened your record yet.')}</Empty>;
  return <ol className="timeline">{items.map((item) => {
    const Icon = icons[item.role] ?? UserRound;
    return <li key={item.id}>
      <span className="timeline-icon"><Icon size={16} aria-hidden /></span>
      <div><strong>{item.name}</strong><span>{item.action}{item.facility ? ' · ' + item.facility : ''}</span></div>
      <time dateTime={item.at}>{displayTime(item.at)}</time>
    </li>;
  })}</ol>;
}

export function PatientWorkspace({ state, page, go, commit, version }) {
  const { user, patients, appointments, followups, day, facilities } = state;
  const [patientId, selectPatient] = useState('');
  const [doseDay, setDoseDay] = useState(day);
  const patient = patients.find((item) => item.id === patientId) ?? patients[0];
  const details = useRemote(() => patient && user.role === 'patient'
    ? api('/patients/' + patient.id) : Promise.resolve(null), [patient?.id, user.role, version, 'poll']);
  const change = (id, next) => commit(() => api('/appointments/' + id, 'PATCH', { status: next }), t('Appointment updated.'));
  const toggleDose = (med, doseDayValue, slot, taken) => commit(() => api('/medications/' + med.id + '/doses', 'POST', { day: doseDayValue, slot, taken }),
    taken ? t('{name} marked as taken.', { name: med.name }) : t('{name} marked as not taken.', { name: med.name }));
  if (!patient) return <><PageHeading title={t('Appointments')} /><Panel><Empty>{user.role === 'family'
    ? t('Ask the patient to grant your account booking access.') : t('Ask your clinic to link your patient record.')}</Empty></Panel></>;
  const record = details.value;
  const medications = record?.medications ?? [];
  const doses = record?.doses ?? [];
  const patientAppointments = appointments.filter((item) => item.patient_id === patient.id).sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time));
  const isUpcoming = (item) => item.day >= day && activeBooking(item);
  const upcoming = patientAppointments.filter(isUpcoming);
  const older = patientAppointments.filter((item) => !isUpcoming(item)).reverse();
  const next = upcoming[0];
  const homeDue = followups.filter((item) => item.patient_id === patient.id && item.status === 'due')
    .sort((a, b) => Number(b.due_day >= day) - Number(a.due_day >= day) || a.due_day.localeCompare(b.due_day))[0];
  const patientPicker = user.role === 'family' && patients.length > 1 && <Panel>
    <SelectField label={t('Booking for')} value={patient.id} onChange={(event) => selectPatient(event.target.value)}>
      {patients.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.village}</option>)}
    </SelectField>
  </Panel>;

  if (page === 'booking') return <div className="stack">
    <PageHeading title={t('Appointments')} description={user.role === 'family' ? t('Booking for ') + patient.name : t('Book an in-person visit at your clinic.')} />
    {patientPicker}
    <div className="two-col">
      <Panel title={t('Book an appointment')}><BookingForm key={patient.id} patient={patient} facilities={facilities.filter((item) => item.block === patient.block)}
        day={day} onBooked={(message) => commit(null, message)} /></Panel>
      <div className="stack">
        <Panel title={t('Upcoming appointments')}><Appointments items={upcoming} day={day} onChange={change} /></Panel>
        {older.length > 0 && <Panel title={t('Recent appointments')}><Appointments items={older} day={day} /></Panel>}
      </div>
    </div>
  </div>;

  if (page === 'medicines') {
    const score = adherence(medications, doses, day);
    const ended = medications.filter((med) => !medicineActive(med, day));
    return <div className="stack">
      <PageHeading title={t('Medicines')} description={t('Tick each dose when you take it. Your doctor sees how the course is going.')} />
      <VoiceBar patientId={patient.id} topics={['medicines']} />
      <ErrorMessage>{details.error}</ErrorMessage>
      {details.loading ? <Hint>{t('Loading medicines…')}</Hint> : <div className="two-col">
        <Panel title={t('Dose checklist')} action={<div className="segmented" role="group" aria-label={t('Choose a day')}>
          {[0, -1, -2].map((offset) => {
            const value = shift(day, offset);
            return <button key={value} type="button" aria-pressed={doseDay === value} onClick={() => setDoseDay(value)}>
              {offset === 0 ? t('Today') : offset === -1 ? t('Yesterday') : displayDate(value).replace(/ \d{4}$/, '')}
            </button>;
          })}
        </div>}>
          <MedicineSchedule medications={medications} doses={doses} day={doseDay} onToggle={toggleDose} />
        </Panel>
        <div className="stack">
          {score != null && <Panel className="glow-panel">
            <div className="meter" style={{ '--value': score }}>
              <div className="meter-ring" role="img" aria-label={t('{n} percent of doses taken in the last 7 days', { n: score })}><strong>{score}%</strong></div>
              <div><h2>{t('Last 7 days')}</h2><p className="muted">{score >= 90 ? t('Great work. Keep the same routine.') : score >= 70
                ? t('A few doses were missed. Keeping tablets beside your meal plate can help.')
                : t('Many doses were missed. Talk to your ANM or doctor if the medicines are hard to take.')}</p></div>
            </div>
          </Panel>}
          <Panel title={t('Your medicines')}>
            {medications.filter((med) => medicineActive(med, day)).length ? <div className="row-list">
              {medications.filter((med) => medicineActive(med, day)).map((med) => <DataRow key={med.id} icon={Pill} title={med.name + ' ' + med.dose}
                detail={t(frequencyLabels[med.frequency]) + (med.instructions ? ' · ' + med.instructions : '') + ' · ' + t('until {date}', { date: displayDate(med.end_day) })}
                right={<span className="muted small-text">{med.prescriber_name}</span>} />)}
            </div> : <Empty>{t('No medicines are active right now.')}</Empty>}
            {ended.length > 0 && <details className="record past-meds"><summary>Past medicines ({ended.length})</summary>
              <div className="row-list">{ended.map((med) => <DataRow key={med.id} icon={Pill} title={med.name + ' ' + med.dose}
                detail={(med.status === 'stopped' ? t('Stopped {date}', { date: displayDate(med.stopped_at) }) : t('Ended {date}', { date: displayDate(med.end_day) }))} />)}</div>
            </details>}
          </Panel>
        </div>
      </div>}
    </div>;
  }

  if (page === 'records') return <div className="stack">
    <PageHeading title={t('Health records')} description={t('Published test results and notes from your clinic visits.')} />
    <VoiceBar patientId={patient.id} topics={['results']} />
    <ErrorMessage>{details.error}</ErrorMessage>
    {details.loading ? <Hint>{t('Loading records…')}</Hint> : <div className="two-col">
      <Panel title={t('Lab results')} description={t('Colours compare each result with the usual adult range. Your doctor will explain what it means for you.')}>
        <Results results={record?.results ?? []} patient />
      </Panel>
      <Panel title={t('Clinic notes')}><VisitNotes visits={record?.visits ?? []} /></Panel>
    </div>}
  </div>;

  if (page === 'privacy') return <div className="stack">
    <PageHeading title={t('Privacy and access')} description={t('Choose who can book for you, and see every time your care team opened your record.')} />
    <div className="two-col">
      <div className="stack">
        <Panel title={t('Who opened your record')} action={<ShieldCheck size={21} aria-hidden />}
          description={t('Only your care team can open your record, and every time they do is listed here.')}>
          <ErrorMessage>{details.error}</ErrorMessage>
          {details.loading ? <Hint>{t('Loading…')}</Hint> : <AccessLog items={record?.access ?? []} />}
        </Panel>
      </div>
      <div className="stack">
        <Panel title={t('Family booking access')} description={t('Family members can book visits for you. They cannot see your results or notes.')}>
          {!record?.family.length && <Empty>{details.loading ? t('Loading access…') : t('No family member has booking access.')}</Empty>}
          {record?.family.map((account) => <DataRow key={account.id} icon={UsersRound} title={account.name} detail={account.id}
            right={<button className="button quiet small" onClick={() => commit(() => api('/patients/' + patient.id + '/family/' + account.id, 'DELETE'), 'Booking access removed.')}>{t('Remove access')}</button>} />)}
        </Panel>
        <Panel title={t('Invite a family member')}>
          <SetupCode key={patient.id} endpoint={'/patients/' + patient.id + '/family-invitations'} title={t('Create invitation')} revoke
            description={t('Share the one-time code privately. It expires after 24 hours and grants booking access only.')} />
        </Panel>
        <Panel title={t('Use an existing family account')}>
          <ActionForm label={t('Grant booking access')} action={async (body, form) => {
            await api('/patients/' + patient.id + '/family', 'PUT', body);
            form.reset();
            await commit(null, t('Booking access granted.'));
          }}>
            <Field label={t('Family account ID')}><input name="account" required maxLength={60} placeholder={t('Enter their account ID')} autoCapitalize="none" spellCheck={false} /></Field>
          </ActionForm>
        </Panel>
      </div>
    </div>
  </div>;

  const wait = next?.queue_position != null ? Math.max(0, (next.queue_position - 1) * 10) : null;
  return <div className="stack">
    <PageHeading title={user.role === 'family' ? t('Appointments for {name}', { name: patient.name }) : t('Hello, {name}', { name: patient.name.split(' ')[0] })} description={patient.village + ' · ' + patient.clinic}
      action={<button className="button primary" onClick={() => go('booking')}><CalendarDays size={17} aria-hidden /> {t('Book a visit')}</button>} />
    {patientPicker}
    <div className={user.role === 'patient' ? 'hero-grid' : 'two-col'}>
      {user.role === 'patient' && <HealthCard patient={patient} />}
      <div className="stack">
        <Panel title={t('Next appointment')} className="highlight-panel" action={<CalendarDays size={21} aria-hidden />}>
          {next ? <div className="featured"><Badge value={next.status} /><h3>{next.facility}</h3><p>{displayDate(next.day)} · {next.walk_in ? t('Walk-in') : next.time}</p>
            {next.queue_position != null && <p className="queue-line"><Clock3 size={16} aria-hidden />You are number {next.queue_position} in the queue{wait ? `, about ${wait} minutes` : ', you are next'}</p>}
          </div> : <Empty>{t('No upcoming appointment.')}</Empty>}
        </Panel>
        <Panel title={t('Home follow-up')} action={<House size={21} aria-hidden />}>
          {homeDue ? <div className="featured">
            {homeDue.due_day < day && <Badge value="overdue" />}
            <h3>{displayDate(homeDue.due_day)}</h3>
            <p>{homeDue.due_day < day ? t('Contact your ANM to confirm the visit.') : visitWindow(homeDue) + ' · ' + t('Your local health worker will visit you.')}</p>
          </div> : <Empty>{t('No home visit is scheduled.')}</Empty>}
        </Panel>
      </div>
    </div>
    {user.role === 'patient' && <VoiceBar patientId={patient.id} />}
    {user.role === 'patient' && <div className="two-col">
      <Panel title={t('Today’s medicines')} action={<button className="button quiet" onClick={() => go('medicines')}>{t('All medicines')}</button>}>
        <ErrorMessage>{details.error}</ErrorMessage>
        {details.loading ? <Hint>{t('Loading medicines…')}</Hint> : <MedicineSchedule medications={medications} doses={doses} day={day} onToggle={toggleDose} compact />}
      </Panel>
      <Panel title={t('Recent results')} action={<button className="button quiet" onClick={() => go('records')}>{t('View records')}</button>}>
        {record?.results.length ? <div className="row-list">{record.results.slice(0, 4).map((result) =>
          <DataRow key={result.id} title={t(result.test)} detail={displayDate(result.result_day)} icon={FileText}
            right={<span className="result-mini"><strong>{result.result_value} {result.result_unit}</strong><Flag level={result.flag} patient /></span>} />)}
        </div> : <Empty>{details.loading ? t('Loading records…') : t('No results are available yet.')}</Empty>}
      </Panel>
    </div>}
  </div>;
}

export function HomeReading({ visit }) {
  return <dl className="record-fields">
    {visit.visited_day && <div><dt>{t('Date visited')}</dt><dd>{displayDate(visit.visited_day)}</dd></div>}
    {visit.observations && <div><dt>{t('Observations')}</dt><dd>{visit.observations}</dd></div>}
    {visit.glucose != null && <div><dt>{t(visit.glucose_type + ' glucose')}</dt><dd>{visit.glucose} mg/dL</dd></div>}
    {visit.systolic != null && <div><dt>{t('Blood pressure')}</dt><dd>{visit.systolic}/{visit.diastolic} mmHg</dd></div>}
    {visit.adherence && <div><dt>{t('Medicines')}</dt><dd>{t(adherenceLabels[visit.adherence])}</dd></div>}
    {visit.response && <div><dt>{t('Clinician response')}</dt><dd>{visit.response}</dd></div>}
  </dl>;
}

export function DangerSigns({ visit }) {
  if (!visit.danger_signs?.length) return null;
  return <div className={`alert alert-${visit.flag}`} role="note">
    <AlertTriangle size={19} aria-hidden />
    <div><strong>{visit.flag === 'critical' ? t('Danger sign recorded') : t('Reading outside range')}</strong>
      <ul>{visit.danger_signs.map((sign) => <li key={sign}>{t(sign)}</li>)}</ul></div>
  </div>;
}

export function PatientList({ patients, selected, select, empty = t('No matching patients.') }) {
  const [query, setQuery] = useState('');
  const matches = patients.filter((p) => [p.name, p.id, p.village, p.condition ?? ''].some((value) => value.toLowerCase().includes(query.trim().toLowerCase())));
  return <>
    <label className="search"><Search size={18} aria-hidden /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t('Find a patient')} placeholder={t('Search by name, ID, village or condition')} /></label>
    <div className="row-list">{matches.map((patient) => <button key={patient.id} type="button" className={`data-row person-row ${selected === patient.id ? 'selected' : ''}`} onClick={() => select(patient.id)}>
      <span className="avatar small">{initials(patient.name)}</span>
      <span className="row-text"><strong>{patient.name}</strong><span>{patient.age}{patient.sex ? ' ' + patient.sex : ''} · {patient.village}{patient.condition ? ' · ' + patient.condition : ''}</span></span>
    </button>)}</div>
    {!matches.length && <Empty>{empty}</Empty>}
  </>;
}

function LiveDangerCheck({ readings }) {
  const glucose = readings.glucose === '' || readings.glucose == null ? null : Number(readings.glucose);
  const systolic = readings.systolic ? Number(readings.systolic) : null;
  const diastolic = readings.diastolic ? Number(readings.diastolic) : null;
  if (glucose == null && (systolic == null || diastolic == null)) return null;
  const { level, signs } = homeVisitFlags({ glucose, glucoseType: readings.glucoseType || 'Random', systolic, diastolic });
  if (!signs.length) return <div className="alert alert-normal" role="status"><CheckCircle2 size={19} aria-hidden /><div><strong>{t('Readings look in range')}</strong><p>{t('No danger signs in these readings.')}</p></div></div>;
  return <div className={`alert alert-${level}`} role="alert">
    <AlertTriangle size={19} aria-hidden />
    <div><strong>{level === 'critical' ? t('Danger sign. Send this visit now.') : t('Reading outside range')}</strong>
      <ul>{signs.map((sign) => <li key={sign}>{t(sign)}</li>)}</ul>
      <p>{level === 'critical' ? t('The doctor will see this visit at the top of their list. If the patient feels unwell, arrange transport to the PHC.') : t('The doctor will see this flag when they review the visit.')}</p>
    </div>
  </div>;
}

function VisitDetail({ visit, day, commit }) {
  const [readings, setReadings] = useState({});
  const record = useRemote(() => api('/patients/' + visit.patient_id), [visit.patient_id]);
  const meds = (record.value?.medications ?? []).filter((med) => medicineActive(med, day));
  return <Panel id="home-visit-detail" title={visit.patient_name} description={t('Due {date}', { date: displayDate(visit.due_day) }) + ' · ' + visitWindow(visit) + (visit.condition ? ' · ' + visit.condition : '')}
    action={<span className="badges"><Priority visit={visit} /><Flag level={visit.flag !== 'normal' ? visit.flag : null} /><Badge value={visit.status} /></span>}>
    <div className="instructions"><strong>{t('Visit instructions from {name}', { name: visit.doctor_name })}</strong><p>{visit.instructions}</p></div>
    {meds.length > 0 && <div className="med-chips" aria-label={t('Current medicines')}><Pill size={16} aria-hidden />{meds.map((med) =>
      <span key={med.id}>{med.name} {med.dose} · {med.frequency}</span>)}</div>}
    {visit.status === 'due' ? <ActionForm key={visit.id} label={t('Send to clinician')} action={async (body) => {
      const result = await api('/followups/' + visit.id + '/visit', 'POST', body);
      await commit(null, result.flag === 'critical' ? t('Sent. Marked as a danger sign for the doctor.') : t('Home visit sent for review.'));
    }}>
      <div className="form-sections" onInput={(event) => setReadings(Object.fromEntries(new FormData(event.currentTarget.closest('form'))))}>
        <Field label={t('Date of visit')}><input name="day" type="date" defaultValue={day} min={clinicDay(visit.assigned_at)} max={day} required /></Field>
        <Field label={t('Observations')}><textarea name="observations" required rows="3" maxLength={1600} placeholder={t('Record what the patient reported and what you observed.')} /></Field>
        <div className="form-grid">
          <Field label={t('Systolic BP (mmHg)')}><input name="systolic" type="number" min="40" max="300" inputMode="numeric" /></Field>
          <Field label={t('Diastolic BP (mmHg)')}><input name="diastolic" type="number" min="20" max="200" inputMode="numeric" /></Field>
          <Field label={t('Glucose (mg/dL)')}><input name="glucose" type="number" step="any" min="0" max="2000" inputMode="decimal" /></Field>
          <SelectField label={t('Glucose reading type')} name="glucoseType"><option value="">{t('Choose if recorded')}</option>{['Fasting', 'Random', 'Post-meal'].map((type) => <option key={type} value={type}>{t(type)}</option>)}</SelectField>
        </div>
        <SelectField label={t('Medicines')} name="adherence" defaultValue="">
          <option value="">{t('Not checked')}</option>
          {Object.entries(adherenceLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </SelectField>
        <LiveDangerCheck readings={readings} />
      </div>
    </ActionForm> : <><DangerSigns visit={visit} /><HomeReading visit={visit} />
      {visit.status === 'reviewed' && <button className="button primary" onClick={() => commit(() => api('/followups/' + visit.id + '/complete', 'POST'), 'Clinician response acknowledged and visit completed.')}>{t('Acknowledge and complete')}</button>}
    </>}
  </Panel>;
}

export function AnmWorkspace({ state, page, go, commit }) {
  const [patientId, selectPatient] = useState('');
  const [visitId, selectVisit] = useState('');
  const { user, patients, appointments, facilities, followups, day } = state;
  const patient = patients.find((item) => item.id === patientId) ?? patients[0];
  const visit = followups.find((item) => item.id === visitId);
  const setStatus = (id, status) => commit(() => api('/appointments/' + id, 'PATCH', { status }), t('Appointment updated.'));
  if (page === 'booking') return <div className="stack">
    <PageHeading title={t('Assisted booking')} description={t('Book a clinic visit or check in a walk-in for someone in your area.')} />
    <div className="two-col">
      <Panel title={t('New appointment')}>
        {patient ? <>
          <SelectField label={t('Patient')} value={patient.id} onChange={(event) => selectPatient(event.target.value)}>
            {patients.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.id}</option>)}
          </SelectField>
          <BookingForm key={patient.id} patient={patient} facilities={facilities} day={day} assisted onBooked={(message) => commit(null, message)} />
        </> : <Empty>{t('Register a patient before booking a visit.')}</Empty>}
      </Panel>
      <div className="stack">
        <Panel title={t('Appointments in your area')}>
          <Appointments items={appointments} day={day} staff onChange={setStatus} />
        </Panel>
        {patient && !patient.has_account && <Panel title={t('Patient sign-in')}>
          <SetupCode key={patient.id} endpoint={'/patients/' + patient.id + '/login-code'} title={t('Create patient setup code')}
            description={t('Share the one-time code with {name}. The patient can set a password within 24 hours.', { name: patient.name })} />
        </Panel>}
      </div>
    </div>
  </div>;
  if (page === 'patients') return <div className="stack">
    <PageHeading title={t('Patients')} description={user.village + ' · ' + user.facility + ' · ' + t('{n} registered', { n: patients.length })} />
    <div className="two-col">
      <Panel title={t('Find a patient')}>
        <PatientList patients={patients} selected={patientId} select={(id) => { selectPatient(id); go('booking'); }} />
      </Panel>
      <Panel title={t('Register a patient')}>
        <ActionForm label={t('Register and open booking')} action={async (body, form) => {
          const created = await api('/patients', 'POST', body);
          form.reset();
          await commit(null, t('Patient registered.'));
          selectPatient(created.id);
          go('booking');
        }}>
          <Field label={t('Full name')}><input name="name" required maxLength={90} autoComplete="off" /></Field>
          <div className="form-grid">
            <Field label={t('Age')}><input type="number" min="0" max="125" name="age" inputMode="numeric" required /></Field>
            <SelectField label={t('Sex')} name="sex" defaultValue=""><option value="" disabled>{t('Choose')}</option><option value="F">{t('Female')}</option><option value="M">{t('Male')}</option><option value="O">{t('Other')}</option></SelectField>
          </div>
          <Field label={t('Main health concern (optional)')}><input name="condition" maxLength={120} placeholder={t('e.g. High blood pressure, pregnancy')} /></Field>
          <SelectField label={t('Usual clinic')} name="clinicId" required>{facilities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</SelectField>
        </ActionForm>
      </Panel>
    </div>
  </div>;
  const scheduled = followups.filter((item) => item.status === 'due').sort((a, b) =>
    Number(b.priority === 'priority') - Number(a.priority === 'priority') || a.due_day.localeCompare(b.due_day));
  const overdue = scheduled.filter((item) => item.due_day < day);
  const dueToday = scheduled.filter((item) => item.due_day === day);
  const future = scheduled.filter((item) => item.due_day > day);
  const inProgress = followups.filter((item) => ['submitted', 'reviewed'].includes(item.status));
  const weekAgo = shift(day, -7);
  const completed = followups.filter((item) => item.status === 'completed').sort((a, b) => b.due_day.localeCompare(a.due_day));
  const replies = followups.filter((item) => item.status === 'reviewed').length;
  const flagged = inProgress.filter((item) => item.flag === 'critical' || item.flag === 'abnormal').length;
  const sections = [
    [overdue, 'Overdue', 'No overdue visits.', 'overdue'],
    [dueToday, 'Due today', 'Nothing else is due today.', ''],
    [inProgress, 'With the care team', 'No visits are awaiting review or acknowledgement.', ''],
    [future, 'Coming up', 'No upcoming visits.', ''],
    [completed.slice(0, 6), 'Completed', 'No completed visits yet.', ''],
  ];
  return <div className="stack">
    <PageHeading title={t('Home visits')} description={user.village + ' · ' + user.facility} />
    <Stats items={[
      { label: t('Due today'), value: dueToday.length, icon: MapPinned },
      { label: t('Overdue'), value: overdue.length, icon: Clock3, tone: overdue.length ? 'warn' : '' },
      { label: t('Doctor replies to read'), value: replies, icon: ClipboardList, tone: replies ? 'accent' : '' },
      { label: t('Flagged readings sent'), value: flagged, icon: AlertTriangle, tone: flagged ? 'danger' : '' },
      { label: t('Done in the last 7 days'), value: completed.filter((item) => item.due_day >= weekAgo).length, icon: CheckCircle2 },
    ]} />
    <div className="work-grid">
      <div className="stack">
        {sections.map(([rows, title, empty, tone]) => (rows.length || title === 'Due today') && <Panel title={t(title)} key={title} className={tone ? 'tone-' + tone : ''}>
          <div className="row-list">{rows.map((item) => <DataRow key={item.id} title={item.patient_name}
            detail={displayDate(item.due_day) + ' · ' + visitWindow(item) + ' · ' + item.doctor_name} icon={House}
            right={<span className="badges"><Priority visit={item} />{item.flag && item.flag !== 'normal' && <Flag level={item.flag} />}<Badge value={item.status === 'due' && item.due_day < day ? 'overdue' :
              item.status === 'due' && item.due_day > day ? 'scheduled' : item.status} /></span>}
            selected={item.id === visitId} onClick={() => { selectVisit(item.id); showMobileDetail('home-visit-detail'); }} />)}</div>
          {!rows.length && <Empty>{t(empty)}</Empty>}</Panel>)}
      </div>
      {visit ? <VisitDetail key={visit.id} visit={visit} day={day} commit={commit} />
        : <Panel title={t('Visit details')} action={<ClipboardList size={20} aria-hidden />}><Empty>{t('Select a home visit to see the patient, their medicines and the doctor’s instructions.')}</Empty></Panel>}
    </div>
  </div>;
}
