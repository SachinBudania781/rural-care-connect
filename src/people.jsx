import { useState } from 'react';
import { CalendarDays, ClipboardList, FileText, House, Search, UserRound, UsersRound } from 'lucide-react';
import {
  ActionForm, activeBooking, api, Appointments, Badge, BookingForm, clinicDay, DataRow, displayDate,
  Empty, ErrorMessage, Field, Hint, PageHeading, Panel, Priority, Results, SelectField, showMobileDetail, useRemote, visitWindow,
} from './shared';

export function VisitNotes({ visits }) {
  if (!visits.length) return <Empty>No clinic notes yet.</Empty>;
  return <div className="stack compact">{visits.map((visit) => <details key={visit.id} id={'visit-' + visit.id} className="record">
    <summary>{displayDate(visit.recorded_at)} · Clinic note</summary>
    <dl className="record-fields">
      <div><dt>Symptoms and observations</dt><dd>{visit.symptoms}</dd></div>
      {visit.assessment && <div><dt>Assessment</dt><dd>{visit.assessment}</dd></div>}
      <div><dt>Next steps</dt><dd>{visit.plan}</dd></div>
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
      if (method === 'DELETE') setNotice('The invitation code can no longer be used.');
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
      setError('Select and copy the code shown below.');
    }
  }
  return <div className="setup-code">
    <p className="muted">{description}</p>
    <ErrorMessage>{error}</ErrorMessage>
    {notice && <p className="muted" role="status">{notice}</p>}
    {code && <div className="code-strip"><output aria-label="Setup code">{code}</output><button type="button" className="button small" onClick={copy}>
      {copied ? 'Copied' : 'Copy code'}
    </button></div>}
    <div className="inline-actions">
      <button type="button" className="button quiet" onClick={() => change('POST')} disabled={busy}>{code ? 'Replace code' : title}</button>
      {revoke && <button type="button" className="button quiet" onClick={() => change('DELETE')} disabled={busy}>Cancel outstanding invitation</button>}
    </div>
  </div>;
}

export function PatientWorkspace({ state, page, go, commit, version }) {
  const { user, patients, appointments, followups, day, facilities } = state;
  const [patientId, selectPatient] = useState('');
  const patient = patients.find((item) => item.id === patientId) ?? patients[0];
  const details = useRemote(() => patient && user.role === 'patient'
    ? api('/patients/' + patient.id) : Promise.resolve(null), [patient?.id, user.role, version, 'poll']);
  const change = (id, next) => commit(() => api('/appointments/' + id, 'PATCH', { status: next }), 'Appointment updated.');
  if (!patient) return <><PageHeading title="Appointments" /><Panel><Empty>{user.role === 'family'
    ? 'Ask the patient to grant your account booking access.' : 'Ask your clinic to link your patient record.'}</Empty></Panel></>;
  const patientAppointments = appointments.filter((item) => item.patient_id === patient.id).sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time));
  const isUpcoming = (item) => item.day >= day && activeBooking(item);
  const upcoming = patientAppointments.filter(isUpcoming);
  const older = patientAppointments.filter((item) => !isUpcoming(item)).reverse();
  const next = upcoming[0];
  const homeDue = followups.filter((item) => item.patient_id === patient.id && item.status === 'due')
    .sort((a, b) => Number(b.due_day >= day) - Number(a.due_day >= day) || a.due_day.localeCompare(b.due_day))[0];
  const patientPicker = user.role === 'family' && patients.length > 1 && <Panel>
    <SelectField label="Booking for" value={patient.id} onChange={(event) => selectPatient(event.target.value)}>
      {patients.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.village}</option>)}
    </SelectField>
  </Panel>;
  if (page === 'booking') return <div className="stack">
    <PageHeading title="Appointments" description={user.role === 'family' ? 'Booking for ' + patient.name : 'Book an in-person visit at your clinic.'} />
    {patientPicker}
    <div className="two-col">
      <Panel title="Book an appointment"><BookingForm key={patient.id} patient={patient} facilities={facilities.filter((item) => item.block === patient.block)}
        day={day} onBooked={(message) => commit(null, message)} /></Panel>
      <div className="stack">
        <Panel title="Upcoming appointments"><Appointments items={upcoming} day={day} onChange={change} /></Panel>
        {older.length > 0 && <Panel title="Recent appointments"><Appointments items={older} day={day} /></Panel>}
      </div>
    </div>
  </div>;
  if (page === 'records') return <div className="stack">
    <PageHeading title="Health records" description="Published test results and notes from your clinic visits." />
    <ErrorMessage>{details.error}</ErrorMessage>
    {details.loading ? <Hint>Loading records…</Hint> : <div className="two-col">
      <Panel title="Lab results"><Results results={details.value?.results ?? []} /></Panel>
      <Panel title="Clinic notes"><VisitNotes visits={details.value?.visits ?? []} /></Panel>
    </div>}
  </div>;
  if (page === 'family') return <div className="stack">
    <PageHeading title="Family access" description="Choose who can book appointments for you." />
    <div className="two-col">
      <div className="stack">
       <Panel title="Use an existing family account">
        <ActionForm label="Grant booking access" action={async (body, form) => {
          await api('/patients/' + patient.id + '/family', 'PUT', body);
          form.reset();
          await commit(null, 'Booking access granted.');
        }}>
          <Field label="Family account ID"><input name="account" required maxLength={40} placeholder="Enter their account ID" /></Field>
        </ActionForm>
       </Panel>
       <Panel title="Invite a family member">
         <SetupCode key={patient.id} endpoint={'/patients/' + patient.id + '/family-invitations'} title="Create invitation" revoke
           description="Share the one-time code privately. It expires after 24 hours and grants booking access only." />
       </Panel>
      </div>
      <Panel title="People with access">
        <ErrorMessage>{details.error}</ErrorMessage>
        {!details.value?.family.length && <Empty>{details.loading ? 'Loading access…' : 'No family booking access is active.'}</Empty>}
        {details.value?.family.map((account) => <DataRow key={account.id} icon={UsersRound} title={account.name} detail={account.id}
          right={<button className="button quiet small" onClick={() => commit(() => api('/patients/' + patient.id + '/family/' + account.id, 'DELETE'), 'Booking access removed.')}>Remove access</button>} />)}
      </Panel>
    </div>
  </div>;
  return <div className="stack">
    <PageHeading title={user.role === 'family' ? 'Appointments for ' + patient.name : 'Hello, ' + patient.name.split(' ')[0]} description={patient.village + ' · ' + patient.clinic}
      action={<button className="button primary" onClick={() => go('booking')}><CalendarDays size={17} aria-hidden /> Book a visit</button>} />
    {patientPicker}
    <div className="two-col">
      <Panel title="Next appointment" className="highlight-panel" action={<CalendarDays size={21} aria-hidden />}>
        {next ? <div className="featured"><Badge value={next.status} /><h3>{next.facility}</h3><p>{displayDate(next.day)} · {next.walk_in ? 'Walk-in' : next.time}</p>
          {next.queue_position != null && <p>Queue position {next.queue_position}</p>}</div> : <Empty>No upcoming appointment.</Empty>}
      </Panel>
      <Panel title="Home follow-up" action={<House size={21} aria-hidden />}>
        {homeDue ? <div className="featured">
          {homeDue.due_day < day && <Badge value="overdue" />}
          <h3>{displayDate(homeDue.due_day)}</h3>
          <p>{homeDue.due_day < day ? 'Contact your ANM to confirm the visit.' : visitWindow(homeDue) + ' · Your local health worker will follow up with you.'}</p>
        </div> : <Empty>No home visit is currently scheduled.</Empty>}
      </Panel>
    </div>
    {user.role === 'patient' && <Panel title="Recent results" action={<button className="button quiet" onClick={() => go('records')}>View records</button>}>
      <ErrorMessage>{details.error}</ErrorMessage>
      {details.value?.results.length ? <div className="row-list">{details.value.results.slice(0, 3).map((result) =>
        <DataRow key={result.id} title={result.test} detail={displayDate(result.result_day)} icon={FileText} right={<strong>{result.result_value} {result.result_unit}</strong>} />)}
      </div> : <Empty>{details.loading ? 'Loading records…' : 'No results are available yet.'}</Empty>}
    </Panel>}
  </div>;
}

export function HomeReading({ visit }) {
  return <dl className="record-fields">
    {visit.visited_day && <div><dt>Date visited</dt><dd>{displayDate(visit.visited_day)}</dd></div>}
    {visit.observations && <div><dt>Observations</dt><dd>{visit.observations}</dd></div>}
    {visit.glucose != null && <div><dt>{visit.glucose_type} glucose</dt><dd>{visit.glucose} mg/dL</dd></div>}
    {visit.systolic != null && <div><dt>Blood pressure</dt><dd>{visit.systolic}/{visit.diastolic} mmHg</dd></div>}
    {visit.response && <div><dt>Clinician response</dt><dd>{visit.response}</dd></div>}
  </dl>;
}

export function PatientList({ patients, selected, select, empty = 'No matching patients.' }) {
  const [query, setQuery] = useState('');
  const matches = patients.filter((p) => [p.name, p.id, p.village].some((value) => value.toLowerCase().includes(query.trim().toLowerCase())));
  return <>
    <label className="search"><Search size={18} aria-hidden /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Find a patient" placeholder="Search by name, ID or village" /></label>
    <div className="row-list">{matches.map((patient) => <DataRow key={patient.id} title={patient.name} detail={patient.id + ' · ' + patient.village}
      icon={UserRound} selected={selected === patient.id} onClick={() => select(patient.id)} />)}</div>
    {!matches.length && <Empty>{empty}</Empty>}
  </>;
}

export function AnmWorkspace({ state, page, go, commit }) {
  const [patientId, selectPatient] = useState('');
  const [visitId, selectVisit] = useState('');
  const { user, patients, appointments, facilities, followups, day } = state;
  const patient = patients.find((item) => item.id === patientId) ?? patients[0];
  const visit = followups.find((item) => item.id === visitId);
  const setStatus = (id, status) => commit(() => api('/appointments/' + id, 'PATCH', { status }), 'Appointment updated.');
  if (page === 'booking') return <div className="stack">
    <PageHeading title="Assisted booking" description="Book a clinic visit or check in a walk-in for someone in your area." />
    <div className="two-col">
      <Panel title="New appointment">
        {patient ? <>
          <SelectField label="Patient" value={patient.id} onChange={(event) => selectPatient(event.target.value)}>
            {patients.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.id}</option>)}
          </SelectField>
          <BookingForm key={patient.id} patient={patient} facilities={facilities} day={day} assisted onBooked={(message) => commit(null, message)} />
        </> : <Empty>Register a patient before booking a visit.</Empty>}
      </Panel>
      <div className="stack">
        <Panel title="Appointments in your area">
          <Appointments items={appointments} day={day} staff onChange={setStatus} />
        </Panel>
        {patient && !patient.has_account && <Panel title="Patient sign-in">
          <SetupCode key={patient.id} endpoint={'/patients/' + patient.id + '/login-code'} title="Create patient setup code"
            description={'Share the one-time code with ' + patient.name + '. The patient can set a password within 24 hours.'} />
        </Panel>}
      </div>
    </div>
  </div>;
  if (page === 'patients') return <div className="stack">
    <PageHeading title="Patients" description={user.village + ' · ' + user.facility} />
    <div className="two-col">
      <Panel title="Find a patient">
        <PatientList patients={patients} selected={patientId} select={(id) => { selectPatient(id); go('booking'); }} />
      </Panel>
      <Panel title="Register a patient">
        <ActionForm label="Register and open booking" action={async (body, form) => {
          const created = await api('/patients', 'POST', body);
          form.reset();
          await commit(null, 'Patient registered.');
          selectPatient(created.id);
          go('booking');
        }}>
          <Field label="Full name"><input name="name" required maxLength={90} /></Field>
          <Field label="Age"><input type="number" min="0" max="125" name="age" inputMode="numeric" required /></Field>
          <SelectField label="Usual clinic" name="clinicId" required>{facilities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</SelectField>
        </ActionForm>
      </Panel>
    </div>
  </div>;
  const scheduled = followups.filter((item) => item.status === 'due').sort((a, b) =>
    Number(b.priority === 'priority') - Number(a.priority === 'priority') || a.due_day.localeCompare(b.due_day));
  const due = scheduled.filter((item) => item.due_day <= day);
  const future = scheduled.filter((item) => item.due_day > day);
  const inProgress = followups.filter((item) => ['submitted', 'reviewed'].includes(item.status));
  const completed = followups.filter((item) => item.status === 'completed');
  return <div className="stack">
    <PageHeading title="Home visits" description={user.village + ' · ' + user.facility} />
    <div className="work-grid">
      <div className="stack">
        {[[due, 'Due visits', 'No visits are due.'], [future, 'Upcoming visits', 'No upcoming visits.'], [inProgress, 'With the care team', 'No visits are awaiting review or acknowledgement.'], [completed, 'Completed', 'No completed visits yet.']].map(([rows, title, empty]) =>
          <Panel title={title} key={title}><div className="row-list">{rows.map((item) => <DataRow key={item.id} title={item.patient_name}
            detail={displayDate(item.due_day) + ' · ' + visitWindow(item) + ' · ' + item.doctor_name} icon={House}
            right={<span className="badges"><Priority visit={item} /><Badge value={item.status === 'due' && item.due_day < day ? 'overdue' :
              item.status === 'due' && item.due_day > day ? 'scheduled' : item.status} /></span>}
            selected={item.id === visitId} onClick={() => { selectVisit(item.id); showMobileDetail('home-visit-detail'); }} />)}</div>
          {!rows.length && <Empty>{empty}</Empty>}</Panel>)}
      </div>
      {visit ? <Panel id="home-visit-detail" title={visit.patient_name} description={'Due ' + displayDate(visit.due_day) + ' · ' + visitWindow(visit)} action={<span className="badges"><Priority visit={visit} /><Badge value={visit.status} /></span>}>
        <div className="instructions"><strong>Visit instructions</strong><p>{visit.instructions}</p></div>
        {visit.status === 'due' ? <ActionForm key={visit.id} label="Send to clinician" action={async (body) => {
          await api('/followups/' + visit.id + '/visit', 'POST', body);
          await commit(null, 'Home visit sent for review.');
        }}>
          <Field label="Date of visit"><input name="day" type="date" defaultValue={day} min={clinicDay(visit.assigned_at)} max={day} required /></Field>
          <Field label="Observations"><textarea name="observations" required rows="3" maxLength={1600} placeholder="Record what the patient reported and what you observed." /></Field>
          <div className="form-grid">
            <Field label="Glucose (mg/dL)"><input name="glucose" type="number" step="any" min="0" max="2000" inputMode="decimal" /></Field>
            <SelectField label="Glucose reading type" name="glucoseType"><option value="">Choose if recorded</option>{['Fasting', 'Random', 'Post-meal'].map((type) => <option key={type}>{type}</option>)}</SelectField>
            <Field label="Systolic BP (mmHg)"><input name="systolic" type="number" min="1" max="400" inputMode="numeric" /></Field>
            <Field label="Diastolic BP (mmHg)"><input name="diastolic" type="number" min="1" max="400" inputMode="numeric" /></Field>
          </div>
        </ActionForm> : <><HomeReading visit={visit} />
          {visit.status === 'reviewed' && <button className="button primary" onClick={() => commit(() => api('/followups/' + visit.id + '/complete', 'POST'), 'Clinician response acknowledged and visit completed.')}>Acknowledge and complete</button>}
        </>}
      </Panel> : <Panel title="Visit details" action={<ClipboardList size={20} aria-hidden />}><Empty>Select a home visit to see the patient and instructions.</Empty></Panel>}
    </div>
  </div>;
}
