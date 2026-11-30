import { useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, CalendarDays, CheckCircle2, ClipboardList, Clock3, Droplet, FlaskConical, Gauge, House, Pill,
  Printer, Sparkles, Stethoscope, TestTube, Timer, UsersRound,
} from 'lucide-react';
import {
  ActionForm, api, Badge, clinicDay, DataRow, displayDate, Empty, ErrorMessage, Field, Flag, flagRank, Hint, PageHeading, Panel,
  Priority, Results, SelectField, showMobileDetail, Stats, useRemote, visitWindow,
} from './shared';
import { adherence, DangerSigns, displayTime, HomeReading, medicineActive, PatientList, VisitNotes } from './people';
import { bloodPressureLevel, frequencyLabels, labLevel } from '../shared/clinical.js';
import { translate as t } from './i18n';

const defaultQuestion = 'What changed since the last clinic visit? Include recorded symptoms, lab results, medicines and home visits.';
const commonMedicines = ['Metformin', 'Glimepiride', 'Amlodipine', 'Telmisartan', 'Atorvastatin', 'Levothyroxine', 'Iron and folic acid', 'Calcium', 'Paracetamol', 'Salbutamol inhaler'];
const sexShort = { F: 'F', M: 'M', O: 'O' };

function RecordBrief({ patientId, openSource }) {
  const [answer, setAnswer] = useState(null);
  const [waiting, setWaiting] = useState(false);
  return <div className="stack compact">
    <ActionForm label={t('Ask the record')} action={async ({ question }) => {
      setAnswer(null);
      setWaiting(true);
      try {
        setAnswer(await api('/patients/' + patientId + '/brief', 'POST', { question }));
      } finally {
        setWaiting(false);
      }
    }}>
      <Field label={t('Question about this patient’s record')}><textarea name="question" defaultValue={defaultQuestion} required maxLength={380} rows="3" /></Field>
    </ActionForm>
    {waiting && <p className="brief-waiting" role="status"><span className="spinner" aria-hidden />{t('Reading the record and writing the brief. A new question can take up to 30 seconds.')}</p>}
    {answer && <div className="brief-result" aria-live="polite">
      <div className="brief-head"><Sparkles size={18} aria-hidden />
        <div><h3>{answer.mode === 'source-search' ? t('Matching records') : t('AI brief')}</h3>
          <p>{answer.mode === 'bedrock' ? t('Written by {model} on Amazon Bedrock, using only the records cited below.', { model: answer.model })
            : answer.mode === 'local' ? t('Written by {model}, an open-source model running on our AWS EC2 server, using only the records cited below.', { model: answer.model })
            : t('The AI summary is unavailable right now, so these are the records that match your question.')}</p></div>
      </div>
      {answer.claims.length > 0 && <ul className="brief-claims">{answer.claims.map((claim, index) => <li key={index}>
        {claim.text}<div className="source-links">{[...new Set(claim.sourceIds)].map((id) => {
          const source = answer.sources.find((item) => item.id === id);
          return <button key={id} type="button" className="text-link" onClick={() => openSource(id)}>{source.label} · {displayDate(source.day)}</button>;
        })}</div>
      </li>)}</ul>}
      {answer.missing && <Hint>{t(answer.missing)}</Hint>}
      {answer.sources.length > 0 && <div className="source-list">
        <h3>{answer.mode === 'source-search' ? t('Records found') : t('Retrieved records')}</h3>
        {answer.sources.map((source) => <details key={source.id} className="record">
          <summary>{source.label} · {displayDate(source.day)}</summary>
          <p>{source.excerpt}</p>{!source.id.startsWith('med-') && <button className="button quiet small" type="button" onClick={() => openSource(source.id)}>{t('Open original record')}</button>}
        </details>)}
      </div>}
    </div>}
  </div>;
}

function VitalsSnapshot({ record }) {
  if (!record) return null;
  const latest = (test) => record.results.filter((row) => row.test === test).sort((a, b) => b.result_day.localeCompare(a.result_day))[0];
  const bp = record.homeVisits.filter((row) => row.systolic != null).sort((a, b) => b.visited_day.localeCompare(a.visited_day))[0];
  const tiles = [
    ['HbA1c', latest('HbA1c'), Activity],
    ['Fasting glucose', latest('Fasting glucose'), Droplet],
    ['Hemoglobin', latest('Hemoglobin'), TestTube],
    ['Serum creatinine', latest('Serum creatinine'), FlaskConical],
  ].filter(([, row]) => row).slice(0, 3).map(([label, row, icon]) => ({
    label, icon, value: `${row.result_value} ${row.result_unit}`, day: row.result_day, flag: row.flag,
  }));
  if (bp) tiles.unshift({ label: t('Home BP'), icon: Gauge, value: `${bp.systolic}/${bp.diastolic}`, day: bp.visited_day, flag: bloodPressureLevel(bp.systolic, bp.diastolic) });
  if (!tiles.length) return null;
  return <div className="vitals" aria-label={t('Latest readings')}>{tiles.map((tile) => <div key={tile.label} className={`vital tone-${tile.flag}`}>
    <span className="vital-label"><tile.icon size={15} aria-hidden />{t(tile.label)}</span>
    <strong>{tile.value}</strong>
    <span className="vital-foot">{displayDate(tile.day)}<Flag level={tile.flag} /></span>
  </div>)}</div>;
}

function MedicinesTab({ patient, record, day, commit }) {
  const medications = record?.medications ?? [];
  const doses = record?.doses ?? [];
  const active = medications.filter((med) => medicineActive(med, day));
  const overall = adherence(active, doses, day);
  return <div className="stack">
    <div>
      <div className="subheading-row"><h3 className="subheading">{t('Current medicines')}</h3>
        {overall != null && <span className={`flag flag-${overall >= 90 ? 'normal' : overall >= 70 ? 'borderline' : 'abnormal'}`}><i aria-hidden />{overall}% of doses taken in 7 days</span>}</div>
      {active.length ? <div className="row-list">{active.map((med) => {
        const score = adherence([med], doses, day);
        return <DataRow key={med.id} icon={Pill} title={med.name + ' ' + med.dose}
          detail={t(frequencyLabels[med.frequency]) + (med.instructions ? ' · ' + med.instructions : '') + ' · ' + t('until {date}', { date: displayDate(med.end_day) }) + (score != null ? ' · ' + t('{n}% taken', { n: score }) : '')}
          right={<button className="button quiet small" onClick={() => commit(() => api('/medications/' + med.id + '/stop', 'POST'), med.name + ' stopped.')}>{t('Stop')}</button>} />;
      })}</div> : <Empty>{t('No active medicines.')}</Empty>}
    </div>
    <div>
      <h3 className="subheading">{t('Prescribe')}</h3>
      <ActionForm label={t('Add to prescription')} action={async (body, form) => {
        await api('/patients/' + patient.id + '/medications', 'POST', body);
        form.reset();
        await commit(null, t('{name} added. It now shows in the patient’s medicine checklist.', { name: body.name }));
      }}>
        <div className="form-grid">
          <Field label={t('Medicine')}><input name="name" list="common-medicines" required maxLength={80} autoComplete="off" /></Field>
          <Field label={t('Dose')}><input name="dose" required maxLength={40} placeholder={t('e.g. 500 mg')} /></Field>
          <SelectField label={t('How often')} name="frequency" defaultValue="OD">{Object.entries(frequencyLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</SelectField>
          <Field label={t('Days')}><input name="days" type="number" min="1" max="365" defaultValue="30" required inputMode="numeric" /></Field>
        </div>
        <Field label={t('Instructions (optional)')}><input name="instructions" maxLength={200} placeholder={t('e.g. After food')} /></Field>
        <datalist id="common-medicines">{commonMedicines.map((name) => <option key={name} value={name} />)}</datalist>
      </ActionForm>
    </div>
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

  const tabs = [['brief', t('Brief')], ['history', t('History')], ['visit', t('Visit note')], ['medicines', t('Medicines')], ['lab', t('Order test')], ['home', t('Home follow-up')]];
  return <Panel id="patient-record-detail" title={patient.name} className="case-panel"
    description={[patient.id, t('{n} years', { n: patient.age }) + (patient.sex ? ' ' + sexShort[patient.sex] : ''), patient.village, patient.condition].filter(Boolean).join(' · ')}
    action={selectedAppointment && <Badge value={selectedAppointment.status} />}>
    <VitalsSnapshot record={details.value} />
    <div className="tabbar" role="group" aria-label={t('Patient record sections')}>{tabs.map(([id, label]) =>
      <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
    <ErrorMessage>{details.error}</ErrorMessage>
    <div hidden={tab !== 'brief'}>
      <RecordBrief patientId={patient.id} openSource={openSource} />
    </div>
    {tab === 'history' && (details.loading ? <Hint>{t('Loading records…')}</Hint> : <div className="stack">
      <div><h3 className="subheading">{t('Clinic notes')}</h3><VisitNotes visits={details.value?.visits ?? []} /></div>
      <div><h3 className="subheading">{t('Lab results')}</h3><Results results={details.value?.results ?? []} /></div>
      <div><h3 className="subheading">{t('Home visits')}</h3>
        {details.value?.homeVisits.length ? details.value.homeVisits.map((visit) => <details key={visit.id} id={'home-' + visit.id} className="record">
          <summary><span>{displayDate(visit.visited_day)} · {visit.anm_name}</span>{visit.flag !== 'normal' && <Flag level={visit.flag} />}</summary>
          <DangerSigns visit={visit} /><HomeReading visit={visit} />
        </details>) : <Empty>{t('No submitted home visits yet.')}</Empty>}
      </div>
    </div>)}
    {tab === 'visit' && lockNote && <Empty>{selectedAppointment.status === 'booked'
      ? t('Check in the patient to start the visit note.') : t('This appointment is closed. Open History to view its clinic note.')}</Empty>}
    {tab === 'visit' && !lockNote && <ActionForm key={selectedAppointment?.id ?? 'record'} label={mayComplete ? t('Save note and complete appointment') : t('Save clinic note')}
      action={async (body, form) => {
        if (mayComplete) body.appointmentId = selectedAppointment.id;
        await api('/patients/' + patient.id + '/encounters', 'POST', body);
        form.reset();
        await commit(null, t('Clinic note saved.'));
        setTab('history');
      }}>
      <Field label={t('Symptoms and observations')}><textarea name="symptoms" required maxLength={1600} rows="3" /></Field>
      <Field label={t('Assessment')}><textarea name="assessment" maxLength={1600} rows="2" /></Field>
      <Field label={t('Next steps')}><textarea name="plan" required maxLength={1600} rows="3" /></Field>
    </ActionForm>}
    {tab === 'medicines' && (details.loading ? <Hint>{t('Loading medicines…')}</Hint> : <MedicinesTab patient={patient} record={details.value} day={state.day} commit={commit} />)}
    {tab === 'lab' && <>
      <ErrorMessage>{labOptions.error}</ErrorMessage>
      {labOptions.value?.labs.length ? <ActionForm label={t('Send lab order')} action={async (body, form) => {
        await api('/patients/' + patient.id + '/lab-orders', 'POST', body);
        form.reset();
        await commit(null, t('Test order added to the lab worklist.'));
      }}>
        <div className="form-grid">
          <SelectField label={t('Test')} name="test" required>{Object.keys(labOptions.value.tests).map((test) => <option key={test} value={test}>{t(test)} ({labOptions.value.ranges[test]?.range})</option>)}</SelectField>
          <SelectField label={t('Lab')} name="facilityId" required>{labOptions.value.labs.map((lab) => <option key={lab.id} value={lab.id}>{lab.name}</option>)}</SelectField>
        </div>
        <Field label={t('Order note (optional)')}><input name="reason" maxLength={250} /></Field>
      </ActionForm> : <Empty>{labOptions.loading ? t('Loading lab options…') : t('No lab is available in this block.')}</Empty>}
      <div className="lab-order-status">
        <h3 className="subheading">{t('Pending orders')}</h3>
        {details.value?.pendingLabOrders.length ? <div className="row-list">
          {details.value.pendingLabOrders.map((order) => <DataRow key={order.id} icon={FlaskConical} title={t(order.test)}
            detail={order.facility + ' · ' + t('ordered {date}', { date: displayDate(order.ordered_at) }) + (order.sample_id ? ' · ' + t('sample {id}', { id: order.sample_id }) : '')}
            right={<Badge value={order.collected_at ? 'in-testing' : 'awaiting-sample'} />} />)}
        </div> : !details.loading && <Empty>{t('No pending test orders for this patient.')}</Empty>}
      </div>
    </>}
    {tab === 'home' && <>
      {workers.length ? <ActionForm label={t('Assign home visit')} action={async (body, form) => {
        const scheduled = await api('/patients/' + patient.id + '/followups', 'POST', body);
        form.reset();
        setCadence('once');
        await commit(null, scheduled.ids.length === 1 ? t('Home visit assigned.') : t('{n} home visits assigned.', { n: scheduled.ids.length }));
      }}>
        <div className="form-grid">
          <SelectField label={t('Assigned ANM')} name="anmId" required>{workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name} · {worker.village}</option>)}</SelectField>
          <Field label={t('Due date')}><input type="date" name="day" defaultValue={state.day} min={state.day} required /></Field>
          <SelectField label={t('Priority')} name="priority"><option value="routine">{t('Routine')}</option><option value="priority">{t('Priority monitoring')}</option></SelectField>
          <SelectField label={t('Visit frequency')} name="cadence" value={cadence} onChange={(event) => setCadence(event.target.value)}>
            <option value="once">{t('One visit')}</option><option value="daily">{t('Once a day')}</option><option value="twice-daily">{t('Twice a day')}</option>
          </SelectField>
        </div>
        {cadence !== 'once' && <Field label={t('Number of days')}><input type="number" name="days" min="1" max="14" defaultValue="2" required /></Field>}
        <Field label={t('Visit instructions')}><textarea name="instructions" required maxLength={1600} rows="3" placeholder={t('What should the ANM ask or record?')} /></Field>
      </ActionForm> : <Empty>{t('No ANM is assigned to this patient’s area.')}</Empty>}
    </>}
  </Panel>;
}

function ResultDetail({ result, commit, openPatient }) {
  return <Panel id="result-detail" title={t(result.test)} description={result.patient_name + ' · ' + result.patient_id} className={`tone-panel tone-${result.flag}`}
    action={<Flag level={result.flag} />}>
    <div className="result-hero"><strong>{result.result_value}</strong><span>{result.result_unit}</span></div>
    <dl className="record-fields two">
      <div><dt>{t('Usual adult range')}</dt><dd>{result.range}</dd></div>
      <div><dt>{t('Result date')}</dt><dd>{displayDate(result.result_day)}</dd></div>
      <div><dt>{t('Ordered by')}</dt><dd>{result.doctor_name}</dd></div>
      <div><dt>{t('Published by')}</dt><dd>{result.technician_name} · {displayTime(result.published_at)}</dd></div>
      {result.sample_id && <div><dt>{t('Sample')}</dt><dd>{result.sample_id}</dd></div>}
      {result.reason && <div><dt>{t('Order note')}</dt><dd>{result.reason}</dd></div>}
      {result.result_note && <div><dt>{t('Lab comment')}</dt><dd>{result.result_note}</dd></div>}
    </dl>
    {result.flag === 'critical' && <div className="alert alert-critical" role="note"><AlertTriangle size={19} aria-hidden />
      <div><strong>{t('Critical value')}</strong><p>{t('The lab re-checked this value before publishing. Contact the patient or arrange a home visit today.')}</p></div></div>}
    <div className="inline-actions">
      <button className="button primary" onClick={() => commit(() => api('/lab-orders/' + result.id + '/acknowledge', 'POST'), t('Result marked as reviewed.'))}>
        <CheckCircle2 size={17} aria-hidden /> {t('Mark as reviewed')}</button>
      <button className="button quiet" onClick={() => openPatient(result.patient_id)}>{t('Open patient record')}</button>
    </div>
  </Panel>;
}

export function DoctorWorkspace({ state, page, go, commit, version }) {
  const [patientId, selectPatient] = useState('');
  const [appointmentId, selectAppointment] = useState('');
  const [reviewId, selectReview] = useState('');
  const [resultId, selectResult] = useState('');
  const [sourceId, setSourceId] = useState(null);
  const { user, patients, appointments, followups, day } = state;
  const inbox = useMemo(() => [...(state.inbox ?? [])].sort((a, b) =>
    (flagRank[a.flag] ?? 4) - (flagRank[b.flag] ?? 4) || b.published_at.localeCompare(a.published_at)), [state.inbox]);
  const appointment = appointments.find((item) => item.id === appointmentId);
  const patient = patients.find((item) => item.id === patientId);
  const review = followups.find((item) => item.id === reviewId);
  const result = inbox.find((item) => item.id === resultId);
  function choose(id, booking = '') {
    selectPatient(id);
    selectAppointment(booking);
    showMobileDetail('patient-record-detail');
  }
  function openPatient(id, source = null) {
    selectPatient(id);
    selectAppointment('');
    setSourceId(source);
    go('patients');
    if (!source) showMobileDetail('patient-record-detail');
  }
  const update = (item, status) => commit(() => api('/appointments/' + item.id, 'PATCH', { status }), t('Queue updated.'));
  const casePanel = patient ? <CaseWorkspace key={patient.id} patient={patient} selectedAppointment={appointment} state={state}
    version={version} commit={commit} target={sourceId} clearTarget={() => setSourceId(null)} />
    : <Panel title={t('Patient workspace')} action={<Stethoscope size={21} aria-hidden />}><Empty>{t('Select a patient to open their record.')}</Empty></Panel>;

  if (page === 'patients') return <div className="stack">
    <PageHeading title={t('Patients')} description={user.facility + ' · ' + t('{n} patients', { n: patients.length })} />
    <div className="work-grid">
      <Panel title={t('Find a patient')}><PatientList patients={patients} selected={patientId} select={choose} /></Panel>
      {casePanel}
    </div>
  </div>;

  if (page === 'results') return <div className="stack">
    <PageHeading title={t('Results to review')} description={t('New lab results for your clinic. Critical values are listed first.')} />
    <div className="work-grid">
      <Panel title={t('New results')} description={t('{n} waiting', { n: inbox.length })}>
        {inbox.length ? <div className="row-list">{inbox.map((item) => <DataRow key={item.id} icon={FlaskConical} title={item.patient_name}
          detail={item.test + ' · ' + item.result_value + ' ' + item.result_unit + ' · ' + displayDate(item.result_day)}
          right={<Flag level={item.flag} />} selected={item.id === resultId}
          onClick={() => { selectResult(item.id); showMobileDetail('result-detail'); }} />)}</div>
          : <Empty>{t('All results are reviewed.')}</Empty>}
      </Panel>
      {result ? <ResultDetail key={result.id} result={result} commit={commit} openPatient={openPatient} />
        : <Panel title={t('Result')}><Empty>{t('Select a result to review it.')}</Empty></Panel>}
    </div>
  </div>;

  if (page === 'reviews') {
    const order = { submitted: 0, due: 1, reviewed: 2, completed: 3, cancelled: 4 };
    const ordered = [...followups].sort((a, b) => order[a.status] - order[b.status]
      || (flagRank[a.flag] ?? 4) - (flagRank[b.flag] ?? 4)
      || Number(b.priority === 'priority') - Number(a.priority === 'priority') || a.due_day.localeCompare(b.due_day));
    return <div className="stack">
      <PageHeading title={t('Home reviews')} description={t('Review ANM observations and send back the next action. Danger signs are listed first.')} />
      <div className="work-grid">
        <Panel title={t('Assigned home follow-ups')}>
          {ordered.length ? <div className="row-list">{ordered.map((item) => <DataRow key={item.id} title={item.patient_name}
            detail={displayDate(item.due_day) + ' · ' + visitWindow(item) + ' · ' + item.anm_name} icon={House}
            right={<span className="badges"><Priority visit={item} />{item.flag && item.flag !== 'normal' && <Flag level={item.flag} />}<Badge value={item.status} /></span>} selected={item.id === reviewId}
            onClick={() => { selectReview(item.id); showMobileDetail('home-review-detail'); }} />)}</div>
            : <Empty>{t('No home follow-ups have been assigned yet.')}</Empty>}
        </Panel>
        {review ? <div className="stack">
          <Panel id="home-review-detail" title={review.patient_name} description={review.anm_name + ' · ' + review.village} action={<Badge value={review.status} />}>
            <div className="instructions"><strong>{t('Assigned instructions')}</strong><p>{review.instructions}</p></div>
            <DangerSigns visit={review} />
            {review.visited_day && <HomeReading visit={review} />}
            {review.status === 'submitted' && <ActionForm key={review.id} label={t('Send response to ANM')} action={async (body) => {
              await api('/followups/' + review.id + '/review', 'POST', body);
              await commit(null, t('Response sent to the ANM.'));
            }}>
              <Field label={t('Next action for the ANM')}><textarea rows="3" name="response" required maxLength={1600} /></Field>
            </ActionForm>}
            <div className="inline-actions">
              <button type="button" className="button quiet" onClick={() => openPatient(review.patient_id)}>{t('Open patient record')}</button>
              {review.status === 'due' && <button type="button" className="button quiet" onClick={() => commit(
                () => api('/followups/' + review.id + '/cancel', 'POST'), t('Scheduled home visit cancelled.'),
              )}>{t('Cancel scheduled visit')}</button>}
            </div>
          </Panel>
          {review.visited_day && <Panel title={t('Brief for this patient')}><RecordBrief key={review.id} patientId={review.patient_id} openSource={(id) => openPatient(review.patient_id, id)} /></Panel>}
        </div> : <Panel title={t('Visit review')}><Empty>{t('Select a home visit to see the latest observations.')}</Empty></Panel>}
      </div>
    </div>;
  }

  const checked = appointments.filter((item) => ['checked-in', 'in-progress'].includes(item.status));
  const scheduled = appointments.filter((item) => item.status === 'booked');
  const completed = appointments.filter((item) => ['completed', 'cancelled', 'no-show'].includes(item.status));
  const urgentVisits = followups.filter((item) => item.status === 'submitted' && ['critical', 'abnormal'].includes(item.flag))
    .sort((a, b) => flagRank[a.flag] - flagRank[b.flag]);
  const urgentResults = inbox.filter((item) => ['critical', 'abnormal'].includes(item.flag));
  const attention = [
    ...urgentResults.filter((item) => item.flag === 'critical').map((item) => ({ key: item.id, level: item.flag, icon: FlaskConical,
      title: item.patient_name + ': ' + item.test + ' ' + item.result_value + ' ' + item.result_unit, detail: t('Critical lab value') + ' · ' + displayDate(item.result_day),
      open: () => { selectResult(item.id); go('results'); } })),
    ...urgentVisits.map((item) => ({ key: item.id, level: item.flag, icon: House,
      title: item.patient_name + ': ' + t(item.danger_signs[0] ?? 'Reading outside range'), detail: t('Home visit by {name}', { name: item.anm_name }) + ' · ' + displayDate(item.visited_day),
      open: () => { selectReview(item.id); go('reviews'); } })),
  ].slice(0, 5);
  return <div className="stack">
    <PageHeading title={t('Today’s OPD')} description={user.facility + ' · ' + displayDate(day)} />
    <Stats items={[
      { label: t('Waiting now'), value: checked.length, icon: UsersRound, tone: checked.length ? 'accent' : '' },
      { label: t('Booked later today'), value: scheduled.length, icon: CalendarDays },
      { label: t('Seen today'), value: completed.filter((item) => item.status === 'completed').length, icon: CheckCircle2 },
      { label: t('Results to review'), value: inbox.length, icon: FlaskConical, tone: urgentResults.length ? 'danger' : '' },
      { label: t('Home visits to review'), value: followups.filter((item) => item.status === 'submitted').length, icon: ClipboardList, tone: urgentVisits.length ? 'warn' : '' },
    ]} />
    {attention.length > 0 && <Panel title={t('Needs attention')} className="attention" action={<AlertTriangle size={20} aria-hidden />}>
      <div className="row-list">{attention.map((item) => <button key={item.key} type="button" className={`data-row attention-row tone-${item.level}`} onClick={item.open}>
        <span className="small-icon"><item.icon size={17} aria-hidden /></span>
        <span className="row-text"><strong>{item.title}</strong><span>{item.detail}</span></span>
        <Flag level={item.level} />
      </button>)}</div>
    </Panel>}
    <div className="work-grid">
      <div className="stack">
        <Panel title={t('Appointment queue')} description={t('{a} checked in · {b} booked', { a: checked.length, b: scheduled.length })}>
          <div className="row-list">{[...checked, ...scheduled, ...completed].map((item) => <DataRow key={item.id}
            title={item.patient_name} detail={(item.walk_in ? t('Walk-in') : item.time) + ' · ' + item.reason} icon={item.status === 'checked-in' ? Timer : CalendarDays}
            right={<span className="badges">{item.queue_position != null && <span className="queue-pos" aria-label={t('Queue position {n}', { n: item.queue_position })}>#{item.queue_position}</span>}<Badge value={item.status} /></span>}
            selected={appointmentId === item.id} onClick={() => choose(item.patient_id, item.id)} />)}</div>
          {!appointments.length && <Empty>{t('There are no appointments at this clinic today.')}</Empty>}
        </Panel>
        {appointment && ['booked', 'checked-in'].includes(appointment.status) &&
          <Panel title={t('Queue actions')}><div className="inline-actions">
            {appointment.status === 'booked' ? <>
              <button className="button primary" onClick={() => update(appointment, 'checked-in')}>{t('Check in patient')}</button>
              <button className="button quiet" onClick={() => update(appointment, 'no-show')}>{t('Mark did not attend')}</button>
            </> : <>
              <button className="button primary" onClick={() => update(appointment, 'in-progress')}>{t('Start consultation')}</button>
              <button className="button quiet" onClick={() => update(appointment, 'cancelled')}>{t('Cancel visit')}</button>
            </>}
          </div></Panel>}
      </div>
      {casePanel}
    </div>
  </div>;
}

const hoursBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / 3_600_000;
function turnaround(hours) {
  if (hours == null || !Number.isFinite(hours)) return '—';
  if (hours < 24) return Math.max(1, Math.round(hours)) + ' h';
  const days = Math.floor(hours / 24);
  const rest = Math.round(hours - days * 24);
  return days + ' d' + (rest ? ' ' + rest + ' h' : '');
}

function LabReport({ order, facility }) {
  return <article className="print-report" aria-label={t('Lab report')}>
    <header><div><strong>{facility}</strong><span>{t('Laboratory report · CareBrief')}</span></div><Flag level={order.flag} /></header>
    <dl className="report-grid">
      <div><dt>{t('Patient')}</dt><dd>{order.patient_name}</dd></div>
      <div><dt>{t('Patient ID')}</dt><dd>{order.patient_id}</dd></div>
      <div><dt>{t('Age and sex')}</dt><dd>{order.patient_age}{order.patient_sex ? ' · ' + order.patient_sex : ''}</dd></div>
      <div><dt>{t('Ordered by')}</dt><dd>{order.doctor_name}</dd></div>
    </dl>
    <table className="report-table"><thead><tr><th scope="col">{t('Test')}</th><th scope="col">{t('Result')}</th><th scope="col">{t('Usual adult range')}</th></tr></thead>
      <tbody><tr><td>{t(order.test)}</td><td><strong>{order.result_value} {order.result_unit}</strong></td><td>{order.range}</td></tr></tbody></table>
    <dl className="report-grid">
      <div><dt>{t('Sample ID')}</dt><dd>{order.sample_id ?? '—'}</dd></div>
      <div><dt>{t('Collected')}</dt><dd>{displayTime(order.collected_at)}</dd></div>
      <div><dt>{t('Published')}</dt><dd>{displayTime(order.published_at)}</dd></div>
      <div><dt>{t('Technician')}</dt><dd>{order.technician_name}</dd></div>
    </dl>
    {order.result_note && <p className="report-note"><strong>{t('Comment:')}</strong> {order.result_note}</p>}
    <footer>{t('Flags compare the result with standard adult reference ranges. Interpret with the clinical picture.')}</footer>
  </article>;
}

function PublishForm({ order, day, testUnits, commit, done }) {
  const [value, setValue] = useState('');
  const level = value === '' ? null : labLevel(order.test, Number(value));
  return <ActionForm key={order.id} label={t('Publish result')} action={async (body) => {
    await api('/lab-orders/' + order.id + '/result', 'POST', { ...body, criticalConfirmed: body.criticalConfirmed === 'on' });
    await commit(null, t('Result published to the patient record.'));
    done();
  }}>
    <div className="form-grid">
      <Field label={t('Result ({unit})', { unit: testUnits[order.test] })}><input type="number" name="value" step="any" min="0" inputMode="decimal" required value={value} onChange={(event) => setValue(event.target.value)} /></Field>
      <Field label={t('Result date')}><input type="date" name="day" defaultValue={day} min={clinicDay(order.ordered_at)} max={day} required /></Field>
    </div>
    <div className={`live-flag tone-${level ?? 'none'}`} aria-live="polite">
      <span>Usual adult range: {order.range}</span>{level && <Flag level={level} />}
    </div>
    {level === 'critical' && <label className="confirm-critical">
      <input type="checkbox" name="criticalConfirmed" required />
      <span>I re-checked this critical value and informed {order.doctor_name}.</span>
    </label>}
    <Field label={t('Comments (optional)')}><textarea name="note" maxLength={1200} rows="3" /></Field>
  </ActionForm>;
}

export function LabWorkspace({ state, page, commit }) {
  const [selected, select] = useState('');
  const { user, day, labs, testUnits } = state;
  const published = page === 'published';
  const pending = labs.filter((item) => !item.published_at);
  const awaiting = pending.filter((item) => !item.collected_at);
  const testing = pending.filter((item) => item.collected_at);
  const done = labs.filter((item) => item.published_at).sort((a, b) => b.published_at.localeCompare(a.published_at));
  const recent = done.filter((item) => Date.parse(item.published_at) > Date.now() - 30 * 86_400_000);
  const average = recent.length ? recent.reduce((sum, item) => sum + hoursBetween(item.ordered_at, item.published_at), 0) / recent.length : null;
  const order = labs.find((item) => item.id === selected && Boolean(item.published_at) === published);
  const row = (item) => <DataRow key={item.id} title={t(item.test)}
    detail={item.patient_name + ' · ' + item.patient_id + (item.sample_id ? ' · ' + item.sample_id : '')} icon={item.collected_at ? TestTube : FlaskConical}
    right={published ? <Flag level={item.flag} /> : <Badge value={item.collected_at ? 'in-testing' : 'awaiting-sample'} />} selected={item.id === selected}
    onClick={() => { select(item.id); showMobileDetail('lab-result-detail'); }} />;
  return <div className="stack">
    <PageHeading title={published ? t('Published results') : t('Lab worklist')} description={user.facility} />
    <Stats items={[
      { label: t('Awaiting sample'), value: awaiting.length, icon: FlaskConical, tone: awaiting.length ? 'accent' : '' },
      { label: t('In testing'), value: testing.length, icon: TestTube },
      { label: t('Published today'), value: done.filter((item) => clinicDay(item.published_at) === day).length, icon: CheckCircle2 },
      { label: t('Critical in 30 days'), value: recent.filter((item) => item.flag === 'critical').length, icon: AlertTriangle, tone: 'danger' },
      { label: t('Average turnaround'), value: turnaround(average), icon: Clock3 },
    ]} />
    <div className="work-grid">
      <div className="stack">
        {published ? <Panel title={t('Published tests')} description={t('{n} results', { n: done.length })}>
          <div className="row-list">{done.map(row)}</div>{!done.length && <Empty>{t('No results have been published.')}</Empty>}
        </Panel> : <>
          <Panel title={t('Awaiting sample')} description={t('Record the sample when it reaches the lab.')}><div className="row-list">{awaiting.map(row)}</div>{!awaiting.length && <Empty>{t('No samples are awaited.')}</Empty>}</Panel>
          <Panel title={t('In testing')} description={t('Enter the result when the test is complete.')}><div className="row-list">{testing.map(row)}</div>{!testing.length && <Empty>{t('No tests are in progress.')}</Empty>}</Panel>
        </>}
      </div>
      {order ? <Panel id="lab-result-detail" title={t(order.test)} description={order.patient_name + ' · ' + order.patient_id + ' · ' + order.patient_age + (order.patient_sex ? ' ' + order.patient_sex : '')}
        action={published ? <button className="button quiet small" onClick={() => window.print()}><Printer size={16} aria-hidden /> {t('Print report')}</button> : <Badge value={order.collected_at ? 'in-testing' : 'awaiting-sample'} />}>
        {published ? <LabReport order={order} facility={user.facility} /> : <>
          <dl className="record-fields two">
            <div><dt>{t('Ordered by')}</dt><dd>{order.doctor_name}</dd></div>
            <div><dt>{t('Ordered')}</dt><dd>{displayTime(order.ordered_at)}</dd></div>
            {order.reason && <div><dt>{t('Order note')}</dt><dd>{order.reason}</dd></div>}
            {order.sample_id && <div><dt>{t('Sample')}</dt><dd>{order.sample_id} · {displayTime(order.collected_at)}</dd></div>}
          </dl>
          {order.collected_at ? <PublishForm order={order} day={day} testUnits={testUnits} commit={commit} done={() => select('')} />
            : <div className="collect">
              <p className="muted">{t('Label the tube with the sample ID shown after you record it.')}</p>
              <button className="button primary" onClick={() => commit(async () => {
                const { sampleId } = await api('/lab-orders/' + order.id + '/collect', 'POST');
                return sampleId;
              }, 'Sample recorded. Label the tube with its sample ID.')}><TestTube size={17} aria-hidden /> {t('Record sample collected')}</button>
            </div>}
        </>}
      </Panel> : <Panel title={published ? t('Test result') : t('Test order')} action={<ClipboardList size={20} aria-hidden />}><Empty>{t('Select a test to open its details.')}</Empty></Panel>}
    </div>
  </div>;
}
