import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, FlaskConical, House, MapPin, Stethoscope } from 'lucide-react';
import { Aurora, GlassCross, GlassOrb, useTilt } from './Glass3D';
import { api, ErrorMessage } from './shared';
import { portals } from './portals';
import './login.css';

const patientOrb = ['#ffe3f1', '#ff9ccf', '#a66bff'];

function splashSeen(storageKey) {
  try {
    return sessionStorage.getItem(storageKey) === 'open';
  } catch {
    return false;
  }
}

function PortalArt({ portal }) {
  switch (portal) {
    case 'anm':
      return <div className="portal-art field-map" aria-hidden="true">
        <div className="field-route" /><span className="field-home"><House size={33} /></span><span className="field-pin"><MapPin size={38} /></span>
      </div>;
    case 'doctor':
      return <div className="portal-art clinic-board" aria-hidden="true">
        <div className="clinic-sheet"><i /><i /><i /></div>
        <div className="clinic-instrument"><Stethoscope size={76} strokeWidth={1.25} /></div>
      </div>;
    case 'lab':
      return <div className="portal-art lab-rack" aria-hidden="true">
        <div className="lab-tubes"><i /><i /><i /></div><span className="lab-instrument"><FlaskConical size={57} strokeWidth={1.5} /></span>
      </div>;
    default:
      return <><GlassCross size={300} /><GlassOrb size={70} className="ob-login2-moon" colors={patientOrb} /></>;
  }
}

function AccountSetup({ onFinish, onBack }) {
  const [role, setRole] = useState('patient');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.password !== values.confirm) {
      setError('The passwords do not match.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const result = await api('/account-setup', 'POST', { role, code: values.code, name: values.name, password: values.password });
      onFinish(result.account);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <h2>Set up your account</h2>
    <p className="ob-login2-sub">Use the one-time code from your ANM or family member.</p>
    <form className="ob-login-form" onSubmit={submit}>
      <label className="ob-field"><span>Account type</span>
        <select aria-label="Account type" value={role} onChange={(event) => setRole(event.target.value)} disabled={busy}>
          <option value="patient">Patient</option><option value="family">Family member</option>
        </select>
      </label>
      <label className="ob-field"><span>Setup code</span>
        <input name="code" required maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </label>
      {role === 'family' && <label className="ob-field"><span>Full name</span><input name="name" autoComplete="name" required maxLength={90} /></label>}
      <label className="ob-field"><span>New password</span><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      <label className="ob-field"><span>Confirm new password</span><input name="confirm" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      <ErrorMessage>{error}</ErrorMessage>
      <button className="ob-cta" disabled={busy}>{busy ? 'Setting up…' : 'Set password'}<span><ArrowRight size={18} aria-hidden /></span></button>
      <button className="ob-textlink" type="button" disabled={busy} onClick={onBack}>Back to sign in</button>
    </form>
  </>;
}

export default function Login({ portal, signIn, startupError }) {
  const storageKey = `gaonpulse-sign-in-${portal}`;
  const [screen, setScreen] = useState(() => splashSeen(storageKey) ? 'signin' : 'splash');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [help, showHelp] = useState(false);
  const [setup, setSetup] = useState(false);
  const [createdAccount, setCreatedAccount] = useState('');
  const selected = portals[portal];
  const Icon = selected.icon;
  const tilt = useTilt(10);
  const signInHeading = useRef(null);
  const welcomeHeading = useRef(null);

  function openForm() {
    try { sessionStorage.setItem(storageKey, 'open'); } catch { /* Storage can be unavailable. */ }
    setScreen('signin');
    requestAnimationFrame(() => signInHeading.current?.focus());
  }

  function backToWelcome() {
    if (setup) setSetup(false);
    setScreen('splash');
    requestAnimationFrame(() => welcomeHeading.current?.focus());
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await signIn({ account: account.trim(), password });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <main className={`ob-login2 portal-${portal} screen-${screen}`}>
    {portal === 'patient' && <Aurora />}
    <section className="ob-login2-hero" ref={portal === 'patient' ? tilt : undefined}>
      <div className="ob-login2-brand"><span className="ob-mark"><Icon size={19} aria-hidden /></span>{selected.audience}</div>
      <div className="ob-login2-art"><PortalArt portal={portal} /></div>
      <div className="ob-login2-copy">
        <h1 ref={welcomeHeading} tabIndex={-1}>{selected.name}</h1>
        <p>{selected.description}</p>
      </div>
      <button className="ob-cta ob-login2-start" type="button" onClick={openForm}>Get started<span><ArrowRight size={18} aria-hidden /></span></button>
    </section>
    <section className="ob-login2-panel">
      <div className="ob-login2-card">
        <div className="app-sign-in-top">
          <button type="button" className="ob-back ob-login2-backsplash" onClick={backToWelcome} aria-label="Back to welcome"><ArrowLeft size={18} aria-hidden /></button>
          <span><Icon size={18} aria-hidden />{selected.name}</span>
        </div>
        {setup ? <AccountSetup onBack={() => setSetup(false)} onFinish={(id) => {
          setSetup(false);
          setAccount(id);
          setCreatedAccount(id);
          setPassword('');
        }} /> : <>
        <h2 className="app-sign-in-heading" ref={signInHeading} tabIndex={-1}>Sign in</h2>
        {createdAccount && <p className="ob-account-created" role="status">Your account ID is <strong>{createdAccount}</strong>. Save it for your next sign-in.</p>}
        <form className="ob-login-form" onSubmit={submit}>
          <label className="ob-field" htmlFor="account-id"><span>{selected.identifier}</span>
            <input id="account-id" name="username" autoComplete="username" autoCapitalize="none" spellCheck="false"
              required maxLength={60} value={account} onChange={(event) => setAccount(event.target.value)} />
          </label>
          <div className="ob-field">
            <span className="ob-field-row"><label htmlFor="account-password">Password</label>
              <button className="ob-textlink" type="button" aria-expanded={help} onClick={() => showHelp(!help)}>Forgot password?</button></span>
            <div className="ob-password">
              <input id="account-password" name="password" type={showPassword ? 'text' : 'password'}
                required maxLength={128} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>
                {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </div>
          {help && <p className="ob-reset-help">{selected.resetHelp}</p>}
          <ErrorMessage>{error || startupError}</ErrorMessage>
          <button className="ob-cta" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}<span><ArrowRight size={18} aria-hidden /></span></button>
          {portal === 'patient' && <button className="ob-textlink" type="button" disabled={busy} onClick={() => setSetup(true)}>Set up a patient or family account</button>}
        </form>
        </>}
      </div>
    </section>
  </main>;
}
