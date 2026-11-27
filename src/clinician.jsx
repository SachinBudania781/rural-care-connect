import { useEffect, useState } from 'react';
import { CalendarDays, ClipboardList, FlaskConical, House, Stethoscope } from 'lucide-react';
import {
  ActionForm, api, Badge, clinicDay, DataRow, displayDate, Empty, ErrorMessage, Field, Hint, PageHeading, Panel,
  Priority, Results, SelectField, showMobileDetail, useRemote, visitWindow,
} from './shared';
import { HomeReading, PatientList, VisitNotes } from './people';

const defaultQuestion = 'What changed since the last clinic visit? Include recorded symptoms, lab results and home visits.';

function RecordBrief({ patientId, openSource }) {
  const [answer, setAnswer] = useState(null);
  return <div className="stack compact">
    <ActionForm label="Ask the record" action={async ({ question }) => {
      setAnswer(null);
      setAnswer(await api('/patients/' + patientId + '/brief', 'POST', { question }));
    }}>
      <Field label="Question about this patient’s record"><textarea name="question" defaultValue={defaultQuestion} required maxLength={380} rows="3" /></Field>
    </ActionForm>
    {answer && <div className="brief-result" aria-live="polite">
      <div className="result-top"><h3>{answer.mode === 'bedrock' ? 'AI brief' : 'Record search'}</h3></div>
      {answer.claims.length > 0 && <ul className="brief-claims">{answer.claims.map((claim, index) => <li key={index}>
        {claim.text}<div className="source-links">{[...new Set(claim.sourceIds)].map((id) => {
          const source = answer.sources.find((item) => item.id === id);
          return <button key={id} type="button" className="text-link" onClick={() => openSource(id)}>{source.label} · {displayDate(source.day)}</button>;
        })}</div>
      </li>)}</ul>}
      {answer.missing && <Hint>{answer.missing}</Hint>}
      {answer.sources.length > 0 && <div className="source-list">
        <h3>{answer.mode === 'bedrock' ? 'Retrieved records' : 'Records found'}</h3>
        {answer.sources.map((source) => <details key={source.id} className="record">
          <summary>{source.label} · {displayDate(source.day)}</summary>
          <p>{source.excerpt}</p><button className="button quiet small" type="button" onClick={() => openSource(source.id)}>Open original record</button>
        </details>)}
      </div>}
    </div>}
  </div>;
}

function CaseWorkspace({ patient, selectedAppointment, state, version, commit, target, clearTarget }) {
  const [tab, setTab] = useState('brief');
  const [sourceId, setSourceId] = useState(null);
  const [cadence, setCadence] = useState('once');
  const details = useRemote(() => api('/patients/' + patient.id), [patient.id, version, 'poll']);
  const labOptions = useRemote(() => api('/labs'), [patient.id]);
  const workers = state.workers.filter((worker) => worker.village === patient.village);
  const mayComplete = selectedAppointment && ['checked-in', 'in-progress'].includes(selectedAppointment.status);
  const lockNote = Boolean(selectedAppointment && !mayComplete);

  function openSource(id) {
    setSourceId(id);
    setTab('history');
  }

  useEffect(() => {
    if (target) {
      openSource(target);
      clearTarget();
    }
  }, [target, clearTarget]);

  useEffect(() => {
    if (tab !== 'history' || !sourceId || !details.value) return;
    const source = document.getElementById(sourceId);
    if (!source) return;
    source.open = true;
    source.scrollIntoView({ block: 'nearest' });
    source.querySelector('summary')?.focus({ preventScroll: true });
    setSourceId(null);
  }, [tab, sourceId, details.value]);

  const tabs = [['brief', 'Brief'], ['history', 'History'], ['visit', 'Visit note'], ['lab', 'Order test'], ['home', 'Home follow-up']];
  return <Panel id="patient-record-detail" title={patient.name} description={[patient.id, patient.age + ' years', patient.village, patient.condition].filter(Boolean).join(' · ')}
    action={selectedAppointment && <Badge value={selectedAppointment.status} />}>
    <div className="tabbar" aria-label="Patient record sections">{tabs.map(([id, label]) =>
      <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
    <ErrorMessage>{details.error}</ErrorMessage>
    <div hidden={tab !== 'brief'}>
      <RecordBrief patientId={patient.id} openSource={openSource} />
    </div>
    {tab === 'history' && (details.loading ? <Hint>Loading records…</Hint> : <div className="stack">
      <div><h3 className="subheading">Clinic notes</h3><VisitNotes visits={details.value?.visits ?? []} /></div>
      <div><h3 className="subheading">Lab results</h3><Results results={details.value?.results ?? []} /></div>
      <div><h3 className="subheading">Home visits</h3>
        {details.value?.homeVisits.length ? details.value.homeVisits.map((visit) => <details key={visit.id} id={'home-' + visit.id} className="record">
          <summary>{displayDate(visit.visited_day)} · {visit.anm_name}</summary><HomeReading visit={visit} />
        </details>) : <Empty>No submitted home visits yet.</Empty>}
      </div>
    </div>)}
    {tab === 'visit' && lockNote && <Empty>{selectedAppointment.status === 'booked'
      ? 'Check in the patient to start the visit note.' : 'This appointment is closed. Open History to view its clinic note.'}</Empty>}
    {tab === 'visit' && !lockNote && <ActionForm key={selectedAppointment?.id ?? 'record'} label={mayComplete ? 'Save note and complete appointment' : 'Save clinic note'}
      action={async (body, form) => {
        if (mayComplete) body.appointmentId = selectedAppointment.id;
        await api('/patients/' + patient.id + '/encounters', 'POST', body);
        form.reset();
        await commit(null, 'Clinic note saved.');
        setTab('history');
      }}>
      <Field label="Symptoms and observations"><textarea name="symptoms" required maxLength={1600} rows="3" /></Field>
      <Field label="Assessment"><textarea name="assessment" maxLength={1600} rows="2" /></Field>
      <Field label="Next steps"><textarea name="plan" required maxLength={1600} rows="3" /></Field>
    </ActionForm>}
    {tab === 'lab' && <>
      <ErrorMessage>{labOptions.error}</ErrorMessage>
      {labOptions.value?.labs.length ? <ActionForm label="Send lab order" action={async (body, form) => {
        await api('/patients/' + patient.id + '/lab-orders', 'POST', body);
        form.reset();
        await commit(null, 'Test order added to the lab worklist.');
      }}>
        <div className="form-grid">
          <SelectField label="Test" name="test" required>{Object.keys(labOptions.value.tests).map((test) => <option key={test}>{test}</option>)}</SelectField>
          <SelectField label="Lab" name="facilityId" required>{labOptions.value.labs.map((lab) => <option key={lab.id} value={lab.id}>{lab.name}</option>)}</SelectField>
        </div>
        <Field label="Order note (optional)"><input name="reason" maxLength={250} /></Field>
      </ActionForm> : <Empty>{labOptions.loading ? 'Loading lab options…' : 'No lab is available in this block.'}</Empty>}
      <div className="lab-order-status">
        <h3 className="subheading">Pending orders</h3>
        {details.value?.pendingLabOrders.length ? <div className="row-list">
          {details.value.pendingLabOrders.map((order) => <DataRow key={order.id} icon={FlaskConical} title={order.test}
            detail={order.facility + ' · ' + displayDate(order.ordered_at)} right={<Badge value="pending" />} />)}
        </div> : !details.loading && <Empty>No pending test orders for this patient.</Empty>}
      </div>
    </>}
    {tab === 'home' && <>
      {workers.length ? <ActionForm label="Assign home visit" action={async (body, form) => {
        const scheduled = await api('/patients/' + patient.id + '/followups', 'POST', body);
        form.reset();
        setCadence('once');
        await commit(null, scheduled.ids.length === 1 ? 'Home visit assigned.' : scheduled.ids.length + ' home visits assigned.');
      }}>
        <div className="form-grid">
          <SelectField label="Assigned ANM" name="anmId" required>{workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name} · {worker.village}</option>)}</SelectField>
          <Field label="Due date"><input type="date" name="day" defaultValue={state.day} min={state.day} required /></Field>
          <SelectField label="Priority" name="priority"><option value="routine">Routine</option><option value="priority">Priority monitoring</option></SelectField>
          <SelectField label="Visit frequency" name="cadence" value={cadence} onChange={(event) => setCadence(event.target.value)}>
            <option value="once">One visit</option><option value="daily">Once a day</option><option value="twice-daily">Twice a day</option>
          </SelectField>
        </div>
        {cadence !== 'once' && <Field label="Number of days"><input type="number" name="days" min="1" max="14" defaultValue="2" required /></Field>}
        <Field label="Visit instructions"><textarea name="instructions" required maxLength={1600} rows="3" placeholder="What should the ANM ask or record?" /></Field>
      </ActionForm> : <Empty>No ANM is assigned to this patient’s area.</Empty>}
    </>}
  </Panel>;
}

export function DoctorWorkspace({ state, page, go, commit, version }) {
  const [patientId, selectPatient] = useState('');
  const [appointmentId, selectAppointment] = useState('');
  const [reviewId, selectReview] = useState('');
  const [sourceId, setSourceId] = useState(null);
  const { user, patients, appointments, followups, day } = state;
  const appointment = appointments.find((item) => item.id === appointmentId);
  const patient = patients.find((item) => item.id === patientId);
  const review = followups.find((item) => item.id === reviewId);
  function choose(id, booking = '') {
    selectPatient(id);
    selectAppointment(booking);
    showMobileDetail('patient-record-detail');
  }
  function openFromReview(id) {
    selectPatient(review.patient_id);
    selectAppointment('');
    setSourceId(id ?? null);
    go('patients');
    if (!id) showMobileDetail('patient-record-detail');
  }
  const update = (item, status) => commit(() => api('/appointments/' + item.id, 'PATCH', { status }), 'Queue updated.');
  const casePanel = patient ? <CaseWorkspace key={patient.id} patient={patient} selectedAppointment={appointment} state={state}
    version={version} commit={commit} target={sourceId} clearTarget={() => setSourceId(null)} />
    : <Panel title="Patient workspace" action={<Stethoscope size={21} aria-hidden />}><Empty>Select a patient to open their record.</Empty></Panel>;
  if (page === 'patients') return <div className="stack">
    <PageHeading title="Patients" description={user.facility} />
    <div className="work-grid">
      <Panel title="Find a patient"><PatientList patients={patients} selected={patientId} select={choose} /></Panel>
      {casePanel}
    </div>
  </div>;
  if (page === 'reviews') {
    const order = { submitted: 0, due: 1, reviewed: 2, completed: 3, cancelled: 4 };
    const ordered = [...followups].sort((a, b) => order[a.status] - order[b.status]
      || Number(b.priority === 'priority') - Number(a.priority === 'priority') || a.due_day.localeCompare(b.due_day));
    return <div className="stack">
      <PageHeading title="Home reviews" description="Review ANM observations and send back the next action." />
      <div className="work-grid">
        <Panel title="Assigned home follow-ups">
          {ordered.length ? <div className="row-list">{ordered.map((item) => <DataRow key={item.id} title={item.patient_name}
            detail={displayDate(item.due_day) + ' · ' + visitWindow(item) + ' · ' + item.anm_name} icon={House}
            right={<span className="badges"><Priority visit={item} /><Badge value={item.status} /></span>} selected={item.id === reviewId}
            onClick={() => { selectReview(item.id); showMobileDetail('home-review-detail'); }} />)}</div>
            : <Empty>No home follow-ups have been assigned yet.</Empty>}
        </Panel>
        {review ? <div className="stack">
          <Panel id="home-review-detail" title={review.patient_name} description={review.anm_name + ' · ' + review.village} action={<Badge value={review.status} />}>
            <div className="instructions"><strong>Assigned instructions</strong><p>{review.instructions}</p></div>
            {review.visited_day && <HomeReading visit={review} />}
            {review.status === 'submitted' && <ActionForm key={review.id} label="Send response to ANM" action={async (body) => {
              await api('/followups/' + review.id + '/review', 'POST', body);
              await commit(null, 'Response sent to the ANM.');
            }}>
              <Field label="Next action for the ANM"><textarea rows="3" name="response" required maxLength={1600} /></Field>
            </ActionForm>}
            <div className="inline-actions">
              <button type="button" className="button quiet" onClick={() => openFromReview()}>Open patient record</button>
              {review.status === 'due' && <button type="button" className="button quiet" onClick={() => commit(
                () => api('/followups/' + review.id + '/cancel', 'POST'), 'Scheduled home visit cancelled.',
              )}>Cancel scheduled visit</button>}
            </div>
          </Panel>
          {review.visited_day && <Panel title="Brief for this patient"><RecordBrief key={review.id} patientId={review.patient_id} openSource={openFromReview} /></Panel>}
        </div> : <Panel title="Visit review"><Empty>Select a home visit to see the latest observations.</Empty></Panel>}
      </div>
    </div>;
  }
  const checked = appointments.filter((item) => ['checked-in', 'in-progress'].includes(item.status));
  const scheduled = appointments.filter((item) => item.status === 'booked');
  const completed = appointments.filter((item) => ['completed', 'cancelled', 'no-show'].includes(item.status));
  return <div className="stack">
    <PageHeading title="Today’s OPD" description={user.facility + ' · ' + displayDate(day)} />
    <div className="work-grid">
      <div className="stack">
        <Panel title="Appointment queue" description={checked.length + ' checked in · ' + scheduled.length + ' booked'}>
          <div className="row-list">{[...checked, ...scheduled, ...completed].map((item) => <DataRow key={item.id}
            title={item.patient_name} detail={(item.walk_in ? 'Walk-in' : item.time) + ' · ' + item.reason} icon={CalendarDays}
            right={<Badge value={item.status} />} selected={appointmentId === item.id} onClick={() => choose(item.patient_id, item.id)} />)}</div>
          {!appointments.length && <Empty>There are no appointments at this clinic today.</Empty>}
        </Panel>
        {appointment && ['booked', 'checked-in'].includes(appointment.status) &&
          <Panel title="Queue actions"><div className="inline-actions">
            {appointment.status === 'booked' ? <>
              <button className="button primary" onClick={() => update(appointment, 'checked-in')}>Check in patient</button>
              <button className="button quiet" onClick={() => update(appointment, 'no-show')}>Mark did not attend</button>
            </> : <>
              <button className="button primary" onClick={() => update(appointment, 'in-progress')}>Start consultation</button>
              <button className="button quiet" onClick={() => update(appointment, 'cancelled')}>Cancel visit</button>
            </>}
          </div></Panel>}
      </div>
      {casePanel}
    </div>
  </div>;
}

export function LabWorkspace({ state, page, commit }) {
  const [selected, select] = useState('');
  const { user, day, labs, testUnits } = state;
  const published = page === 'published';
  const rows = labs.filter((item) => Boolean(item.published_at) === published);
  const order = rows.find((item) => item.id === selected);
  return <div className="stack">
    <PageHeading title={published ? 'Published results' : 'Lab worklist'} description={user.facility} />
    <div className="work-grid">
      <Panel title={published ? 'Published tests' : 'Pending test orders'} description={rows.length + (rows.length === 1 ? ' test' : ' tests')}>
        <div className="row-list">{rows.map((item) => <DataRow key={item.id} title={item.test}
          detail={item.patient_name + ' · ' + item.patient_id} icon={FlaskConical}
          right={<Badge value={published ? 'published' : 'pending'} />} selected={item.id === selected}
          onClick={() => { select(item.id); showMobileDetail('lab-result-detail'); }} />)}</div>
        {!rows.length && <Empty>{published ? 'No results have been published.' : 'No test orders are pending.'}</Empty>}
      </Panel>
      {order ? <Panel id="lab-result-detail" title={order.test} description={order.patient_name + ' · ' + order.patient_id} action={<FlaskConical size={20} aria-hidden />}>
        {order.reason && <div className="instructions"><strong>Order note</strong><p>{order.reason}</p></div>}
        {published ? <Results results={[order]} /> : <ActionForm key={order.id} label="Publish result" action={async (body) => {
          await api('/lab-orders/' + order.id + '/result', 'POST', body);
          await commit(null, 'Result published to the patient record.');
          select('');
        }}>
          <div className="form-grid">
            <Field label={'Result (' + testUnits[order.test] + ')'}><input type="number" name="value" step="any" min="0" max="10000" inputMode="decimal" required /></Field>
            <Field label="Result date"><input type="date" name="day" defaultValue={day} min={clinicDay(order.ordered_at)} max={day} required /></Field>
          </div>
          <Field label="Comments (optional)"><textarea name="note" maxLength={1200} rows="3" /></Field>
        </ActionForm>}
      </Panel> : <Panel title={published ? 'Test result' : 'Report result'} action={<ClipboardList size={20} aria-hidden />}><Empty>Select a test order to open its details.</Empty></Panel>}
    </div>
  </div>;
}
