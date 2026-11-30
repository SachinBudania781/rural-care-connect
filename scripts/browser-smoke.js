import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createApp } from '../server/app.js';
import { answerFromRecords } from '../server/brief.js';
import { setPassword } from '../server/passwords.js';
import { DEMO } from '../server/seed.js';

const fixturePassword = 'Browser-fixture-password-83';
const layouts = [
  { name: 'laptop', viewport: { width: 1440, height: 900 }, isMobile: false },
  { name: 'mobile', viewport: { width: 360, height: 800 }, isMobile: true },
];
const entryPoints = {
  Patient: ['/', 'CareBrief Patient'], ANM: ['/anm', 'CareBrief Field'],
  Doctor: ['/doctor', 'CareBrief Clinic'], Lab: ['/lab', 'CareBrief Lab'],
};
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const label = (page, name) => page.getByLabel(name, { exact: true });
const visibleText = (page, value) => page.getByText(value, { exact: typeof value === 'string' }).first().waitFor();
const shotDir = process.env.SCREENSHOT_DIR;
const accountFor = { ANM: DEMO.anm, Doctor: DEMO.doctor, Lab: DEMO.lab, Patient: DEMO.patient };

async function runJourney(browser, layout) {
  const { app, db, store } = createApp({
    databasePath: ':memory:', seedSampleData: true, brief: (input) => answerFromRecords(input, async () => null),
    speak: async () => Buffer.from([0xff, 0xf3, 0x44, 0xc4]),
  });
  try {
    for (const account of Object.values(DEMO)) await setPassword(store, account, fixturePassword);
  } catch (error) {
    db.close();
    throw error;
  }
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const contexts = [];
  const errors = [];
  const base = 'http://127.0.0.1:' + server.address().port;
  const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

  async function shot(page, name) {
    if (!shotDir) return;
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${shotDir}/${layout.name}-${name}.png`, fullPage: true });
  }

  async function openEntry(context, role) {
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource: the server responded with a status of 40[19]/.test(message.text())) errors.push(message.text()); });
    const [path, name] = entryPoints[role];
    await page.goto(base + path);
    await page.getByRole('heading', { name, exact: true }).waitFor();
    await fits(page);
    await shot(page, 'login-' + role.toLowerCase());
    if (layout.isMobile) await button(page, 'Get started').click();
    await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor();
    assert.equal(await page.getByRole('group', { name: 'Choose your workspace' }).count(), 0);
    assert.equal(await button(page, 'Set up a patient or family account').count(), role === 'Patient' ? 1 : 0);
    await fits(page);
    return page;
  }

  async function entry(role) {
    const context = await browser.newContext({
      viewport: layout.viewport, isMobile: layout.isMobile, hasTouch: layout.isMobile, reducedMotion: 'reduce',
    });
    contexts.push(context);
    return openEntry(context, role);
  }

  async function signIn(page, account) {
    await page.locator('#account-id').fill(account);
    await label(page, 'Password').fill(fixturePassword);
    await button(page, 'Sign in').click();
    await page.locator('.workspace').waitFor();
  }

  async function role(portal, account = accountFor[portal]) {
    const page = await entry(portal);
    await signIn(page, account);
    return page;
  }

  async function fits(page) {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  }

  try {
    const anm = await role('ANM');
    const otherApp = await openEntry(anm.context(), 'Patient');
    await otherApp.locator('#account-id').fill(DEMO.anm);
    await label(otherApp, 'Password').fill(fixturePassword);
    await button(otherApp, 'Sign in').click();
    await visibleText(otherApp, /do not match this workspace/);
    await signIn(otherApp, DEMO.patient);
    await anm.reload();
    await anm.locator('.workspace.portal-anm').waitFor();
    await button(otherApp, 'Sign out').click();
    await button(otherApp, 'Sign in').waitFor();
    await anm.reload();
    await anm.locator('.workspace.portal-anm').waitFor();
    await otherApp.close();

    await button(anm, 'Patients').click();
    await label(anm, 'Full name').fill('Leela Sharma');
    await label(anm, 'Age').fill('60');
    await label(anm, 'Sex').selectOption('F');
    await button(anm, 'Register and open booking').click();
    await visibleText(anm, 'Patient registered.');
    await button(anm, 'Create patient setup code').click();
    const code = await label(anm, 'Setup code').innerText();

    const newPatient = await entry('Patient');
    await button(newPatient, 'Set up a patient or family account').click();
    await label(newPatient, 'Setup code').fill(code);
    await label(newPatient, 'New password').fill(fixturePassword);
    await label(newPatient, 'Confirm new password').fill(fixturePassword);
    await button(newPatient, 'Set password').click();
    await visibleText(newPatient, /Save it for your next sign-in/);
    const account = await newPatient.locator('#account-id').inputValue();
    assert.match(account, /^rc-/);
    await signIn(newPatient, account);
    await newPatient.getByRole('heading', { name: 'Hello, Leela', exact: true }).waitFor();
    await button(newPatient, 'Privacy').click();
    await label(newPatient, 'Family account ID').fill(DEMO.family);
    await button(newPatient, 'Grant booking access').click();
    await visibleText(newPatient, 'Booking access granted.');

    const family = await role('Patient', DEMO.family);
    await button(family, 'Appointments').click();
    const familyPicker = label(family, 'Booking for');
    await familyPicker.waitFor();
    const members = await familyPicker.locator('option').allTextContents();
    assert.ok(members.some((member) => member.includes('Shanti Devi')));
    assert.ok(members.some((member) => member.includes('Leela Sharma')));
    await familyPicker.selectOption(account.toUpperCase());
    await label(family, 'Date').fill(date);
    await label(family, 'Available time').selectOption('09:20');
    await label(family, 'Reason for the visit').fill('Routine follow-up');
    await button(family, 'Book appointment').click();
    await visibleText(family, 'Appointment booked.');
    await family.getByText(/Booked by family/).waitFor();
    await familyPicker.selectOption('RC-1001');
    await visibleText(family, /10:20 · Booked by family/);
    await newPatient.reload();
    await newPatient.getByRole('heading', { name: 'Kalyanpur PHC', exact: true }).waitFor();
    await button(newPatient, 'Appointments').click();
    await newPatient.getByText(/Booked by family/).waitFor();

    await label(anm, 'Patient').selectOption('RC-1001');
    await label(anm, 'Visit type').selectOption('walk-in');
    await label(anm, 'Reason for the visit').fill('Diabetes follow-up');
    await button(anm, 'Add to today’s queue').click();
    await visibleText(anm, 'Patient checked in.');
    const patient = await role('Patient');
    await visibleText(patient, /You are number \d+ in the queue/);
    await shot(patient, 'patient-home');

    const doctor = await role('Doctor');
    await doctor.getByRole('heading', { name: 'Needs attention' }).waitFor();
    await shot(doctor, 'doctor-today');
    await button(doctor, /Shanti Devi.*Diabetes follow-up/).click();
    await button(doctor, 'Start consultation').click();
    await visibleText(doctor, 'Queue updated.');
    await button(doctor, 'Visit note').click();
    await label(doctor, 'Symptoms and observations').fill('Reports less fatigue since previous visit.');
    await label(doctor, 'Next steps').fill('Review the new lab result and book follow-up.');
    await button(doctor, 'Save note and complete appointment').click();
    await visibleText(doctor, 'Clinic note saved.');
    await button(doctor, 'Order test').click();
    await label(doctor, 'Test').selectOption('HbA1c');
    await button(doctor, 'Send lab order').click();
    await visibleText(doctor, 'Test order added to the lab worklist.');
    await doctor.locator('.lab-order-status').getByText('HbA1c', { exact: true }).waitFor();
    await button(doctor, 'Home follow-up').click();
    await label(doctor, 'Priority').selectOption('priority');
    await label(doctor, 'Visit instructions').fill('Record the home glucose measurement and patient observations.');
    await button(doctor, 'Assign home visit').click();
    await visibleText(doctor, 'Home visit assigned.');
    await button(doctor, 'Medicines').click();
    await label(doctor, 'Medicine').fill('Atorvastatin');
    await label(doctor, 'Dose').fill('10 mg');
    await label(doctor, 'How often').selectOption('HS');
    await button(doctor, 'Add to prescription').click();
    await visibleText(doctor, /Atorvastatin added/);
    await shot(doctor, 'doctor-case');

    const lab = await role('Lab');
    await shot(lab, 'lab-worklist');
    await button(lab, /HbA1c.*Shanti Devi/).click();
    await button(lab, 'Record sample collected').click();
    await visibleText(lab, /Sample recorded/);
    await label(lab, 'Result (%)').fill('7.1');
    await visibleText(lab, 'Out of range');
    await button(lab, 'Publish result').click();
    await visibleText(lab, 'Result published to the patient record.');
    await button(lab, 'Published').click();
    await button(lab, /HbA1c.*Shanti Devi.*Out of range/).first().click();
    await lab.getByText('7.1 %', { exact: true }).waitFor();
    await shot(lab, 'lab-report');
    await button(lab, /^Worklist/).click();
    await button(lab, /Hemoglobin.*Anita Devi/).click();
    await button(lab, 'Record sample collected').click();
    await visibleText(lab, /Sample recorded/);
    await label(lab, 'Result (g/dL)').fill('6.8');
    await lab.locator('.confirm-critical').waitFor();
    await shot(lab, 'lab-critical');

    await doctor.reload();
    await button(doctor, /^Results/).click();
    await button(doctor, /Shanti Devi.*HbA1c.*7\.1/).click();
    await shot(doctor, 'doctor-results');
    await button(doctor, 'Mark as reviewed').click();
    await visibleText(doctor, 'Result marked as reviewed.');

    await anm.reload();
    await button(anm, /Shanti Devi.*Priority.*Due/).click();
    await label(anm, 'Observations').fill('The patient shared their home monitoring log.');
    await label(anm, 'Glucose (mg/dL)').fill('131');
    await label(anm, 'Glucose reading type').selectOption('Fasting');
    await button(anm, 'Send to clinician').click();
    await visibleText(anm, 'Home visit sent for review.');
    await button(anm, /Ramesh Yadav.*Critical/).click();
    await visibleText(anm, 'Danger sign recorded');
    await shot(anm, 'anm-visits');

    await doctor.reload();
    await button(doctor, /^Home reviews/).click();
    await button(doctor, /Shanti Devi.*Awaiting review/).click();
    await button(doctor, 'Ask the record').click();
    const homeSource = doctor.locator('.source-list .record').filter({ hasText: '131 mg/dL' });
    await homeSource.locator('summary').click();
    await homeSource.getByRole('button', { name: 'Open original record' }).click();
    await doctor.locator('details[open]').getByText('131 mg/dL', { exact: true }).waitFor();
    await button(doctor, /^Home reviews/).click();
    const next = 'Confirm when Shanti can come to the clinic.';
    await label(doctor, 'Next action for the ANM').fill(next);
    await button(doctor, 'Send response to ANM').click();
    await visibleText(doctor, 'Response sent to the ANM.');

    await anm.reload();
    await button(anm, /Shanti Devi.*Clinician replied/).click();
    await visibleText(anm, next);
    await button(anm, 'Acknowledge and complete').click();
    await visibleText(anm, 'Clinician response acknowledged and visit completed.');

    await patient.reload();
    await button(patient, 'Medicines').click();
    await button(patient, /Atorvastatin 10 mg/).first().click();
    await visibleText(patient, 'Atorvastatin marked as taken.');
    await shot(patient, 'patient-medicines');
    await button(patient, 'Records').click();
    await patient.getByRole('img', { name: /HbA1c.*over time/ }).waitFor();
    await patient.getByText('7.1 %', { exact: true }).first().waitFor();
    await shot(patient, 'patient-records');
    await button(patient, 'Privacy').click();
    await visibleText(patient, /Published lab result/);
    await shot(patient, 'patient-privacy');
    await button(patient, 'Home').click();
    await button(patient, 'Listen: Medicines').click();
    await patient.getByText('Show what is said').click();
    await visibleText(patient, /Metformin 500 मिलीग्राम/);
    await patient.locator('.language-picker:visible select').selectOption('hi');
    await patient.getByRole('button', { name: /दवाइयाँ/ }).first().waitFor();
    await visibleText(patient, 'नमस्ते, Shanti');
    await shot(patient, 'patient-hindi');
    await patient.locator('.language-picker:visible select').selectOption('ta');
    await visibleText(patient, 'வணக்கம், Shanti');
    await patient.locator('.language-picker:visible select').selectOption('en');
    for (const currentPage of [anm, doctor, lab, patient, family, newPatient]) await fits(currentPage);
    assert.deepEqual(errors, []);
    console.log('Passed the full patient, family, ANM, doctor and lab journey on ' + layout.name + '.');
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    const closed = once(server, 'close');
    server.close();
    await closed;
    db.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, timeout: 30_000 });
try {
  for (const layout of layouts) await runJourney(browser, layout);
} finally {
  await browser.close();
}
